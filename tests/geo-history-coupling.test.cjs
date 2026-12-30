'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/geo-run.cjs');
loadEngine();
// 停在区块汇总阶段，保留同一个真实城址与交通图，逐项替换土壤、矿产和水源并重复推演。
const cfg = {
    // 这组固定城址和潜流复出口来自第 8 版气候，跨版本变更降水会换掉试验地点。
    ...Config.toCfg({ ...Config.defaults(), seed: 602423356, res: 128, gv: 2, cv: 8 }),
    radius: 1600,
    countries: 4,
    endYear: 5000,
    era: 2,
    towns: 75
};
const progress = () => {};
const P = Planet.build(cfg, progress),
    K = Climate.simulate(P, cfg, progress),
    Cl = Climate.derive(P, K, cfg, progress),
    Hy = Hydro.simulate(P, Cl, cfg, progress);
const w = { cfg, P, K, Cl, Hy };
const geo = (w.Geo = GeoSubstrate.buildWorldGeo(w, cfg));
const Cv = (w.Cv = Society.run(P, Cl, Hy, cfg, progress, { K, Geo: geo }));
const h = Cv.hist;
const R = HistoryRegions.build(h, { min: 32 });
const { summary, transport } = GeoSubstrate.summarizeForRegions(w, R);
Object.assign(geo, { regionSummary: summary, transport });
h.civSpecies = Int16Array.from(Cv.cultures, (c) => HumanRules.cultureSpecies(h.speciesLibraries, c));
const origin = HistoryPeoples.origins(h, R, geo);
function dawn(seed = 1, magicIntensity = 0, geo = w.Geo, items) {
    return HistoryDawn.run({ ...h, seedDawn: seed }, R, {
        origin,
        geo,
        mineShare: items && ResourceRules.surfaceMineShare(geo, items),
        magicIntensity,
        riverNames: (Cv.riverNames || []).filter((r) => !r.minor),
        countries: Cv.countries,
        religions: Cv.religions,
        cultureNames: Cv.cultures.map((c) => c.name)
    });
}
function cleared() {
    const s = structuredClone(summary);
    for (const col of Object.values(s.resPotential)) col.fill(0);
    for (const col of Object.values(s.shallowResShare)) col.fill(1);
    s.bestPortId.fill(-1);
    s.charcoalPotential.fill(0);
    s.primevalForest.fill(0);
    return { ...geo, regionSummary: s, deposits: { count: 0 } };
}
function rich(r, idea) {
    const g = cleared(),
        s = g.regionSummary;
    const resources = {
        iron: ['iron'],
        gunpowder: ['sulfur', 'nitrate'],
        navigation: [],
        manufactory: ['coal', 'iron']
    };
    g.deposits = deposits(resources[idea], r);
    for (const key of resources[idea]) s.resPotential[key][r] = 4;
    if (idea === 'iron') s.charcoalPotential[r] = 1;
    if (idea === 'navigation') {
        s.bestPortId[r] = 0;
        s.iceMonthMask[r] = 0;
        s.marineFishPotential[r] = 1;
        g.ports = { score: [255] };
    }
    if (idea === 'manufactory')
        g.transport = { arcCount: 1, mode: [2], fromRegion: [r], openMonthMask: [4095], minChannelDepthM: [2] };
    return g;
}

test('母质成土适用于无火山点的手绘地表，冻土、裸岩、湿地、冲积和盐渍保留优先级', () => {
    const W = 16,
        H = 8,
        n = W * H,
        i = 3 * W;
    const fill = (x = 0) => new Float32Array(n).fill(x);
    const terrain = { W, H, elev: fill(100) };
    const climate = {
        koppen: fill(9),
        biome: fill(3),
        snow: fill(),
        frost: fill(),
        Tann: fill(14),
        Pann: fill(900),
        dryStress: fill(),
        wetStress: fill(),
        thermalStress: fill()
    };
    const hydro = {
        q: fill(),
        qth: 1,
        lake: fill(),
        wetland: fill(),
        down: fill(),
        rivers: { cells: [i + 7], offs: [0, 1] }
    };
    const surface = { rockDisplay: fill(4), regolithAndConfidence: fill() };
    const fields = { geoV: 2, rev: 0, surface, rivers: { count: 1, regime: [3] } };
    const world = { P: terrain, Cl: climate, Hy: hydro, Geo: fields, cfg: { geoV: 2, geoEditRev: 0 } };
    surface.rockDisplay[i + 1] = 1;
    surface.regolithAndConfidence[i + 1] = 4;
    climate.snow[i + 2] = 2;
    climate.frost[i + 3] = 2;
    terrain.elev[i + 4] = 4100;
    climate.biome[i + 4] = 12;
    hydro.wetland[i + 5] = 1;
    climate.Tann[i + 5] = 6;
    hydro.q[i + 6] = 2;
    for (const a of [i + 7, i + 8]) {
        climate.Pann[a] = 410;
        climate.koppen[a] = 5;
    }
    hydro.down[i + 7] = -1;
    surface.rockDisplay[i + 9] = 6;
    climate.Pann[i + 10] = 120;
    climate.Tann[i + 11] = -8;
    const S = Soil.of(world),
        name = (k) => Soil.TYPES[S.type[i + k]][0];
    assert.deepEqual(
        Array.from({ length: 10 }, (_, k) => name(k)),
        ['andosol', 'andosol', 'ice', 'cryosol', 'leptosol', 'histosol', 'fluvisol', 'solonchak', 'andosol', 'rendzina']
    );
    assert.ok(S.ph[i + 9] > 70 && S.depth[i + 9] < 50);
    assert.notEqual(name(10), 'andosol');
    assert.notEqual(name(11), 'andosol');
    assert.equal(Soil.of(world), S);
    surface.rockDisplay[i] = 6;
    world.cfg.geoEditRev++;
    assert.equal(Soil.TYPES[Soil.of(world).type[i]][0], 'rendzina');
    const old = Soil.of({ ...world, cfg: { geoV: 1 } });
    assert.equal(old.used.length, 15);
    assert.deepEqual(old.type, Soil.of({ ...world, cfg: { geoV: 1 }, Hy: { ...hydro }, Geo: undefined }).type);
});

test('地区种植系数按陆地面积汇总同一张土壤图，海湖不稀释岸上肥力', () => {
    const soil = Soil.of(w);
    const weight = new Float64Array(R.nR + 1);
    const total = new Float64Array(R.nR + 1);
    for (let i = 0; i < P.elev.length; i++) {
        if (soil.type[i] === Soil.NONE || geo.surface.marineClass[i]) continue;
        const y = Math.floor(i / P.W);
        const r = R.regionOf[Math.floor(y / 2) * h.W + Math.floor((i % P.W) / 2)];
        const area = Math.sin(Math.PI * (y + 0.5) / P.H);
        weight[r] += area;
        total[r] += (area * soil.fert[i]) / 255;
    }
    const factors = summary.cropSoilFactor;
    assert.ok(factors instanceof Float32Array && factors.length === R.nR + 1);
    for (let r = 1; r <= R.nR; r++) {
        if (!weight[r]) continue;
        assert.ok(Math.abs(factors[r] - Soil.cropResponse(total[r] / weight[r])) < 1e-5);
    }
    assert.ok(Math.max(...factors) > Math.min(...factors.slice(1)));
});

function coast() {
    const W = 12,
        H = 6,
        marineClass = new Uint8Array(W * H),
        iceMonthMask = new Uint16Array(W * H);
    marineClass[27] = 0xf2;
    return {
        geoV: 2,
        identity: { W, H, cW: W, cH: H, radius: 60 },
        surface: { marineClass },
        coarse: { iceMonthMask },
        ports: {
            count: 1,
            cell: [26, 28],
            waterCell: [27, 27],
            channelDepthM: [6, 6],
            iceMonthMask: [0, 0],
            score: [255, 40]
        }
    };
}
test('有限渔场由连通港址按捕捞能力守恒分配，封冻期及浅港缩减可捕范围', () => {
    const g = coast(),
        domain = new Uint8Array(18).fill(1);
    const take = (era = 2) => Ocean.fishery(g, domain, era);
    const sum = () => take().reduce((a, b) => a + b);
    const one = sum();
    assert.ok(one > 0);
    g.ports.count = 2;
    assert.ok(take()[7] > take()[8] && take()[8] > 0);
    assert.ok(Math.abs(sum() / one - 1) < 1e-12);
    g.coarse.iceMonthMask[27] = 0x3f;
    assert.ok(Math.abs(sum() / one - 0.5) < 1e-12);
    g.coarse.iceMonthMask[27] = 4095;
    assert.equal(sum(), 0);
    g.coarse.iceMonthMask.fill(0);
    g.ports.count = 1;
    g.surface.marineClass[27] = 1;
    g.surface.marineClass[30] = 0xf2;
    assert.equal(sum(), 0);
    g.surface.marineClass[28] = g.surface.marineClass[29] = 1;
    assert.ok(sum() > 0);
    assert.equal(take(0)[7], 0);
    g.ports.channelDepthM[0] = 1;
    assert.equal(sum(), 0);
    g.ports.channelDepthM[0] = 6;
    g.ports.iceMonthMask[0] = 4095;
    assert.equal(sum(), 0);
});
function deposits(keys, region = 0) {
    const field = (v) => new Uint8Array(keys.length).fill(v);
    return {
        count: keys.length,
        regionId: new Int32Array(keys.length).fill(region),
        resource: keys.map((k) => Geology.resources.indexOf(k)),
        materialKind: keys.map((k) => (k === 'mana' ? 4 : 0)),
        reserveClass: field(5),
        grade: field(255),
        origin: field(0),
        depthClass: field(0),
        waterNeed: field(0),
        fuelNeed: field(0),
        extractionRisk: field(0)
    };
}
test('政区选址优先优质港池，富铁矿和大型盐池提高工矿城镇吸引力', () => {
    const g = coast();
    g.ports.count = 2;
    g.springs = { count: 0 };
    g.deposits = {
        ...deposits(['iron', 'salt', 'iron']),
        headCell: [0, 2, 4],
        reserveClass: [3, 4, 3],
        depthClass: [1, 1, 1],
        grade: [220, 145, 40]
    };
    const domain = new Uint8Array(18).fill(1);
    const sites = (stage = 8, water = 1, items) =>
        CitySite.geographicSites(
            g,
            (f) => Math.floor(f / 24) * 6 + Math.floor((f % 12) / 2),
            domain,
            new Int32Array(18 * 8).fill(-1),
            stage,
            { localWater: () => water },
            items
        );
    const { portScores, mine } = sites();
    const iron = ResourceRules.defaults().find((item) => item.id === 'iron');
    assert.equal(sites(8, 1, []).mine.size, 0);
    assert.equal(sites(8, 1, [{ ...iron, rarity: 100 }]).mine.size, 0);
    assert.equal(sites(8, 1, [{ ...iron, sources: iron.sources.map((s) => ({ ...s, depth: 0 })) }]).mine.size, 0);
    assert.ok(sites(8, 1, [iron]).mine.get(0) > 0);
    assert.equal(sites(8, 1, [iron]).mine.has(1), false);
    assert.ok(mine.get(0) > 0 && mine.get(1) > 0 && !mine.has(2));
    g.deposits.waterNeed[0] = 255;
    assert.ok(!sites(4, 0).mine.has(0) && sites(4, 1).mine.has(0));
    g.deposits.resource[0] = Geology.resources.indexOf('coal');
    assert.ok(!sites(4).mine.has(0) && sites(5).mine.has(0));
    g.deposits.depthClass[0] = 2;
    assert.ok(!sites(7).mine.has(0) && sites(8).mine.has(0));
    g.deposits.depthClass[0] = 1;
    g.deposits.resource[0] = Geology.resources.indexOf('oil');
    assert.ok(!sites(7).mine.has(0) && sites(8).mine.has(0));
    const physical = { hab: domain, pot: domain, oceanCoast: domain, order: domain };
    const plain = Society.provinceSeatScores(physical),
        actual = Society.provinceSeatScores({ ...physical, portScores });
    assert.equal(plain[7], plain[8]);
    assert.ok(actual[7] > plain[7] && plain[8] > actual[8]);
    g.surface.marineClass[27] = 0xf3;
    assert.ok(sites().portScores[7] < portScores[7]);
});
test('荒漠浅井、狭湖出流与内海港分别改变实际城址，盐水或过深井不凭空生城', () => {
    // 同一个内陆台地，除这三个 2×2 格的雨水、井和一格宽的水面外不改人口与地形。
    const cell = 689;
    const f = 2 * (Math.floor(cell / h.W) * P.W + (cell % h.W));
    const well = f + 1,
        lake = f - 1;
    const terrain = { ...P, elev: P.elev.slice() };
    const climate = { ...Cl, Pann: Cl.Pann.slice(), cropRain: Cl.cropRain.slice() };
    const hydro = {
        ...Hy,
        q: Hy.q.slice(),
        down: Hy.down.slice(),
        lake: Hy.lake.slice(),
        lakeSoft: Hy.lakeSoft.slice()
    };
    const g = {
        ...geo,
        regionSummary: undefined,
        transport: undefined,
        coarse: structuredClone(geo.coarse),
        surface: structuredClone(geo.surface)
    };
    for (const start of [f, f - 2, f - 2 - 2 * P.W]) {
        for (const i of [start, start + 1, start + P.W, start + P.W + 1]) {
            assert.ok(P.elev[i] > 0 && !Hy.lake[i]);
            g.coarse.gwRecharge[i] = 0;
            climate.Pann[i] = 40;
            climate.cropRain[i] = 0;
            hydro.q[i] = 0;
        }
    }
    g.coarse.gwDepthClass[well] = 1;
    g.coarse.gwRecharge[well] = 255;
    g.coarse.gwSalinity[well] = 180;
    g.surface.coastAndAquifer[well] = 3;
    const run = () => Society.run(terrain, climate, hydro, cfg, progress, { K, Geo: g });
    const town = (v) => v.hist.settlements.find((s) => s.cell === cell);
    const brackish = run();
    assert.equal(town(brackish), undefined);
    g.coarse.gwSalinity[well] = 0;
    const oasis = run();
    assert.equal(town(oasis).type, 'oasis');
    assert.ok(town(oasis).pop > 0 && oasis.hist.pot[cell] > brackish.hist.pot[cell]);
    assert.ok(!oasis.hist.oasisSites.some((s) => s.cell === cell));
    const city = oasis.cities[oasis.hist.settlements.indexOf(town(oasis))];
    assert.equal(Math.floor(city.x) + P.W * Math.floor(city.y), well);
    g.coarse.gwDepthClass[well] = 3;
    assert.equal(town(run()), undefined);

    hydro.lake[lake] = hydro.lakeSoft[lake] = 1;
    hydro.down[lake] = -1;
    const closed = run();
    const lakePort = (v) =>
        v.hist.settlements.find((s) => [cell, cell - 1, cell - 1 - h.W].includes(s.cell) && s.type === 'lake-port');
    assert.equal(lakePort(closed), undefined);
    hydro.down[lake] = lake - 1;
    hydro.down[lake - 1] = lake - 2;
    const open = run();
    assert.ok(open.hist.pot[cell] > closed.hist.pot[cell] && lakePort(open).pop > 0);
    const port = open.cities[open.hist.settlements.indexOf(lakePort(open))];
    const land = Math.floor(port.x) + P.W * Math.floor(port.y);
    assert.ok(P.elev[land] > 0 && !hydro.lake[land] && [1, P.W].includes(Math.abs(land - lake)));

    hydro.lake[lake] = hydro.lakeSoft[lake] = 0;
    terrain.elev[lake] = -20;
    g.surface.marineClass[lake] = 1;
    const sea = run();
    assert.equal(sea.hist.oceanCoast[cell], 1);
    assert.equal(town(sea), undefined);
    g.coarse.gwDepthClass[well] = 1;
    assert.equal(town(run()).type, 'port');
});

test('山前潜流在零地表流时仍贯通承载与绿洲城，同源地表径流不重复计水', () => {
    const site = h.oasisSites.find((o) => o.spring === 2 && o.q > 2 * Hy.qth);
    assert.ok(site);
    const { cell, water } = site;
    assert.ok(Hy.q[water] > 0 && Hy.q[water] < Hy.qth * 0.35);
    const dry = { ...Hy, q: Hy.q.slice() };
    dry.q[water] = 0;
    const withSpring = Society.run(P, Cl, dry, cfg, progress, { K, Geo: geo }).hist;
    const without = Society.run(P, Cl, dry, cfg, progress, { K, Geo: { ...geo, springs: { count: 0 } } }).hist;
    const oasis = withSpring.oasisSites.filter((o) => o.cell === cell);
    assert.equal(oasis.length, 1);
    assert.equal(oasis[0].q, site.q);
    assert.ok(
        withSpring.hab[cell] > without.hab[cell] &&
            withSpring.pot[cell] > without.pot[cell] &&
            withSpring.weight[cell] > without.weight[cell]
    );
    assert.ok(withSpring.settlements.some((s) => s.cell === cell && s.type === 'oasis' && s.pop > 0));
    assert.ok(!without.oasisSites.some((o) => o.cell === cell));
    assert.equal(dry.q[water], 0);
});
test('驼道穿过潜流复出口或地表绿洲时，双向最长无水里程都缩短', () => {
    const { cell, water } = h.oasisSites.find((o) => o.spring === 2);
    const cells = [-2, -1, 0, 1, 2].map((dx) => cell + dx);
    const regions = {
        nR: 2,
        edges: [{ a: 1, b: 2, sea: 0, km: 628 }],
        center: Int32Array.of(0, cells[0], cells[4]),
        regionOf: new Int32Array(h.N)
    };
    for (const i of cells) regions.regionOf[i] = i === cells[4] ? 2 : 1;
    const g = {
        ...geo,
        deposits: { ...geo.deposits, regionId: geo.deposits.regionId.slice() },
        coarse: {
            ...geo.coarse,
            gwRecharge: new Uint8Array(geo.coarse.gwRecharge.length),
            hazard: { ...geo.coarse.hazard, drought: new Uint8Array(geo.coarse.gwRecharge.length).fill(255) }
        }
    };
    const dry = { ...Hy, q: new Float32Array(Hy.q.length) };
    function distances(spring, city) {
        const hist = { ...h, roads: [{ cells }], seaLanes: [], oasisSites: city ? [{ cell }] : [] };
        const Geo = {
            ...g,
            springs: spring ? { count: 1, cell: [water], kind: [2], flow: [255] } : { count: 0 }
        };
        const links = GeoSubstrate.summarizeForRegions({ ...w, Geo, Hy: dry, Cv: { hist } }, regions).transport;
        assert.deepEqual([...links.mode.slice(0, 2)], [1, 1]);
        return links.maxWaterGapKm.slice(0, 2);
    }
    const desert = distances(false, false),
        spring = distances(true, false),
        town = distances(false, true);
    assert.ok(desert[0] > 0 && desert[1] > 0);
    for (const i of [0, 1]) {
        assert.ok(Math.abs(spring[i] / desert[i] - 0.5) < 1e-6);
        assert.equal(town[i], spring[i]);
    }
});

test('造山富矿与喀斯特吸引山地和地下族群，珊瑚、藻林和热液带吸引两栖居民', () => {
    const human = HumanRules.SPECIES.find((s) => s.id === 'human');
    const speciesLibraries = [
        HumanRules.SPECIES.find((s) => s.id === 'dwarf'),
        HumanRules.SPECIES.find((s) => s.id === 'goblin'),
        { ...human, id: 'siren', spaces: ['surface', 'seabed'] },
        human
    ];
    const land = {
        geoV: 2,
        N: 4,
        popTotal: 10000,
        founders: [0, 0, 0, 0],
        weight: [0.25, 0.25, 0.25, 0.25],
        civSpecies: [0],
        oceanCoast: [0, 0, 1, 0],
        speciesLibraries
    };
    const regions = {
        nR: 4,
        civ: [0, 0, 0, 0, 0],
        regionOf: [1, 2, 3, 4],
        T: [0, 18, 18, 18, 18],
        weight: [0, ...land.weight]
    };
    const g = cleared();
    g.identity = { W: 8, H: 2 };
    g.surface = { marineClass: new Uint8Array(16) };
    g.ports = { count: 0 };
    const s = g.regionSummary;
    s.dominantRock.set([0, 3, 6, 1, 1]);
    s.secondaryRock.fill(0);
    s.resPotential.iron[1] = 4;
    for (const kind of [3, 4, 6]) {
        g.surface.marineClass[4] = 0x80 | kind;
        const { habitat } = HistoryPeoples.origins(land, regions, g);
        for (const f of habitat.slice(0, 2)) assert.ok(f[1] > f[4] && f[2] > f[4]);
        assert.ok(habitat[2][3] > habitat[2][4]);
        assert.equal(habitat[3][1], habitat[3][3]);
    }
    const old = HistoryPeoples.origins({ ...land, geoV: 1 }, regions, g);
    for (const f of old.habitat) assert.equal(f[1], f[3]);
});
test('大河摇篮偏好规律泛滥、深厚冲积黄土及山前潜流交汇区', () => {
    const r = dawn().cradles[0].region;
    const g = cleared(),
        s = g.regionSummary;
    const cell = R.regionOf.indexOf(r),
        f = 2 * (Math.floor(cell / h.W) * P.W + (cell % h.W));
    g.surface = { regolithAndConfidence: new Uint8Array(P.W * P.H) };
    g.springs = { count: 0 };
    s.riverRegime[r] = 3;
    s.floodplainShare[r] = 0;
    const harsh = dawn(1, 0, g).score[r];
    s.riverRegime[r] = 2;
    const regular = dawn(1, 0, g).score[r];
    s.floodplainShare[r] = 0.5;
    g.surface.regolithAndConfidence[f] = 2;
    const loess = dawn(1, 0, g).score[r];
    g.springs = { count: 1, cell: [f], kind: [2] };
    const fan = dawn(1, 0, g).score[r];
    assert.ok(harsh > 0 && harsh < regular && regular < loess && loess < fan);
});
test('24 组成对思潮种子下铁矿、硫硝、良港和煤铁水运区分别提高对应首发率', () => {
    const D = dawn();
    // 地形更新后文明摇篮可能在内陆，航海术必须单独选有城的沿海区块。
    const port = h.settlements.find((s) => R.coast[R.regionOf[s.cell]]);
    assert.ok(port);
    const keys = ['iron', 'gunpowder', 'navigation', 'manufactory'];
    const runs = (g) => Array.from({ length: 24 }, (_, i) => dawn(i + 1, 0, g).ideaOrigins);
    const control = runs(cleared());
    for (const key of keys) {
        const r = key === 'navigation' ? R.regionOf[port.cell] : D.cradles[0].region;
        const k = D.IDEAS.findIndex((o) => o.id === key);
        const count = (series) => series.filter((o) => o[k][0] === r).length;
        const scarce = count(control),
            abundant = count(runs(rich(r, key)));
        assert.ok(abundant >= 15 && abundant - scarce >= 10, key + ' ' + scarce + ' → ' + abundant);
    }
    for (const origins of control) assert.ok(origins[D.STEAM].length > 0);
});
test('原本就能发源的市集只因浅层、可供水的铜或贵金属矿更早铸币', () => {
    const plain = dawn(1, 0, cleared());
    const k = plain.IDEAS.findIndex((o) => o.id === 'coin');
    const r = plain.ideaOrigins[k][0];
    assert.ok(r);
    function first(key, water, depth, items) {
        const g = cleared();
        g.deposits = deposits([key], r);
        g.deposits.waterNeed[0] = 255;
        g.deposits.depthClass[0] = depth;
        g.regionSummary.gwWellAccess[r] = g.regionSummary.irrigationRel[r] = water;
        const sim = dawn(1, 0, g, items);
        return sim.ideaA[k * sim.NN + r];
    }
    const date = plain.ideaA[k * plain.NN + r];
    const copper = ResourceRules.defaults().find((item) => item.id === 'copper');
    assert.equal(first('copper', 1, 0, []), date);
    assert.equal(first('copper', 1, 0, [{ ...copper, eraRates: { 5: 0 } }]), date);
    assert.ok(first('copper', 1, 0, [{ ...copper, id: 'custom-copper' }]) < date);
    assert.equal(first('copper', 1, 2), date);
    assert.equal(first('copper', 0, 0), date);
    assert.ok(first('copper', 1, 0) < date);
    assert.ok(first('precious', 1, 0) < date);
});

test('无煤无魔时林材水力工场推迟发源，特大魔晶母脉仅在高魔学院城替代煤田', () => {
    const r = dawn().cradles.find((c) => R.river[c.region]).region;
    const g = cleared();
    const barren = dawn(1, 0, g);
    assert.ok(barren.ideaOrigins[barren.STEAM].length > 0 && barren.ideaBorn[barren.STEAM] < barren.E);
    g.regionSummary.charcoalPotential[r] = 1;
    g.regionSummary.irrigationRel[r] = 1;
    const delayed = dawn(1, 0, g);
    assert.equal(delayed.ideaOrigins[delayed.STEAM][0], r);
    assert.ok(delayed.ideaBorn[delayed.STEAM] >= delayed.E - 48);
    g.identity = { ...g.identity, magicEnabled: true };
    g.deposits = { ...deposits(['mana'], r), grade: [245] };
    const low = dawn(1, 1, g),
        high = dawn(1, 1.3, g);
    assert.equal(low.ideaBorn[low.STEAM], delayed.ideaBorn[delayed.STEAM]);
    assert.equal(high.ideaOrigins[high.STEAM][0], r);
    const academy = high.IDEAS.findIndex((o) => o.id === 'academy');
    assert.ok(high.ideaA[academy * high.NN + r] < high.ideaBorn[high.STEAM]);
    assert.ok(high.ideaBorn[high.STEAM] < delayed.ideaBorn[delayed.STEAM]);
});
test('城市资源按阶段开发，浅煤可供古典城镇使用，深煤和石油的工业增益不倒灌早期', () => {
    const D = dawn();
    const city = h.settlements.find((s) => D.Y[8 * D.NN + R.regionOf[s.cell]] <= D.E);
    assert.ok(city);
    const r = R.regionOf[city.cell];
    function sample(keys, magicEnabled = false, mining = {}) {
        const g = cleared();
        g.identity = { ...g.identity, magicEnabled };
        g.deposits = deposits(keys, r);
        if (mining.water != null) {
            g.deposits.waterNeed.fill(255);
            g.regionSummary.gwWellAccess[r] = 0;
            g.regionSummary.irrigationRel[r] = mining.water;
        }
        if (mining.depth) g.deposits.depthClass.fill(mining.depth);
        if (mining.material) g.deposits.materialKind.fill(mining.material);
        for (const key of keys) g.regionSummary.resPotential[key][r] = 4;
        const mineShare = mining.items && ResourceRules.surfaceMineShare(g, mining.items, mining.reserved);
        const C = HistoryCities.run(h, R, D, { geo: g, mineShare, yearDays: 365, cities: Cv.cities, labels: Cv.labels });
        const idx = C.cities.findIndex((c) => c.r === r);
        return [3, 5, 8].map((stage) => {
            const year = Math.min(D.E, D.Y[stage * D.NN + r] + 50);
            return C.popF[idx * C.popNF + Math.floor(year / C.popStepF)];
        });
    }
    const reference = sample([]),
        bronze = sample(['copper', 'tin']),
        iron = sample(['iron', 'salt']),
        shallow = sample(['coal']),
        steam = sample(['coal', 'oil'], false, { depth: 2 });
    assert.ok(Math.abs(shallow[0] - reference[0]) <= 1 && shallow[1] > reference[1]);
    assert.ok(Math.abs(sample(['oil'])[1] - reference[1]) <= 1);
    assert.ok(bronze[0] > reference[0] && iron[1] > reference[1] && steam[2] > reference[2]);
    assert.deepEqual(bronze.slice(1), reference.slice(1));
    assert.ok(Math.abs(iron[0] - reference[0]) <= 1);
    for (const i of [0, 1]) assert.ok(Math.abs(steam[i] - reference[i]) <= 1);
    assert.deepEqual(sample(['mana'], false), reference);
    assert.deepEqual(sample(['mana'], true), steam);
    assert.deepEqual(sample(['mana'], true, { material: 5 }), reference);
    assert.deepEqual(sample(['iron'], false, { water: 0 }), reference);
    assert.ok(sample(['iron'], false, { water: 1 })[1] > reference[1]);
    const ore = ResourceRules.defaults().find((item) => item.id === 'iron');
    const items = [{ ...ore, id: 'custom-iron' }];
    assert.deepEqual(sample(['iron'], false, { items: [] }), reference);
    assert.deepEqual(sample(['iron'], false, { items, reserved: [1] }), reference);
    assert.deepEqual(sample(['iron'], false, { items: [{ ...ore, yieldRate: 0 }] }), reference);
    const stopped = sample(['iron'], false, { items: [{ ...ore, eraRates: { 5: 0, 8: 100 } }] });
    assert.ok(Math.abs(stopped[1] - reference[1]) <= 1 && stopped[2] > reference[2]);
    assert.ok(sample(['iron'], false, { items })[1] > reference[1]);
    const deep = sample(['iron'], false, { depth: 2 });
    assert.ok(Math.abs(deep[1] - reference[1]) <= 1 && deep[2] > reference[2]);
});
test('资源城镇在当代对账时仍受本区可转入人口上限约束', () => {
    const settlements = [
        { cell: 0, pop: 200 },
        { cell: 1, pop: 200 }
    ];
    const regions = { regionOf: [1, 1], nR: 1, weight: [0, 1], nature: { oasisTowns: [] } };
    const residents = (geoV, final) =>
        HistoryAdministration.cityPopulations({ geoV, popTotal: 1000, settlements }, regions, [0, 1000], [], 5000, [
            { idx: 0, final },
            { idx: 1, final: 200 }
        ]);
    assert.deepEqual([...residents(1, 240)], [200, 200]);
    assert.deepEqual([...residents(2, 240)], [240, 200]);
    const large = residents(2, 900);
    assert.equal(large[0] + large[1], 850);
});
test('gv=1 社会推演即使收到新版地理对象也复现原始人口、城址、政区与航路', () => {
    const old = { ...cfg, geoV: 1 };
    const control = Society.run(P, Cl, Hy, old, progress, {}).hist;
    const supplied = Society.run(P, Cl, Hy, old, progress, { K, Geo: geo }).hist;
    for (const k of [
        'hab',
        'pot',
        'weight',
        'founders',
        'settlements',
        'seaLanes',
        'oasisSites',
        'country',
        'province'
    ])
        assert.deepEqual(supplied[k], control[k], k);
});
