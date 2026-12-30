'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const run = require('./helpers/geo-run.cjs');

run.loadEngine();

function kmBetween(R, P, rad, a, b) {
    const W = P.W, H = P.H;
    const la1 = (0.5 - R.cy[a] / H) * Math.PI, lo1 = (R.cx[a] / W - 0.5) * 2 * Math.PI;
    const la2 = (0.5 - R.cy[b] / H) * Math.PI, lo2 = (R.cx[b] / W - 0.5) * 2 * Math.PI;
    const d = Math.sin(la1) * Math.sin(la2) + Math.cos(la1) * Math.cos(la2) * Math.cos(lo1 - lo2);
    return rad * Math.acos(Math.max(-1, Math.min(1, d)));
}

function measureWorld(world) {
    const { P, Hc } = world;
    const { R, Pol } = Hc;
    const owner = Pol.end.owner;
    const nR = owner.length - 1;
    const rad = world.cfg?.radius || P.radius || 6371;
    const eSea = new Uint8Array(R.nbr.length);
    for (let k = 0; k < R.nbr.length; k++) eSea[k] = R.edges[R.eid[k]].sea ? 1 : 0;

    const byP = new Map();
    for (let r = 1; r <= nR; r++) {
        const p = owner[r];
        if (p >= 0) {
            let list = byP.get(p);
            if (!list) byP.set(p, list = []);
            list.push(r);
        }
    }
    const endByP = new Map();
    for (const c of Pol.end.countries) endByP.set(c.p, c);

    let solidCount = 0;
    let looseCount = 0;
    const extremeSnakes = [];
    const steppeIsolated = [];

    for (const [p, regs] of byP) {
        const c = endByP.get(p);
        if (!c) continue;
        if (c.loose) {
            looseCount++;
            continue;
        }
        solidCount++;

        // 1) 主连通块纵横比与细腰割点检测
        const seen = new Set();
        let main = [];
        for (const r0 of regs) {
            if (seen.has(r0)) continue;
            const g = [r0];
            seen.add(r0);
            for (let i = 0; i < g.length; i++) {
                const a = g[i];
                for (let k = R.off[a]; k < R.off[a + 1]; k++) {
                    if (eSea[k]) continue;
                    const b = R.nbr[k];
                    if (owner[b] === p && !seen.has(b)) { seen.add(b); g.push(b); }
                }
            }
            if (g.includes(c.capRegion) || (!main.includes(c.capRegion) && g.length > main.length)) main = g;
        }
        const mainSet = new Set(main);
        let areaKm2 = 0;
        let maxSpan = 0;
        for (let i = 0; i < main.length; i++) {
            areaKm2 += (R.area[main[i]] || 1);
            for (let j = i + 1; j < main.length; j++) {
                const d = kmBetween(R, P, rad, main[i], main[j]);
                if (d > maxSpan) maxSpan = d;
            }
        }
        const eqDiam = 2 * Math.sqrt(Math.max(1, areaKm2) / Math.PI);
        const elong = maxSpan / Math.max(1, eqDiam);
        let maxPinchTail = 0;
        if (main.length >= 8) {
            const root = main.includes(c.capRegion) ? c.capRegion : main[0];
            for (const cut of main) {
                if (cut === root) continue;
                const vis = new Set([root, cut]);
                const bq = [root];
                for (let i = 0; i < bq.length; i++) {
                    const a = bq[i];
                    for (let k = R.off[a]; k < R.off[a + 1]; k++) {
                        if (eSea[k]) continue;
                        const b = R.nbr[k];
                        if (mainSet.has(b) && !vis.has(b)) { vis.add(b); bq.push(b); }
                    }
                }
                const tailSize = main.length - (vis.size - 1);
                if (tailSize >= 2 && tailSize < main.length * 0.48 && tailSize > maxPinchTail)
                    maxPinchTail = tailSize;
            }
        }
        if (main.length >= 8 && (elong >= 2.8 || maxPinchTail >= 8)) {
            extremeSnakes.push({ name: c.name, n: regs.length, mainN: main.length, elong: +elong.toFixed(2), pinch: maxPinchTail });
        }

        // 2) 游牧海洋中的孤立内陆定居国检测
        let touchesSea = false, looseLen = 0, solidLen = 0, wildLen = 0;
        for (const a of regs) {
            if (R.coast[a]) touchesSea = true;
            for (let k = R.off[a]; k < R.off[a + 1]; k++) {
                const ed = R.edges[R.eid[k]];
                if (eSea[k]) {
                    if (ed.km > 0) touchesSea = true;
                    continue;
                }
                const o = owner[R.nbr[k]];
                if (o === p) continue;
                const w = Math.max(1, ed.len || 1);
                if (o < 0) wildLen += w;
                else if (endByP.get(o)?.loose) looseLen += w;
                else if (endByP.has(o)) solidLen += w;
            }
        }
        const totalExt = looseLen + solidLen + wildLen;
        if (!touchesSea && totalExt > 0 && looseLen / totalExt >= 0.65 && solidLen / totalExt <= 0.20) {
            steppeIsolated.push({
                name: c.name,
                n: regs.length,
                loosePct: Math.round(100 * looseLen / totalExt),
                solidPct: Math.round(100 * solidLen / totalExt)
            });
        }
    }
    return { solidCount, looseCount, extremeSnakes, steppeIsolated };
}

test('领土紧凑度与游牧腹地一致性：多种子高游牧世界不出现极端蛇形国与游牧海洋内陆孤立实心国', () => {
    const seeds = [602423356, 818730651, 418792081, 562351499];
    for (const seed of seeds) {
        const world = run.generate(seed, 2, { radius: 6371, countries: 60, endYear: 4700, era: 3, nomadShare: 0.35 }, false, true);
        const m = measureWorld(world);
        assert.ok(m.solidCount >= 35, `种子 ${seed} 正常定居国家数量不应被误伤，实际=${m.solidCount}`);
        assert.ok(m.looseCount >= 12, `种子 ${seed} 高游牧世界应保有游牧与部落政体，实际=${m.looseCount}`);
        assert.deepEqual(m.extremeSnakes, [], `种子 ${seed} 不应出现纵横比 >= 2.8 或细腰悬尾 >= 8 的极端蛇形长条国`);
        assert.deepEqual(m.steppeIsolated, [], `种子 ${seed} 游牧/部落海洋腹地不应残留孤立内陆定居文明国`);
    }
});

test('静态架构守门：统一 steppeOrLooseAt 谓词、蛇尾清理闭环与改朝换代硬防撞色均在位', () => {
    const root = path.resolve(__dirname, '..');
    const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
    assert.match(read('src/society/parts/polity/03-body.ts'), /const steppeOrLooseAt =/);
    for (const part of ['08-body.ts', '14-body.ts', '16-body.ts', '22-body.ts', '25-body.ts']) {
        assert.match(read(`src/society/parts/polity/${part}`), /steppeOrLooseAt\(/, `${part} 须使用统一的 steppeOrLooseAt 判定游牧/部落空间`);
    }
    assert.match(read('src/society/parts/polity/14-body.ts'), /ownRouteKm/);
    assert.match(read('src/society/parts/polity/14-body.ts'), /resolveSnakeCorridors\(y, false\)/);
    assert.match(read('src/society/parts/polity/22-body.ts'), /function resolveSnakeCorridors\(/);
    assert.match(read('src/society/parts/polity/25-body.ts'), /resolveSnakeCorridors\(E, true\)/);
    assert.match(read('src/society/history/apply.ts'), /改朝换代与篡权硬防撞/);
    // 热带湿热密林与跨海行政摩擦普适法则守门
    assert.match(read('src/society/history/regions.ts'), /jungleBarrier/);
    assert.match(read('src/society/parts/polity/03-body.ts'), /const jungle = new Float64Array/);
    assert.match(read('src/society/parts/polity/10-body.ts'), /jungleNow/);
    assert.match(read('src/society/parts/polity/11-body.ts'), /jungleImpFactor/);
    assert.match(read('src/society/parts/polity/14-body.ts'), /overseasTax/);
    assert.match(read('src/society/parts/polity/23-body.ts'), /toIsMainlandPower/);
    assert.match(read('src/society/parts/polity/23-body.ts'), /maxHostN/);
    assert.match(read('src/society/parts/polity/24-body.ts'), /frontierTribe/);
    assert.match(read('src/society/parts/society/08-body.ts'), /balanceByFamily/);
});

test('普适热带湿热密林通行与治理法则：随机星球热湿密林通行阻力高于温带平原且不孕育跨洲大帝国', () => {
    const seeds = [602423356, 818730651, 418792081, 562351499];
    let tropRoughSum = 0, tropEdgeCnt = 0;
    let tempRoughSum = 0, tempEdgeCnt = 0;
    let jungleEmperors = 0;

    for (const seed of seeds) {
        const world = run.generate(seed, 2, { radius: 6371, countries: 60, endYear: 4700, era: 3 }, false, true);
        const { R, Pol } = world.Hc;
        const nR = Pol.end.owner.length - 1;
        for (let r = 1; r <= nR; r++) {
            const isTropJungle = R.T[r] >= 20 && R.Pr[r] >= 1300 && R.woodland[r] >= 0.35;
            const isTempPlain = R.T[r] >= 6 && R.T[r] < 20 && R.Pr[r] >= 450 && R.slope[r] < 0.04 && R.arid[r] < 0.3 && R.pasture[r] < 0.45;
            if (!isTropJungle && !isTempPlain) continue;
            for (let k = R.off[r]; k < R.off[r + 1]; k++) {
                const ed = R.edges[R.eid[k]];
                if (ed.sea) continue;
                if (isTropJungle) { tropRoughSum += ed.rough || 0; tropEdgeCnt++; }
                if (isTempPlain) { tempRoughSum += ed.rough || 0; tempEdgeCnt++; }
            }
        }
        for (const c of Pol.end.countries) {
            if (c.loose || !c.imperial) continue;
            const r = c.capRegion;
            if (R.T[r] >= 22 && R.Pr[r] >= 1600 && R.woodland[r] >= 0.45) jungleEmperors++;
        }
    }
    assert.ok(tropEdgeCnt > 0 && tempEdgeCnt > 0, '测试样本须同时包含热带密林与温带平原区块');
    const tropAvg = tropRoughSum / tropEdgeCnt;
    const tempAvg = tempRoughSum / tempEdgeCnt;
    assert.ok(tropAvg > tempAvg * 1.15, `热带湿热密林平均通行阻力 (${tropAvg.toFixed(2)}) 须显著高于温带平原 (${tempAvg.toFixed(2)})`);
    assert.equal(jungleEmperors, 0, '重度热带湿热密林核心不应诞生大一统帝国');
});
