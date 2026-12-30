'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const load = (file) => fs.readFileSync(path.join(__dirname, '../site/engine', file), 'utf8');
const ctx = vm.createContext({
    Creation: {},
    Noise: {},
    MapIcons: {},
    AtlasViewport: { android: false },
    matchMedia: () => ({ matches: false })
});
ctx.self = ctx.window = ctx;
for (const f of ['core/admin.js', 'core/render.js', 'app/map.js']) vm.runInContext(load(f), ctx, { filename: f });

function countries() {
    const kinds = ['confed', 'submit', 'split', 'submit', 'tributary', 'colony', 'satellite', 'protectorate'];
    const states = [{ name: '京国', short: '京', color: [200, 60, 60], confederation: true }];
    for (const kind of kinds) states.push({ name: kind, liege: 0, vassalKind: kind, color: [50, 120, 210] });
    states[1].isElector = true;
    states[6].isElector = true;
    states[8].protectorate = { label: '北地总督区' };
    states.forEach((c, i) =>
        Object.assign(c, { lx: 150 + i * 270, ly: i % 2 ? 300 : 100, lsize: 35, n: i < 5 ? 1 : 80 })
    );
    return states;
}
function labels(countries, level = 1) {
    const texts = [];
    const map = Object.create(ctx.MapView.prototype);
    const c = {
        setTransform() {},
        rotate() {},
        save() {},
        restore() {},
        translate(x, y) {
            this.xy = [x, y];
        },
        strokeText() {},
        fillText(text) {
            texts.push([text, this.xy, this.fillStyle]);
        },
        measureText(s) {
            return { width: s.length * 9 };
        }
    };
    const W = 3200,
        H = 500;
    Object.assign(map, {
        W,
        H,
        vw: W,
        vh: H,
        dpr: 1,
        ctx: c,
        view: { x: 0, y: 0, s: 1 },
        app: { tab: 'human', topic: () => 'country', aux: { borders: true } },
        d: {
            W,
            H,
            countries,
            cities: [],
            provinces: [],
            tribes: [],
            labels: [],
            heritage: [],
            cfg: { radius: 6371 },
            rivers: {},
            riverNames: [],
            naturals: [],
            wonders: []
        }
    });
    map.drawLabels([0], 2, level);
    return texts;
}

// 在独立 VM 中取出真实 Worker 的首个国界任务，覆盖有、无预平滑政区曲线两条路径。
const marker = 'GWor.TerrainWorkerShim = {';
const worker = load('core/worker.js');
assert.ok(worker.includes(marker));
vm.runInContext(
    worker.replace(
        marker,
        marker +
            `
  borders(P, Cv, poly) {
    RWor = { political: () => poly };
    const out={};
    scheduleHumanOverlays({P},Cv,out);
    OVERLAY_TASKS.shift()();
    OVERLAY_TASKS.length=0;
    return out.borders;
  },`
    ),
    ctx,
    { filename: 'worker.js' }
);
function borders(states, a, b, vector) {
    const W = 12,
        H = 8;
    const countryF = Int16Array.from({ length: W * H }, (_, i) => (i % W < W / 2 ? a : b));
    const field = {
        countries: states,
        W: W / 2,
        H: H / 2,
        ice: new Uint8Array((W * H) / 4),
        countryF,
        provinceF: new Int16Array(W * H).fill(-1)
    };
    const poly = vector
        ? { topicOf: (id) => id, C: { A: [a], B: [b], off: [0, 4], pts: Float32Array.of(6, 0, 6, H) } }
        : null;
    const lines = ctx.TerrainWorkerShim.borders({ W, H }, field, poly);
    return ['country', 'vassal', 'confederation'].filter((k) => lines[k].length > 0);
}

test('共主邦联按正式成员数和位置排版，外属国保留实际称谓和地方名', () => {
    const states = countries(),
        text = labels(states);
    const words = text.map(([name]) => name);
    assert.equal(words.filter((x) => x === '★ 选侯 · 京').length, 1);
    assert.equal(words.filter((x) => x === '邦联诸侯 · 京').length, 3);
    assert.ok(words.includes('5 国共主邦联'));
    const [, [x, y]] = text.find(([label]) => label === '京 · 共主邦联');
    assert.ok(Math.abs(x - 690) < 1e-5);
    assert.equal(y, 180);
    assert.equal(text.find(([label]) => label === '朝贡国 · 京')[2], '#58606d');
    for (const subject of ['朝贡国', '自治殖民地', '卫星国', '北地总督区'])
        assert.ok(words.includes(subject + ' · 京'));
    delete states[4].lx;
    assert.ok(labels(states).some(([name]) => name === '5 国共主邦联'));
    states[4].vassalKind = 'colony';
    assert.ok(!labels(states).some(([name]) => name.includes('共主邦联')));
});

test('联统与普通宗藩保留不同称谓，远疆都护府不冒充联统成员', () => {
    const states = countries();
    states[0].confederation = false;
    states[0].personalUnion = true;
    const union = labels(states).map(([name]) => name);
    assert.equal(union.filter((x) => x === '联统 · 共奉京').length, 4);
    assert.ok(union.includes('联统主国'));
    for (const subject of ['朝贡国', '自治殖民地', '卫星国', '北地总督区'])
        assert.ok(union.includes(subject + ' · 京'));
    delete states[8].vassalKind;
    assert.ok(labels(states, 0).some(([label]) => label === '北地总督区 · 京'));
    states[0].personalUnion = false;
    const ordinary = labels(states).map(([name]) => name);
    assert.ok(ordinary.includes('普通附庸 · 奉京为宗主'));
    assert.ok(ordinary.includes('分封属国 · 奉京为宗主'));
});

test('现世邦联属国使用普通宗藩色，只给正式成员着邦联同色', () => {
    const states = countries(),
        R = ctx.Render;
    const country = R.countryPalette({ countries: states }).country;
    const color = (i) => Array.from(country.slice(i * 3, i * 3 + 3));
    const shared = Array.from(R.confedMemberColor(states[0].color), Math.trunc);
    for (const i of [1, 2, 3, 4]) assert.deepEqual(color(i), shared);
    for (const i of [5, 6, 7]) assert.deepEqual(color(i), Array.from(R.vassalColor(states[0].color, i), Math.trunc));
    assert.notDeepEqual(color(8), shared);
    // 同一宗主名下的两个外属国相邻，即使 ID 相差 6 也须错开色阶。
    states[1].vassalKind = 'tributary';
    const adjacent = R.countryPalette({ countries: states, W: 2, H: 1, country: Int16Array.of(1, 7) }).country;
    assert.notDeepEqual(adjacent.slice(3, 6), adjacent.slice(21, 24));
});

for (const vector of [false, true])
    test((vector ? '矢量' : '栅格') + '国界在正式成员与外属国之间描画邦联外框，排除海岸和人数不足的邦联', () => {
        const states = countries();
        assert.deepEqual(borders(states, 0, 1, vector), ['country']);
        for (const subject of [5, 6, 7, 8])
            assert.deepEqual(borders(states, 2, subject, vector), ['vassal', 'confederation']);
        assert.deepEqual(borders(states, 6, 7, vector), ['vassal']);
        assert.deepEqual(borders(states, 1, -2, vector), []);
        states[4].vassalKind = 'satellite';
        assert.deepEqual(borders(states, 0, 1, vector), ['vassal']);
        assert.deepEqual(borders(states, 0, 5, vector), ['vassal']);
    });
