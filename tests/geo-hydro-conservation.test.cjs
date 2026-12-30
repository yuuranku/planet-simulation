'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const fs = require('node:fs');
const vm = require('node:vm');

// 构建入口
global.self = global.window = global;
const core = path.join(__dirname, '../site/engine/core');
for (const name of [
    'noise-core',
    'noise',
    'climate-normals',
    'climate',
    'terrain-coast',
    'terrain-import',
    'hydro',
    'geology',
    'hydro-regime'
]) {
    require(path.join(core, name + '.js'));
}
const worker = fs.readFileSync(path.join(core, 'worker.js'), 'utf8');

// 夹具入口。主谷向东入海，南北两侧向谷底倾斜，设置实测标志以检查河网替换前的物理场。
const W = 32,
    H = 16,
    n = W * H;
const cell = (x, y = 8) => y * W + x;
const point = (x, y = 8) => [(x + 0.5) / W, (y + 0.5) / H];
const field = (v = 0) => new Float32Array(n).fill(v);
const close = (a, b, eps = 1e-5) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} ≠ ${b}`);

function valley() {
    const elev = Float32Array.from({ length: n }, (_, i) =>
        i % W === 0 || i % W >= 26 ? -20 : 100 + Math.abs(Math.floor(i / W) - 8) * 190 + (26 - (i % W)) * 80
    );
    const P = {
        W,
        H,
        cW: W,
        cH: H,
        elev,
        F: { cosLat: Float32Array.from({ length: H }, (_, i) => Math.sin(((i + 0.5) * Math.PI) / H)) },
        terrainImport: { surveyed: true, lakes: new Uint8Array(n), terminalLakes: new Set() }
    };
    const Cl = {
        Ts: [20, 26, 20, 6].map(field),
        Ps: Array.from({ length: 4 }, () => field()),
        Tann: field(10),
        Pann: field(),
        snow: new Uint8Array(n),
        wetStress: new Uint8Array(n)
    };
    const cfg = { seed: 8, radius: (100 * W) / (2 * Math.PI), riverEdits: [] };
    return { P, Cl, cfg, run: (annualOnly = false) => Hydro.simulate(P, Cl, cfg, () => {}, { annualOnly }) };
}

function surface() {
    return {
        rockDisplay: new Uint8Array(n).fill(5),
        regolithAndConfidence: new Uint8Array(n),
        coastAndAquifer: new Uint8Array(n),
        marineClass: new Uint8Array(n)
    };
}

test('周期水库仅示踪释放并进入径流的积雪，蒸散与年径流不受示踪影响', () => {
    function run(t, rain, h) {
        const Ts = t.map(field),
            Ps = rain.map(field);
        const flow = new Float64Array(4),
            et = new Float64Array(4),
            snow = new Float64Array(1);
        const q = Climate.waterYear(Ts, Ps, 0, h, flow, et, snow);
        const ref = new Float64Array(4);
        assert.equal(q, Climate.waterYear(Ts, Ps, 0, h, ref, null));
        assert.deepEqual(flow, ref);
        close(
            q,
            flow.reduce((a, b) => a + b),
            1e-12
        );
        assert.ok(snow[0] >= 0 && snow[0] <= q);
        return { q, snow: snow[0] };
    }
    const warm = [20, 24, 20, 12];
    assert.equal(run(warm, [500, 800, 400, 250], 0).snow, 0);
    assert.equal(run(warm, [500, 800, 400, 250], 5000).q, 0);
    const melt = run(warm, [0, 0, 0, 1600], 2300);
    assert.ok(melt.q > 0 && melt.q < 1600);
    close(melt.snow, melt.q, 1e-12);
    const mix = run([6, 22, 9, -9], [450, 550, 220, 300], 0);
    assert.ok(mix.snow > 0 && mix.snow < 300 && mix.snow < mix.q);
});

test('雪山汇入两条雨水支流，经过湖泊出口仍按格面积守恒', () => {
    const { P, Cl, run } = valley();
    P.terrainImport.lakes[cell(12)] = 1;
    P.elev[cell(12)] = -2;
    Cl.Ps[3][cell(4)] = 1400;
    Cl.Ps[1][cell(6, 5)] = 200;
    Cl.Ps[1][cell(6, 10)] = 250;
    const hy = run();
    const snow = hy.referenceSnow;
    const rain = hy.q[cell(6, 5)] + hy.q[cell(6, 10)];
    assert.ok(rain > 0 && hy.q[cell(4)] > 0);
    assert.equal(hy.lake[cell(12)], 1);
    for (const x of [11, 12, 13, 25, 26]) {
        const i = cell(x);
        close(hy.q[i], hy.q[cell(4)] + rain);
        close(snow[i], hy.q[cell(4)]);
        close(
            hy.q[i],
            hy.referenceDischarge.reduce((s, a) => s + a[i] / 4, 0)
        );
    }
    assert.ok(hy.riverMeltShare.length >= 2);
    for (const share of hy.riverMeltShare) close(share, hy.q[cell(4)] / hy.q[cell(25)]);
    const only = run(true);
    const { rivers } = HydroRegime.build({ P, Cl, Hy: only, K: { cellKm: 100 } }, surface());
    assert.ok(rivers.count > 0 && rivers.regime.every((x) => x === 0));
    assert.ok(rivers.auxMask.every((x) => x & 32));
    assert.ok(rivers.peakSeason.every((x) => x === 255));
});

test('手绘补泉稀释融雪，定宽渗漏等比例扣除，截流后无下游融水', () => {
    const { P, Cl, cfg, run } = valley();
    const source = cell(4);
    Cl.Ps[3][source] = 150;
    const mm = Hydro.runoffSeasons(Cl, source, P.elev[source]);
    const physicalQ = mm * 100 ** 2 * P.F.cosLat[8] * 3.17e-5;
    cfg.riverEdits.push({ id: 'a', p: [...point(4), ...point(11), ...point(25)], s: 1, w: [180, 30], j: [0, 1, 2] });
    const hy = run();
    assert.deepEqual(hy.rejectedRiverEdits, []);
    assert.ok(hy.q[source] > physicalQ && hy.q[cell(14)] < hy.q[source]);
    close(hy.referenceSnow[source], physicalQ);
    const share = physicalQ / hy.q[source];
    for (const i of [source, cell(14), cell(25)]) {
        close(hy.referenceSnow[i] / hy.q[i], share);
        close(
            hy.q[i],
            hy.referenceDischarge.reduce((s, a) => s + a[i] / 4, 0)
        );
    }
    assert.ok(hy.riverMeltShare.length > 0);
    close(hy.riverMeltShare[0], share);
    cfg.riverEdits.push({ id: 'cut', k: 'cut', s: 0, p: point(17) });
    const severed = run();
    for (const i of [cell(17), cell(18), cell(25)]) {
        assert.equal(severed.referenceSnow[i], 0);
        assert.equal(severed.q[i], 0);
    }
});

test('融雪汇流在 WASM 与 JS 返回的 Kahn 顺序上逐格等价', async (t) => {
    const { Cl, cfg, run } = valley();
    Cl.Ps[3][cell(4)] = 1400;
    Cl.Ps[1][cell(6, 5)] = 200;
    cfg.riverEdits.push({ id: 'cut', k: 'cut', s: 0, p: point(17) });
    const js = run();
    const bytes = fs.readFileSync(path.join(core, '../app/terrain-analysis.wasm'));
    const { instance } = await WebAssembly.instantiate(bytes);
    let calls = 0;
    Hydro.bindRunoff({
        exports: {
            ...instance.exports,
            accum_run(seasons) {
                const result = instance.exports.accum_run(seasons);
                calls++;
                return result;
            }
        }
    });
    t.after(() => Hydro.bindRunoffFallback());
    const wasm = run();
    assert.equal(calls, 1);
    assert.ok(wasm.referenceSnow[cell(12)] > 0);
    assert.equal(wasm.referenceSnow[cell(18)], 0);
    assert.deepEqual(wasm.referenceSnow, js.referenceSnow);
    assert.deepEqual(wasm.referenceDischarge, js.referenceDischarge);
    assert.deepEqual(wasm.riverMeltShare, js.riverMeltShare);
});

test('地球实测折线以 flowCell 取样，保留相同的融雪和流量分母并释放临时场', () => {
    const start = worker.indexOf('function applyEarthRivers('),
        end = worker.indexOf('function labelEarthTerrain(');
    assert.ok(start > 0 && end > start);
    const replace = vm.runInNewContext(worker.slice(start, end) + '\napplyEarthRivers');
    const { P, Cl, cfg, run } = valley();
    Cl.Ps[3][cell(4)] = 1200;
    Cl.Ps[1][cell(6, 5)] = 320;
    const Hy = run();
    const lat = 90 - (8.5 / H) * 180;
    const line = [11.5, 14.5].flatMap((x) => [(x / W) * 360 - 180, lat - 180 / H]);
    const expected = Hy.referenceSnow[cell(14)] / Hy.q[cell(14)];
    assert.ok(expected > 0 && expected < 1);
    replace(P, Hy, { rivers: [{ line, tier: 1, name: '雪河' }] }, cfg.radius);
    assert.equal(Hy.rivers.cells[0], cell(11, 9));
    assert.equal(Hy.q[Hy.rivers.cells[0]], 0);
    close(Hy.rivers.pts[2], Hy.q[cell(11)]);
    assert.equal(Hy.referenceSnow, null);
    assert.equal(Hy.referenceDischarge, null);
    const { rivers } = HydroRegime.build({ P, Cl, Hy, K: { cellKm: 100 } }, surface());
    close(rivers.meltShare[0], expected);
    assert.equal(rivers.regime[0], 4);
    assert.ok(rivers.auxMask[0] & 1);
    const old = rivers.topologyHash;
    Hy.rivers.cells[0]++;
    assert.notEqual(HydroRegime.topologyHash(Hy.rivers), old);
});

test('缺省流域编号仍能并行记录时令、冬封、泛滥、悬河与灵泉', () => {
    const { P, Cl, cfg } = valley();
    const cells = [cell(4), cell(9), cell(15), cell(20)];
    const seasonal = [
        [0, 300, 100, 0],
        [80, 200, 50, 70],
        [100, 100, 100, 100],
        [100, 100, 100, 100]
    ];
    const pts = cells.flatMap((c, i) => [c, c + 1].flatMap((j) => [j % W, 8, 100, ...seasonal[i]]));
    const Hy = {
        basinId: new Uint8Array(n),
        rivers: {
            offs: Int32Array.of(0, 2, 4, 6, 8),
            pts: Float32Array.from(pts),
            cells: Int32Array.from(cells.flatMap((c) => [c, c + 1])),
            ends: new Uint8Array(4),
            outlets: new Int32Array(4).fill(-1),
            stems: []
        }
    };
    const M = { sites: [{ proto: 'magic-spring', x: 20, y: 8 }] };
    const world = { P, Cl, cfg, Hy, M, K: {} };
    const { rivers } = HydroRegime.build(world, surface());
    assert.deepEqual([...rivers.regime], [5, 2, 1, 6]);
    assert.ok(rivers.auxMask[0] & 8);
    assert.ok(rivers.auxMask[1] & 4);
    assert.equal(rivers.peakSeason[1], 1);
    assert.equal(rivers.floodRatio[1], 4);
    assert.equal(rivers.minFlow[1], 50);
    assert.equal(rivers.wetMonthMask[0] & (1 << 11), 0);
    assert.equal(rivers.wetMonthMask[1], 4095);
    // 同一河段汇入松散黄土，峰值断面位于千米落差下游，同时有高泥沙、冬封和规律季相。
    const cover = surface();
    cover.regolithAndConfidence[cells[1] + 1] = 2;
    Hy.rivers.pts[2 * 7 + 2] = 90;
    P.elev[cells[1]] = P.elev[cells[1] + 1] + 1300;
    const flood = HydroRegime.build(world, cover).rivers;
    assert.equal(flood.regime[1], 3);
    assert.equal(flood.auxMask[1] & 6, 6);
    assert.ok(flood.sedimentLoad[1] > rivers.sedimentLoad[1]);
    M.sites.length = 0;
    M.tree = { x: 20, y: 8, radius: 1 };
    assert.equal(HydroRegime.build(world, surface()).rivers.regime[3], 6);
    cfg.magic = { enabled: false };
    assert.equal(HydroRegime.build(world, surface()).rivers.regime[3], 1);
});

test('零地表流山前泉、滨海盐水和冻土独立分级，港址与河流不被改写', () => {
    const { P, Cl } = valley();
    P.elev.fill(100);
    const mountain = cell(4),
        fan = cell(5),
        coast = cell(9),
        ice = cell(12);
    P.elev[mountain] = 2300;
    Cl.Pann[mountain] = 1700;
    Cl.Tann[ice] = -12;
    P.elev[coast] = 5;
    const s = surface();
    s.rockDisplay.fill(2);
    s.regolithAndConfidence[fan] = 1;
    s.coastAndAquifer[coast] = 0x90;
    const Hy = { q: field() };
    const world = { P, Cl, Hy, K: { cellKm: 75 } };
    const out = HydroRegime.build(world, s);
    assert.equal(s.coastAndAquifer[fan] & 15, 2);
    assert.equal(s.coastAndAquifer[ice], 1);
    assert.equal(s.coastAndAquifer[coast], 0x95);
    assert.ok(out.gwSalinity[coast] > out.gwSalinity[fan]);
    assert.ok(out.gwDepthClass[fan] < out.gwDepthClass[ice]);
    assert.deepEqual([...out.springs.cell], [fan]);
    assert.equal(out.springs.kind[0], 2);
    assert.ok(out.springs.flow[0] > 0);
    assert.ok(Hy.q.every((q) => q === 0));
    Hy.q[fan] = 1200;
    assert.deepEqual(HydroRegime.build(world, s), out);
    assert.equal(Hy.q[fan], 1200);
});

test('多格汇入同一岩溶单元时泉眼落在最低透水陆格，湖底和海底不参与补给', () => {
    const { P, Cl } = valley();
    P.cW = W / 2;
    P.cH = H / 2;
    P.elev.fill(150);
    const s = surface();
    const low = cell(16),
        lake = cell(17),
        sea = cell(17, 9);
    P.elev[low] = 55;
    P.elev[lake] = 15;
    P.elev[sea] = 4;
    P.terrainImport.lakes[lake] = 1;
    s.marineClass[sea] = 2;
    s.rockDisplay.fill(6);
    Cl.Pann[low] = Cl.Pann[low + W] = 800;
    const world = { P, Cl, Hy: {}, K: { cellKm: 70 } };
    const result = HydroRegime.build(world, s);
    assert.equal(result.gwRecharge.length, P.cW * P.cH);
    assert.deepEqual([...result.springs.cell], [low]);
    assert.equal(result.springs.kind[0], 4);
    assert.equal(s.coastAndAquifer[lake], 0);
    assert.equal(s.coastAndAquifer[sea], 0);
    Cl.Pann[lake] = Cl.Pann[sea] = 5000;
    assert.deepEqual(HydroRegime.build(world, s), result);
});

test('两支流砂矿有限量合流，出口和沿程沉积总量等于剥蚀输入', () => {
    const down = [2, 2, 3, 4, 5, -1],
        h = [1200, 800, 130, 20, 19, -1],
        e = [3, 2, 0, 0, 0, 0];
    const deposit = new Float64Array(down.length).fill(200);
    const { eroded, deposited, exported } = Geology.tracePlacer(down, h, e, deposit);
    assert.equal(eroded, 5);
    assert.ok(deposited > 0 && exported > 0);
    close(deposited + exported, eroded, 1e-12);
    close(
        deposited,
        deposit.reduce((a, b) => a + b),
        1e-12
    );
    assert.equal(deposit[5], 0);
    assert.ok(deposit[3] > deposit[2]);
    assert.throws(() => Geology.tracePlacer([1, 0], [0, 0], [1, 1], new Float64Array(2)), /环路/);
});
