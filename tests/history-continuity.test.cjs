'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const run = require('./helpers/geo-run.cjs');

run.loadEngine();

test('国家沿革、灾后恢复和经济纪事可追溯到当期制度、受灾地区与同年账本', () => {
    const resourceLibraries = ResourceRules.defaults();
    const w = run.generate(362986652, 2, {
        W: 240, H: 120, radius: 2200, countries: 15, cultures: 7, era: 2, endYear: 3550,
        histV: 4, climateV: 9, resourceLibraries
    }, false, true);
    const { polities, events, human } = w.Hc.Pol;
    const frames = new Map(human.economy.trade.frames.filter(f => f.census).map(f => [f.year, f]));
    const disasters = new Map(events.filter(e => e.kind === 'disaster').map(e => [e.eventId, e]));
    const warnings = new Set(), reports = new Set();
    const cases = ['institution', 'tradeImport', 'stockPressure', 'disasterRecovery', 'restoreOrder'];
    for (const kind of cases) {
        const group = events.filter(e => e.kind === kind);
        assert.ok(group.length, kind);
        assert.ok(w.history.events.some(e => e.kind === kind), '时间轴缺少' + kind);
        for (const e of group) {
            assert.doesNotMatch(e.text, /undefined|NaN|\[object Object\]/);
            for (const id of [e.p, e.q]) {
                if (id == null) continue;
                const q = polities[id];
                assert.ok(q.born <= e.year && (q.died === null || e.year < q.died), JSON.stringify(e));
            }
            if (kind === 'institution') {
                const gov = polities[e.p].gov;
                const i = gov.findIndex(row => row[0] === e.year && row[4].id === e.after);
                assert.ok(i > 0);
                assert.equal(gov[i - 1][4].id, e.before);
                assert.notEqual(e.before, e.after);
                assert.ok(e.text.includes(gov[i][4].name));
            } else if (kind === 'disasterRecovery') {
                const cause = disasters.get(e.sourceEventId);
                assert.ok(cause.occurredAt < e.year && cause.affectedRegions.includes(e.r));
                assert.ok(e.population > 0);
            } else if (kind === 'tradeImport') {
                const rows = TradeAtlas.settle(frames.get(e.year), resourceLibraries).filter(s => s.to === e.p);
                const total = rows.reduce((a, s) => a + s.value, 0);
                assert.ok(rows.some(s => s.from === e.q && s.good === e.good && s.mode === e.mode &&
                    Math.round(100 * s.value / total) === e.share && s.value >= total / 2));
            } else if (kind === 'stockPressure') {
                const report = [e.year, e.p, e.renewable].join('/');
                assert.ok(!reports.has(report) && e.reserves.length > 0);
                reports.add(report);
                const { rows } = polities[e.p].resourceStocks.find(f => f.year === e.year);
                for (const {id, label, remaining} of e.reserves) {
                    const key = [e.p, id].join('/');
                    assert.ok(!warnings.has(key));
                    warnings.add(key);
                    const stock = rows.find(s => s.id === id);
                    assert.ok(e.text.includes(label) && remaining >= 0 && remaining <= 0.25);
                    assert.equal(e.renewable, stock.regeneration !== undefined);
                    assert.ok(stock.quantity > (stock.regeneration ?? 0));
                }
            }
        }
    }
    assert.ok(warnings.size > reports.size, '同国同期同类储量预警应合并');
    for (const kind of ['house', 'annex', 'dynasty', 'split']) assert.ok(events.some(e => e.kind === kind), kind);
});

test('前近代跨月交接最多两位选侯共主，中兴与再统一要有实际领土恢复', () => {
    const state = Config.defaults();
    state.a.age = 'early-modern';
    state.a.states = 'medium';
    state.seed = 822507608;
    const w = run.generate(state.seed, 3, {
        ...Config.toCfg(state), W: 352, H: 176, radius: 3000, countries: 40, cultures: 9
    }, false, true);
    const { polities, events } = w.Hc.Pol;
    const changes = new Map();
    const mark = (month, step) => changes.set(month, (changes.get(month) || 0) + step);
    for (const q of polities) {
        for (const [i, g] of q.gov.entries()) {
            if (g[4].id !== 'elective' && g[4].structure !== 'confederation') continue;
            const end = q.gov[i + 1]?.[0] ?? q.died ?? w.Hc.D.E + 1;
            assert.ok(end >= g[0]);
            mark(g[0], 1);
            mark(end, -1);
        }
    }
    let active = 0, peak = 0;
    for (const [year, delta] of [...changes].sort(([a], [b]) => a - b)) {
        active += delta;
        assert.ok(active >= 0 && active <= 2, year + ' 年同时有 ' + active + ' 个选侯共主');
        peak = Math.max(peak, active);
    }
    assert.ok(peak > 0);
    assert.equal(active, 0);
    const revived = events.filter(e => e.kind === 'revival');
    const reunited = events.filter(e => e.kind === 'reunionWon');
    assert.ok(revived.length && reunited.length);
    for (const e of revived) {
        assert.ok(events.some(t => t.p === e.p && t.kind === 'wane' && t.year < e.year));
        assert.ok(e.trough <= 0.6 * e.priorPeak);
        assert.ok(e.recovered >= 0.75 * e.priorPeak && e.recovered >= e.trough + 2);
    }
    for (const e of reunited) {
        assert.ok(e.regions.includes(e.r));
        assert.equal(new Set(e.regions).size, e.recovered);
        assert.ok(e.recovered >= Math.ceil(0.7 * e.formerExtent));
    }
    for (const kind of ['reunionWon', 'revival']) assert.ok(w.history.events.some(e => e.kind === kind));
});
