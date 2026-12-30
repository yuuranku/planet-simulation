'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const run = require('./helpers/geo-run.cjs');

let loaded = false;
function ensureEngine() {
    if (!loaded) {
        run.loadEngine();
        loaded = true;
    }
}

function makeRng(seed) {
    let s = seed >>> 0;
    return () => {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

function syncLandMask(doc) {
    Creation.ensureHuman(doc);
    const human = Creation.humanView(doc);
    const W = human.W, H = human.H;
    const coarseW = doc.W, coarseH = doc.H;
    for (let y = 0; y < H; y++) {
        const cy = Math.min(coarseH - 1, y >> 1);
        for (let x = 0; x < W; x++) {
            const cx = Math.min(coarseW - 1, x >> 1);
            const t = doc.terrain[cy * coarseW + cx];
            human.land[y * W + x] = t > 0 ? 1 : 0;
        }
    }
}

// =========================================================================
// 战区 5（第 61–75 轮）：空白建世界、全笔刷撤重做、破坏性交叉与 300 步模糊压测
// =========================================================================

test('R61-63: 空白建世界极端海陆状态（0陆地 / 全陆地 / 单像素陆地）校验、打包往返与安全拦截', () => {
    ensureEngine();

    // 1. 全海（0 陆地）
    const emptyDoc = Creation.newDoc({ W: 64, H: 32, seed: 1001, name: '全海空白星' });
    syncLandMask(emptyDoc);
    const emptyIssues = Creation.check(emptyDoc);
    assert.ok(Array.isArray(emptyIssues) && emptyIssues.some((x) => x.level === 'error'), '0 陆地空白世界必须检出 error 提示');
    const unpackedEmpty = Creation.validate(Creation.unpack(Creation.pack(emptyDoc)));
    assert.equal(unpackedEmpty.W, 64);
    assert.equal(unpackedEmpty.H, 32);

    // 2. 全陆（0 海洋）
    const allLandDoc = Creation.newDoc({ W: 64, H: 32, seed: 1002, name: '全陆空白星' });
    allLandDoc.terrain.fill(800);
    allLandDoc.modes.terrain = 'manual';
    syncLandMask(allLandDoc);
    const allLandIssues = Creation.check(allLandDoc);
    assert.ok(allLandIssues.some((x) => x.level === 'error'), '全陆无海世界必须检出 error 提示');
    const unpackedLand = Creation.validate(Creation.unpack(Creation.pack(allLandDoc)));
    assert.equal(unpackedLand.terrain[0], 800);

    // 3. 单格微岛（陆地 < 2%）
    const tinyDoc = Creation.newDoc({ W: 64, H: 32, seed: 1003, name: '单格微岛星' });
    tinyDoc.terrain[16 * 64 + 32] = 500;
    tinyDoc.modes.terrain = 'manual';
    syncLandMask(tinyDoc);
    const tinyIssues = Creation.check(tinyDoc);
    assert.ok(tinyIssues.some((x) => x.level === 'warn'), '极低陆地比例应产生 warn 警告而非崩溃');
    assert.ok(!tinyIssues.some((x) => x.level === 'error'), '有陆地有海洋的单格微岛不应报全海/全陆 error');
});

test('R64-66: 全 13 种地形笔刷跨 180° 经线与极点描边 + 连续撤销/重做字节级还原校验', () => {
    ensureEngine();
    const doc = Creation.newDoc({ W: 64, H: 32, seed: 2025, name: '笔刷压测星' });
    for (let y = 8; y < 24; y++) {
        for (let x = 0; x < 64; x++) {
            if (x < 10 || x > 54 || (x > 20 && x < 42)) doc.terrain[y * 64 + x] = 420;
        }
    }
    doc.modes.terrain = 'manual';
    syncLandMask(doc);
    const baseSnapshot = Float32Array.from(doc.terrain);
    const records = [];

    const tools = Array.isArray(Creation.TERRAIN_TOOLS)
        ? Creation.TERRAIN_TOOLS.map((t) => (typeof t === 'string' ? t : t.id))
        : Object.keys(Creation.TERRAIN_TOOLS);
    assert.ok(tools.length >= 6, '应存在多种地形笔刷工具');

    for (let idx = 0; idx < tools.length; idx++) {
        const tool = tools[idx];
        const st = Creation.beginStroke(doc, tool, { size: 4, strength: 0.85, roughness: 0.35 });
        if (!st) continue;
        // 故意跨 180° 经线（x 从 62 拖到 67，再从 2 拖到 -2）并触及极点（y=0 和 y=31）
        Creation.strokeTo(doc, st, 62, 14);
        Creation.strokeTo(doc, st, 67, 15);
        Creation.strokeTo(doc, st, 2, 16);
        Creation.strokeTo(doc, st, -2, 0);
        Creation.strokeTo(doc, st, 30, 31);
        const rec = Creation.endStroke(doc, st);
        if (rec) records.push(rec);
    }

    for (let i = 0; i < doc.terrain.length; i++) {
        assert.ok(Number.isFinite(doc.terrain[i]), `地形格 ${i} 出现非有限值`);
    }

    const afterAllTerrain = Float32Array.from(doc.terrain);

    // 逆序全部撤销，必须与初始基底逐字节一致
    for (let i = records.length - 1; i >= 0; i--) {
        Creation.applyRecord(doc, records[i], -1);
    }
    assert.deepEqual(doc.terrain, baseSnapshot, '全部地形笔刷全撤销后高程必须逐字节精确还原');

    // 再全部重做，必须与绘制完状态逐字节一致
    for (let i = 0; i < records.length; i++) {
        Creation.applyRecord(doc, records[i], 1);
    }
    assert.deepEqual(doc.terrain, afterAllTerrain, '全重做后高程必须与绘制终态逐字节一致');
});

test('R67-69: 全人文图层笔刷 / 填充桶 / 套索 + 宗主环检测 + 删除全部实体外键一致性校验', () => {
    ensureEngine();
    const doc = Creation.newDoc({ W: 64, H: 32, seed: 3030, name: '人文压测星' });
    for (let y = 6; y < 26; y++) {
        for (let x = 10; x < 54; x++) doc.terrain[y * 64 + x] = 600;
    }
    doc.modes.terrain = 'manual';
    syncLandMask(doc);

    const cul1 = Creation.addEntity(doc, 'culture', { name: '测试<script>alert(1)</script>文明' });
    const cul2 = Creation.addEntity(doc, 'culture', { name: '沧海文明' });
    const lang1 = Creation.addEntity(doc, 'language', { name: '古测试语', culture: cul1.id });
    const rel1 = Creation.addEntity(doc, 'religion', { name: '星辰教' });
    const c1 = Creation.addEntity(doc, 'country', { name: '甲国' });
    const c2 = Creation.addEntity(doc, 'country', { name: '乙国' });
    const c3 = Creation.addEntity(doc, 'country', { name: '丙国' });
    const p1 = Creation.addEntity(doc, 'province', { name: '甲北省', country: c1.id });
    const p2 = Creation.addEntity(doc, 'province', { name: '乙南省', country: c2.id });

    const human = Creation.humanView(doc);
    const beforeCountry = Int16Array.from(human.layers.country);
    const labelRecs = [];
    const ls1 = Creation.beginLabel(doc, 'country', c1.id, 6);
    if (ls1) {
        Creation.labelTo(doc, ls1, 40, 24);
        Creation.labelTo(doc, ls1, 56, 28);
        const r = Creation.endLabel(doc, ls1);
        if (r) labelRecs.push(r);
    }
    const lassoRec = Creation.lasso(doc, 'country', c2.id, [[70, 20], [95, 20], [95, 42], [70, 42]]);
    if (lassoRec) labelRecs.push(lassoRec);
    const fillRec = Creation.fill(doc, 'country', c3.id, 30, 30);
    if (fillRec) labelRecs.push(fillRec);

    const afterCountry = Int16Array.from(human.layers.country);
    for (let i = labelRecs.length - 1; i >= 0; i--) Creation.applyRecord(doc, labelRecs[i], -1);
    assert.deepEqual(human.layers.country, beforeCountry, '人文笔刷/套索/填充全撤销必须精确还原');
    for (let i = 0; i < labelRecs.length; i++) Creation.applyRecord(doc, labelRecs[i], 1);
    assert.deepEqual(human.layers.country, afterCountry, '人文笔刷/套索/填充全重做必须精确一致');

    // 宗主循环检测：自指 / 2-环 / 3-环
    assert.notEqual(Creation.liegeCycle([{ id: 1, liegeOverride: 1 }]), null, '自指宗主必须检出环');
    assert.notEqual(Creation.liegeCycle([{ id: 1, liegeOverride: 2 }, { id: 2, liegeOverride: 1 }]), null, '二元宗主环必须检出');
    assert.notEqual(Creation.liegeCycle([{ id: 1, liegeOverride: 2 }, { id: 2, liegeOverride: 3 }, { id: 3, liegeOverride: 1 }]), null, '三元宗主环必须检出');
    assert.equal(Creation.liegeCycle([{ id: 1, liegeOverride: 2 }, { id: 2, liegeOverride: 3 }, { id: 3, liegeOverride: -1 }]), null, '合法链条不应误报环');

    // 删宗主国同时检验附庸悬空状态与级联省份清理
    c2.liegeOverride = c1.id;
    c2.electorOverride = true;
    c2.vassalKind = 'protectorate';
    c2.protectorate = true;
    c3.cultureOverride = cul1.id;
    Creation.removeEntities(doc, 'country', new Set([c1.id]));
    assert.ok(!doc.provinces.some((p) => p.id === p1.id), '删国家必须级联删除下属省份');
    assert.equal(c2.liegeOverride, undefined, '删宗主必须清附庸 liegeOverride');
    assert.equal(c2.electorOverride, undefined, '删宗主必须清附庸 electorOverride');
    assert.equal(c2.vassalKind, undefined, '删宗主必须清附庸 vassalKind');
    assert.equal(c2.protectorate, undefined, '删宗主必须清附庸 protectorate');

    // 删文化必须清语言的 culture 外键与国家的 cultureOverride
    Creation.removeEntities(doc, 'culture', new Set([cul1.id]));
    assert.equal(lang1.culture, null, '删文化必须清 language.culture');
    assert.equal(c3.cultureOverride, undefined, '删文化必须清 country.cultureOverride');
    assert.ok(cul2 && rel1 && p2);
});

test('R70-72: 破坏性交叉压测 — 建完国/省/城/路后把脚下陆地全降海，check/pack/删光零崩溃', () => {
    ensureEngine();
    const doc = Creation.newDoc({ W: 64, H: 32, seed: 4040, name: '淹没破坏星' });
    for (let y = 6; y < 26; y++) {
        for (let x = 10; x < 54; x++) doc.terrain[y * 64 + x] = 550;
    }
    doc.modes.terrain = 'manual';
    syncLandMask(doc);

    const c1 = Creation.addEntity(doc, 'country', { name: '亚特兰蒂斯' });
    const p1 = Creation.addEntity(doc, 'province', { name: '王畿行省', country: c1.id });
    const h = Creation.humanView(doc);
    for (let y = 16; y < 44; y++) {
        for (let x = 24; x < 96; x++) {
            h.layers.country[y * h.W + x] = c1.id;
            h.layers.province[y * h.W + x] = p1.id;
        }
    }
    doc.modes.country = 'manual';
    doc.modes.province = 'manual';
    doc.cities.push(
        { id: 1, name: '圣城', x: 25, y: 15, size: 'metropolis', capital: true, pop: 50000 },
        { id: 2, name: '东港', x: 40, y: 15, size: 'city', capital: false, pop: 12000 }
    );
    doc.modes.cities = 'manual';
    doc.roads.push({ id: 1, kind: 'land', a: 1, b: 2, cls: 'trunk', src: 'manual', pts: [25, 15, 32, 15, 40, 15] });
    doc.modes.roads = 'manual';
    Creation.syncHumanCoarse(doc, ['country', 'province']);

    // 破坏性降海：把圣城和左半边全部降成深海 -2500m
    for (let y = 0; y < 32; y++) {
        for (let x = 0; x < 33; x++) doc.terrain[y * 64 + x] = -2500;
    }
    syncLandMask(doc);
    Creation.syncHumanCoarse(doc, ['country', 'province']);

    const issues = Creation.check(doc);
    assert.ok(Array.isArray(issues), '淹没城市后 check 应返回有效问题数组而非抛错');

    const restored = Creation.validate(Creation.unpack(Creation.pack(doc)));
    assert.equal(restored.cities.length, 2);

    // 一键删光所有国家与城市也不得崩溃
    Creation.removeEntities(doc, 'country', new Set(doc.countries.map((c) => c.id)));
    doc.cities.length = 0;
    const issuesAfterClear = Creation.check(doc);
    assert.ok(Array.isArray(issuesAfterClear));
});

test('R73-74: 300 步随机连操状态机模糊压测（地形+实体增删+人文涂抹+撤重做+每50步打包验真）', () => {
    ensureEngine();
    const rnd = makeRng(20261225);
    const doc = Creation.newDoc({ W: 64, H: 32, seed: 5050, name: '300步随机连操星' });
    for (let y = 6; y < 26; y++) {
        for (let x = 8; x < 56; x++) doc.terrain[y * 64 + x] = 400;
    }
    doc.modes.terrain = 'manual';
    syncLandMask(doc);

    const undoStack = [];
    const redoStack = [];
    const layers = ['country', 'province', 'culture', 'language', 'religion'];

    for (let step = 0; step < 300; step++) {
        const op = Math.floor(rnd() * 8);
        if (op === 0) {
            const tool = rnd() < 0.5 ? 'land' : 'sea';
            const st = Creation.beginStroke(doc, tool, { size: 2 + Math.floor(rnd() * 4), strength: 0.7 });
            if (st) {
                const x0 = Math.floor(rnd() * 64), y0 = Math.floor(rnd() * 32);
                Creation.strokeTo(doc, st, x0, y0);
                Creation.strokeTo(doc, st, x0 + (rnd() * 10 - 5), y0 + (rnd() * 8 - 4));
                const rec = Creation.endStroke(doc, st);
                if (rec) { undoStack.push(rec); redoStack.length = 0; }
                syncLandMask(doc);
            }
        } else if (op === 1) {
            const layer = layers[Math.floor(rnd() * layers.length)];
            if (layer === 'province') {
                if (doc.countries.length) {
                    const owner = doc.countries[Math.floor(rnd() * doc.countries.length)];
                    Creation.addEntity(doc, 'province', { country: owner.id });
                }
            } else if (layer === 'language') {
                const cul = doc.cultures.length ? doc.cultures[Math.floor(rnd() * doc.cultures.length)].id : null;
                Creation.addEntity(doc, 'language', { culture: cul });
            } else {
                Creation.addEntity(doc, layer, {});
            }
        } else if (op === 2) {
            const layer = layers[Math.floor(rnd() * layers.length)];
            const table = doc[Creation.TABLE[layer]];
            if (table.length) {
                const victim = table[Math.floor(rnd() * table.length)];
                Creation.removeEntities(doc, layer, new Set([victim.id]));
            }
        } else if (op === 3) {
            const layer = layers[Math.floor(rnd() * layers.length)];
            const table = doc[Creation.TABLE[layer]];
            if (table.length) {
                const target = table[Math.floor(rnd() * table.length)];
                const st = Creation.beginLabel(doc, layer, target.id, 3 + Math.floor(rnd() * 5));
                if (st) {
                    Creation.labelTo(doc, st, Math.floor(rnd() * 128), Math.floor(rnd() * 64));
                    const rec = Creation.endLabel(doc, st);
                    if (rec) { undoStack.push(rec); redoStack.length = 0; }
                }
            }
        } else if (op === 4 && undoStack.length) {
            const rec = undoStack.pop();
            Creation.applyRecord(doc, rec, -1);
            redoStack.push(rec);
            syncLandMask(doc);
        } else if (op === 5 && redoStack.length) {
            const rec = redoStack.pop();
            Creation.applyRecord(doc, rec, 1);
            undoStack.push(rec);
            syncLandMask(doc);
        } else if (op === 6 && doc.countries.length >= 2) {
            const a = doc.countries[Math.floor(rnd() * doc.countries.length)];
            const b = doc.countries[Math.floor(rnd() * doc.countries.length)];
            const prev = a.liegeOverride;
            a.liegeOverride = b.id;
            if (Creation.liegeCycle(doc.countries) != null) a.liegeOverride = prev;
        } else if (op === 7) {
            Creation.syncHumanCoarse(doc, layers);
            Creation.check(doc);
        }

        if ((step + 1) % 50 === 0) {
            const countryIds = new Set(doc.countries.map((c) => c.id));
            const cultureIds = new Set(doc.cultures.map((c) => c.id));
            for (const p of doc.provinces) {
                assert.ok(countryIds.has(p.country), `第 ${step + 1} 步发现孤儿省份指向不存在国家 ${p.country}`);
            }
            for (const l of doc.languages) {
                assert.ok(l.culture == null || cultureIds.has(l.culture), `第 ${step + 1} 步发现语言悬空文化外键 ${l.culture}`);
            }
            assert.equal(Creation.liegeCycle(doc.countries), null, `第 ${step + 1} 步宗主关系出现非法循环`);
            const roundtrip = Creation.validate(Creation.unpack(Creation.pack(doc)));
            assert.equal(roundtrip.countries.length, doc.countries.length);
            assert.equal(roundtrip.provinces.length, doc.provinces.length);
        }
    }
});

test('R75: 空白建世界端到端真实推演（空白造陆 -> rasterHeightmap -> TerrainWorkerShim 完整生成与历史）', () => {
    ensureEngine();
    const doc = Creation.newDoc({ W: 64, H: 32, seed: 6060, name: '空白终极生成星' });
    for (let y = 4; y < 28; y++) {
        for (let x = 6; x < 58; x++) {
            const dx = (x - 32) / 22, dy = (y - 16) / 10;
            const d = Math.hypot(dx, dy);
            if (d < 0.95) doc.terrain[y * 64 + x] = Math.round(180 + (1 - d) * 1400);
        }
    }
    doc.modes.terrain = 'manual';
    syncLandMask(doc);
    const engInput = Creation.engineInput(doc);
    const raster = Creation.heightmap(doc);
    assert.ok(raster && raster.elev && raster.elev.length > 0, '空白底稿应正确输出 heightmap');

    const world = run.generate(6060, 2, { countries: 6, endYear: 1803, creationTerrain: true }, false, true, {
        creation: engInput,
        terrainRaster: raster
    });
    assert.ok(world && world.P && world.Cv && world.history, '空白底稿应能成功完成全管线地理+人文+历史推演');
    assert.ok(world.Cv.cultures.length > 0, '空白手绘大陆应正常诞生文明');
    assert.ok(world.Cv.countries.length > 0, '空白手绘大陆应正常诞生国家');
    for (let i = 0; i < world.P.elev.length; i++) {
        assert.ok(Number.isFinite(world.P.elev[i]), '生成地形不应出现 NaN');
    }
});

test('R91-96: 100轮深度修复全套核心内核回归（删最后实体回退empty/高原锁海/细笔塑形/道路零长段/删宗主防环/水下脏格隔离）', () => {
    ensureEngine();

    // 1. 删除最后一个国家后，非 authored 模式必须自动将 modes.country / modes.province 回退 empty，防止 98% 洗白列国
    const d1 = Creation.newDoc({ W: 64, H: 32, seed: 7070, name: '删最后实体回归星' });
    for (let y = 8; y < 24; y++) for (let x = 10; x < 50; x++) d1.terrain[y * 64 + x] = 250;
    syncLandMask(d1);
    const solo = Creation.addEntity(d1, 'country', { name: '独国' });
    const soloProv = Creation.addEntity(d1, 'province', { name: '独省', country: solo.id });
    d1.modes.country = 'manual';
    d1.modes.province = 'manual';
    Creation.removeEntities(d1, 'country', new Set([solo.id]));
    assert.equal(d1.countries.length, 0);
    assert.equal(d1.provinces.length, 0);
    assert.equal(d1.modes.country, 'empty', '删光国家后 modes.country 应回退 empty');
    assert.equal(d1.modes.province, 'empty', '级联删光省份后 modes.province 应回退 empty');
    assert.equal(soloProv.country, solo.id);

    // 2. plateau 笔刷不得将深海刷成 -0.01m 浅滩台地
    const d2 = Creation.newDoc({ W: 64, H: 32, seed: 7071, name: '高原锁海回归星' });
    syncLandMask(d2);
    const stPlat = Creation.beginStroke(d2, 'plateau', { size: 4, strength: 0.9, protectCoast: true });
    Creation.strokeTo(d2, stPlat, 32, 16);
    Creation.endStroke(d2, stPlat);
    assert.ok(d2.terrain[16 * 64 + 32] < -1000, 'plateau 在深海上落笔不得将海底抬成 -0.01m');

    // 3. 细笔起稿岛屿后，山脉笔刷可对其正常塑形（不再因粗格 <= 0 静默失效）
    const d3 = Creation.newDoc({ W: 64, H: 32, seed: 7072, name: '细笔塑形回归星' });
    syncLandMask(d3);
    const stFine = Creation.beginStroke(d3, 'land', { size: 0.5, strength: 0.8, algorithm: 0, jitter: 0 });
    Creation.strokeTo(d3, stFine, 30, 16);
    Creation.strokeTo(d3, stFine, 32, 16);
    Creation.endStroke(d3, stFine);
    const stMt = Creation.beginStroke(d3, 'mountain', { size: 3, strength: 0.9, algorithm: 0, jitter: 0, protectCoast: true });
    Creation.strokeTo(d3, stMt, 31, 16);
    Creation.endStroke(d3, stMt);
    assert.ok(d3.terrain[16 * 64 + 31] > 0, '细笔起稿的岛屿应能被山地笔刷正常塑形抬高');

    // 4. 道路含零长段时 moveTracedKnot 不得丢弃移动后的节点导致 validate 崩溃
    const roadZero = {
        id: 99, kind: 'land', cls: 'trunk', a: 1, b: 2, src: 'auto',
        pts: [10, 10, 10, 10, 20, 10],
        knots: [10, 10, 10, 10, 20, 10]
    };
    const nextKnots = [10, 10, 12, 12, 20, 10];
    const reshaped = Creation.reshapeRoad(roadZero, nextKnots, 32);
    roadZero.pts = reshaped;
    roadZero.knots = nextKnots;
    const d4 = Creation.newDoc({ W: 64, H: 32, seed: 7073, name: '零长段道路星' });
    d4.roads.push(roadZero);
    assert.doesNotThrow(() => Creation.validate(d4), '含零长段道路移动节点后仍应通过 validate');

    // 5. 删宗主国时若 delete liegeOverride 会回退 currentLiege 成环，应自动置 liegeOverride = -1 防成环
    const d5 = Creation.newDoc({ W: 64, H: 32, seed: 7074, name: '宗主防环星' });
    syncLandMask(d5);
    const kA = Creation.addEntity(d5, 'country', { name: '甲国' });
    const kB = Creation.addEntity(d5, 'country', { name: '乙国' });
    const kC = Creation.addEntity(d5, 'country', { name: '丙国' });
    kA.currentLiege = kB.id;
    kB.currentLiege = kA.id; // 旧世界遗产潜在互指
    kA.liegeOverride = kC.id; // 当前改为臣服丙国（原本无环）
    Creation.removeEntities(d5, 'country', new Set([kC.id]));
    assert.equal(Creation.liegeCycle(d5.countries), null, '删去宗主丙国后不得让甲乙回退成循环宗主');

    // 6. applyRecord 对已删除道路/实体的 roadClass / label.names 不得抛 TypeError
    assert.doesNotThrow(() => {
        Creation.applyRecord(d5, { type: 'roadClass', id: 999999, layer: 'roads', before: { cls: 'local', mode: 'edited' }, after: { cls: 'trunk', mode: 'edited' } }, -1);
    }, '对缺失道路执行 roadClass 撤重做不应崩溃');

    // 7. setHumanLand 新露出陆地时自动清理水下跨国非法省界组合，杜绝 CreationCurrent.prepare 崩溃
    const d7 = Creation.newDoc({ W: 64, H: 32, seed: 7075, name: '水下脏格隔离星' });
    for (let y = 8; y < 24; y++) for (let x = 10; x < 50; x++) d7.terrain[y * 64 + x] = 300;
    syncLandMask(d7);
    const cA = Creation.addEntity(d7, 'country', { name: '东国' });
    const cB = Creation.addEntity(d7, 'country', { name: '西国' });
    const pA = Creation.addEntity(d7, 'province', { name: '东省', country: cA.id });
    const h7 = Creation.humanView(d7);
    const testCell = 20 * h7.W + 30;
    h7.land[testCell] = 0; // 先沉入水下
    h7.layers.country[testCell] = cB.id; // 水下残留西国与东省非法组合
    h7.layers.province[testCell] = pA.id;
    const nextLand = Uint8Array.from(h7.land);
    nextLand[testCell] = 1; // 重新露出水面
    Creation.setHumanLand(d7, nextLand, h7.W, h7.H);
    assert.equal(h7.layers.province[testCell], -1, '新露陆地格的跨国非法省界应自动清洗为 -1');
});

test('R97: 全站源码静态守门回归（字段拼写/空世界保护/防重入锁/全按键Esc分层/CSS防划蓝）', () => {
    const fs = require('node:fs');
    const path = require('node:path');
    const root = path.join(__dirname, '..');
    const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

    // 1. 创作台自定义制度/裂分/省名刷新绝不再出现旧拼错字段 civOverride / langOverride / relOverride
    for (const f of ['src/ui/parts/creation-studio/04-body.ts', 'src/ui/parts/creation-studio/05-body.ts', 'src/ui/parts/creation-studio/06-body.ts']) {
        const src = read(f);
        assert.ok(!/\b(civOverride|currentCiv|langOverride|relOverride)\b/.test(src), `${f} 不得残留旧拼错字段`);
    }
    // 2. editWorld finally 必须释放 openingEdit 防永久死锁
    const cs06 = read('src/ui/parts/creation-studio/06-body.ts');
    assert.match(cs06, /openingEdit = false;[\s\S]*?if \(sequence === openSequence && !S\?\.busy\)/, 'editWorld finally 必须重置 openingEdit');
    // 3. appMain.drawTools 空世界判空，根治删当前星 reading W 崩溃
    const main03 = read('src/ui/parts/main/03-body.ts');
    assert.match(main03, /appMain\.drawTools\s*=[\s\S]{0,120}if\s*\(!d\)\s*return;/, 'drawTools 必须首行判空 appMain.data');
    // 4. map-import 切换原图解读方式前必须校验 serial，避免 100% 静默不刷新
    const mapImport = read('src/ui/map-import.ts');
    assert.match(mapImport, /const prevSerial = d\.serial;/, 'map-import 必须对比 ensureGrid 之前的 serial');
    // 5. 创作台 CSS 面板防拖画划蓝
    const themeCss = read('site/app/engine-theme.css');
    assert.match(themeCss, /#edPanel[\s\S]*?user-select:\s*none/, '编辑器侧栏与工具条必须禁用误选文本划蓝');
    // 6. 创作工作室 holdBusy 防内层 work() 提前解锁外层
    const cs05 = read('src/ui/parts/creation-studio/05-body.ts');
    assert.match(cs05, /function holdBusy\(/, '05-body.ts 必须包含作用域忙锁 holdBusy');
    // 7. 人物生成防连按 Enter 重复生成
    const personSrc = read('src/ui/person.ts');
    assert.match(personSrc, /if \(!btn \|\| btn\.disabled\) return;/, 'person.ts onsubmit 必须守卫 disabled 防重入');
    // 8. 国力榜/奇观/城市/时间轴 Esc 分层阻止双重关闭
    for (const f of ['src/ui/power-rank.ts', 'src/ui/poi-ui.ts', 'src/ui/city.ts', 'src/ui/parts/timeline/01-body.ts']) {
        const src = read(f);
        assert.match(src, /stopImmediatePropagation\(\)/, `${f} Esc 消费必须阻断传播防双重关闭`);
    }
});
