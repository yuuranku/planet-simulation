'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const crypto = require('node:crypto');
const { loadEngine, generate } = require('./helpers/geo-run.cjs');

loadEngine();
vm.runInThisContext(fs.readFileSync(path.resolve(__dirname, '../site/engine/core/deep-atlas.js'), 'utf8'));

function fields(W = 128) {
    const H = W / 2,
        cW = W / 2,
        cH = H / 2,
        n = W * H,
        cN = cW * cH;
    const floats = () => new Float32Array(n);
    const P = {
        W,
        H,
        cW,
        cH,
        elev: floats(),
        plate: new Int16Array(cN),
        crust: new Float32Array(cN),
        tectonic: new Uint16Array(cN)
    };
    const K = { cW, cH, curU: new Float32Array(cN), curV: new Float32Array(cN) };
    const Cl = { Tann: floats().fill(26), Pann: floats().fill(1350) };
    const Hy = {
        lake: new Uint8Array(n),
        down: new Int32Array(n),
        filled: floats(),
        q: floats().fill(12),
        plume: floats(),
        qth: 80
    };
    const surface = {
        rockDisplay: new Uint8Array(n),
        coastAndAquifer: new Uint8Array(n),
        marineClass: new Uint8Array(n)
    };
    const res = Object.fromEntries(Geology.resources.map((key) => [key, new Uint8Array(cN)]));
    const springs = { count: 1, cell: Int32Array.of(20 * W + 4), kind: Uint8Array.of(4), flow: Uint8Array.of(245) };
    const deposits = {
        count: 1,
        headCell: Int32Array.of(20 * W + 56),
        resource: Uint8Array.of(8),
        grade: Uint8Array.of(252)
    };
    const coarse = { res, gwRecharge: new Uint8Array(cN).fill(190), upwSeason: new Uint8Array(cN * 4).fill(24) };
    for (let i = 0; i < n; i++) {
        const x = (128 * (i % W)) / W,
            y = Math.floor(i / W);
        const c = Math.floor(y / 2) * cW + Math.floor((i % W) / 2);
        P.elev[i] = x < 64 ? 750 - 4 * y : x < 104 ? -25 : -2100;
        if (x < 24) {
            surface.rockDisplay[i] = 6;
            surface.coastAndAquifer[i] = 4;
        } else if (x < 40) surface.rockDisplay[i] = 2;
        else if (x < 52) surface.rockDisplay[i] = 4;
        else if (x < 64) {
            surface.rockDisplay[i] = 3;
            res.precious[c] = 228;
        } else if (x < 84) surface.marineClass[i] = 3 | 112;
        else if (x < 96) {
            surface.marineClass[i] = 4 | 224;
            Cl.Tann[i] = 12;
        } else if (x < 104) {
            surface.marineClass[i] = 2 | 80;
            Hy.plume[i] = 0.8;
        } else if (x < 112) surface.marineClass[i] = 6 | 144;
        else if (x < 120) {
            surface.marineClass[i] = 1 | 48;
            P.tectonic[c] = 2 << 4;
        } // 末段为低于海平面的内陆湖，只有权威海域掩码记录。
    }
    Hy.down[32 * W + 12] = -1;
    const cfg = {
        ...Config.toCfg(Config.defaults()),
        seed: 419,
        radius: 6371,
        endYear: 2600,
        geoV: 2,
        magic: { seed: 37, enabled: true, cave: true, seabed: true, aquatic: true }
    };
    return { cfg, P, K, Cl, Hy, Geo: { geoV: 2, rev: 0, surface, coarse, deposits, springs } };
}

function gridDigest(d) {
    const hash = crypto.createHash('sha256');
    for (const key of Object.keys(d).sort()) if (ArrayBuffer.isView(d[key])) hash.update(key).update(d[key]);
    return hash.digest('hex');
}

// 在独立纬带上用真实球面面积加权，不把两极格算成赤道面积。
function alignment(d, actual, expected) {
    let matched = 0,
        positive = 0,
        target = 0;
    for (let i = 0; i < d.terrain.length; i++) {
        const y = Math.floor(i / d.W),
            weight = Math.cos((Math.PI * y) / d.H) - Math.cos((Math.PI * (y + 1)) / d.H);
        const a = actual(d.terrain[i]),
            b = expected((((i % d.W) + 0.5) * 128) / d.W);
        if (a) positive += weight;
        if (b) target += weight;
        if (a && b) matched += weight;
    }
    return { precision: matched / positive, recall: matched / target };
}

test('gv=1 地下与海底全部栅格符合当前推演的字节摘要，展示地理层不改变模拟', () => {
    const w = fields();
    w.cfg.geoV = w.Geo.geoV = 1;
    for (const [kind, hash] of Object.entries({
        cave: '6592211a691f2d3f0720a581a3e1a33a4828afbc391f24be9d1e160f348b0547',
        // C-04 孤立客居城不动点收敛剪枝后海底栅格基线同步更新
        seabed: '292ca68004fffe7434922df60ba8aa5f7282d5037ab82e92624611948caee544'
    })) {
        const old = DeepAtlas.build(w, kind);
        if (kind === 'cave') {
            // 城邦公议的权重改变了洞穴国家归属，原有地貌、水系、资源、省界和城址须逐字节保持不变。
            const { owner, ...fixed } = old;
            assert.equal(gridDigest(fixed), '778cb37bd955eeab8989819699388558b0b5fa863f377db9fea301475b8b3c51');
            for (const city of old.cities) assert.equal(owner[city.y * old.W + city.x], city.country);
        }
        assert.equal(gridDigest(old), hash);
        assert.deepEqual(old, DeepAtlas.build({ ...w, Geo: undefined }, kind));
        assert.deepEqual(old, DeepAtlas.build({ ...w, Geo: { ...w.Geo, geoV: 2 } }, kind));
    }
});

test('喀斯特暗河、落水洞、火山热廊和造山晶脉均响应本地母岩，地表水量与流向不变', () => {
    const w = fields(),
        before = structuredClone(w.Hy);
    const d = DeepAtlas.build(w, 'cave');
    assert.equal(d.legend.length, 9);
    const score = alignment(
        d,
        (t) => t === 1 || t === 4,
        (x) => x < 24
    );
    assert.ok(score.precision > 0.65 && score.recall > 0.95, JSON.stringify(score));
    for (const cell of [20 * w.P.W + 4, 32 * w.P.W + 12]) {
        const index = Math.floor(cell / w.P.W / 2) * d.W + Math.floor((cell % w.P.W) / 2);
        assert.equal(d.terrain[index], 4);
        assert.ok(d.water[index] > 45);
    }
    assert.ok(
        alignment(
            d,
            (t) => t === 6,
            (x) => x >= 40 && x < 52
        ).recall > 0.38
    );
    assert.ok(
        alignment(
            d,
            (t) => t === 8,
            (x) => x >= 52 && x < 64
        ).recall > 0.38
    );
    assert.equal(d.terrain[10 * d.W + 28], 8);
    const original = gridDigest(d);
    assert.equal(gridDigest(DeepAtlas.build(w, 'cave')), original);
    assert.deepEqual(w.Hy, before);
    w.Geo.coarse.gwRecharge.fill(0);
    w.Geo.springs.count = 0;
    const dry = DeepAtlas.build(w, 'cave');
    assert.ok(
        alignment(
            dry,
            (t) => t === 1 || t === 4,
            (x) => x < 24
        ).recall <
            score.recall / 2
    );
});

test('清浅礁海与冷水藻林、浑浊河口、热泉与低洼湖泊在两档采样下空间对齐', () => {
    for (const width of [128, 1664]) {
        const w = fields(width),
            d = DeepAtlas.build(w, 'seabed');
        assert.equal(d.legend.length, 9);
        const reef = alignment(
            d,
            (t) => t === 3,
            (x) => x >= 64 && x < 84
        );
        assert.ok(reef.precision > 0.98 && reef.recall > 0.98, JSON.stringify(reef));
        assert.ok(
            alignment(
                d,
                (t) => t === 6,
                (x) => x >= 84 && x < 96
            ).recall > 0.98
        );
        assert.ok(
            alignment(
                d,
                (t) => t === 5,
                (x) => x >= 104 && x < 112
            ).recall > 0.98
        );
        assert.ok(
            alignment(
                d,
                (t) => t === 5,
                (x) => x >= 112 && x < 120
            ).recall > 0.05
        );
        assert.equal(
            alignment(
                d,
                (t) => t === 0,
                (x) => x >= 120
            ).recall,
            1
        );
        assert.ok(d.cities.some((c) => c.type === '热泉工坊' || d.terrain[c.y * d.W + c.x] === 5));
        if (width === 128) {
            const original = gridDigest(d);
            w._soloBackup = { scurrent: [[null, null, w.K.curU, w.K.curV]] };
            w.K.curU = new Float32Array(w.K.curU.length).fill(2);
            assert.equal(gridDigest(DeepAtlas.build(w, 'seabed')), original);
            w.Geo.surface.marineClass.forEach((code, i) => {
                if (code) w.Geo.surface.marineClass[i] = code & 15;
            });
            const barren = DeepAtlas.build(w, 'seabed');
            assert.ok(barren.food[40] < d.food[40]);
            assert.ok(!barren.terrain.includes(6));
        }
    }
});

test('真实 Worker 同一世界开关深域命中缓存，换世界按新分辨率建图', () => {
    const get = (layerKind) => {
        let answer;
        TerrainWorkerShim.handle({ type: 'deepAtlas', layerKind }, (m) => {
            answer = m;
        });
        assert.equal(answer.type, 'deepAtlas', answer.message);
        return answer.data;
    };
    const magic = { ...MagicSettings.defaults(), enabled: true, terrain: false, cave: true, seabed: true };
    const w = generate(602423356, 2, { magic });
    const q = w.Hy.q.slice(),
        d = get('cave');
    assert.equal(get('seabed').legend.length, 9);
    assert.equal(get('cave'), d);
    assert.deepEqual(w.Hy.q, q);
    generate(602423356, 2, { magic, W: 192, H: 96, res: 192 });
    const next = get('cave');
    assert.notEqual(next, d);
    assert.equal(next.W, 96);
});

test('暗河沿可通行的相邻洞格汇流，没有循环、跨墙或横穿世界的断段', () => {
    const cave = DeepAtlas.build(fields(), 'cave');
    const { down, W, terrain } = cave;
    const rivers = terrain.reduce((n, t) => n + Number(t === 4), 0);
    assert.ok(rivers > 10 && rivers < 180, '同一喀斯特地层应保留主干，压低支流密度');
    for (let start = 0; start < down.length; start++) {
        if (terrain[start] !== 4) continue;
        const seen = new Set();
        for (let i = start; i >= 0; i = down[i]) {
            assert.ok(!seen.has(i));
            seen.add(i);
            const j = down[i];
            if (j < 0) break;
            const dx = Math.abs((j % W) - (i % W));
            const dy = Math.abs(Math.floor(i / W) - Math.floor(j / W));
            assert.equal(Math.min(dx, W - dx) + dy, 1);
            assert.ok(terrain[j] !== 0);
        }
    }
});

for (const kind of ['cave', 'seabed']) {
    test(kind + ' 从纪元初到当代的省份、国家和首都与当期城景一致', () => {
        const w = fields();
        const d = DeepAtlas.build(w, kind);
        assert.equal(d.events[0].year, 1);
        assert.equal(d.year, w.cfg.endYear);
        const at = (row, year) => row.timeline.findLast((s) => s.year <= year);
        const change = d.events.find((e) => e.type === 'conquest');
        assert.ok(change);
        const town = d.cities[change.city];
        assert.notEqual(at(town, change.year - 1).country, at(town, change.year).country);
        for (const year of [1, change.year - 1, change.year, d.year]) {
            const cities = d.cities.filter((c) => c.year <= year);
            const states = d.countries.filter((n) => n.year <= year && (!n.died || n.died > year));
            let worldPop = 0;
            for (const n of states) {
                const record = at(n, year);
                const towns = cities.filter((c) => at(c, year).country === n.id);
                assert.deepEqual(towns.filter((c) => at(c, year).capital).map((c) => c.id), [record.capital]);
                assert.equal(towns.length, record.count);
                assert.ok(record.system);
                assert.equal(record.pop, towns.reduce((sum, c) => sum + at(c, year).pop, 0));
                worldPop += record.pop;
            }
            assert.equal(worldPop, cities.reduce((sum, c) => sum + at(c, year).pop, 0));
            if (year === d.year) assert.equal(worldPop, d.pop);
            for (const c of cities) {
                const state = at(c, year);
                assert.equal(at(d.provinces[c.province - 1], year).country, state.country);
                assert.equal(state.pop, state.composition.reduce((a, b) => a + b, 0));
                assert.ok(state.control >= 0 && state.control <= 100);
                if (year === d.year) assert.equal(d.owner[c.y * d.W + c.x], state.country);
            }
        }
        for (const year of [change.year - 1, change.year, d.year]) {
            const city = CityInput.buildDeep(w, d, town.id, 'test', year);
            const row = at(town, year);
            assert.equal(city.key.year, year);
            assert.equal(city.city.population, row.pop);
            assert.equal(city.city.country, d.countries[row.country - 1].name);
            assert.equal(city.city.capital, row.capital);
            assert.equal(city.frame.originX, (town.x + 0.5) * d.f);
            assert.equal(city.frame.originY, (town.y + 0.5) * d.f);
            assert.ok(city.frame.metresX > 0 && city.frame.metresY > 0);
        }
        assert.throws(() => CityInput.buildDeep(w, d, town.id, 'test', town.year - 1), /尚未建立/);
    });
}

test('地底与海洋的文明、城市、国家、省份与城内街道统一遵循所属文明的文化库', () => {
    const legacyPattern = /(岩盟|洞邦|山庭|谷国|礁盟|渊国|海庭|浪邦|岩庭|潮邦|玄岩|碧沙|苍鲸|燕鳐)/;
    const customLib = {
        id: 'custom-deep-test',
        label: '深渊星城测试库',
        cat: 'maritime',
        mode: 'custom',
        n: {
            states: ['星渊', '渊澜', '沧溟', '琼穹', '汐曜', '玄澈', '琉光', '岚海'],
            provinces: ['星渊行省', '渊澜行省', '沧溟行省', '琼穹行省', '汐曜行省', '玄澈行省'],
            cities: ['星灯港', '沧汐城', '琼贝都', '澜歌湾', '汐光坊', '曜穹堡', '琉渊镇', '澈星市', '岚汐港', '沧灯城'],
            regions: ['星海', '沧澜', '渊穹', '汐原'],
            streets: ['星灯大道', '沧汐长街', '琼贝石巷', '澜歌回廊']
        },
        t: { monarchy: ['星海王朝'], empire: ['星海帝国'], republic: ['星海共和'], cityRepublic: ['星海城邦'] }
    };
    const cases = [
        { label: '西日耳曼内置库', cfgPatch: { cultureSelection: ['realistic-01'] }, libId: 'realistic-01' },
        { label: '汉语古地名内置库', cfgPatch: { cultureSelection: ['realistic-00'] }, libId: 'realistic-00' },
        { label: '自定义文化库', cfgPatch: { cultureSelection: ['custom-deep-test'], customLibraries: [customLib] }, libId: 'custom-deep-test' }
    ];
    for (const { label, cfgPatch, libId } of cases) {
        const w = fields();
        w.cfg = { ...w.cfg, ...cfgPatch };
        const lib = NameGen.libraries(w.cfg).find((l) => l.id === libId);
        assert.ok(lib, label + ' 应加载对应文化库');
        const citySet = new Set(lib.n.cities);
        const provSet = new Set(lib.n.provinces);
        for (const kind of ['cave', 'seabed']) {
            const d = DeepAtlas.build(w, kind);
            assert.ok(d.cities.length > 0 && d.countries.length > 0 && d.provinces.length > 0);
            for (const civ of d.cultures) {
                assert.equal(civ.libraryId, libId);
                assert.match(civ.name, /文明$/);
                assert.doesNotMatch(civ.name, legacyPattern, `${label} ${kind} 文明名不应使用旧硬编码: ${civ.name}`);
            }
            for (const c of d.cities) {
                assert.doesNotMatch(c.name, legacyPattern, `${label} ${kind} 城名不应使用旧硬编码: ${c.name}`);
            }
            for (const s of d.countries) {
                assert.doesNotMatch(s.name, legacyPattern, `${label} ${kind} 国名不应使用旧硬编码: ${s.name}`);
                assert.doesNotMatch(s.name, /文明$/);
            }
            for (const p of d.provinces) {
                assert.doesNotMatch(p.name, legacyPattern, `${label} ${kind} 省名不应使用旧硬编码: ${p.name}`);
            }
            // 前几座城与省应直接命中文化库词表（或按其词根生成），证明严格按该文明文化库取材。
            assert.ok(d.cities.some((c) => citySet.has(c.name)), `${label} ${kind} 城市应来自该文化库词表`);
            assert.ok(d.provinces.some((p) => provSet.has(p.name)), `${label} ${kind} 省份应来自该文化库词表`);
            // 城内街道命名也应走文化库而非固定灰岩/蓝潮模板。
            const deepInput = CityInput.buildDeep(w, d, d.cities[0].id, 'test-key');
            assert.equal(deepInput.city.naming.libraryId, libId);
            assert.ok(!deepInput.city.naming.roots.includes('灰岩') && !deepInput.city.naming.roots.includes('蓝潮'),
                `${label} ${kind} 城内街道词根应走文化库而非硬编码: ${JSON.stringify(deepInput.city.naming.roots.slice(0, 6))}`);
        }
    }
});

// 从城市采样到人物、王朝、战役都查同一份历史，不允许读取地表政权。
for (const kind of ['cave', 'seabed']) {
    test(kind + ' 君主世系、驻防、战后人口与角色行程共用本层年表', () => {
        const w = fields();
        const d = DeepAtlas.build(w, kind);
        const h = d.history;
        const q = HistoryQuery;
        const deaths = d.cities.reduce((n, c) => n + c.timeline.reduce((sum, s) => sum + s.losses, 0), 0);
        assert.ok(deaths > 0);
        assert.equal(deaths, h.military.summary.deaths);
        assert.equal(
            h.military.rules.mobilizationRate,
            w.cfg.militaryRules?.mobilizationRate ?? Military.DEFAULTS.mobilizationRate
        );
        assert.ok(h.military.armies.length);
        for (const army of h.military.armies) {
            let i = 0;
            for (const { year } of h.human.snapshots) {
                if (year < army.log[0][0]) continue;
                while (army.log[i + 1]?.[0] <= year) i++;
                const [, , total, stations] = army.log[i];
                assert.equal(
                    total,
                    stations.reduce((sum, [, n]) => sum + n, 0)
                );
                for (const [r] of stations) assert.equal(q.logAt(h.own, r, year, 'owner'), army.p);
            }
        }
        assert.ok(h.military.campaigns.some((c) => c.battle && c.siege));
        for (const c of h.military.campaigns.filter((c) => c.battle)) {
            assert.equal(q.district(h, c.source, c.startTime).owner, c.attacker);
            assert.equal(q.district(h, c.target, c.startTime).owner, c.defender);
            assert.equal(q.district(h, c.target, c.resultTime).owner, c.control.to);
            assert.equal(c.status === 'won', c.control.to === c.attacker);
            assert.ok(d.events.some((e) => e.campaign === c.id && e.year === c.resultTime));
            const road = d.roads.find((r) => [r.a, r.b].includes(c.source - 1) && [r.a, r.b].includes(c.target - 1));
            const expected = road.points.map((p) => p.map((v) => (v + 0.5) * d.f));
            assert.deepEqual(c.route.points, road.a === c.source - 1 ? expected : expected.reverse());
            assert.ok(c.timeline.every((s, i) => i === 0 || s.at >= c.timeline[i - 1].at));
        }
        assert.ok(d.events.some((e) => e.type === 'dynasty'));
        for (const p of h.polities) {
            assert.equal(p.houses[0][0], p.born);
            assert.equal(p.rulers[0][0], p.born);
            assert.equal(p.msys[0][0], p.born);
            for (const [i, r] of p.rulers.entries()) {
                assert.ok(r[1] && r[2] && r[6] && r[8]);
                if (i) assert.ok(p.rulers[i - 1][0] < r[0]);
                assert.ok(r[0] < (p.died ?? h.E + 1));
                assert.equal(p.houses[r[3]], q.rowAt(p.houses, r[0]));
                if (r[0] < (p.died ?? h.E)) assert.ok(r[10] !== undefined);
                if (r[10] !== undefined) {
                    const life = d.species[r[10]].life;
                    assert.ok(r[7] >= life.maturity);
                    assert.ok(r[7] + ((p.rulers[i + 1]?.[0] ?? p.died ?? h.E) - r[0]) * r[11] <= life.maximum + 1);
                }
            }
        }
        const city = d.cities.find((c) => c.year === 1);
        const route = DeepHistory.router(d);
        const road = d.roads[0];
        assert.equal(route(road.a, road.b, road.year - 1, 'walk', 5000, 1), null);
        const stops = [{ city: road.a }, { city: road.b }, { city: road.a }];
        assert.equal(DeepHistory.planRoute(d, stops, road.year - 1).fail, true);
        const trip = DeepHistory.planRoute(d, stops, road.year);
        assert.equal(trip.legs.length, 2);
        assert.equal(trip.passed[0].city, road.a);
        assert.equal(trip.passed.at(-1).city, road.a);
        assert.ok(trip.passed.some((p) => p.city === road.b));
        const journey = route(road.a, road.b, road.year, 'walk', 5000, 1);
        assert.equal(trip.km, Math.round(2 * journey.km));
        assert.ok(Math.abs(trip.days - 2 * journey.days) < 1e-7);
        assert.ok(journey.days > 0 && journey.roadIds.every((i) => d.roads[i].year <= road.year));
        for (const mode of ['birth', 'resident']) {
            const req = {
                id: 'test',
                seed: 'test',
                worldKey: 'deep',
                mode,
                place: { kind: 'city', id: city.id },
                year: 2200,
                age: 24
            };
            const person = Life.generate(h, w.cfg, req, route);
            Life.validateRecord(person, 'deep');
            assert.equal(person.birth.place.name, city.name);
            assert.ok(person.events.length);
            assert.equal(q.population(h, [city.id + 1], 2200).total, city.timeline.findLast((t) => t.year <= 2200).pop);
        }
    });
}

for (const kind of ['cave', 'seabed']) {
    test(kind + ' 奇观仅在本层落位，建造早于当期且不早于聚落，地貌连通、互不覆盖', () => {
        const world = fields(256);
        const { magic } = world.cfg;
        Object.assign(magic, { terrain: true, ancient: 'mixed' });
        const d = DeepAtlas.build(world, kind);
        const space = new Set();
        const hosts = new Set();
        assert.ok(d.wonders.length > 1);
        for (const n of d.wonders) {
            assert.ok(n.proto.startsWith(kind === 'cave' ? 'cave-' : 'sea-'));
            const cell = n.y * d.W + n.x;
            assert.ok(d.terrain[cell]);
            assert.ok(n.year <= d.year);
            if(n.city !== undefined) {
                assert.ok(!hosts.has(n.city));
                hosts.add(n.city);
                assert.equal(d.seat[cell], n.city + 1);
                assert.ok(d.cities[n.city].year < n.year);
                assert.ok(d.events.some(e => e.type==='wonder' && e.year===n.year && e.city===n.city && e.text.includes(n.name)));
            }
            if(n.cells) {
                assert.ok(n.cells.length >=2 && n.cells.length <=48 && n.cells[0]===cell);
                const seen = new Set();
                for(const i of n.cells){
                    const x = i % d.W;
                    assert.ok(!seen.size || [i-d.W,i+d.W,x?i-1:i+d.W-1,x===d.W-1?i-d.W+1:i+1].some(j=>seen.has(j)));
                    seen.add(i);
                }
            }
            for(const i of n.cells ?? [cell]) {
                assert.ok(!space.has(i) && d.terrain[i]);
                space.add(i);
            }
        }
        assert.ok(hosts.size);
        assert.deepEqual(DeepAtlas.build(world,kind).wonders, d.wonders);
        magic.ancient='rare';
        assert.ok(DeepAtlas.build(world,kind).wonders.filter(n=>n.category==='远古巨景').length<=1);
        magic.ancient='none';
        assert.ok(DeepAtlas.build(world,kind).wonders.every(n=>n.category!=='远古巨景'));
        magic.terrain=false;
        const plain=DeepAtlas.build(world,kind);
        assert.ok(plain.wonders.some(n=>!n.magic));
        assert.ok(plain.wonders.every(n=>!n.magic || n.city!==undefined));
    });
}

test('地下奇观经历战毁、重修、持续衰退、湮没，短时波动和建成前损失不改变原址', () => {
    const rows = [
        { year: 10, pop: 80, losses: 300 },
        { year: 20, pop: 1000, losses: 0 },
        { year: 30, pop: 280, losses: 0 },
        { year: 40, pop: 820, losses: 0 },
        { year: 50, pop: 390, losses: 230 },
        ...[60, 70, 80].map((year) => ({ year, pop: 800, losses: 0 })),
        ...Array.from({ length: 16 }, (_, i) => ({ year: 90 + 10 * i, pop: 220, losses: 0 })),
        ...[250, 260, 270].map((year) => ({ year, pop: 1200, losses: 0 }))
    ];
    const changes = DeepAtlas.districtHistory(rows, 20);
    assert.deepEqual(changes, [
        { year: 50, state: 'ruin' },
        { year: 80, state: 'whole' },
        { year: 110, state: 'ruin' },
        { year: 230, state: 'lost' }
    ]);
    for (const [year, state] of [[49, undefined], [50, 'ruin'], [80, 'whole'], [229, 'ruin'], [270, 'lost']]) {
        assert.equal(DataWonders.deepChange({ changes }, year)?.state, state);
    }
});

for (const kind of ['cave', 'seabed']) {
    test(kind + ' 以同一地块验证实景在落成前、落成、废墟、重修和旧址的日期边界', () => {
        const world = fields(256);
        Object.assign(world.cfg.magic, { terrain: true, ancient: 'mixed' });
        const layer = DeepAtlas.build(world, kind);
        const n = layer.wonders.find((item) => item.city !== undefined);
        const { city, year, index } = n;
        const town = layer.cities[city];
        const read = (at) => CityInput.buildDeepSite(world, layer, index, 'qa', at).city;
        assert.throws(() => read(year - 1), /尚未出现/);
        n.changes = ['ruin', 'whole', 'lost'].map((state, i) => ({ year: year + 10 * (i + 1), state }));
        const tag = [];
        for (const [i, expected] of ['whole', 'ruin', 'whole', 'lost'].entries()) {
            const instant = year + i * 10;
            const site = read(instant);
            tag.push(site.wonderSig);
            assert.equal(site.wonderSite.now, expected);
            assert.equal(site.wonders[0].now, expected);
            const host = CityInput.buildDeep(world, layer, city, 'qa', instant).city;
            const embedded = host.wonders.find((w) => w.proto === n.proto);
            if (town.x === n.x && town.y === n.y) {
                assert.equal(embedded.now, expected);
                assert.equal(embedded.id, site.wonderSite.id);
            } else assert.equal(embedded, undefined);
        }
        assert.equal(tag[0], tag[2]);
        assert.equal(new Set(tag).size, 3);
        const natural = layer.wonders.find((s) => s.city === undefined);
        assert.equal(CityInput.buildDeepSite(world, layer, natural.index, 'qa').city.wonderSite, null);
    });
}
