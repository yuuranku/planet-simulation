'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { loadEngine } = require('./helpers/geo-run.cjs');

loadEngine();

function runFullHistory(seed, cfgPatch = null, aOverride = null) {
    const st = Config.defaults();
    if (aOverride) Object.assign(st.a, aOverride);
    else {
        st.a.age = 'early-modern';
        st.a.states = 'medium';
    }
    st.seed = seed;
    st.res = 256;
    const cfg = Config.toCfg(st);
    if (cfgPatch) Object.assign(cfg, cfgPatch);
    let err;
    const report = (m) => { if (m.type === 'error') err = new Error(m.stack || m.message); };
    TerrainWorkerShim.handle({ type: 'generate', id: 1, cfg }, report);
    if (err) throw err;
    TerrainWorkerShim.handle({ type: 'history', id: 2 }, report);
    if (err) throw err;
    const w = TerrainWorkerShim._world();
    return { Pol: w.Hc.Pol, E: w.Hc.D.E, w };
}

function meanSettledSpan(Pol, E) {
    const spans = [];
    for (const c of Pol.end.countries) {
        if (c.loose) continue;
        const q = Pol.polities[c.p];
        if (!q) continue;
        spans.push(E - q.born);
    }
    return spans.length ? spans.reduce((a, b) => a + b, 0) / spans.length : 0;
}

test('HumanRules.dynastyScale 以人类为 1.0 基准并按物种与自定义寿命单调缩放', () => {
    const sHuman = HumanRules.dynastyScale(HumanRules.LIFE_DEFAULTS, 1);
    assert.ok(Math.abs(sHuman - 1) < 1e-6, `人类基准应为 1.0，实际=${sHuman}`);

    const byId = (id) => HumanRules.SPECIES.find((s) => s.id === id).life;
    const sCustomShort = HumanRules.dynastyScale({ maturity: 8, oldAge: 28, maximum: 50 }, 1);
    const sGoblin = HumanRules.dynastyScale(byId('goblin'), 1);
    const sOrc = HumanRules.dynastyScale(byId('orc'), 1);
    const sDwarf = HumanRules.dynastyScale(byId('dwarf'), 1);
    const sElf = HumanRules.dynastyScale(byId('elf'), 1);
    const sCustomLong = HumanRules.dynastyScale({ maturity: 60, oldAge: 420, maximum: 800 }, 1);

    assert.ok(sCustomShort < sGoblin && sGoblin < sOrc && sOrc < sHuman, '短命物种周期应严格小于人类');
    assert.ok(sHuman < sDwarf && sDwarf < sElf && sElf < sCustomLong, '长寿物种周期应严格大于人类');
    // 公转年缩短为地球一半时，同一生理寿命对应更多星球日历年
    assert.ok(HumanRules.dynastyScale(HumanRules.LIFE_DEFAULTS, 0.5) > sHuman);
});

test('杜绝同名自替代，地名国篡权/换朝保留地名并换色换家族，松散部落正常换主体部落', () => {
    const hailvA = {};
    const digits = '002321010201202022120';
    Config.Q.forEach((q, idx) => { hailvA[q.id] = q.o[Number(digits[idx])][0]; });
    const { Pol, E } = runFullHistory(562351499, null, hailvA);
    const P = Pol.polities;

    let sameNameSelfReplace = 0;
    let tribeShiftEvents = 0;
    let housePlaceRecolored = 0;
    let housePlaceSameColor = 0;
    let housePlaceSameHouse = 0;

    for (const e of Pol.events) {
        if (e.kind !== 'dynasty') continue;
        const txt = e.text || '';
        const m = /^(.*?)(?:丧师失地，再陷危局，朝纲解体，|号令不及远方，危局复起，|旧制积弊难挽，政局剧变，|国祚日衰，朝政积弊，|藩镇坐大，权臣篡位，|亡，)(.*?)代之而兴$/.exec(txt);
        if (m && m[1] === m[2]) sameNameSelfReplace++;
        if (txt.includes('崛起代为盟主')) tribeShiftEvents++;
    }

    for (const q of P) {
        const dpa = (q.parents || []).find((x) => x.kind === 'dynasty');
        if (!dpa || !P[dpa.id]) continue;
        const A = P[dpa.id];
        if (q.short === A.short && !q.revolution) {
            const sameCol = Array.isArray(q.color) && Array.isArray(A.color) && q.color.every((v, i) => v === A.color[i]);
            if (sameCol) housePlaceSameColor++;
            else housePlaceRecolored++;
            const aH = A.houses?.[A.houses.length - 1]?.[1];
            const qH = q.houses?.[0]?.[1];
            if (aH && qH && aH === qH) housePlaceSameHouse++;
        }
    }

    assert.equal(sameNameSelfReplace, 0, '历史编年中不得出现无王朝区分的“A 取代 A”自替代');
    assert.ok(housePlaceRecolored > 0, '应存在以地名为国名的政权换朝记录');
    assert.equal(housePlaceSameColor, 0, '地名国被篡权或改朝换代后必须换新地图颜色');
    assert.equal(housePlaceSameHouse, 0, '连续两代政权不得复用同一执政家族姓氏');
    assert.ok(tribeShiftEvents > 0, '松散部落联盟应出现主体部落更替事件');

    const meanHuman = meanSettledSpan(Pol, E);
    assert.ok(meanHuman >= 110 && meanHuman <= 420, `人类世界现存定居平均国祚应符合王朝周期律（110–420年），实际=${Math.round(meanHuman)}`);

    // 校验 mandate 法统承继不会把巨型外域帝国错嫁进弹丸小国，也不存在小定居国单步整吞巨型游牧
    let badMandate = 0;
    for (const q of P) {
        if (q.mandateOf >= 0 && P[q.mandateOf]) {
            const old = P[q.mandateOf];
            if (old.peakN <= 8 && q.peakN >= Math.max(40, old.peakN * 6)) badMandate++;
        }
    }
    assert.equal(badMandate, 0, '巨型外域帝国不得因占领角落弹丸小国而错嫁进该小国的国统传承');

    let smallAteBigNomad = 0;
    const peacefulKinds = new Set(['union', 'vassalAnnex', 'islandAnnex', 'subjugate']);
    for (const e of Pol.events) {
        if (!peacefulKinds.has(e.kind) || e.p < 0 || e.q < 0) continue;
        const host = P[e.p], victim = P[e.q];
        if (!host || !victim || !victim.nomad || host.nomad) continue;
        const sizeBefore = (pol, year) => {
            if (!pol.ext || !pol.ext.length) return 0;
            let n = pol.ext[1];
            for (let i = 0; i < pol.ext.length; i += 2) {
                if (pol.ext[i] >= year) break;
                n = pol.ext[i + 1];
            }
            return n;
        };
        const hn = sizeBefore(host, e.year), vn = sizeBefore(victim, e.year);
        if (hn <= 4 && vn >= Math.max(12, hn * 3)) smallAteBigNomad++;
    }
    assert.equal(smallAteBigNomad, 0, '小型定居国不得通过和平归并/撤藩单步整吞巨型游牧政权');
});

test('端到端同种子对比：自定义短命种族 < 人类 < 自定义长寿种族的国祚与更替频次呈单调缩放', () => {
    const baseHuman = HumanRules.SPECIES.find((s) => s.id === 'human');
    const makeSpecies = (id, label, life) => [{ ...JSON.parse(JSON.stringify(baseHuman)), id, label, life }];

    const shortRun = runFullHistory(42, {
        speciesLibraries: makeSpecies('custom_short', '短命族', {
            maturity: 8, oldAge: 28, maximum: 50,
            infantMortality: 0.05, adultMortality: 0.01, oldAgeMortality: 0.08
        })
    });
    const humanRun = runFullHistory(42, {
        speciesLibraries: makeSpecies('human', '人类', baseHuman.life)
    });
    const longRun = runFullHistory(42, {
        speciesLibraries: makeSpecies('custom_long', '长寿族', {
            maturity: 60, oldAge: 420, maximum: 800,
            infantMortality: 0.01, adultMortality: 0.0009, oldAgeMortality: 0.006
        })
    });

    const mShort = meanSettledSpan(shortRun.Pol, shortRun.E);
    const mHuman = meanSettledSpan(humanRun.Pol, humanRun.E);
    const mLong = meanSettledSpan(longRun.Pol, longRun.E);

    assert.ok(mShort < mHuman, `自定义短命种族平均国祚(${Math.round(mShort)})应短于人类(${Math.round(mHuman)})`);
    assert.ok(mHuman < mLong, `自定义长寿种族平均国祚(${Math.round(mLong)})应长于人类(${Math.round(mHuman)})`);
    assert.ok(shortRun.Pol.polities.length > humanRun.Pol.polities.length && humanRun.Pol.polities.length > longRun.Pol.polities.length,
        `历史政权总更替数应随寿命递增而递减：短命=${shortRun.Pol.polities.length}, 人类=${humanRun.Pol.polities.length}, 长寿=${longRun.Pol.polities.length}`);
});
