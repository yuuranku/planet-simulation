'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { inflateSync } = require('node:zlib');

const engine = path.join(__dirname, '../site/engine');
const source = (name) => fs.readFileSync(path.join(engine, name + '.js'), 'utf8');
const elements = {};
const ctx = vm.createContext({
    console,
    document: {
        getElementById(id) {
            return (elements[id] ||= {});
        }
    },
    URLSearchParams,
    Event,
    dispatchEvent() {},
    Path2D: class {
        constructor(path) {
            this.path = path;
        }
    },
    MapIcons: { GLYPH: {} },
    AtlasViewport: { android: false },
    matchMedia: () => ({ matches: false }),
    location: { hash: '' },
    history: {
        replaceState(_state, _title, hash) {
            ctx.location.hash = hash;
        }
    }
});
ctx.window = ctx.self = ctx;
for (const name of [
    'core/noise-core',
    'core/noise',
    'core/climate',
    'core/soil',
    'core/hydro',
    'core/distribution-atlas',
    'core/resource-balance',
    'core/render',
    'app/map'
])
    vm.runInContext(source(name), ctx, { filename: name });

// 在真实拼装产物里只取视图与探针模块，不启动会改写浏览器仓库的启动向导。
const main = source('app/main');
function section(from, to, script = main) {
    const first = script.indexOf(from),
        last = script.indexOf(to, first);
    assert.ok(first >= 0 && last > first, from);
    return script.slice(first, last);
}
vm.runInContext(
    [
        'const G=window;',
        section('const mainDollar =', 'appMain.magicCommand ='),
        section('function objOf(', 'appMain.nameOf ='),
        section('const grad =', 'function areaLegend('),
        section('const geoOptionsMain =', 'function seasonSym('),
        section('function seasonSym(', 'mainDollar("legend").addEventListener'),
        section('const HIST_OF =', 'appMain.addPoiMarker ='),
        section('appMain.historyLayerFor =', 'appMain.onHistoryLayer ='),
        section('function globeViewMain(', 'const globeList ='),
        section('function geoTipRowsMain(', 'function tipRows('),
        section('let index = [];', 'let resSel ='),
        'const topicKinds = {}, topicKind = t=>t;',
        'G.exportView = (()=>{const app=()=>G.app;',
        section('const seasonalTopics =', 'const LAND =', source('app/export-studio')),
        section('function exportTopicView(', 'function initState(', source('app/export-studio')),
        'return exportTopicView;})();',
        'G.nMaps = TOPICS.geo.length + TOPICS.human.length + SEASON_MAPS.length + PLATE_MAPS.length;'
    ].join('\n'),
    ctx
);

const belt = { id: 'm_0cafe1', name: '北冥铁山', cell: 66, resource: 'iron', grade: 229, deposit: 0 };
const geo = {
    geoV: 2,
    rev: 9,
    belts: [belt],
    deposits: { products: [['iron']] }
};
const key = 'w=17&e=2&n=%E4%B8%AD%2B%2F';
const app = ctx.app;
app.data = { geo, W: 32, H: 16, cities: [], labels: [], plates: [], basins: [], pal: { basin: [185, 205, 232] } };
app.state = { gv: 2 };
app.worldKey = () => key;
const view = Object.create(ctx.MapView.prototype);
view.app = app;
view.gen = 3;

test('31 图与 A6、A10、B2、B12 子图依次切换，URL、内存/磁盘瓦片、球体纹理、导出及图例均以当前视图为准', () => {
    assert.equal(ctx.nMaps, 31);
    const seen = [new Set(), new Set(), new Set()];
    function select(params) {
        const hash = '#' + key + '&' + params;
        assert.equal(ctx.restoreMapView(hash), '#' + key);
        ctx.syncMapUrl();
        assert.equal(ctx.location.hash, hash);
        view.texKey = view.rasterKey();
        const tile = view.tileKey(3, 1, 0);
        const globe = ctx.globeViewMain(app.topic());
        const entry =
            app.topic() === 'basin' && app.basinMode === 'regime'
                ? 'regime'
                : app.topic() === 'ocean'
                  ? 'ocean-' + app.season
                  : app.topic();
        const print = ctx.exportView(entry);
        assert.equal(print.topic, app.topic());
        assert.deepEqual({ season: print.season, ...print.geoView }, { ...globe.view });
        const keys = [tile, key + tile.slice(tile.indexOf(',')), globe.viewKey];
        keys.forEach((s, i) => seen[i].add(s));
        ctx.renderLegendMain();
        return { keys, legend: elements.legend.innerHTML };
    }
    const first = select('topic=basin&basinMode=basins');
    assert.match(select('topic=basin&basinMode=regime').legend, /时令河/);
    for (let i = 0; i < 4; i++) assert.match(select('topic=ocean&season=' + i).legend, /上升流/);
    assert.doesNotMatch(select('topic=geology&rockMode=rock').legend, /矿带|矿种|北冥铁山/);
    assert.doesNotMatch(select('topic=geology&rockMode=grey').legend, /矿带|矿种|北冥铁山/);
    const risk = select('topic=hazard&hazard=all');
    assert.equal(elements.legendTitle.textContent, '自然灾害风险图例');
    assert.equal(app.historyLayerFor(), 'disaster');
    assert.match(risk.legend, /长期危险度/);
    assert.match(risk.legend, /历史 → 灾害与气候/);
    assert.doesNotMatch(risk.legend, /气候变迁|十年气候背景波|历代大灾落点/);
    assert.match(
        select('topic=hazard&hazard=flood').legend,
        /aria-pressed="true" data-geo-choice="hazard" data-value="flood"/
    );
    assert.deepEqual({ ...ctx.exportView('hazard').geoView }, { hazard: 'flood' });
    assert.equal(ctx.exportView('hazard').season, 3);
    assert.throws(() => ctx.exportView('basin:regime'), /未登记/);
    app.season = 0;
    assert.deepEqual(first, select('topic=basin&basinMode=basins'));
    assert.equal(app.historyLayerFor(), 'state');
    const cattle = { id: 'cattle', label: '牛', color: [155, 88, 50] };
    const horse = { id: 'horse', label: '马', color: [130, 49, 45] };
    const human = { id: 'human', label: '人类', color: [120, 110, 65], intelligent: true };
    app.state.slibs = { libraries: [cattle, horse, human, { id: 'phoenix', magical: true }] };
    app.data.cfg = { speciesLibraries: [cattle, horse, human] };
    app.data.mapTables = { cultures: [{ species: human.id }] };
    app.state.resourceLib = {
        libraries: [
            { ...cattle, label: '活牛' },
            { id: 'iron', label: '铁', color: [60, 70, 90], sources: [{ mineral: 'iron' }] }
        ]
    };
    app.data.cfg.resourceLibraries = [...app.state.resourceLib.libraries];
    app.state.resourceLib.libraries.push({ id: 'mana', label: '魔晶', magical: true });
    const animals = 'topic=species&distributionLayer=biodiversity&distributionIds=cattle%2Chorse&distributionMatch=';
    const union = select(animals + 'any');
    assert.match(union.legend, /item:cattle/);
    assert.doesNotMatch(union.legend, /item:phoenix/);
    assert.match(select(animals + 'all').legend, /data-distribution="intersection" aria-pressed="true"/);
    const civ = select('topic=species&distributionLayer=civilizations&distributionIds=&distributionMatch=any');
    assert.match(civ.legend, /item:human/);
    assert.doesNotMatch(civ.legend, /item:cattle/);
    assert.match(select('topic=resources&distributionIds=cattle&distributionMatch=any').legend, /活牛/);
    assert.doesNotMatch(elements.legend.innerHTML, /北冥铁山|item:mana/);
    assert.match(elements.legend.innerHTML, /产值排行/);
    assert.match(
        select('topic=resources&distributionIds=iron&distributionMatch=any').legend,
        /data-name-id="mineral:m_0cafe1"/
    );
    assert.ok(elements.legend.innerHTML.includes(ctx.MapView.mineralSvg('iron')));
    ctx.ResourceRules = { needs: [{ id: 'fuel', label: '燃料' }] };
    elements.legend.querySelector = () => null;
    ctx.onTopicChange = () => {
        ctx.syncMapUrl();
        ctx.renderLegendMain();
    };
    for (const [layer, id, label] of [
        ['needs', 'fuel', /燃料/],
        ['goods', 'cattle', /活牛/]
    ]) {
        const base = `topic=resources&balanceLayer=${layer}&distributionIds=${id}`;
        const after = select(base);
        assert.match(after.legend, label);
        assert.match(after.legend, /data-distribution="trade:after" aria-pressed="true"/);
        for (const phase of ['before', 'impact', 'after']) {
            const params = phase === 'after' ? base : base + '&balanceTrade=' + phase;
            app.thumbs.resources = 'previous';
            app.setDistribution('trade:' + phase);
            assert.equal(app.thumbs.resources, undefined);
            assert.equal(ctx.location.hash, '#' + key + '&' + params);
            const clicked = elements.legend.innerHTML;
            assert.match(clicked, new RegExp(`data-distribution="trade:${phase}" aria-pressed="true"`));
            // 直接点选、重新打开分享链接，必须保留同一项和同一贸易视图。
            const restored = select(params);
            assert.equal(restored.legend, clicked);
            if (phase === 'after') assert.deepEqual(restored, after);
        }
    }
    app.setDistribution('trade:impact');
    app.setDistribution('layer:resources');
    assert.ok(!ctx.location.hash.includes('balanceTrade='));
    assert.doesNotMatch(elements.legend.innerHTML, /data-distribution="trade:/);
    assert.deepEqual(select(animals + 'any'), union);
    assert.deepEqual(first, select('topic=basin&basinMode=basins'));
    const grain = select('topic=trade&tradeGroup=food&tradeMode=any&tradeCountry=0');
    assert.match(grain.legend, /净进口/);
    select('topic=trade&tradeGroup=goods&tradeMode=sea&tradeCountry=4&tradeGood=cattle');
    assert.deepEqual(select('topic=trade&tradeGroup=food&tradeMode=any&tradeCountry=0'), grain);
    for (const set of seen) assert.equal(set.size, 23);
    delete app.state.slibs;
    delete app.state.resourceLib;
    delete app.data.mapTables;
    delete app.data.cfg;
    assert.deepEqual(app.state, { gv: 2 });
    ctx.buildIndex();
    const row = vm.runInContext('index.find(r=>r.keywords?.includes("mineral:m_0cafe1"))', ctx);
    assert.equal(row.n, belt.name);
    assert.deepEqual([row.x, row.y], [2.5, 2.5]);
    assert.equal(ctx.objOf('mineral:' + belt.id), belt);
    geo.rev++;
    assert.notEqual(first.keys[0].split('|')[0], view.rasterKey());
    const globeKey = ctx.globeViewMain('basin').viewKey;
    app.data.worldGen = 8;
    assert.notEqual(globeKey, ctx.globeViewMain('basin').viewKey);
});

test('A10 产值排行与地区探针按自定义实物单位区分年初储量、恢复量和年产量', () => {
    const shell = source('../app/site');
    const ui = vm.createContext({
        el: (tag, props, ...children) => ({ tag, props, children, addEventListener() {} })
    });
    vm.runInContext(section('function productionPanel(', 'function distributionPanel(', shell), ui);
    const wood = { id: 'custom', label: '香木', unit: '捆' };
    const row = { name: '临海', country: 1, share: 1, quantity: 2.5, capacity: 4 };
    const stock = { ...row, reserve: 17, initialReserve: 21, regeneration: 0.5 };
    const panel = (product) => {
        const nodes = [];
        ui.productionPanel({ append: (...entries) => nodes.push(...entries) }, [wood], [wood.id], {
            data: { year: 900, rows: [product], total: product.quantity }
        });
        return JSON.stringify(nodes);
    };
    assert.match(panel(stock), /年初储量.*年初 17 捆 · 上限 21 捆.*2.5 捆\/年.*年恢复 0.5/);
    assert.doesNotMatch(panel(row), /年初储量|年恢复|储量指数/);
    const tips = (current) => Object.fromEntries(ctx.productionTipMain(wood, current, String));
    assert.equal(tips(stock)['年初储量'], '17 捆');
    assert.equal(tips(stock)['年恢复量'], '0.5 捆/年');
    assert.equal(tips({ ...stock, reserve: 0 })['年初储量'], '0 捆');
    const mixed = tips({ ...stock, mined: 1.5, regeneration: undefined });
    assert.equal(mixed['采矿年产'], '1.5 捆/年');
    assert.equal(mixed['其他来源年产'], '1 捆/年');
    assert.equal(mixed['年恢复量'], undefined);
});

test('外壳 A6 保留原编号，C5 与 D1–D3 均经桥接器映射到对应页签', () => {
    const shell = source('../app/site'),
        bridge = source('../app/engine-bridge');
    const ui = vm.createContext({
        controls: { magic: true },
        el: (tag, props, ...children) => ({ tag, props, children }),
        sec: (group, title, content) => ({ group, title, content }),
        topic: 'basin',
        basinMode: 'regime',
        seasonal: () => false
    });
    vm.runInContext(
        [
            section('const topicGroups =', 'const stepShort =', shell),
            section('function rowBtn(', 'const humLayers =', shell),
            section('function rollTail(', 'function magicPanel(', shell),
            section('function mapLayers(', 'function tradePanel(', shell),
            section('function drawTopics(', 'function drawTools(', shell),
            section('const topics = new Map(', 'const steps =', bridge),
            'globalThis.sections=drawTopics(); globalThis.tab=topics;'
        ].join('\n'),
        ui
    );
    const groups = Object.fromEntries(ui.sections.map((s) => [s.group, s.content.children]));
    assert.equal(groups.A[5].props.data.topic, 'basin');
    assert.equal(groups.A[9].props.data.topic, 'resources');
    assert.equal(groups.B[1].props.data.topic, 'species');
    assert.equal(groups.B[11].props.data.topic, 'trade');
    assert.equal(groups.A6[1].props['aria-pressed'], 'true');
    assert.equal(groups.C[4].props.data.topic, 'ocean');
    assert.deepEqual(
        Array.from(groups.D, (row) => row.props.data.topic),
        ['plates', 'geology', 'hazard']
    );
    for (const [group, tab] of Object.entries({ A: 'geo', B: 'human', C: 'season', D: 'plates' })) {
        groups[group].forEach((row, i) => {
            assert.equal(row.children[0].props.text, group + (i + 1));
            assert.equal(ui.tab.get(row.props.data.topic), tab);
        });
    }
});

test('海洋、湖泊、陆地及河段探针保留相位、矿床品位与地下水属性', () => {
    const sample = {
        rock: 2,
        manualRock: false,
        tectonicMode: 'procedural',
        resources: [{ key: 'iron', grade: 255, depthClass: 1, manual: false }],
        marineClass: 3,
        productivity: 14,
        upwSeason: [20, 30, 40, 50],
        iceMonthMask: 2049,
        portScore: 255,
        hazard: { tsunami: 220, quake: 100 },
        aquiferClass: 4,
        gwDepthClass: 2,
        gwSalinity: 1,
        gwRecharge: 175,
        regime: 5,
        meltShare: 0.7,
        sedimentLoad: 43,
        openMonthMask: 2048,
        riverIceMask: 4
    };
    function rows(lake, land) {
        const values = [];
        ctx.geoTipRowsMain(sample, lake, land, (_field, ...items) => values.push(...items));
        return values.flat().join(' ');
    }
    ctx.restoreMapView('#' + key + '&topic=ocean&season=3');
    const ocean = rows(false, false);
    assert.match(ocean, /珊瑚海.*冬至上升流.*1、12月.*港址适宜度/);
    assert.doesNotMatch(ocean, /含水层/);
    assert.match(rows(true, false), /内陆湖泊/);
    assert.doesNotMatch(rows(true, false), /珊瑚海/);
    ctx.restoreMapView('#' + key + '&topic=geology&rockMode=rock');
    assert.doesNotMatch(rows(false, true), /品位|浅井/);
    ctx.restoreMapView('#' + key + '&topic=resources&distributionIds=iron&distributionMatch=any');
    assert.match(
        rows(false, true),
        /推演.*地形来源.*构造依据 程序构造.*推演 · 浅井.*品位 100%.*时令河.*70%.*喀斯特裂隙水/
    );
    sample.tectonicMode = 'surveyed';
    sample.manualRock = true;
    sample.resources[0].manual = true;
    assert.match(rows(false, true), /基底岩性 .*手绘.*构造依据 实测板界约束推断 铁.*手绘 · 浅井/);
});

test('同一原始折线的节律分类、时令点划和定宽实测河分别绘制', () => {
    const map = Object.create(ctx.MapView.prototype);
    map.app = { aux: {} };
    map.paths = { rivers: {} };
    map.draftGeography = () => null;
    map.newPath = () => ({
        n: 0,
        moveTo() {},
        lineTo() {
            this.n++;
        }
    });
    const point = (x) => [x, 2, 2, 1, 1, 1, 1];
    map.d = {
        geo: { rivers: { regime: [5, 4] } },
        qth: 1,
        rivers: { pts: [0, 1, 2, 3, 4].flatMap(point), offs: [0, 3, 5], widths: [0, 15, 0, 0, 0], tiers: [0, 0] }
    };
    const natural = map.riverPaths(null),
        thematic = map.riverPaths(null, true);
    assert.equal(natural.byTier[0].cls[0].n, 1);
    assert.equal(natural.byTier[0].special.get(25).n, 1);
    assert.equal(thematic.byTier[0].special.get(20).n, 1);
    assert.equal(thematic.measured.get(15).n, 1);
    const dash = [];
    map.strokeRegimeRivers(
        {
            save() {},
            restore() {},
            setLineDash(d) {
                dash.push([...d]);
            },
            stroke() {}
        },
        natural.byTier[0],
        1,
        1
    );
    assert.deepEqual(dash, [[6, 3, 1, 3], []]);
});

function testWorld() {
    const W = 32,
        H = 16,
        N = W * H,
        cW = 8,
        cH = 4,
        n = cW * cH;
    const f = (value) => new Float32Array(N).fill(value);
    const four = (value) => Array.from({ length: 4 }, () => f(value));
    const elev = Float32Array.from({ length: N }, (_, i) => (i % W === 6 || i % W >= 20 ? -1200 : 950));
    const rockDisplay = new Uint8Array(N).fill(3);
    const marineClass = Uint8Array.from(elev, (x) => (x < 0 ? 17 : 0));
    const coarse = (value) => new Uint8Array(n).fill(value);
    return {
        cfg: { seed: 1, radius: 6371, terrainV: 2 },
        P: { W, H, cW, cH, elev, plates: [], maxE: 6000 },
        Hy: {
            dispElev: elev,
            lakeRel: elev,
            lakeLv: f(120),
            lakeNear: f(0.5),
            lake: new Uint8Array(N),
            lakeSoft: f(0.4),
            lakeView: f(0.4),
            lakeSize: new Uint32Array(N),
            basinCount: 0,
            basinId: new Int32Array(N),
            wetSoft: f(0),
            deltaSoft: f(0)
        },
        Cv: {
            W,
            H,
            countries: [],
            provinces: [],
            speciesLibraries: [],
            country: f(-1),
            countryF: f(-1),
            cultures: [],
            languages: [],
            religions: [],
            province: f(-1),
            dejureTitles: [],
            stats: { populationDensityUniform: true }
        },
        K: { T0: four(288), Ps: four(1000), U: four(3), V: four(1) },
        Cl: { snow: f(0), Tann: f(15), biome: f(0), frost: f(0), veg: f(0) },
        Geo: {
            rev: 1,
            identity: { W, H, cW, cH },
            surface: { rockDisplay, marineClass, flood: f(90), regolithAndConfidence: f(0), coastAndAquifer: f(4) },
            coarse: {
                res: { iron: coarse(255) },
                hazard: { quake: coarse(210), flood: coarse(90) },
                iceMonthMask: new Uint16Array(n).fill(1 << 11),
                upwSeason: new Uint8Array(n * 4)
            },
            deposits: { count: 1, resource: [3], headCell: [W * 8 + 5], grade: [255] }
        }
    };
}

test('A10 的需求、单项供需和零产量跨格连续过渡，地区腹地保留本色，海面不混入陆地需求', (t) => {
    const world = testWorld(),
        { W, H } = world.P;
    // 给两端各留足连续陆地，排除精绘岸线的影响。
    for (let y = 0; y < H; y++) world.P.elev.fill(950, y * W + 20, y * W + 22);
    world.Hc = { regionF: Int32Array.from({ length: W * H }, (_, i) => (i % W < 16 ? 1 : 2)) };
    const low = [188, 88, 65],
        high = [49, 132, 130],
        paper = [235, 231, 220];
    t.mock.method(ctx.DistributionAtlas, 'heat', () => ({ palette: [...paper, ...low, ...paper] }));
    t.mock.method(
        ctx.ResourceBalance,
        'paint',
        (_world, layer) => (r) => (r === 1 ? low : layer === 'needs' ? high : undefined)
    );
    const renderer = ctx.Render.create(world);
    const draw = (balanceLayer, x0 = 12, w = 512) =>
        renderer.render({
            topic: 'resources',
            x0,
            y0: 8.25,
            w,
            h: 4,
            s: 1 / 64,
            balanceLayer,
            aux: { coast: false, elev: false, landform: false }
        });
    for (const layer of ['needs', 'goods', undefined]) {
        const row = draw(layer).slice(0, 512 * 4);
        const values = Array.from({ length: 512 }, (_, i) => row[i * 4 + 1]);
        const end = layer === 'needs' ? high[1] : paper[1];
        assert.equal(values[0], low[1]);
        assert.equal(values.at(-1), end);
        assert.ok(values.slice(1).every((v, i) => v >= values[i] && v - values[i] <= 2));
        // 距交界一整格仍有渐变，避免只把方格的边缘磨软。
        assert.ok(values[192] > low[1] + 3 && values[320] < end - 3);
        assert.deepEqual(row.slice(1024), draw(layer, 16, 256).slice(0, 1024));
        assert.deepEqual(row, draw(layer, 12 - W).slice(0, 2048));
    }
    assert.deepEqual(draw('needs', 24, 64), draw('goods', 24, 64));
});

test('A10 同一位置切换贸易前、贸易影响与贸易后，渲染器保留筛选并按当前口径重新取色', (t) => {
    const world = testWorld();
    world.P.elev.fill(900);
    world.Hc = { regionF: new Int32Array(world.P.elev.length).fill(1) };
    const colors = { before: [188, 88, 65], impact: [49, 132, 130], after: [154, 181, 163] };
    t.mock.method(ctx.ResourceBalance, 'paint', (_world, layer, id, phase = 'after') => {
        assert.equal(layer, 'needs');
        assert.equal(id, 'fuel');
        return () => colors[phase];
    });
    const renderer = ctx.Render.create(world);
    for (const balanceTrade of [undefined, 'before', 'impact', undefined]) {
        const pixels = renderer.render({
            topic: 'resources',
            balanceLayer: 'needs',
            distributionIds: ['fuel'],
            balanceTrade,
            x0: 12,
            y0: 8,
            w: 4,
            h: 4,
            s: 1 / 64,
            aux: { coast: false, elev: false, landform: false }
        });
        assert.deepEqual(Array.from(pixels.slice(0, 3)), colors[balanceTrade ?? 'after']);
    }
});

test('资源和物种热图沿斜向区界平滑变化，分条渲染与整帧逐像素一致', (t) => {
    const world = testWorld();
    world.P.elev.fill(900);
    const { W, elev } = world.P;
    world.Hc = { regionF: Int32Array.from(elev, (_, i) => (i % W < Math.floor(i / W) + 4 ? 1 : 2)) };
    t.mock.method(ctx.DistributionAtlas, 'heat', () => ({ palette: [235, 231, 220, 151, 50, 60, 35, 200, 120] }));
    const renderer = ctx.Render.create(world);
    const w = 128, h = 96;
    for (const topic of ['resources', 'species']) {
        const draw = (y0, height) =>
            renderer.render({
                topic,
                distributionLayer: 'biodiversity',
                w,
                h: height,
                s: 1 / 16,
                x0: 7.5,
                y0,
                aux: { coast: false, elev: false, landform: false }
            });
        const pixels = draw(5, h);
        assert.deepEqual(pixels.slice(4 * w * 48), draw(8, 48));
        // 这条 45° 等色线应该每行向右约 1px，不在格界突然跳过几列。
        for (let y = 0; y < h; y++) {
            let x = 0;
            while (x < w && pixels[(y * w + x) * 4] > 93) x++;
            assert.ok(Math.abs(x - (y + 16)) <= 1, `${topic} 行 ${y} 的过渡中点为 ${x}`);
        }
    }
});

test('放大后的精细海岸不回填整格陆色，狭海两岸不互相染色', (t) => {
    const world = testWorld();
    const { W, elev } = world.P;
    world.Hc = { regionF: Int32Array.from(elev, (v, i) => (v <= 0 ? -2 : i % W < 6 ? 1 : 2)) };
    const palette = [235, 231, 220, 151, 50, 60, 35, 200, 120];
    t.mock.method(ctx.DistributionAtlas, 'heat', () => ({ palette }));
    const renderer = ctx.Render.create(world);
    const draw = (x0) =>
        renderer.render({
            topic: 'resources',
            surfaceMask: true,
            w: 64,
            h: 128,
            x0,
            y0: 4,
            s: 1 / 16,
            aux: { coast: false, elev: false, landform: false }
        });
    const coast = draw(18), strait = draw(4);
    palette.splice(6, 3, 200, 45, 45);
    const recolored = draw(18), changedStrait = draw(4);
    let water = 0;
    for (let p = 0; p < coast.length; p += 4) {
        if (!coast.surfaceMask[p]) {
            water++;
            assert.deepEqual(coast.slice(p, p + 4), recolored.slice(p, p + 4));
        }
        if ((p / 4) % 64 < 32 && strait.surfaceMask[p]) {
            assert.deepEqual(strait.slice(p, p + 4), changedStrait.slice(p, p + 4));
        }
    }
    assert.ok(water > 0 && water < coast.length / 4);
    assert.notDeepEqual(coast, recolored);
});

function isolateHalo(t, world) {
    world.Hc = { regionF: new Int32Array(world.P.W * world.P.H).fill(1) };
    t.mock.method(ctx.DistributionAtlas, 'heat', () => ({ palette: [235, 231, 220, 160, 170, 180] }));
    t.mock.method(ctx.DistributionAtlas, 'mines', () => ({ products: [['iron']] }));
}
test('真实像素渲染区分 D2 岩性、A10 矿晕、C5 海冰、D3 灾种及 A6 两种底图，矿晕不得越过单格海峡', (t) => {
    const world = testWorld();
    isolateHalo(t, world);
    const r = ctx.Render.create(world);
    const draw = (topic, params = {}) => r.render({ x0: 0, y0: 0, s: 1, w: 32, h: 16, topic, ...params });
    const normal = draw('resources'),
        iron = draw('resources', { distributionIds: ['iron'] });
    const pixel = (frame, x) => frame.slice((8 * 32 + x) * 4, (8 * 32 + x) * 4 + 3);
    assert.notDeepEqual(pixel(normal, 5), pixel(iron, 5));
    assert.deepEqual(pixel(normal, 7), pixel(iron, 7));
    assert.notDeepEqual(draw('geology', { rockMode: 'grey' }), draw('geology'));
    assert.deepEqual(draw('geology', { distributionIds: ['iron'] }), draw('geology'));
    assert.notDeepEqual(draw('ocean', { season: 3 }), draw('ocean', { season: 1 }));
    assert.notDeepEqual(draw('hazard', { hazard: 'quake' }), draw('hazard', { hazard: 'flood' }));
    assert.notDeepEqual(draw('basin', { basinMode: 'regime' }), draw('basin', { basinMode: 'basins' }));
    assert.deepEqual(draw('resources'), normal);
});

test('A10 矿晕和 C5 海冰在经度接缝两侧同源，球面和分带 PNG 的矿印跨界补绘', (t) => {
    const world = testWorld();
    isolateHalo(t, world);
    const W = world.P.W;
    world.P.elev.fill(900);
    world.Geo.surface.marineClass.fill(0);
    world.Geo.deposits.headCell[0] = W * 8;
    const r = ctx.Render.create(world);
    const draw = (params) => r.render({ x0: 0, y0: 0, w: W, h: 16, pad: 1, s: 1, ...params });
    const rgb = (frame, x) => frame.slice((8 * W + x) * 4, (8 * W + x) * 4 + 3);
    const rock = draw({ topic: 'resources' });
    const ore = draw({ topic: 'resources', distributionIds: ['iron'] });
    assert.notDeepEqual(rgb(ore, W - 1), rgb(rock, W - 1));
    // 底图有逐格纸纹，比较同一物理位置分别落在图边和图内的像素。
    const centered = draw({ topic: 'resources', distributionIds: ['iron'], x0: -W / 2 });
    assert.deepEqual(rgb(ore, W - 1), rgb(centered, W / 2 - 1));
    assert.deepEqual(rgb(ore, 0), rgb(centered, W / 2));
    const marine = testWorld();
    marine.P.elev.fill(-900);
    marine.Geo.surface.marineClass.fill(17);
    const sea = ctx.Render.create(marine);
    const ocean = (season) => sea.render({ x0: 0, y0: 0, s: 1, w: W, h: 16, pad: 1, topic: 'ocean', season });
    const winter = ocean(3);
    const winterAcross = sea.render({ x0: -W / 2, y0: 0, s: 1, w: W, h: 16, pad: 1, topic: 'ocean', season: 3 });
    assert.deepEqual(rgb(winter, W - 1), rgb(winterAcross, W / 2 - 1));
    assert.deepEqual(rgb(winter, 0), rgb(winterAcross, W / 2));
    assert.notDeepEqual(rgb(winter, 0), rgb(ocean(1), 0));

    const map = Object.create(ctx.MapView.prototype);
    map.d = {
        W,
        geo: { belts: [{ ...belt, cell: W * 8 }], deposits: { ...world.Geo.deposits, products: [['iron']] } }
    };
    const marks = [];
    const pen = new Proxy({ translate: (x, y) => marks.push([x, y]) }, { get: (o, k) => o[k] ?? (() => {}) });
    map.paintGeoMarks(pen, 'resources', { distributionIds: ['iron'] }, 128, 0, 32, 32);
    assert.deepEqual(marks, [
        [2, 2],
        [130, 2]
    ]);
});

test('A6 只在水文节律与地下水子图显示涌泉与潜流印，放大流域分区不会重现', () => {
    const map = Object.create(ctx.MapView.prototype);
    map.d = { W: 128, geo: { springs: { count: 2, cell: [514, 520], kind: [2, 4], flow: [221, 191] } } };
    const arcs = [];
    const pen = new Proxy({ arc: (...params) => arcs.push(params) }, { get: (o, k) => o[k] ?? (() => {}) });
    for (const width of [4096, 8192, 16384]) {
        for (const [topic, basinMode] of [
            ['terrain', 'regime'],
            ['compo', 'regime'],
            ['basin', 'basins'],
            ['basin', 'regime']
        ]) {
            arcs.length = 0;
            map.paintGeoMarks(pen, topic, { basinMode }, width, 0, 0, width / 2);
            assert.equal(arcs.length, topic === 'basin' && basinMode === 'regime' ? 2 : 0);
        }
    }
});

test('D2 与 A6 分类色缘、C5 海冰和 D3 危险度放大后连续，跨瓦片保持同色', () => {
    const world = testWorld();
    const { W, cW, elev } = world.P;
    const { surface, coarse } = world.Geo;
    elev.fill(900);
    surface.marineClass.fill(0);
    for (let i = 0; i < elev.length; i++) {
        surface.rockDisplay[i] = i % W < 16 ? 4 : 9;
        surface.coastAndAquifer[i] = i % W < 16 ? 1 : 4;
    }
    for (let i = 0; i < coarse.iceMonthMask.length; i++) {
        coarse.iceMonthMask[i] = i % cW < 4 ? 0 : 1 << 11;
        coarse.hazard.quake[i] = i % cW < 4 ? 0 : 255;
    }
    const check = (r, topic, params = {}) => {
        const draw = (x0, w) =>
            r.render({
                x0,
                y0: 7,
                w,
                h: 16,
                s: 1 / 8,
                pad: 1,
                topic,
                aux: { elev: false },
                ...params
            });
        const whole = draw(12, 64);
        const left = draw(12, 32);
        const right = draw(16, 32);
        let peak = 0,
            span = 0;
        for (let y = 0; y < 16; y++) {
            const start = y * 256;
            assert.deepEqual(whole.slice(start, start + 128), left.slice(y * 128, (y + 1) * 128));
            assert.deepEqual(whole.slice(start + 128, start + 256), right.slice(y * 128, (y + 1) * 128));
            for (let k = 0; k < 3; k++) {
                const i = start + k;
                span = Math.max(span, Math.abs(whole[i] - whole[i + 252]));
                for (let x = i; x < i + 252; x += 4) peak = Math.max(peak, Math.abs(whole[x] - whole[x + 4]));
            }
        }
        assert.ok(span > 45, topic + ' 应保留两侧类别的色差 ' + span);
        if (topic === 'geology' || topic === 'basin') {
            // 两块纯色之间应有可读的渐变带，不能只将边线柔化一两个像素。
            const red = Array.from({ length: 64 }, (_, i) => whole[(8 * 64 + i) * 4]);
            const lo = Math.min(red[0], red[63]),
                hi = Math.max(red[0], red[63]);
            const transition = red.filter((x) => x > lo + (hi - lo) * 0.2 && x < hi - (hi - lo) * 0.2);
            assert.ok(transition.length >= 12, topic + ' 的渐变带过窄');
        }
        assert.ok(peak < span * 0.24, topic + ' 出现单像素跳色 ' + peak + '/' + span);
    };
    const land = ctx.Render.create(world);
    check(land, 'geology');
    check(land, 'basin', { basinMode: 'regime' });
    check(land, 'hazard', { hazard: 'quake' });
    elev.fill(-900);
    surface.marineClass.fill(17);
    check(ctx.Render.create(world), 'ocean', { season: 3 });
});

test('D3 先按灾种插值再取最大值，陆灾不入海且海啸不越过高地', () => {
    const world = testWorld();
    const fields = world.Geo.coarse.hazard;
    fields.tsunami = new Uint8Array(32).fill(255);
    fields.quake.fill(0);
    fields.flood.fill(0);
    const r = ctx.Render.create(world);
    const pixel = (x, hazard) => r.render({ topic: 'hazard', hazard, x0: x - 0.25, y0: 8, w: 1, h: 1, pad: 1, s: 0.5 });
    assert.deepEqual(pixel(12, 'tsunami'), pixel(12, 'quake'));
    const fine = world.Geo.surface.flood;
    fine.fill(255);
    assert.notDeepEqual(pixel(11, 'flood'), pixel(11, 'quake'));
    assert.deepEqual(pixel(26, 'flood'), pixel(26, 'quake'));
    for (let i = 0; i < 32; i++) {
        fields.quake[i] = i % 8 < 3 ? 255 : 0;
    }
    for (let i = 0; i < fine.length; i++) fine[i] = i % 32 < 12 ? 0 : 255;
    assert.notDeepEqual(pixel(12, 'flood'), pixel(14, 'flood'));
    assert.deepEqual(pixel(12, 'quake'), pixel(12, 'flood'));
    assert.deepEqual(pixel(12, 'all'), pixel(12, 'quake'));
    assert.notDeepEqual(pixel(12, 'all'), pixel(10, 'all'));
});

test('A10 十二种矿床在地图与图例共享矢量轮廓，近看只标品位，拥挤时保留高品位矿床', () => {
    const keys = Object.keys(ctx.GeoAtlas.resources);
    assert.equal(keys.length, 12);
    const map = Object.create(ctx.MapView.prototype);
    const count = keys.length;
    const deposits = {
        count,
        headCell: keys.map((_, i) => 4 * 1024 + 64 * i + 32),
        resource: keys.map((_, i) => i),
        products: keys.map((k) => [k]),
        grade: keys.map((_, i) => 220 + i)
    };
    map.d = { W: 1024, geo: { belts: [], deposits } };
    const paths = [],
        labels = [];
    const pen = new Proxy(
        {
            fill: (shape) => paths.push(shape.path),
            fillText: (label) => labels.push(label)
        },
        { get: (obj, key) => obj[key] ?? (() => {}) }
    );
    const draw = (width, mineral = 'all') => {
        paths.length = labels.length = 0;
        map.paintGeoMarks(pen, 'resources', { distributionIds: mineral === 'all' ? [] : [mineral] }, width, 0, 0, 256);
    };
    draw(4096);
    assert.equal(new Set(paths).size, count);
    assert.equal(labels.length, 0);
    for (const [i, key] of keys.entries()) {
        assert.ok(ctx.MapView.mineralSvg(key).includes('d="' + paths[count - i - 1] + '"'));
    }
    draw(16384, 'iron');
    assert.equal(paths.length, 1);
    assert.deepEqual(labels, ['87%']);
    deposits.headCell.fill(100);
    draw(1024);
    assert.equal(paths.length, 1);
    assert.ok(ctx.MapView.mineralSvg('mana').includes('d="' + paths[0] + '"'));
});

// 由导出台实际的制图、打包和保存流程生成内存文件，替换浏览器下载和 Worker 传输边界。
function exportHarness(data) {
    const files = [],
        requests = [],
        marks = [];
    const renderer = ctx.Render.create(data);
    const atlas = {
        W: data.P.W,
        H: data.P.H,
        geo: data.Geo,
        rivers: data.Hy.rivers,
        qth: 1,
        cfg: data.cfg
    };
    const a = {
        data: atlas,
        season: 2,
        aux: {},
        auxObj: () => ({}),
        auxForTopic: () => ({}),
        weatherForTopic: () => ({}),
        geoView: (topic) =>
            topic === 'geology' ? { rockMode: 'grey' } : topic === 'hazard' ? { hazard: 'quake' } : {},
        async render(req, callback) {
            requests.push(req);
            callback({ buf: renderer.render(req) });
        },
        async call(type, { req }) {
            assert.equal(type, 'exportHeight');
            requests.push(req);
            return { data: renderer.render({ ...req, field: 'height' }) };
        },
        map: {
            paintGeoMarks(_pen, topic, view, w, shift, y, n) {
                marks.push({ topic, view, w, shift, y, n });
            }
        }
    };
    const sandbox = vm.createContext({
        performance,
        console,
        Blob,
        TextEncoder,
        CompressionStream,
        DOMException,
        app: a,
        GeoAtlas: ctx.GeoAtlas,
        Hydro: ctx.Hydro,
        setTimeout() {},
        URL: { createObjectURL: (blob) => files.push(blob) },
        ImageData: class {
            constructor(data) {
                this.data = data;
            }
        },
        document: {
            body: { append() {} },
            getElementById: () => ({ textContent: '青石' }),
            querySelector: () => null,
            createElement: () => ({
                click() {},
                remove() {},
                getContext: () => ({
                    putImageData(image) {
                        this.image = image;
                    },
                    getImageData() {
                        return this.image;
                    },
                    setTransform() {}
                })
            })
        },
        Worker: class {
            postMessage(message, transfer) {
                const self = { postMessage: (data) => this.onmessage({ data }) };
                vm.runInNewContext(source('app/export-worker'), { self, Blob });
                self.onmessage({ data: structuredClone(message, { transfer }) });
            }
            terminate() {}
        }
    });
    sandbox.window = sandbox;
    vm.runInContext(
        source('app/export-studio').replace(
            'G.ExportStudio =',
            'G.runFile = state => { S = state; return (S.svg ? exportSvg : exportTopics)({ t0: performance.now(), d: app().data }, world()); }; G.ExportStudio ='
        ),
        sandbox
    );
    return { run: sandbox.runFile, files, requests, marks, a };
}

test('SVG 由真实 A10 矿晕生成分层等值圈，平移后沿新接缝切开，A6 保留时令点划、实测宽度与泉眼', async (t) => {
    const d = testWorld();
    d.P.elev.fill(600);
    d.Geo.surface.marineClass.fill(0);
    const cell = d.P.W * 8 + 4;
    d.Geo.belts = [{ ...belt, name: '赤<&"山', cell }];
    t.mock.method(ctx.DistributionAtlas, 'mines', () => ({ belts: d.Geo.belts }));
    d.Geo.springs = { count: 1, cell: [cell], flow: [250], kind: [4] };
    d.Geo.rivers = { regime: Uint8Array.of(5, 1) };
    const vertices = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
    d.Hy.rivers = {
        pts: Float32Array.from(vertices.flatMap((x) => [x, 8, 3, 1, 1, 1, 1])),
        offs: Int32Array.of(0, 5, 10),
        tiers: Uint8Array.of(0, 0),
        widths: new Float32Array(10).fill(30, 0, 5)
    };
    const { run, files, requests } = exportHarness(d);
    await run({ svg: { detail: 1, mineralBelts: true, regime: true, rivers: true }, shift: 4 });
    assert.equal(requests.filter((r) => r.mineralBelts).length, 1);
    const svg = await files[0].text();
    assert.match(svg, /id="mineral-belts"/);
    assert.match(svg, /id="belt-m_0cafe1"[^>]*赤&lt;&amp;&quot;山/);
    const rings = svg
        .match(/d="([^"]+)" data-level="89"/)[1]
        .split('Z')
        .filter(Boolean);
    assert.equal(rings.length, 2);
    for (const ring of rings) {
        const xs = [...ring.matchAll(/[ML]([\d.-]+)/g)].map((m) => Number(m[1]));
        assert.ok(Math.min(...xs) >= 0 && Math.max(...xs) <= d.P.W);
        assert.ok(Math.max(...xs) - Math.min(...xs) < d.P.W / 2);
    }
    assert.match(svg, /data-level="153"/);
    assert.match(svg, /id="regime-5"[^>]*stroke-dasharray="[\d. ]+"/);
    assert.match(svg, /d="M30 8L32 8M0 8L2 8"[^>]*data-width-metres="30"/);
    assert.match(svg, /id="regime-1"[^>]*>\s*<path d="M3 8L7 8"/);
    assert.match(svg, /id="springs"/);
    assert.equal((svg.match(/data-flow="250"/g) ?? []).length, 2);
    assert.doesNotMatch(svg, /NaN|Infinity|undefined/);
    assert.equal(d.Hy.rivers.pts.length, vertices.length * 7);
    d.Geo.springs.count = 400001;
    await assert.rejects(run({ svg: { detail: 1, regime: true }, shift: 0 }), /顶点超过/);
    assert.equal(files.length, 1);
});

test('高清 PNG 通过导出台实际分条压缩，C5 四季和 D2、D3、A6 选项各自独立', async () => {
    const d = testWorld();
    const { run, files, requests, marks, a } = exportHarness(d);
    const keys = ['regime', 'geology', 'hazard', 'ocean-0', 'ocean-1', 'ocean-2', 'ocean-3'];
    for (const key of keys) {
        await run({ topics: { m: 1, picked: new Set([key]), format: 'png' }, shift: 3 });
    }
    assert.equal(requests[0].topic, 'basin');
    assert.equal(requests[0].basinMode, 'regime');
    assert.equal(requests[1].rockMode, 'grey');
    assert.equal(requests[2].hazard, 'quake');
    assert.deepEqual(
        requests.slice(3).map((r) => r.season),
        [0, 1, 2, 3]
    );
    assert.deepEqual(
        marks.map((r) => r.topic),
        requests.map((r) => r.topic)
    );
    assert.ok(marks.every((r) => r.shift === 3));
    assert.notDeepEqual(await files[4].arrayBuffer(), await files[6].arrayBuffer());
    // 2176×1088，保留实际的分条和编码。用纵向色阶检查两条交界处的 PNG Up 差分。
    a.render = async (req, callback) => {
        requests.push(req);
        const rgba = new Uint8ClampedArray(req.w * req.h * 4);
        for (let row = 0; row < req.h; row++)
            rgba.fill((row + req.y0 / req.s) % 256, row * req.w * 4, (row + 1) * req.w * 4);
        callback({ buf: rgba });
    };
    await run({ topics: { m: 68, picked: new Set(['ocean-3']), format: 'png' }, shift: 0 });
    assert.deepEqual(
        requests.slice(keys.length).map((r) => [r.topic, r.season, r.h]),
        [
            ['ocean', 3, 1024],
            ['ocean', 3, 64]
        ]
    );
    const png = Buffer.from(await files.at(-1).arrayBuffer());
    assert.equal(png.readUInt32BE(16), 2176);
    assert.equal(png.readUInt32BE(20), 1088);
    const chunks = [];
    for (let i = 8; i < png.length;) {
        const n = png.readUInt32BE(i);
        if (png.toString('ascii', i + 4, i + 8) === 'IDAT') chunks.push(png.subarray(i + 8, i + 8 + n));
        i += n + 12;
    }
    const raw = inflateSync(Buffer.concat(chunks));
    assert.equal(raw.length, (1 + 2176 * 3) * 1088);
    const seam = (1 + 2176 * 3) * 1024;
    assert.equal(raw[seam], 2);
    assert.equal(raw[seam + 1], 1);
});

test('Globe 双端懒加载沿用季节和筛选，快速换图取消旧条带，换世界回收过期位图', async () => {
    const requests = [],
        cancelled = [],
        modes = [];
    let deferred;
    const host = vm.createContext({
        DOMException,
        G: { Render: ctx.Render, GeoAtlas: ctx.GeoAtlas },
        SEASONS: ['春分', '夏至', '秋分', '冬至'],
        document: { createElement: () => ({ getContext: () => ({ drawImage() {}, setTransform() {} }) }) },
        map: { paintGeoMarks() {} },
        paintRivers: (_x, _w, regime) => modes.push(regime),
        createImageBitmap: async () => ({
            close() {
                this.closed = true;
            }
        }),
        appMain: {
            ...app,
            data: { geo, W: 1088, worldGen: 9 },
            season: 3,
            render(req) {
                requests.push(req);
                return Object.assign(deferred?.promise ?? Promise.resolve({ close() {} }), {
                    renderId: requests.length
                });
            },
            cancelRender(id) {
                cancelled.push(id);
                deferred.reject(new DOMException('取消', 'AbortError'));
                deferred = null;
            }
        }
    });
    vm.runInContext(
        [
            'let globeGen = 4;',
            section('const geoOptionsMain =', 'appMain.setGeoView ='),
            section('function globeViewMain(', 'async function sendGlobe('),
            'globalThis.list = globeList;'
        ].join('\n'),
        host
    );
    const themes = Object.fromEntries(
        host.list.map(([key, topic, label]) => [
            key,
            {
                label,
                ...host.globeViewMain(topic, key)
            }
        ])
    );
    const controls = [];
    const child = vm.createContext({
        data: { generation: 4, geoRev: geo.rev, themes },
        parent: { app: host.appMain },
        AbortController,
        structuredClone,
        status: {},
        disposed: false,
        draw() {},
        material: {},
        naturalSurface: { setTheme() {} },
        celestial: null,
        renderer: { capabilities: { getMaxAnisotropy: () => 1 } },
        THREE: {
            RepeatWrapping: 1000,
            Texture: class {
                constructor(image) {
                    this.image = image;
                }
                dispose() {
                    this.disposed = true;
                }
            }
        },
        Option: class {},
        themeSelect: { parentElement: { after() {} } },
        document: {
            createElement: () => ({
                append() {},
                add() {},
                replaceChildren() {},
                addEventListener(_type, fn) {
                    controls.push(fn);
                }
            })
        }
    });
    child.window = child;
    const entry = fs.readFileSync(path.resolve(engine, '../../src/globe/entry.js'), 'utf8');
    vm.runInContext(source('globe/globe-magic'), child);
    vm.runInContext(section('const themeTextures =', "controls.addEventListener('change', draw)", entry), child);
    themes.ocean.fields = [
        {
            key: 'season',
            label: '季节',
            choices: [
                ['0', '春分'],
                ['3', '冬至']
            ]
        }
    ];
    deferred = Promise.withResolvers();
    const old = child.selectTheme('ocean');
    assert.equal(requests[0].season, 3);
    assert.equal(requests[0].overview, true);
    themes.geology.view = { rockMode: 'grey' };
    await child.selectTheme('geology');
    await old;
    assert.deepEqual(cancelled, [1]);
    assert.ok(!themes.ocean.bitmap);
    assert.equal(requests[1].mineral, undefined);
    assert.equal(requests[1].rockMode, 'grey');
    const texture = child.material.map;
    assert.equal(texture.wrapS, 1000);
    await child.selectTheme('geology');
    assert.equal(requests.length, 2);
    assert.equal(child.material.map, texture);
    await child.selectTheme('basin');
    await child.selectTheme('regime');
    assert.deepEqual(modes, [false, true]);
    themes.hazard.view = { hazard: 'flood' };
    await child.selectTheme('hazard');
    assert.equal(requests.at(-1).hazard, 'flood');
    await child.selectTheme('ocean');
    assert.equal(texture.disposed, true);
    assert.equal(texture.image.closed, true);
    child.updateParams('ocean');
    assert.equal(controls.length, 1);
    // 切换代数后，即使浏览器已返回位图，也不能把它存入旧世界的专题缓存。
    const late = Promise.withResolvers();
    host.createImageBitmap = () => late.promise;
    const task = child.selectTheme('country');
    await new Promise((resolve) => setImmediate(resolve));
    vm.runInContext('globeGen++;', host);
    const image = {
        close() {
            this.closed = true;
        }
    };
    late.resolve(image);
    await task;
    assert.equal(image.closed, true);
    assert.ok(!themes.country.bitmap);
});

test('Globe 初始化和图形上下文恢复期间保留最后一次来自主图的季节与专题', () => {
    const entry = fs.readFileSync(path.resolve(engine, '../../src/globe/entry.js'), 'utf8');
    const selected = [];
    let receive;
    const child = vm.createContext({
        window: {
            addEventListener(name, fn) {
                if (name === 'message') receive = fn;
            }
        },
        isTrustedParent: (e) => e.trusted,
        themeSelect: {
            value: 'terrain',
            dispatchEvent() {
                selected.push([this.value, child.data.themes[this.value].view.season]);
            }
        },
        data: {
            visible: true,
            initialTheme: 'geology',
            themes: {
                geology: { view: {} },
                ocean: { viewKey: 'spring', view: { season: 0 } }
            }
        },
        celestial: null,
        contextLost: false,
        rafId: 0,
        Event,
        draw() {},
        resize() {},
        cancelTheme() {}
    });
    vm.runInContext(section('let hostVisible =', 'async function start(data)', entry), child);
    vm.runInContext(section('  hostVisible = data.visible', '  let disposed =', entry), child);
    vm.runInContext(section('  const applyHostView =', '  const onContextLost =', entry), child);
    const show = (season, trusted = true) =>
        receive({
            trusted,
            data: {
                type: 'globe-visibility',
                visible: true,
                active: 'ocean',
                views: { ocean: { viewKey: 'season-' + season, view: { season } } }
            }
        });
    receive({ trusted: true, data: { type: 'globe-visibility', visible: false } });
    show(1);
    show(3);
    show(2, false);
    assert.deepEqual(selected, []);
    vm.runInContext(section('  syncHost = applyHostView;', '  window.WorldAtlasMapLoading?.ready()', entry), child);
    assert.deepEqual(selected, [['ocean', 3]]);
    child.contextLost = true;
    show(0);
    show(2);
    assert.equal(selected.length, 1);
    child.contextLost = false;
    vm.runInContext('syncHost()', child);
    assert.deepEqual(selected.at(-1), ['ocean', 2]);
});

test('首次进入地图时搜索和编辑快捷键可用，向导、资料库和对话框打开时不穿透', async () => {
    const bridge = source('../app/engine-bridge');
    const panels = { wizard: { hidden: true }, globeWrap: { hidden: true } };
    const actions = [];
    let keydown, modal = false;
    const scope = {
        byId: (id) => panels[id] ?? null,
        document: { querySelector: () => modal, body: { classList: { contains: () => false } } },
        window: {
            addEventListener: (_, fn) => { keydown = fn; },
            Inscribe: { handleShortcut: (op) => actions.push(op) }
        },
        parent: {}, app: { tool: 'inscribe' }, Studio: {}, Timeline: {},
        send: (type, data) => actions.push(type + '/' + data.key)
    };
    vm.runInNewContext([
        section('const sheetIds =', 'function watchSheet(', bridge),
        section('async function handle(', "window.addEventListener('message'", bridge),
        section("window.addEventListener('keydown'", '})();', bridge)
    ].join('\n'), scope);
    async function shortcuts(blocked) {
        actions.length = 0;
        keydown({ key: 'k', ctrlKey: true, preventDefault: () => actions.push('prevent') });
        await scope.handle({ action: 'key-action', op: 'undo' });
        assert.deepEqual(actions, blocked ? [] : ['prevent', 'shortcut/search', 'undo']);
    }
    await shortcuts(false);
    panels.wizard.hidden = false;
    await shortcuts(true);
    panels.wizard.hidden = true;
    panels.libDesk = { hidden: false };
    await shortcuts(true);
    panels.libDesk.hidden = true;
    modal = true;
    await shortcuts(true);
    modal = false;
    await shortcuts(false);
});
