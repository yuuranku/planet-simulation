'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

global.self = global;
require('../site/engine/data/works.js');
require('../site/engine/core/history/works-sim.js');

const noop = () => {};
const owner = new Int16Array(5);
function model(secondBasin = 1) {
    // 1、2 有同一条（或分属不同流域的）大河，3 临海且只有海啸危险，4 为无河内陆。
    const R = {
        nR: 4,
        regionOf: Int32Array.of(1, 2, 3, 4),
        cx: [0, 1, 3, 5, 7],
        cy: [0, 1, 1, 1, 1],
        edges: [{ a: 1, b: 2, sea: 0 }],
        off: [0, 0, 1, 2, 2, 2],
        nbr: [2, 1],
        eid: [0, 0],
        river: [0, 4, 4, 0, 0],
        arid: [0, 1, 1, 1, 1],
        semiArid: [0, 0, 0, 0, 0],
        coast: [0, 0, 0, 1, 0]
    };
    const elev = new Float32Array(16).fill(70);
    elev[4] = -25;
    elev[12] = 8;
    const marineClass = new Uint8Array(16);
    marineClass[4] = 1;
    const basinId = new Uint8Array(16);
    basinId[0] = 1;
    basinId[2] = secondBasin;
    const terrain = {
        P: { elev },
        Hy: { basinId, rivers: { cells: [0, 2], offs: [0, 1, 2], pts: new Float32Array(14).fill(200) } }
    };
    const geo = {
        geoV: 2,
        identity: { W: 8, H: 2, cW: 4, cH: 1 },
        surface: { marineClass },
        canals: { count: 0 },
        springs: { count: 0 },
        rivers: { count: 2, regime: [3, 3] },
        coarse: { hazard: { cyclone: [0, 0, 0, 0], tsunami: [0, 0, 200, 0] } },
        regionSummary: { sedimentRisk: [0, 1, 0, 0, 0] }
    };
    const sim = HistoryWorksSim.create({
        R,
        h: { seed: 24, histV: 4, W: 4, H: 1 },
        P: [{ id: 0, n: 4, cap: 1, died: null, coh: 1 }],
        D: {},
        opt: { geo, fullTerrain: terrain, wonderSurvival: 'low' }
    });
    function add(proto, regions, state = 'active') {
        const seq = sim.exportRaw().length + 1;
        const seg = {
            sourceId: 's' + seq,
            builderP: 0,
            ownerNow: 0,
            regions,
            state,
            edges: [],
            log: [],
            targetDone: 50
        };
        sim.exportRaw().push({ seq, proto, segs: [seg] });
        return seg;
    }
    return { sim, add };
}
function check(sim, r, kind, expected, protos = []) {
    const details = sim.protection(r, kind);
    assert.ok(Math.abs(1 - sim.disasterFactor(r, kind) - expected) < 1e-6);
    if (!expected) return assert.equal(details, undefined);
    assert.equal(details.r, r);
    assert.equal(details.reduction, 1 - sim.disasterFactor(r, kind));
    assert.deepEqual(details.protos, protos);
}

test('河堤、海塘与渠系只保护所在地，按灾种与实际完工时点减损', () => {
    const { sim, add } = model();
    add('work-levee', [1, 4], 'build');
    add('work-seawall', [3, 1], 'build');
    add('work-irrigation', [2, 4], 'build');
    sim.finish(49.75, owner, noop);
    check(sim, 1, 'flood', 0);
    check(sim, 3, 'cyclone', 0);
    check(sim, 2, 'drought', 0);
    const events = [];
    for (const date of [50, 50.25]) sim.finish(date, owner, (...args) => events.push(args));
    assert.equal(events.length, 3);
    check(sim, 1, 'flood', 0.5, ['work-levee']);
    check(sim, 2, 'drought', 0.42, ['work-irrigation']);
    check(sim, 2, 'flood', 0.18, ['work-irrigation']);
    check(sim, 3, 'tsunami', 0.42, ['work-seawall']);
    check(sim, 3, 'cyclone', 0.42, ['work-seawall']);
    check(sim, 1, 'cyclone', 0);
    check(sim, 3, 'flood', 0);
    check(sim, 4, 'flood', 0);
    check(sim, 4, 'drought', 0);
    for (const kind of ['quake', 'volcano', 'blizzard', 'arcane', 'locust', 'famine'])
        for (const r of [1, 2, 3]) check(sim, r, kind, 0);
});

test('渠系立项限定在同流域的真实引水河段，不能隔分水岭延伸', () => {
    const prior = DataWorks.PROTOS;
    try {
        DataWorks.PROTOS = [DataWorks.BY_ID['work-irrigation']];
        for (const basin of [1, 2]) {
            const { sim } = model(basin);
            const st = {
                owner,
                alivePs: [0],
                cs: [8],
                sg: new Int8Array(5),
                ptype: ['agrarian'],
                has: () => true,
                ev: noop,
                bigCity: () => 0,
                popOf: () => 200000,
                TICK: 20,
                nomadAt: () => false,
                looseAt: () => false
            };
            for (let year = 0; year < 1000 && !sim.exportRaw().length; year += 20) sim.step(year, st);
            const seg = sim.exportRaw()[0].segs[0];
            assert.equal(seg.geoCell, 0);
            assert.deepEqual(seg.regions, basin === 1 ? [1, 2] : [1]);
            sim.finish(seg.targetDone, owner, noop);
            check(sim, 2, 'drought', basin === 1 ? 0.42 : 0, ['work-irrigation']);
        }
    } finally {
        DataWorks.PROTOS = prior;
    }
});

test('同类续修不重复减灾，异类合计受限，战损失修和修复当期生效', () => {
    const { sim, add } = model();
    const levee = add('work-levee', [1]);
    const extra = add('work-levee', [1], 'decay');
    sim.finish(80, owner, noop);
    check(sim, 1, 'flood', 0.5, ['work-levee']);
    sim.onSack(81, 1, noop);
    assert.equal(levee.state, 'decay');
    check(sim, 1, 'flood', 0.5 * 0.45, ['work-levee']);
    extra.state = 'ruin';
    levee.state = 'active';
    add('work-dam', [1]);
    sim.finish(82, owner, noop);
    check(sim, 1, 'flood', 0.65, ['work-levee', 'work-dam']);
    const adopted = add('work-irrigation', [2], 'build');
    adopted.log.push([90, 'build', '后朝接手续建']);
    sim.finish(88, owner, noop);
    check(sim, 2, 'drought', 0);
    sim.finish(96, owner, noop);
    assert.equal(adopted.done, 90);
    check(sim, 2, 'drought', 0.42, ['work-irrigation']);
});

test('同场灾害多处决口分别记损，每个受灾保护区只结算一次次生伤亡', () => {
    const { sim, add } = model();
    const segments = [
        add('work-levee', [1, 2], 'decay'),
        add('work-dam', [1], 'decay'),
        add('work-irrigation', [1], 'decay')
    ];
    const wall = add('work-seawall', [3], 'decay');
    sim.finish(99, owner, noop);
    const before = sim.protection(1, 'flood');
    const fact = {
        eventId: 'd_100_flood_1',
        dk: 'flood',
        sourceRegion: 1,
        affectedRegions: [1, 4],
        regionalSeverity: [1, 0.5],
        severity: 1,
        occurredAt: 100.75
    };
    const events = [],
        deaths = [],
        unrest = new Float32Array(5);
    const apply = () =>
        sim.onDisaster(
            fact,
            (...args) => events.push(args),
            (...args) => {
                deaths.push(args);
                return 12;
            },
            unrest
        );
    assert.equal(apply(), 12);
    assert.equal(apply(), 0);
    assert.deepEqual(before.protos, ['work-levee', 'work-dam', 'work-irrigation']);
    assert.equal(events.length, segments.length);
    for (const [i, [year, name, m]] of events.entries()) {
        assert.equal(year, fact.occurredAt);
        assert.equal(name, 'workBreach');
        assert.equal(m.eventId, fact.eventId);
        assert.equal(m.workSegmentId, segments[i].sourceId);
        assert.deepEqual(m.regions, [1]);
        assert.equal(segments[i].state, 'breach');
    }
    assert.deepEqual(deaths, [[1, 0.022, 'disaster', fact.occurredAt, fact]]);
    assert.deepEqual(unrest, Float32Array.of(0, 0.12, 0, 0, 0));
    check(sim, 1, 'flood', 0);
    check(sim, 1, 'drought', 0);
    assert.equal(wall.state, 'decay');
    check(sim, 3, 'cyclone', 0.42 * 0.45, ['work-seawall']);
});

test('同年先旱后竣工再旱，只减一次直接灾损，编年与 H11 仅在受益区显示防护', () => {
    const fs = require('node:fs'),
        path = require('node:path'),
        vm = require('node:vm');
    const read = (f) => fs.readFileSync(path.join(__dirname, '../site/engine', f), 'utf8');
    const section = (source, from, to) => {
        const start = source.indexOf(from),
            end = source.indexOf(to, start + from.length);
        assert.ok(start >= 0 && end > start, from);
        return source.slice(start, end);
    };
    const { sim, add } = model();
    const canal = add('work-irrigation', [1, 2], 'build');
    canal.targetDone = 100.25;
    const facts = [100, 100.5].map((occurredAt, i) => ({
        dk: 'drought',
        eventId: 'd_100_drought_' + i,
        sourceRegion: 1,
        affectedRegions: [1, 2, 4],
        regionalSeverity: [1, 1, 1],
        severity: 1,
        occurredAt
    }));
    const events = [],
        losses = [];
    const scope = {
        geoPol: {},
        geoClimatePol: null,
        geoSummaryPol: { hazardExposure: { drought: [0, 1, 0, 1, 1] } },
        worksSim: sim,
        owner,
        events,
        G: { DataWorks },
        PPol: [{}],
        RPol: { nature: {} },
        h: { seed: 24 },
        opt: {},
        TICK: 10,
        E: 500,
        disasterPressurePol: new Float32Array(5),
        famine: new Float32Array(5),
        lastFam: new Float32Array(5),
        unrest: new Float32Array(5),
        disasterCausePol: { drought: 'disaster' },
        cityIn: [[], [], [], [], []],
        human: { total: () => 100 },
        carryOf: () => 100,
        sampleDisastersPol: () => facts,
        harvestDisasterPol: () => null,
        mulberry32Pol: () => () => 0.5,
        nameAt: () => '齐',
        toll: () => '',
        shock(r, frac) {
            losses.push([r, frac]);
            return 0;
        },
        ev(year, kind, data) {
            if (kind === 'disaster') events.push({ year, kind, ...data });
        }
    };
    const polity = read('core/history/polity.js');
    const rows = vm.runInNewContext(
        [
            section(polity, 'function settleDisastersPol(', 'function unrestStep('),
            'settleDisastersPol(100);',
            section(polity, 'const disasterWordsPol =', 'function warTable('),
            'texts'
        ].join('\n'),
        scope
    );
    assert.deepEqual(
        losses.map(([r]) => r),
        [1, 4, 1, 4]
    );
    assert.ok(Math.abs(losses[2][1] / losses[0][1] - 0.58) < 1e-6);
    assert.equal(losses[3][1], losses[1][1]);
    assert.equal('protection' in rows[0], false);
    assert.equal(rows[1].protection.length, 1);
    assert.equal(rows[1].protection[0].r, 1);
    assert.match(rows[1].text, /灌溉渠系.*42%/);
    const tip = section(read('app/timeline.js'), 'function tip(g)', 'let stateName =');
    const block = tip.slice(tip.indexOf('if (layer === "disaster")'));
    function hover(r) {
        const info = [];
        vm.runInNewContext(block, {
            G: { DataWorks },
            r,
            layer: 'disaster',
            disasterSpan: 50,
            tlApp: { data: {} },
            impacts: new Map([[r, { event: rows[1], peak: 1, count: 2 }]]),
            dateLabel: () => '',
            disasterName: () => '旱灾',
            put: (_group, _label, value) => info.push(value)
        });
        return info.join(' ');
    }
    assert.match(hover(1), /灌溉渠系.*42%/);
    assert.doesNotMatch(hover(4), /灌溉渠系|42%/);
});
