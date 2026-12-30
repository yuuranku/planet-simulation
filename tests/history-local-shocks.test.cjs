'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/geo-run.cjs');
loadEngine();

function period(year, edits = {}) {
    return {
        year,
        years: 10,
        seed: 3179,
        graph: {
            nR: 3,
            edges: [
                { a: 1, b: 2, rough: 0.9 },
                { a: 1, b: 3, sea: true }
            ]
        },
        people: () => 750000,
        urban: (r) => (r === 1 ? 500000 : 0),
        roads: [Infinity, Infinity],
        environment: [0, 1, 0, 0],
        ...edits
    };
}

function timeline(edits) {
    const dates = [];
    for (let year = 0; year < 5000; year += 10) if (HistoryCities.outbreak(period(year, edits))) dates.push(year);
    return dates;
}

test('城市灾疫 • 无城镇无事件，聚集环境影响发生年份，同种子重放不漂移', () => {
    assert.deepEqual(timeline({ urban: () => 0 }), []);
    const dates = timeline();
    assert.ok(dates.length > 0);
    assert.deepEqual(timeline(), dates);
    assert.ok(timeline({ environment: [0, 0, 0, 0] }).length < dates.length);
    assert.ok(timeline({ urban: (r) => (r === 1 ? 5000 : 0) }).length < dates.length);
});

test('城市灾疫 • 隔海无船不受波及，未开道路与已开道路有别，医药减轻损失', () => {
    const [year] = timeline();
    const sample = (edits) => HistoryCities.outbreak(period(year, edits));
    const without = sample();
    assert.equal(without.origin, 1);
    assert.equal(without.impact[3], 0);
    assert.ok(without.impact[1] > without.impact[2]);
    assert.deepEqual(sample({ roads: [year + 1, Infinity] }), without);
    assert.ok(sample({ roads: [year, Infinity] }).impact[2] > without.impact[2]);
    const shipment = { from: 1, to: 3, received: 2 };
    const voyage = (goods) => sample({ trade: { goods, food: [], minerals: [] } });
    assert.ok(voyage([shipment]).impact[3] > 0);
    assert.equal(voyage([{ ...shipment, received: 0 }]).impact[3], 0);
    assert.deepEqual(voyage([shipment, shipment]), voyage([shipment]));
    const local = { owners: [-1, 0, 0, 0], food: [], goods: [], domestic: [shipment], minerals: [] };
    const archived = TradeAtlas.archive(local, true);
    assert.equal(archived.domestic, undefined);
    assert.deepEqual(sample({ trade: archived }), without);
    assert.deepEqual(sample({ trade: local }), voyage([shipment]));
    assert.deepEqual(sample({ trade: { ...local, goods: [shipment] } }), voyage([shipment]));
    const care = sample({ supply: { waterGap: [0, 0, 0, 0], healthGap: [0, 0, 1, 1] } });
    assert.ok(care.impact[1] < without.impact[1]);
    assert.equal(care.impact[2], without.impact[2]);
});

test('城市灾疫 • 人物足迹能查到实际受影响的地区，未受影响的邻区无记录', () => {
    const history = { nR: 3, cities: [], events: [{ kind: 'plague', time: 180, r: 1, regions: [1, 2], text: '大疫' }] };
    const lookup = (r) => HistoryQuery.effects(history, r, 170, 190);
    assert.equal(lookup(1).length, 1);
    assert.deepEqual(lookup(1), lookup(2));
    assert.deepEqual(lookup(3), []);
});
