'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const { loadEngine } = require('./helpers/geo-run.cjs');

loadEngine();

function site(proto, attack, ruined) {
    const W = 32,
        H = 16,
        seed = 362986652;
    const layer = (v) => new Float32Array(W * H).fill(v);
    // 两座城在终年都已消失，战事仅发生在历史城市表中的第二座。
    const old = (name, x) => ({ idx: -1, name, x, y: 7, r: 1, type: 'ancient', lost: true, founded: 210, ruined });
    const events = Array.from({ length: 30 }, (_, i) => ({ year: 350 + i * 20, kind: 'prosper', p: 0 }));
    events.unshift({ year: attack, kind: 'sack', city: 1 });
    const empty = [0, 0];
    const world = {
        P: { W, H, elev: layer(90) },
        Cl: { biome: layer(4), Tann: layer(10) },
        Hy: { q: layer(0), qth: 80, lake: layer(0) },
        cfg: { seed, radius: 4000, endYear: 1200, wonderDensity: 'rich' },
        Cv: { cities: [], hist: { seed } },
        Geo: {
            geoV: 2,
            identity: { magicEnabled: true },
            regionSummary: {
                gddBase5: empty,
                gwWellAccess: empty,
                pasturePotential: empty,
                primevalForest: empty,
                portCount: empty,
                resPotential: { clay: empty, copper: empty, iron: [0, 0.2], stone: empty, mana: empty },
                shallowResShare: { stone: empty }
            }
        },
        M: {
            settings: MagicSettings.defaults(),
            cW: 1,
            cH: 1,
            f: W,
            mana: [65],
            regions: [0],
            wind8: [0],
            ley: [],
            nodes: [],
            sites: [],
            dom: [0],
            schools: [{}]
        }
    };
    const history = {
        R: { nR: 1, cx: [0, 6], cy: [0, 7] },
        C: { cities: [old('西城', 3), old('东城', 18)] },
        D: { E: 1200, Y: new Int32Array(18), IDEAS: [{ id: 'writing' }, { id: 'iron' }], ideaA: new Int32Array(4) },
        Pol: {
            events,
            polities: [{ born: 200, lin: 1, peakN: 8, civ: 0, caps: [[200, 0, 1]], short: '山国' }],
            own: { off: [0, 0, 1], year: [200], owner: [0] }
        }
    };
    const catalog = global.DataWonders;
    try {
        global.DataWonders = { ...catalog, PROTOS: [catalog.PROTO_BY_ID[proto]] };
        return HistoryWonders.build(world, history, null, 0).wonders[0];
    } finally {
        global.DataWonders = catalog;
    }
}

test('回声剧院和化剑碑园按当年城址核对战事，同为旧址的两城不共享战史', () => {
    for (const proto of ['magic-echo', 'magic-blades']) {
        const wonder = site(proto, 300, 1000);
        assert.equal(wonder?.x, 18, proto);
        assert.ok(wonder.start > 300 && wonder.start < 1000);
        assert.equal(wonder.city, -1);
        assert.ok(wonder.log.some(([year, state]) => year === 1000 && state === 'ruin'));
        assert.equal(site(proto, 200, 1000), undefined);
        assert.equal(site(proto, 300, 340), undefined);
        assert.equal(site(proto, 1000, 1000), undefined);
    }
});
