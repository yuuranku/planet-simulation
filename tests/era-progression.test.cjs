'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/geo-run.cjs');

loadEngine();

function runDawnFor(aOverride, seed, res = 256) {
    const st = Config.defaults();
    Object.assign(st.a, aOverride);
    st.seed = seed;
    st.res = res;
    const cfg = Config.toCfg(st);
    const noop = () => {};
    const P = Planet.build(cfg, noop);
    const K = Climate.simulate(P, cfg, noop);
    const Cl = Climate.derive(P, K, cfg, noop);
    const Hy = Hydro.simulate(P, Cl, cfg, noop);
    const w = { cfg, P, K, Cl, Hy };
    const geo = (w.Geo = GeoSubstrate.buildWorldGeo(w, cfg));
    const Cv = (w.Cv = Society.run(P, Cl, Hy, cfg, noop, { K, Geo: geo }));
    const h = Cv.hist;
    const R = HistoryRegions.build(h, { min: 32 });
    const { summary, transport } = GeoSubstrate.summarizeForRegions(w, R);
    Object.assign(geo, { regionSummary: summary, transport });
    h.civSpecies = Int16Array.from(Cv.cultures, (c) => HumanRules.cultureSpecies(h.speciesLibraries, c));
    const origin = HistoryPeoples.origins(h, R, geo);
    return HistoryDawn.run(h, R, {
        origin,
        geo,
        magicIntensity: cfg.magicIntensity || 0,
        riverNames: (Cv.riverNames || []).filter((r) => !r.minor),
        countries: Cv.countries,
        religions: Cv.religions,
        cultureNames: Cv.cultures.map((c) => c.name),
        cfg
    });
}

test('热湿泛大陆前工业世界（海驴星配置）不卡死在城邦时代，依次走完各时代并进入前近代', () => {
    const hailvA = {};
    const digits = '002321010201202022120';
    Config.Q.forEach((q, idx) => {
        hailvA[q.id] = q.o[Number(digits[idx])][0];
    });
    const D = runDawnFor(hailvA, 562351499, 256);
    assert.equal(D.maxStage, 7);
    const eras = [...new Set(D.eraAt)];
    for (const s of [3, 4, 5, 6, 7]) {
        assert.ok(eras.includes(s), `应经历阶段 ${s}，实际 eraAt 阶段序列=${eras.join(',')}`);
    }
    assert.equal(D.eraAt[D.eraAt.length - 1], 7);
    let reached7 = 0;
    for (let r = 1; r < D.NN; r++) if (D.finalStage[r] >= 7) reached7++;
    assert.ok(reached7 > 0, '终局应有地区真实步入第 7 阶段（前工业时代）');
});

test('古典、中世纪与早期工业世界均能完整演进到所选目标时代', () => {
    for (const [age, seed, target] of [
        ['classical', 75678593, 5],
        ['medieval', 42, 6],
        ['industrial', 641043324, 8]
    ]) {
        const D = runDawnFor({ age }, seed, 256);
        assert.equal(D.maxStage, target);
        const eras = [...new Set(D.eraAt)];
        for (let s = 3; s <= target; s++) {
            assert.ok(eras.includes(s), `${age}(seed=${seed}) 缺少时代 ${s}，实际=${eras.join(',')}`);
        }
        assert.equal(D.eraAt[D.eraAt.length - 1], target);
        let reachedTarget = 0;
        for (let r = 1; r < D.NN; r++) if (D.finalStage[r] >= target) reachedTarget++;
        assert.ok(reachedTarget > 0, `${age}(seed=${seed}) 终局应有地区真实进入阶段 ${target}`);
    }
});

test('技术传播较晚时，世界时代不能早于首个地区实际达到的年份', () => {
    const { eraAt, eraStep, Y, NN, maxStage } = runDawnFor({ age: 'industrial' }, 602441211);
    assert.equal(eraAt.at(-1), maxStage);
    for (let k = 1; k < eraAt.length; k++) {
        if (eraAt[k] === eraAt[k - 1]) continue;
        const stage = eraAt[k], year = k * eraStep;
        assert.equal(stage, eraAt[k - 1] + 1, `第 ${year} 年的时代应连续推进`);
        const arrivals = Y.subarray(stage * NN + 1, (stage + 1) * NN);
        assert.ok(arrivals.some((date) => date <= year), `第 ${year} 年还没有地区达到阶段 ${stage}`);
    }
});

test('末段不足 25 年也能按实际发展进入工业时代，既有时代不提前', () => {
    const D = runDawnFor({ age: 'industrial' }, 732015, 128);
    const { E, NN, Y, eraAt, eraStep, finalStage } = D;
    const first = Math.min(...Y.subarray(8 * NN + 1, 9 * NN));
    const at = (year) => eraAt[Math.floor(year / eraStep)];
    assert.equal(E, 4798);
    assert.ok(first > 4794 && first < 4795);
    assert.equal(at(4775), 7);
    assert.equal(at(4794 + 11 / 12), 7);
    assert.equal(at(4795), 8);
    assert.equal(at(E + 11 / 12), 8);
    assert.equal(finalStage.filter(s => s === 8).length, 2, '局部发展仍有差异');
    assert.deepEqual([1, 2, 3, 4, 5, 6, 7].map(s => eraAt.indexOf(s) * eraStep), [0, 500, 1250, 2700, 3100, 3925, 4650]);
});

test('不为末段虚构进展，不跳过中间时代，整刻度保留原采样', () => {
    for (const [seed, end, reached] of [[732046, 7, 0], [732044, 6, 2], [732018, 8, 1]]) {
        const D = runDawnFor({ age: 'industrial' }, seed, 128);
        assert.equal(D.maxStage, 8);
        assert.equal(D.finalStage.filter(s => s === 8).length, reached);
        assert.equal(D.eraAt.at(-1), end);
        assert.equal(D.eraStep, 25);
        if (seed === 732018) assert.equal(D.E, 4800);
    }
});

test('近代历史收束杜绝同回合非战事连吞与蛇吞象式疆域暴涨', () => {
    const hailvA = {};
    const digits = '002321010201202022120';
    Config.Q.forEach((q, idx) => {
        hailvA[q.id] = q.o[Number(digits[idx])][0];
    });
    const st = Config.defaults();
    Object.assign(st.a, hailvA);
    st.seed = 562351499;
    st.res = 256;
    const cfg = Config.toCfg(st);
    let err;
    const report = (m) => {
        if (m.type === 'error') err = new Error(m.stack || m.message);
    };
    TerrainWorkerShim.handle({ type: 'generate', id: 1, cfg }, report);
    if (err) throw err;
    TerrainWorkerShim.handle({ type: 'history', id: 2 }, report);
    if (err) throw err;
    const Pol = TerrainWorkerShim._world().Hc.Pol;
    const peacefulKinds = new Set(['union', 'vassalAnnex', 'subjugate', 'islandAnnex']);
    const seen = new Map();
    for (const e of Pol.events) {
        if (!peacefulKinds.has(e.kind) || e.p < 0) continue;
        const key = `${Math.floor(e.year)}:${e.p}`;
        seen.set(key, (seen.get(key) || 0) + 1);
    }
    const multi = [...seen.entries()].filter(([, n]) => n >= 2);
    assert.equal(multi.length, 0, `不应出现同一年同一国家多次非战事整国并入: ${JSON.stringify(multi.slice(0, 5))}`);
    // 检查终局前 600 年内不存在单次采样暴涨（+40地且翻倍）
    const E = TerrainWorkerShim._world().Hc.D.E;
    let extremeLateJump = 0;
    for (const q of Pol.polities) {
        if (!q.ext || q.ext.length < 4) continue;
        for (let i = 2; i < q.ext.length; i += 2) {
            const y0 = q.ext[i - 2], n0 = q.ext[i - 1], y1 = q.ext[i], n1 = q.ext[i + 1];
            if (y1 >= E - 600 && y1 - y0 <= 55 && n1 - n0 >= 40 && n1 >= n0 * 2.0) extremeLateJump++;
        }
    }
    assert.equal(extremeLateJump, 0, `近代 600 年内不应出现 +40 地且翻倍的单步暴涨，实际=${extremeLateJump}`);
});
