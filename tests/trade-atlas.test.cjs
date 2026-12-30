const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const test = require('node:test');
const run = require('./helpers/geo-run.cjs');
run.loadEngine();
require('../site/engine/app/trade-view.js');

const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-7, `${a} ≠ ${b}`);
test('贸易地图 • 年份、货物、运输方式与工人线程、供需账按期一致', () => {
    const world = run.generate(
        419,
        3,
        // 该终年设置有矿产结余出口，覆盖粮食、货物、矿产三类真实成交。
        { endYear: 3800, countries: 16, speciesLibraries: HumanRules.SPECIES, resourceLibraries: ResourceRules.defaults() },
        false,
        true
    );
    const economy = world.Hc.Pol.human.economy;
    const frames = economy.trade.frames;
    const latest = frames.at(-1);
    assert.ok(frames.length > 1);
    assert.equal(new Set(frames.map((f) => f.year)).size, frames.length);
    const settled = (frame, group) =>
        TradeAtlas.settle(frame, world.cfg.resourceLibraries).filter((t) => group === 'all' || t.group === group);
    for (const tradeGroup of ['all', 'food', 'goods', 'minerals']) {
        const { panel } = TradeAtlas.display(world, { tradeGroup });
        assert.equal(panel.year, latest.year);
        const peak = frames.find((f) => f.year === panel.peak);
        const records = settled(peak, tradeGroup);
        assert.ok(records.length > 0, `第${peak.year}年缺少 ${tradeGroup} 成交样本`);
        for (const tradeMode of ['any', 'road', 'sea']) {
            const options = { tradeGroup, tradeMode, tradeYear: peak.year };
            const data = TradeAtlas.display(world, options);
            const flows = records.filter((f) => tradeMode === 'any' || f.mode === tradeMode);
            assert.equal(data.panel.unit, '全球占比');
            assert.equal(data.panel.physicalUnit, undefined);
            assert.equal(data.panel.price, undefined);
            close(data.panel.sent, data.panel.received);
            close(
                data.panel.received,
                flows.reduce((s, f) => s + f.value, 0)
            );
            close(
                data.panel.loss,
                flows.reduce((s, f) => s + f.loss, 0)
            );
            const { countries, leaders } = data.panel;
            close(
                data.panel.sent,
                countries.reduce((s, c) => s + c.exports, 0)
            );
            close(
                data.panel.received,
                countries.reduce((s, c) => s + c.imports, 0)
            );
            assert.equal(new Set(countries.map((c) => c.id)).size, countries.length);
            assert.deepEqual(leaders, countries.slice(0, 6));
            for (const f of flows) assert.ok(f.loss >= 0 && f.quantity > 0 && f.value >= 0);
            let worker;
            TerrainWorkerShim.handle({ type: 'tradeMap', id: 26, ...options }, (m) => {
                if (m.type === 'tradeMap') worker = m.data;
            });
            assert.deepEqual(worker, data);
        }
        const sample = records.find((f) => f.value > 0);
        const options = { tradeGroup, tradeYear: peak.year, tradeGood: sample.good };
        const filtered = TradeAtlas.display(world, options);
        const shipments = records.filter((f) => f.good === sample.good);
        close(
            filtered.panel.received,
            shipments.reduce((s, f) => s + f.value, 0)
        );
        const origin = TradeAtlas.country(world, options, peak.owners.indexOf(sample.from));
        const sameCountry = shipments.filter((f) => f.from === sample.from);
        close(
            origin.exports,
            sameCountry.reduce((s, f) => s + f.value, 0)
        );
        const destination = TradeAtlas.country(world, options, peak.owners.indexOf(sample.to));
        assert.equal(destination.id, sample.to);
        assert.equal(destination.color.length, 3);
        assert.ok(destination.color.every(Number.isFinite));
        const busiest = filtered.panel.countries.reduce((a, b) => (a.partners > b.partners ? a : b));
        const focused = TradeAtlas.display(world, { ...options, tradeCountry: busiest.id }).panel;
        assert.equal(focused.leaders.length, busiest.partners);
        assert.equal(new Set(focused.leaders.map((c) => c.id)).size, busiest.partners);
        close(
            busiest.exports,
            focused.leaders.reduce((s, c) => s + c.exports, 0)
        );
        close(
            busiest.imports,
            focused.leaders.reduce((s, c) => s + c.imports, 0)
        );
    }
    const firstCensus = frames.find((f) => f.census);
    assert.ok(firstCensus);
    const decade = frames.find((f) => !f.census && f.year > firstCensus.year);
    assert.ok(decade);
    assert.equal(
        TradeAtlas.display(world, { tradeGroup: 'goods', tradeYear: decade.year }).panel.year,
        frames.filter((f) => f.census && f.year < decade.year).at(-1).year
    );
    let sent = 0,
        received = 0;
    for (let r = 1; r < latest.owners.length; r++) {
        const row = ResourceBalance.detail(world, r, 'needs', '');
        if (!row) continue;
        sent += row.goodsExport;
        received += row.goodsImport;
        const fuel = ResourceBalance.detail(world, r, 'needs', 'fuel');
        assert.equal(fuel.needFactor, economy.needFactors.fuel[r]);
    }
    // 供需账仍按发出、到货的实物分别记账，地图结算使用到货价值。
    close(
        sent,
        latest.goods.reduce((s, f) => s + f.sent, 0)
    );
    close(
        received,
        latest.goods.reduce((s, f) => s + f.received, 0)
    );
});

function shipment(from, to, sent, received, mode) {
    return { good: '@food', from, to, sent, received, days: 7, mode, edge: -1 };
}

function tradeWorld() {
    const frame = {
        year: 200,
        owners: Int32Array.of(-1, 0, 1, 0, 2, 3),
        census: true,
        food: [
            shipment(1, 2, 80, 75, 'road'),
            shipment(3, 2, 30, 25, 'sea'),
            shipment(2, 1, 44, 40, 'sea'),
            shipment(4, 3, 60, 55, 'road'),
            shipment(2, 5, 300, 290, 'sea'),
            shipment(5, 4, 180, 175, 'road'),
            // 排除国内运输、无主地和未交付货运。
            shipment(1, 3, 17, 15, 'road'),
            shipment(0, 1, 20, 15, 'road'),
            shipment(4, 1, 3, 0, 'sea')
        ],
        goods: [],
        minerals: []
    };
    const current = {
        ...frame,
        year: 300,
        owners: Int32Array.of(-1, 0, 0, 1, 2, 3),
        food: [shipment(2, 3, 12, 10, 'sea')]
    };
    const trade = { links: [], frames: [frame, { ...frame, year: 220 }, current] };
    return {
        Cv: {
            countries: [
                { fromHistory: 1, name: '今乙', lx: 15, ly: 8 },
                { fromHistory: 0, name: '今甲', lx: 0, ly: 4 }
            ]
        },
        Hc: {
            Pol: {
                polities: [
                    {
                        names: [
                            [100, '甲'],
                            [205, '新甲']
                        ]
                    },
                    { names: [[190, '乙']] },
                    { names: [[100, '丙']] },
                    { names: [[100, '丁']] }
                ],
                human: { economy: { trade } }
            }
        }
    };
}

test('贸易地图 • 物资和矿产按单价折算，同一物品兼作口粮时按成交值合并，运损另列', () => {
    const world = tradeWorld();
    const items = ResourceRules.defaults();
    const priced = (id, anchorValue, needs) => ({
        ...items.find((item) => item.id === id),
        anchorValue,
        needs
    });
    const library = [
        priced('wheat', 2, { food: 100 }),
        priced('fruit', 4, { food: 50, luxury: 50 }),
        priced('wool', 0.2, { clothing: 100 }),
        priced('iron', 4.5, { tools: 100 })
    ];
    world.cfg = { resourceLibraries: library };
    const trade = world.Hc.Pol.human.economy.trade;
    const frame = {
        ...trade.frames[0],
        food: [shipment(1, 2, 120, 100, 'road')],
        foodMix: {
            1: [
                { good: 'wheat', amount: 0.02 },
                { good: 'fruit', amount: 0.01 }
            ]
        },
        goods: [
            { ...shipment(1, 2, 10, 8, 'sea'), good: 'fruit' },
            { ...shipment(2, 1, 50, 40, 'road'), good: 'wool' }
        ],
        minerals: [{ ...shipment(1, 2, 8, 6, 'road'), good: 'iron' }]
    };
    trade.frames = [frame];
    // 100 人年粮包含 2 份麦和 1 份果；再加 8 份用于其他用途的果，合计 9 份。
    const ledger = TradeAtlas.settle(frame, library);
    const wheat = ledger.find((t) => t.good === 'wheat');
    close(wheat.quantity, 2);
    close(wheat.value, 4);
    close(wheat.loss, 0.8);
    const display = (selection) => TradeAtlas.display(world, selection).panel;
    const all = display({});
    assert.equal(all.group, 'all');
    assert.equal(all.items.filter((x) => x.id === 'fruit').length, 1);
    close(all.sent, 75);
    close(all.received, 75);
    close(all.loss, 20.6);
    assert.equal(TradeView.amount(all, 15), '20%');
    assert.equal(TradeView.loss(all), '21.55%');
    close(display({ tradeGood: 'fruit' }).received, 36);
    close(display({ tradeGroup: 'food', tradeGood: 'fruit' }).received, 4);
    close(display({ tradeGroup: 'goods', tradeGood: 'fruit' }).received, 32);
    close(display({ tradeGroup: 'minerals' }).received, 27);
    close(display({ tradeGood: 'wool' }).received, 8);
    const wool = display({ tradeGood: 'wool' });
    const unit = library.find((item) => item.id === 'wool').unit;
    assert.equal(wool.unit, unit + '/年');
    assert.equal(wool.physicalUnit, unit);
    assert.equal(wool.price, 0.2);
    assert.equal(TradeView.amount(wool, wool.received), '40 ' + unit + '/年');
    close(display({ tradeMode: 'road' }).received, 43);
    close(display({ tradeMode: 'sea' }).received, 32);
    const origin = display({ tradeCountry: 0 }).focus;
    close(origin.exports, 67);
    close(origin.imports, 8);
});

test('贸易地图 • 国别总账按当期边界汇总，聚焦编号 0 后双向多笔货运合并为一位伙伴', () => {
    const world = tradeWorld();
    const options = { tradeGroup: 'food', tradeYear: 200 };
    const { panel } = TradeAtlas.display(world, options);
    assert.equal(panel.sent, 660);
    assert.equal(panel.received, 660);
    assert.equal(panel.loss, 34);
    assert.deepEqual(
        panel.countries.map((c) => [c.name, c.exports, c.imports]),
        [
            ['丁', 175, 290],
            ['乙', 330, 100],
            ['丙', 55, 175],
            ['甲', 100, 95]
        ]
    );
    assert.equal(panel.focus, undefined);
    assert.deepEqual(TradeAtlas.country(world, options, 2).color, [22, 121, 116]);
    const selected = { ...options, tradeCountry: 0 };
    const { focus, leaders } = TradeAtlas.display(world, selected).panel;
    assert.equal(focus.id, 0);
    assert.equal(focus.main, '乙');
    assert.equal(focus.partners, 2);
    assert.equal(focus.exports - focus.imports, 5);
    assert.deepEqual(leaders, [
        { id: 1, name: '乙', exports: 100, imports: 40 },
        { id: 2, name: '丙', exports: 0, imports: 55 }
    ]);
    assert.deepEqual(TradeAtlas.country(world, selected, 3).color, [50, 73, 97]);
    // 乙在全球净出口，但向甲净买入。丙则相反。丁与甲没有往来。
    assert.deepEqual(TradeAtlas.country(world, selected, 2).color, [188, 89, 59]);
    const [red, green] = TradeAtlas.country(world, selected, 4).color;
    assert.ok(green > red);
    assert.deepEqual(TradeAtlas.country(world, selected, 5).color, [235, 231, 220]);
    assert.deepEqual(TradeAtlas.display(world, { ...options, tradeCountry: 1 }).panel.leaders, [
        { id: 3, name: '丁', exports: 290, imports: 0 },
        { id: 0, name: '甲', exports: 40, imports: 100 }
    ]);
});

test('贸易地图 • 陆路与海运筛选同步影响总账、伙伴排名和净额', () => {
    const world = tradeWorld();
    const options = { tradeGroup: 'food', tradeYear: 200, tradeCountry: 0 };
    const road = TradeAtlas.display(world, { ...options, tradeMode: 'road' }).panel;
    assert.deepEqual([road.sent, road.received, road.loss], [305, 305, 15]);
    assert.deepEqual(road.leaders, [
        { id: 1, name: '乙', exports: 75, imports: 0 },
        { id: 2, name: '丙', exports: 0, imports: 55 }
    ]);
    const sea = TradeAtlas.display(world, { ...options, tradeMode: 'sea' }).panel;
    assert.deepEqual([sea.sent, sea.received, sea.loss], [355, 355, 19]);
    assert.deepEqual(sea.leaders, [{ id: 1, name: '乙', exports: 25, imports: 40 }]);
    assert.equal(sea.focus.exports - sea.focus.imports, -15);
    assert.equal(sea.focus.partners, 1);
    assert.deepEqual(sea.countries.find((c) => c.id === 1).color, [22, 121, 116]);
});

test('贸易地图 • 首次采样前无成交，历史沿用当期国界与国号，现今按历史编号匹配地图国家', () => {
    const world = tradeWorld();
    const at = (year) => ({ tradeGroup: 'food', tradeYear: year, tradeCountry: 0 });
    const before = TradeAtlas.display(world, at(199)).panel;
    assert.equal(before.year, 199);
    assert.deepEqual([before.sent, before.received], [0, 0]);
    assert.deepEqual(before.countries, []);
    assert.deepEqual(before.leaders, []);
    assert.equal(before.focus, undefined);
    assert.equal(TradeAtlas.country(world, at(199), 1), undefined);
    const old = TradeAtlas.display(world, at(219)).panel;
    assert.equal(old.year, 200);
    assert.equal(old.focus.name, '甲');
    assert.equal(old.focus.x, undefined);
    assert.equal(TradeAtlas.country(world, at(219), 2).name, '乙');
    assert.equal(TradeAtlas.display(world, at(220)).panel.focus.name, '新甲');
    const current = TradeAtlas.country(world, { tradeGroup: 'food' }, 2);
    assert.deepEqual([current.id, current.name, current.x, current.y], [0, '今甲', 0, 4]);
    assert.equal(current.exports, 10);
    const empty = TradeAtlas.display(world, { tradeGroup: 'food', tradeMode: 'road', tradeCountry: 0 }).panel;
    assert.deepEqual(empty.countries, []);
    assert.equal(empty.focus, undefined);
});

test('历史 H12 • 回放只用当期或更早的账目，切换口粮与全品类时分别按有效期次推进', () => {
    const timeline = fs.readFileSync(require.resolve('../site/engine/app/timeline.js'), 'utf8');
    const start = timeline.indexOf('let tradeFilterTl =');
    const end = timeline.indexOf('function disasterLegend()', start);
    assert.ok(start > 0 && end > start);
    const H = tradeWorld().Hc.Pol;
    const frames = H.human.economy.trade.frames;
    frames[1].census = false;
    const sandbox = {
        H,
        TradeAtlas,
        TradeView,
        tlApp: { data: { cfg: { resourceLibraries: [] } }, map: { draw() {} } },
        tlDollar: () => ({}),
        layer: 'trade',
        year: 0,
        dirty: false,
        escTl: String,
        unpre: String
    };
    vm.runInNewContext(
        timeline.slice(start, end) +
            `
            function renderLegendTl(){ return tradeLegendTl(); }
            function read(time){
                year = time;
                const legend = renderLegendTl();
                return {
                    legend,
                    frame: tradeFrameTl,
                    next: tradeNextYearTl(tradePanelTl.years, time, 1),
                    count: tradeCountriesTl.size,
                    focus: tradePanelTl.focus
                };
            }
            `,
        sandbox
    );
    assert.match(sandbox.read(199).legend, /首期记录在第 200 年/);
    assert.equal(sandbox.read(199).count, 0);
    assert.equal(sandbox.read(199).next, 200);
    assert.equal(sandbox.read(221).frame, frames[0]);
    assert.match(sandbox.read(221).legend, /出口占比/);
    assert.doesNotMatch(sandbox.read(221).legend, /锚点/);
    assert.equal(sandbox.read(221).next, 300);
    sandbox.changeTradeTl('group:food');
    assert.equal(sandbox.read(200).next, 220);
    assert.equal(sandbox.read(221).frame, frames[1]);
    sandbox.changeTradeTl('country:0');
    assert.equal(sandbox.read(221).focus.name, '新甲');
    assert.equal(sandbox.read(201).focus.name, '甲');
    sandbox.changeTradeTl('group:all');
    assert.equal(sandbox.read(221).frame, frames[0]);
    assert.equal(sandbox.read(300).next, 300);
    assert.equal(sandbox.read(300).frame, frames[2]);
    assert.equal(sandbox.read(199).frame, undefined);
    assert.equal(sandbox.read(199).count, 0);
});
