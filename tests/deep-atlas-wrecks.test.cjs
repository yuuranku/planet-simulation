/* 合成海床上两条海路交于 (4, 4)。固定种子使第 130、290 年在高风险方向命中。 */
'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
require('./helpers/geo-run.cjs').loadEngine();

function shipment(lane, from = 1, to = 2) {
    return { lane, mode: 'sea', from, to, sent: 100, received: 98 };
}

function frame(year, rows) {
    return { year, owners: Int32Array.of(-1, 0, 1, 0, 1), food: [], goods: [], minerals: [], ...rows };
}

function seabed(frames, { swap = false, reverse = false, endYear = 360 } = {}) {
    const W = 32,
        H = 16,
        cW = W / 2,
        cH = H / 2,
        n = W * H;
    const cfg = {
        ...Config.toCfg(Config.defaults()),
        seed: 419,
        radius: 1000,
        endYear,
        geoV: 2,
        magic: { seed: 37, enabled: true, seabed: true, aquatic: true }
    };
    const lanes = [
        { id: 'sea0', kind: 'sea', year: 100, lines: [Float32Array.of(5, 9, 9, 9, 13, 9)], forward: 0, reverse: 1 },
        { id: 'sea1', kind: 'sea', year: 100, lines: [Float32Array.of(9, 5, 9, 9, 9, 13)], forward: 2, reverse: 3 }
    ];
    const transport = {
        fromRegion: Uint32Array.of(1, 2, 1, 2),
        toRegion: Uint32Array.of(2, 1, 2, 1),
        hazardLossRate: new Float32Array(16)
    };
    for (const arc of reverse ? [1, 3] : [0, 2]) transport.hazardLossRate[4 * arc + 1] = 0.02;
    const cyclone = new Uint8Array(cW * cH);
    cyclone[4 * cW + 4] = 230;
    const world = {
        cfg,
        P: {
            W,
            H,
            cW,
            cH,
            elev: new Float32Array(n).fill(-800),
            plate: new Int16Array(cW * cH),
            crust: new Float32Array(cW * cH)
        },
        K: { cW, cH, curU: new Float32Array(cW * cH), curV: new Float32Array(cW * cH) },
        Cl: { Tann: new Float32Array(n).fill(18), Pann: new Float32Array(n) },
        Hy: { lake: new Uint8Array(n), q: new Float32Array(n) },
        Geo: {
            geoV: 2,
            surface: { marineClass: new Uint8Array(n).fill(241) },
            coarse: { hazard: { cyclone } },
            transport
        },
        Hc: { C: { lanes: swap ? lanes.reverse() : lanes }, Pol: { human: { economy: { trade: { frames } } } } }
    };
    const layer = DeepAtlas.build(world, 'seabed');
    const site = layer.wonders.find((s) => s.proto === 'sea-wrecks');
    const dates = layer.events.filter((e) => e.type === 'disaster' && e.city === site?.city).map((e) => e.year);
    return { site, dates };
}

test('沉船纪念城按第二个独立事故年开工，交换航线顺序不改变落成年或纪事', () => {
    const frames = [frame(130, { food: [shipment('sea0')] }), frame(290, { minerals: [shipment('sea1')] })];
    for (const swap of [false, true]) {
        const { site, dates } = seabed(frames, { swap });
        assert.equal(site?.year, 314);
        assert.deepEqual(dates, [130, 290]);
        assert.match(site.condition, /130、290/);
    }
    assert.equal(seabed(frames, { endYear: 313 }).site, undefined);
});

test('沉船纪念城同格同年多航线、同一航次多种货物均只记一次', () => {
    const first = frame(130, { food: [shipment('sea0'), shipment('sea1')], goods: [shipment('sea0')] });
    const intact = frame(290, { food: [{ ...shipment('sea1'), received: 100 }] });
    assert.equal(seabed([first, intact]).site, undefined);
    const second = frame(290, { minerals: [shipment('sea1')] });
    assert.deepEqual(seabed([first, second]).dates, [130, 290]);
});

test('返程货损只用返程风险，腹地商品按当年口岸归属确定航向', () => {
    const frames = [frame(130, { food: [shipment('sea0', 2, 1)] }), frame(290, { goods: [shipment('sea1', 4, 3)] })];
    assert.equal(seabed(frames, { reverse: true }).site?.year, 314);
    assert.equal(seabed(frames).site, undefined);
    const wrongWay = frame(290, { goods: [shipment('sea1', 3, 4)] });
    assert.equal(seabed([frames[0], wrongWay], { reverse: true }).site, undefined);
});

test('同一航线双向都有货损时不因记录顺序覆盖风险，不明方向的腹地记录不算事故', () => {
    const first = frame(130, { minerals: [shipment('sea0')] });
    const both = [shipment('sea0'), shipment('sea0', 2, 1)];
    for (const food of [both, [...both].reverse()]) {
        assert.deepEqual(seabed([first, frame(290, { food })]).dates, [130, 290]);
    }
    const unknown = frame(290, { goods: [shipment('sea0', 3, 4)] });
    unknown.owners.fill(0);
    assert.equal(seabed([first, unknown]).site, undefined);
});
