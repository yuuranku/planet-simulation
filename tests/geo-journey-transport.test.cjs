'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/geo-run.cjs');
loadEngine();

function waterways() {
    const cities = [
        { r: 1, idx: 0, x: 1.5, y: 1.5, founded: 1 },
        { r: 2, idx: 1, x: 2.5, y: 1.5, founded: 10, ruined: 120 }
    ];
    const h = { seed: 4, settlements: [{}, {}], seaLanes: [{ sa: 0, sb: 1, oneWay: true }] };
    const lane = { kind: 'river', id: 'river0', year: 50, sas: [0, 1], lines: [Float32Array.of(1.5, 1.5, 2.5, 1.5)] };
    const C = { cities, lanes: [lane], roads: [] };
    const t = {
        arcCount: 2,
        mode: [2, 3],
        fromRegion: [1, 2],
        toRegion: [2, 1],
        minChannelDepthM: [0.4, 0.4],
        pathOffsets: [0, 2, 4],
        pathCells: [9, 10, 10, 9],
        openMonthMask: [4095, 4095],
        daysByEraSeason: Float32Array.from({ length: 40 }, (_, i) => (i < 20 ? 2 : 5))
    };
    const geo = { geoV: 3, identity: { W: 8 }, regionSummary: { riverWetMask: [0, 4095, 4095] }, transport: t };
    const tech = { NN: 3, Y: new Float32Array(27).fill(Infinity), ideaA: [], NAV: -1, STEAM: -1 };
    tech.Y[10] = 1;
    tech.Y[11] = 60;
    const climate = { silt: [0, 0, 0], riverMonths: [0, 12, 12], openMonths: (i) => t.openMonthMask[i] };
    const routes = () => HumanEconomy.harborRoutes(h, C, 90, geo, tech, 360, climate);
    const R = { nR: 2, Heap: HistoryRegions.Heap, off: [0, 0, 0, 0], edges: [] };
    const admin = HistoryAdministration.create({ h, C, R, admin: { response: 40 }, routes: routes() });
    const travel = (seat, year) => admin.reachable({ seat, year, owner: [-1, 0, 0] }).get(3 - seat);
    return { h, C, t, lane, climate, routes, travel, tech, admin };
}

function grain(routesAtSea, year = 100, owner = [-1, 0, 1], output = [0, 120, 60]) {
    return HumanEconomy.allocate({
        R: { nR: 2, edges: [], weight: [0, 1, 1] },
        human: { total: () => 100, view: () => [{ species: 0, population: 100 }] },
        species: [{ foodNeed: 1 }],
        popTotal: 200,
        stage: [0, 0, 0],
        potentialAt: (r) => output[r],
        effectsAt: () => HumanRules.effects(null),
        trade: { owner, roadYear: [], roadSpeed: 80, embargo: () => false, capture: true },
        routesAtSea,
        year
    });
}

test('内河 • 顺逆流分别结算，港口、开通年、季节和淤积同时约束调粮和行政', () => {
    const { routes, travel, climate, lane, t, C } = waterways();
    const river = routes();
    assert.equal(river.length, 2);
    assert.equal(travel(1, 59), undefined);
    assert.equal(grain(river, 59).flows.length, 0);
    const [flow] = grain(river, 60).flows;
    assert.equal(flow.mode, 'river');
    assert.equal(flow.lane, 'river0');
    assert.ok(flow.received > 0);
    assert.equal(flow.days, travel(1, 60));
    assert.ok(travel(1, 60) < travel(2, 60));
    assert.equal(travel(1, 120), undefined);
    assert.equal(grain(river, 120).flows.length, 0);
    const internal = grain(river, 100, [-1, 0, 0]);
    assert.equal(internal.flows.length, 0);
    assert.ok(internal.foodImport[2] > 0);
    climate.riverMonths[1] = 6;
    assert.ok(travel(1, 60) > flow.days);
    assert.equal(grain(river).flows[0].days, travel(1, 60));
    climate.silt[2] = 0.2;
    assert.equal(travel(1, 60), undefined);
    assert.equal(grain(river).flows.length, 0);
    climate.silt[2] = 0;
    t.openMonthMask[1] = 0;
    assert.equal(routes().length, 1);
    assert.equal(grain(routes(), 100, [-1, 0, 1], [0, 60, 120]).flows.length, 0);
    lane.lines = [Float32Array.of(1.5, 4.5, 2.5, 4.5)];
    C.cities[0].y = C.cities[1].y = 4.5;
    assert.deepEqual(routes(), [], '同区另一条河道不可借用通航资格');
});

test('海路 • 改线后行政响应和运粮都按出发地船型与冰期核算，不借用返程', () => {
    const { C, t, tech, admin, routes, travel, climate } = waterways();
    C.lanes = [{ kind: 'sea', id: 'sea0', year: 80, sa: 0, sb: 1, km: 200, forward: 0, reverse: 1 }];
    t.mode = [4, 4];
    t.openMonthMask[0] = 63;
    t.daysByEraSeason.fill(6, 0, 4);
    tech.Y[16] = 100;
    const links = routes();
    admin.setRoutes(links);
    assert.equal(travel(1, 79), undefined);
    assert.equal(travel(1, 80), 14);
    assert.equal(travel(1, 100), 6);
    assert.equal(travel(1, 100), grain(links).flows[0].days);
    assert.equal(travel(2, 100), undefined);
    climate.openMonths = () => 0;
    assert.equal(travel(1, 100), undefined);
    assert.equal(grain(links).flows.length, 0);
    climate.openMonths = () => 4095;
    assert.equal(travel(1, 100), 4);
    assert.equal(grain(links).flows[0].days, 4);
    assert.equal(t.openMonthMask[0], 63);
});

function towns() {
    const W = 32,
        H = 16;
    const field = (v) => new Float32Array(W * H).fill(v);
    const cities = [6.5, 9.5].map((x, i) => ({
        x,
        y: 8.5,
        r: i + 1,
        idx: i,
        name: '河湾镇',
        type: 'market',
        pop: 30000,
        tier: 'city',
        founded: 1,
        ruined: null
    }));
    const C = { E: 100, cities, roads: [], popStepF: 10, popNF: 11, popF: new Float32Array(22).fill(30000) };
    const hist = { W: 16, H: 8, roads: [], settlements: [{ cell: 67 }, { cell: 68 }] };
    const Cv = { W: 16, H: 8, era: 'preindustrial', cities, hist, roads: {} };
    const world = {
        P: { W, H, elev: field(50) },
        Cl: {
            koppen: field(0),
            biome: field(3),
            Tann: field(20),
            Pann: field(900),
            snowLine: field(3200),
            snow: field(0),
            veg: field(150)
        },
        Hc: { C, D: { E: C.E } },
        Hy: { lake: field(0), q: field(0), qth: 1 },
        Cv,
        surveyedSites: true,
        cfg: { seed: 800, radius: 1600, endYear: C.E }
    };
    const R = {
        nR: 2,
        Heap: HistoryRegions.Heap,
        regionOf: Array.from({ length: 128 }, (_, i) => (i % 16 < 4 ? 1 : 2)),
        edges: [{ a: 1, b: 2, km: 500, rough: 0 }],
        off: [0, 0, 1, 2],
        nbr: [2, 1],
        eid: [0, 0],
        pot: [0, 1, 1]
    };
    return { world, Cv, R, C, read: (year) => CityInput.build(world, null, 0, 'qa', year) };
}

test('国内官道 • 用竣工当年的疆界接通，行政当年提速，重摇不保留旧路', () => {
    const { world, Cv, C, R } = towns();
    const plan = HistoryRoads.plan(world, R, C, C.E);
    const admin = HistoryAdministration.create({ h: Cv.hist, C, R, admin: { road: 90, response: 100 }, routes: [] });
    const owner = [-1, 0, 0];
    plan.step(60, [-1, 0, 1], [], admin.addRoad);
    assert.equal(admin.roadYear[0], Infinity);
    plan.step(80, owner, [], admin.addRoad);
    assert.equal(admin.roadYear[0], 80);
    const days = (year) => admin.reachable({ seat: 1, year, owner }).get(2);
    assert.ok(days(80) < days(79));
    assert.equal(C.roads[0].year, 80);
    const supplies = (year) =>
        HumanEconomy.allocate({
            R: { ...R, weight: [0, 1, 1] },
            human: { total: () => 100, view: () => [{ species: 0, population: 100 }] },
            species: [{ foodNeed: 1 }],
            popTotal: 200,
            stage: [0, 0, 0],
            potentialAt: (r) => (r === 1 ? 130 : 60),
            effectsAt: () => HumanRules.effects(null),
            trade: { owner, roadYear: admin.roadYear, roadSpeed: 80, embargo: () => false, capture: true },
            year
        });
    assert.deepEqual(supplies(79).domesticLinks, []);
    assert.equal(supplies(80).domesticLinks.length, 2);
    assert.ok(supplies(80).foodImport[2] > supplies(79).foodImport[2]);
    plan.connectTerminal(admin.addRoad);
    plan.finish();
    assert.equal(Cv.roads.regional.length, 1);
    HistoryRoads.reset(Cv);
    assert.equal(Cv.hist.roads.length, 0);
    assert.equal(Cv.roads.regional.length, 0);
});

test('终年接路 • 原有城镇当年通行，新设治所只补入城路，重复检查不再加路', () => {
    const { world, Cv, C, R, read } = towns();
    const plan = HistoryRoads.plan(world, R, C, C.E);
    const admin = HistoryAdministration.create({ h: Cv.hist, C, R, admin: { road: 90, response: 100 }, routes: [] });
    const days = (year) => admin.reachable({ seat: 1, year, owner: [-1, 0, 0] }).get(2);
    const original = days(C.E);
    plan.connectTerminal(admin.addRoad);
    plan.connectTerminal(admin.addRoad);
    assert.equal(C.roads.length, 1);
    assert.equal(admin.roadYear[0], C.E);
    assert.equal(days(C.E - 1), original);
    assert.ok(days(C.E) < original);
    assert.equal(C.roads[0].year, C.E);
    C.cities.push({ ...C.cities[1], x: 13.5, founded: C.E, idx: 2, tier: 'town' });
    Cv.hist.settlements.push({ cell: 70 });
    const result = plan.finish();
    assert.equal(result.access, 2);
    assert.equal(result.lateAccess, 1);
    assert.equal(C.roads.length, 2);
    assert.equal(C.roads[1].year, C.E);
    assert.ok(C.roads[1].sa === 2 || C.roads[1].sb === 2);
    assert.equal(read(C.E - 1).roads.length, 0);
    assert.equal(read(C.E).roads.length, 1);
    assert.equal(CityInput.build(world, null, 1, 'qa', C.E).roads.length, 2);
    HistoryRoads.reset(Cv);
    assert.equal(Cv.hist.roads.length, 0);
    assert.equal(Cv.roads.regional.length, 0);
});

test('历史城图 • 官道、铁路工程和早期铁路分别按建成年份与失修状态显示', () => {
    const { C, Cv, read } = towns();
    const line = Float32Array.of(6.5, 8.5, 9.5, 8.5);
    Cv.roads.regional = [line];
    C.roads.push({ year: 40, imp: 'regional', lines: [line] });
    const seg = {
        cities: [0, 1],
        pts: line,
        start: 45,
        now: 'ruin',
        log: [
            [50, 'active'],
            [70, 'ruin']
        ]
    };
    Cv.works = [{ id: 'rail', name: '南线', proto: 'work-railway', segs: [seg] }];
    Cv.railLinks = [{ a: 0, b: 1, year: 80 }];
    Cv.roads.rail = [line];
    assert.equal(read(39).roads.length, 0);
    assert.equal(read(40).roads.length, 1);
    assert.equal(read(49).city.station, null);
    assert.equal(read(50).city.station.line, '南线');
    assert.equal(read(70).city.station, null);
    assert.equal(read(80).city.station.line, '铁路');
    assert.equal(read(39).city.station, null);
});

test('历史城图 • 按历史城号查当年的国号、都城与省治，回拨不串用终局', () => {
    const { world, C, Cv, read } = towns();
    Cv.cities[0].country = 0;
    Cv.countries = [{ name: '新国', form: 'republic', pop: 90000 }];
    Cv.heritage = [{ kind: 'capital', city: 0, name: '河湾古都', year: 10, ceased: 30 }];
    C.cities = C.cities.slice().reverse();
    world.Hc.Pol = {
        own: { off: [0, 0, 3, 3], year: [10, 40, 70], owner: [1, -1, 0] },
        provLog: { off: [0, 0, 2, 2], year: [10, 40], val: [0, -1] },
        provinces: [{ seats: [[10, 1]] }],
        polities: [
            { born: 70, names: [[70, '新国']], gov: [[70, '共和国', 'republic']] },
            {
                born: 10,
                died: 40,
                names: [
                    [10, '旧国'],
                    [30, '改号']
                ],
                caps: [
                    [10, 1, 1],
                    [30, 0, 2]
                ],
                gov: [[10, '汗国', 'nomad']],
                pops: [10, 50000, 35, 80000]
            }
        ]
    };
    assert.equal(read().city.country, '新国');
    assert.equal(read(100).city.realm.form, 'republic');
    const old = read(20).city;
    assert.equal(old.country, '旧国');
    assert.equal(old.realm.government, 'nomad');
    assert.equal(old.realm.pop, 50000);
    assert.ok(old.capital && old.seat);
    assert.equal(old.formerCapital, undefined);
    assert.equal(read(30).city.country, '改号');
    assert.equal(read(30).city.capital, false);
    const empty = read(50).city;
    assert.equal(empty.country, '');
    assert.equal(empty.realm, null);
    assert.ok(!empty.seat && !empty.capital);
    assert.equal(empty.formerCapital.years, 20);
    assert.equal(read(80).city.country, '新国');
    assert.equal(read(20).city.country, '旧国');
    assert.equal(read().city.country, '新国');
});

test('城址投影 • 临水车站随城址移动，两端均按线路启闭，原始线路不变', () => {
    const { world, Cv } = towns();
    delete Cv.hist;
    delete world.surveyedSites;
    world.cfg.radius = 100;
    world.Hy.rivers = { offs: [0], pts: [] };
    Cv.roads = { trunk: [], regional: [], local: [] };
    world.P.elev[8 * 32 + 6] = -90;
    Cv.cities[0].type = 'port';
    const pts = Float32Array.of(6.5, 8.5, 9.5, 8.5);
    const seg = { cities: [0, 1], pts, start: 45, now: 'active', log: [[50, 'active']] };
    Cv.works = [{ id: 'rail', name: '沿海线', proto: 'work-railway', segs: [seg] }];
    const atlas = CityInput.projectSites(world);
    const moved = atlas.Cv.cities[0];
    assert.ok(Math.hypot(moved.x - 6.5, moved.y - 8.5) > 0.002);
    for (const i of [0, 1]) {
        const station = (y) => CityInput.build(atlas, null, i, 'qa', y).city.station;
        assert.equal(station(49), null);
        assert.equal(station(50).line, '沿海线');
        assert.equal(station().line, '沿海线');
        assert.equal(station(49), null);
    }
    assert.deepEqual([...seg.pts], [6.5, 8.5, 9.5, 8.5]);
});

test('短驳 • 贴河且同期开埠才可摆渡，已有干线的河槽不得抢先开通', () => {
    const { h, C, lane, routes } = waterways();
    C.lanes = [];
    C.cities[1].ruined = null;
    const ferry = routes();
    assert.equal(ferry.length, 2);
    assert.ok(ferry[0].year > 60);
    assert.equal(grain(ferry, 60).flows.length, 0);
    assert.equal(grain(ferry, ferry[0].year).flows[0].mode, 'river');
    C.cities[1].y = 4.5;
    assert.deepEqual(routes(), []);
    C.cities[1].y = 1.5;
    h.riverLanes = [lane];
    assert.deepEqual(routes(), []);
});

function districts() {
    const base = {
        coldestMonthT: 12,
        floodplainShare: 0.15,
        riverWetMask: 0,
        arableSlopeShare: 0.8,
        primevalForest: 0.2,
        pasturePotential: 0.6,
        winterForage: 0.3,
        openTerrainShare: 0.45,
        waterSpacingKm: 80,
        gwWellAccess: 0,
        saltConcentration: 0,
        dominantRock: 2,
        secondaryRock: 1,
        growingSeasonMask: 4095,
        wetSeasonMask: 4095,
        gddBase5: 5000,
        iceMonthMask: 0,
        marineFishPotential: 0,
        portCount: 0,
        charcoalPotential: 1
    };
    const regionSummary = { regionCount: 3, irrigationRel: [0, 1, 0, 0] };
    for (const [k, v] of Object.entries(base)) regionSummary[k] = [0, v, v, v];
    const geo = { regionSummary, identity: { seed: 27, endYear: 100 } };
    const fuel = {
        ...ResourceRules.defaults().find((r) => r.id === 'freshwater'),
        id: 'fuel_test',
        label: '测试燃料',
        eraRates: {},
        annualYield: 11,
        needs: { fuel: 100 }
    };
    const cfg = { speciesLibraries: HumanRules.SPECIES, resourceLibraries: ResourceRules.validateAll([fuel]) };
    const population = [0, 1000, 1000, 1000];
    return { geo, cfg, population };
}

test('本国与跨境 • 国内按已开放有向段先运燃料，不把同一批余货再出口，不混入外贸榜', () => {
    const { geo, cfg, population } = districts();
    const river = waterways().routes();
    const owner = [-1, 0, 0, 1];
    function local(year, p = owner) {
        return HumanEconomy.allocate({
            R: { nR: 3, edges: [{ a: 1, b: 3, km: 18, rough: 0 }], weight: [0, 1, 1, 1] },
            human: { total: () => 1000, view: () => [{ species: 0, population: 1000 }] },
            species: [{ foodNeed: 1 }],
            popTotal: 3000,
            stage: [0, 0, 0, 0],
            potentialAt: () => 1000,
            effectsAt: () => HumanRules.effects(null),
            trade: { owner: p, roadYear: [1], roadSpeed: 80, embargo: () => false, capture: true },
            routesAtSea: river,
            year
        });
    }
    assert.deepEqual(local(59).domesticLinks, []);
    assert.deepEqual(local(100, [-1, -1, -1, 1]).domesticLinks, []);
    const food = local(100);
    assert.equal(food.links.length, 2);
    assert.equal(food.domesticLinks.length, 2);
    const supply = ResourceBalance.supply(4);
    const frame = (year, f, p = owner) =>
        TradeAtlas.record(geo, cfg, year, p, population, f, {}, undefined, population, undefined, undefined, supply);
    const closed = frame(100, local(59));
    assert.equal(supply.fuelGap[2], 1);
    assert.ok(closed.goods.some((x) => x.to === 3));
    const open = frame(100, food);
    assert.ok(supply.fuelGap[2] < 1);
    assert.equal(open.goods[0].mode, 'river');
    assert.equal(open.goods[0].to, 2);
    assert.ok(open.goods[0].sent > open.goods[0].received);
    assert.equal(open.goods.length, 1);
    assert.deepEqual(TradeAtlas.settle(open, cfg.resourceLibraries), []);
    const delivery = frame(90, food);
    assert.deepEqual(TradeAtlas.archive(delivery, true).goods, []);
    assert.deepEqual(delivery.goods, open.goods);
    const foreign = [-1, 0, 1, 1];
    const cross = frame(
        100,
        { ...food, domesticLinks: [], links: local(100, foreign).links.filter((x) => x.mode === 'river') },
        foreign
    );
    assert.equal(cross.goods[0].mode, 'river');
    assert.equal(cross.goods[0].sent, open.goods[0].sent);
    assert.equal(TradeAtlas.settle(cross, cfg.resourceLibraries)[0].mode, 'river');
    const snapshots = [{ offsets: [0, 0, 1, 2, 3], population: population.slice(1) }];
    function read(f, trade) {
        const economy = { ...food, goodsTrade: f.goods, trade: { frames: [f] }, foodAfterFort: population };
        const world = { Geo: geo, cfg, Hc: { Pol: { human: { economy, snapshots } } } };
        return ResourceBalance.detail(world, 2, 'needs', 'fuel', trade);
    }
    assert.equal(read(open, 'before').met, read(open, 'after').met);
    assert.ok(read(open, 'before').met > 0);
    assert.equal(read(cross, 'before').met, 0);
    assert.ok(read(cross, 'after').met > 0);
});

test('矿运 • 河港提供有方向的跨境运力，淤塞时本地仍有矿但不出口', () => {
    const { geo, population } = districts();
    const { routes, climate } = waterways();
    const copper = ResourceRules.defaults().find((i) => i.id === 'copper');
    const source = copper.sources.find((s) => s.mineral === 'copper');
    geo.deposits = {
        count: 1,
        regionId: [1],
        resource: [Geology.resources.indexOf('copper')],
        origin: [0],
        depthClass: [0],
        grade: [255],
        reserveClass: [5],
        extractionRisk: [0],
        waterNeed: [0],
        fuelNeed: [0],
        materialKind: [0]
    };
    const market = HumanEconomy.strategicResources(geo, { nR: 3, off: [0, 0, 0, 0, 0], nbr: [], eid: [], edges: [] }, [
        { ...copper, yieldRate: 100, eraRates: {}, sources: [{ ...source, chance: 100, share: 100 }] }
    ]);
    const river = routes();
    const run = () =>
        market.update(
            100,
            [{ cap: 1 }, { cap: 2 }],
            [-1, 0, 1, -1],
            [0, 5, 5, 5],
            (r) => population[r],
            [0, 0, 0, 0],
            [0, 0, 0, 0],
            river,
            () => false,
            true,
            [],
            70,
            undefined,
            0
        );
    const [sale] = run().flows;
    assert.equal(sale.mode, 'river');
    assert.ok(sale.sent > sale.received);
    climate.silt[1] = 0.2;
    const blocked = run();
    assert.ok(blocked.production[1].copper > 0);
    assert.deepEqual(blocked.flows, []);
});
