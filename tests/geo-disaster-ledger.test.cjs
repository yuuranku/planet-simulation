'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

// 运行与浏览器相同的经典脚本清单，包含编年、工程、奇观与日期细化器。
global.self = global.window = global;
global.fetch = undefined;
const source = (name) => fs.readFileSync(path.join(__dirname, '../site/engine/core', name), 'utf8');
const imports = JSON.parse(source('worker.js').match(/importScripts\(\.\.\.(\[.*?\])\.map/)[1]);
for (const file of ['../app/config.js', ...imports, 'worker.js']) vm.runInThisContext(source(file), { filename: file });

const kinds = ['quake', 'tsunami', 'volcano', 'cyclone', 'flood', 'drought', 'blizzard', 'arcane'];

function sampleWorld() {
    const fields = () => Object.fromEntries(kinds.map((k) => [k, Float32Array.of(0, 0.5, 1, 0.5)]));
    const R = {
        nR: 3,
        area: Float32Array.of(0, 1, 1, 1),
        regionOf: Int32Array.of(1, 2, 3),
        coast: Uint8Array.of(0, 1, 1, 0),
        cx: Float32Array.of(0, 1, 3, 5),
        cy: Float32Array.of(0, 0.5, 0.5, 0.5),
        off: Int32Array.of(0, 0, 1, 3, 4),
        nbr: Int32Array.of(2, 1, 3, 2),
        eid: Int32Array.of(0, 0, 1, 1),
        edges: [
            { km: 45, sea: 0 },
            { km: 80, sea: 0 }
        ]
    };
    const geo = {
        geoV: 2,
        identity: { W: 6, H: 2, cW: 1, cH: 1, endYear: 4000, magicEnabled: true },
        regionSummary: { hazardFreq: fields(), hazardExposure: fields(), sedimentRisk: Float32Array.of(0, 0, 1, 0) },
        rivers: { count: 1, regime: [3] },
        canals: { count: 0 },
        springs: { count: 0 },
        surface: { marineClass: new Uint8Array(12) },
        pulse: {
            endYear: 4000,
            dT: new Float32Array(401),
            dMoisture: new Float32Array(401),
            magicTrend: new Float32Array(401).fill(1),
            volcanicShock: new Float32Array(401)
        }
    };
    const terrain = {
        P: { elev: new Float32Array(12).fill(100) },
        K: { U: [[1], [1], [1], [1]] },
        Hy: { rivers: { offs: [0, 3], cells: [0, 2, 4], pts: new Float32Array(21).fill(320) } }
    };
    return { geo, R, terrain };
}

test('独立灾源按 λ 抽样，海啸止于岸、洪峰沿河顺流、火山灰随风向东', () => {
    const { geo, R, terrain } = sampleWorld();
    const run = () => {
        const sample = GeoSubstrate.disasterSampler(geo, R, terrain, 40367);
        return Array.from({ length: 400 }, (_, i) => sample(i * 10, 10)).flat();
    };
    const facts = run();
    assert.deepEqual(facts, run());
    assert.equal(new Set(facts.map((f) => f.eventId)).size, facts.length);
    assert.deepEqual(new Set(facts.map((f) => f.dk)), new Set(kinds));
    for (const f of facts) {
        const { affectedRegions: regs, sourceRegion: r, regionalSeverity: s } = f;
        assert.equal(regs[0], r);
        assert.equal(s[0], f.severity);
        assert.ok(s.every((v) => v > 0 && v <= 1));
        if (f.dk === 'tsunami') assert.ok(regs.every((a) => R.coast[a]));
        if (f.dk === 'flood' || f.dk === 'volcano') assert.ok(regs.every((a) => a >= r));
        if (f.dk === 'blizzard') assert.ok([1, 2, 12].includes(HistoryDate.month(f.occurredAt)));
        if (f.dk === 'cyclone') assert.ok([7, 8, 9, 10].includes(HistoryDate.month(f.occurredAt)));
    }
    for (const k of ['volcano', 'flood', 'tsunami'])
        assert.ok(facts.some((f) => f.dk === k && f.affectedRegions.length > 1));
    const full = facts.filter((f) => f.dk === 'quake').length;
    geo.regionSummary.hazardFreq.quake = geo.regionSummary.hazardFreq.quake.map((v) => v * 0.5);
    const half = run().filter((f) => f.dk === 'quake').length;
    assert.ok(half > full * 0.4 && half < full * 0.6, '仅改变中心权重、全球灾率不变会失败');
    geo.identity.magicEnabled = false;
    assert.equal(
        run().some((f) => f.dk === 'arcane'),
        false
    );
    geo.geoV = 1;
    assert.deepEqual(run(), []);
});

function fact(dk, r, time) {
    return {
        eventId: 'fixture_' + dk,
        dk,
        occurredAt: time,
        severity: 1,
        sourceRegion: r,
        affectedRegions: [r],
        regionalSeverity: [1],
        ...(dk === 'volcano' ? { volcanicWinter: true } : {})
    };
}

test('失修堤防只在同一灾区决口，损失、段号与锁定日期同源，梯田与灌溉按建成年生效', () => {
    const { geo, R, terrain } = sampleWorld();
    const sim = HistoryWorksSim.create({
        R,
        h: { seed: 5, histV: 4, W: 3, H: 1 },
        opt: { geo, fullTerrain: terrain, wonderSurvival: 'low' }
    });
    const levee = { sourceId: 's1', state: 'decay', ownerNow: 0, regions: [2, 3], edges: [], log: [] };
    const irrigation = { state: 'build', ownerNow: 0, builderP: 0, targetDone: 100, regions: [2], edges: [], log: [] };
    const terrace = { ...irrigation, log: [] };
    sim.exportRaw().push(
        { proto: 'work-levee', segs: [levee] },
        { proto: 'work-qanat', segs: [irrigation] },
        { proto: 'work-terraces', segs: [terrace] }
    );
    const owners = new Int16Array(4);
    sim.finish(90, owners, () => {});
    assert.equal(sim.terraceK[2], 0);
    assert.equal(sim.irrigationK[2], 0);
    sim.finish(100, owners, () => {});
    assert.equal(sim.terraceK[2], 1);
    assert.equal(sim.irrigationK[2], 1);
    const event = fact('flood', 2, 108.75),
        records = [],
        deaths = [];
    const n = sim.onDisaster(
        event,
        (...e) => records.push(e),
        (...d) => {
            deaths.push(d);
            return 2;
        },
        new Float32Array(4)
    );
    assert.equal(n, 2);
    assert.equal(levee.state, 'breach');
    assert.deepEqual(levee.log[0], [event.occurredAt, 'breach', '大水冲决堤防', event.eventId]);
    assert.equal(records[0][2].eventId, event.eventId);
    assert.equal(records[0][2].workSegmentId, 's1');
    assert.equal(records[0][0], event.occurredAt);
    assert.deepEqual(deaths, [[2, 0.022, 'disaster', event.occurredAt, event]]);
    // 堤防失效，完好梯田的减灾仍应保留。
    assert.ok(Math.abs(sim.disasterFactor(2, 'flood') - (1 - DataWorks.BY_ID['work-terraces'].effect.flood)) < 1e-6);
});

test('工程立项和落图共用山前泉眼、悬河、风暴潮岸格及运河鞍部，移走危险源后拒绝立项', () => {
    const { geo, R, terrain } = sampleWorld();
    geo.identity.W = 12;
    geo.identity.H = 4;
    geo.springs = { count: 2, cell: [15, 13], kind: [2, 4], flow: [120, 255] };
    geo.surface.marineClass = new Uint8Array(48);
    geo.surface.marineClass[19] = 1;
    geo.coarse = { hazard: { cyclone: [255] } };
    geo.canals = {
        count: 1,
        kind: [0],
        fromCell: [19],
        toCell: [22],
        saddleCell: [20],
        savedKm: [1200],
        cutKm: [75],
        earthworkClass: [2]
    };
    R.regionOf = Int32Array.of(1, 1, 2, 3, 3, 3, 1, 1, 2, 3, 3, 3);
    terrain.P = { W: 12, H: 4, elev: new Float32Array(48).fill(60) };
    terrain.P.elev[19] = terrain.P.elev[22] = 0;
    terrain.P.elev[18] = 10;
    terrain.Hy.lake = new Uint8Array(48);
    terrain.Hy.rivers = { offs: [0, 1], cells: [17], pts: new Float32Array(7).fill(350) };
    const P = [{ id: 0, n: 3, coh: 1, cap: 1, died: null, lin: 1, short: '齐' }];
    function develop(proto) {
        const prior = DataWorks.PROTOS;
        try {
            DataWorks.PROTOS = [DataWorks.BY_ID[proto]];
            const sim = HistoryWorksSim.create({
                h: { W: 6, H: 2, histV: 4, seed: 18 },
                R,
                P,
                D: {},
                opt: { geo, fullTerrain: terrain }
            });
            const st = {
                owner: new Int16Array(4),
                alivePs: [0],
                cs: [8],
                sg: new Int8Array(4),
                ptype: ['agrarian'],
                has: () => true,
                ev: () => {},
                bigCity: () => 0,
                popOf: () => 200000,
                TICK: 20,
                nomadAt: () => false,
                looseAt: () => false
            };
            for (let y = 0; y < 2400 && !sim.exportRaw().length; y += 20) sim.step(y, st);
            const worksRaw = sim.exportRaw();
            if (!worksRaw.length) return null;
            const world = { ...terrain, Geo: geo, Cv: { cities: [] }, cfg: { radius: 1600 } };
            const works = HistoryWorksGeo.build(world, { R, C: { cities: [] }, Pol: { worksRaw, polities: P } });
            assert.ok(works.length, worksRaw[0].segs[0].unlocatedReason || proto);
            return works[0].segs[0];
        } finally {
            DataWorks.PROTOS = prior;
        }
    }
    for (const [proto, cell] of [
        ['work-qanat', 15],
        ['work-levee', 17],
        ['work-seawall', 18]
    ]) {
        const segment = develop(proto);
        assert.equal(segment.geoCell, cell);
        assert.deepEqual([...segment.pts], [(cell % 12) + 0.5, Math.floor(cell / 12) + 0.5]);
    }
    assert.equal(develop('work-isthmus-canal').canalId, 0);
    geo.springs.kind[0] = 4;
    geo.rivers.regime[0] = 2;
    geo.coarse.hazard.cyclone[0] = 0;
    geo.canals.count = 0;
    for (const key of ['work-qanat', 'work-levee', 'work-seawall', 'work-isthmus-canal'])
        assert.equal(develop(key), null, key);
});

function request(message, reply) {
    return new Promise((resolve, reject) =>
        TerrainWorkerShim.handle(message, (m) => {
            if (m.type === 'error') reject(new Error(m.stack || m.message));
            if (m.type === reply) resolve(m);
        })
    );
}

test('人口面板同年多灾按事实月裁剪，不提前显示年末死者或丢掉首年晚月', () => {
    // 按实际打包产物执行面板的闭包函数，避免为测试向页面暴露私有入口。
    const script = source('../app/timeline.js');
    const code = script.slice(script.indexOf('const SHOCK_NAME'), script.indexOf('const fmtHead ='));
    const shocks = {
        year: [40, 40, 90, 90, 90],
        region: [1, 1, 1, 1, 2],
        cause: [0, 0, 0, 0, 0],
        dead: [1, 2, 4, 8, 16],
        causes: ['disaster'],
        occurredAt: { 0: 40.25, 1: 40.5, 2: 90.5, 3: 90.25 }
    };
    const at = vm.runInNewContext(code + '\nshocksIn', { H: { human: { shocks } } });
    assert.equal(at(1, 40.25, 90.25)[0].n, 10);
    assert.equal(at(1, 40.25, 90.25)[0].name, '灾异');
    assert.equal(at(new Set([1, 2]), 40.25, 90.25)[0].n, 26);
    delete shocks.occurredAt;
    assert.equal(at(1, 40.25, 90.25)[0].n, 12);
});

test('真实 Worker 将 7+1 灾种逐笔记入本区合法死因，公开编年、火山冬和奇观共用事实月', async () => {
    const state = { ...Config.defaults(), seed: 602423356, res: 128, gv: 2 };
    const cfg = { ...Config.toCfg(state), radius: 1600, countries: 4, endYear: 4603, era: 1, wonderDensity: 'rich' };
    const sample = GeoSubstrate.disasterSampler,
        people = HistoryPeoples.create;
    let checked = false;
    // 只替换自然灾源，在同一人口密集区制造不同时月的 8 次冲击。其余全部走真实业务入口。
    const inputs = [];
    GeoSubstrate.disasterSampler = (g, R) => {
        const r = R.weight.indexOf(Math.max(...R.weight));
        for (const k of kinds) g.regionSummary.hazardExposure[k][r] = 1;
        return (y) => {
            if (y !== 3500) return [];
            inputs.push(...kinds.map((k, i) => fact(k, r, y + (i + 1) / 12)));
            return inputs.slice();
        };
    };
    HistoryPeoples.create = (opts) => {
        // 模拟外部模块绕过灾种映射传入非法死因，入口必须在任何写操作前抛错。
        assert.throws(() => opts.onDeath(2, 0, 'quake'), RangeError);
        checked = true;
        return people(opts);
    };
    try {
        await request({ type: 'generate', cfg }, 'ready');
    } finally {
        HistoryPeoples.create = people;
        GeoSubstrate.disasterSampler = sample;
    }
    assert.ok(checked);
    assert.equal(inputs.length, 8);
    const w = TerrainWorkerShim._world();
    const { data: H } = await request({ type: 'history', id: 71 }, 'historyStart');
    const s = H.human.shocks;
    for (const f of inputs) {
        const e = H.events.find((row) => row.eventId === f.eventId && row.kind === 'disaster');
        for (const [key, value] of Object.entries(f)) assert.deepEqual(e[key], value);
        assert.equal(e.time, f.occurredAt);
        assert.equal(e.month, HistoryDate.month(f.occurredAt));
        const rows = Object.keys(s.eventId).filter((i) => s.eventId[i] === f.eventId);
        assert.ok(rows.length > 0, f.dk);
        let total = 0;
        for (const i of rows) {
            assert.equal(s.region[i], f.sourceRegion);
            assert.equal(s.causes[s.cause[i]], f.dk === 'arcane' ? 'magic' : 'disaster');
            assert.equal(s.occurredAt[i], f.occurredAt);
            total += s.dead[i];
        }
        assert.equal(total, e.dead);
        if (f.dk === 'volcano') assert.match(e.text, /夏雪/);
    }
    assert.equal(w.Geo.pulse.volcanicShock[350], 1);
    const witness = w.Cv.wonders.find((a) => a.base !== 'city' && a.r > 0 && a.done && a.done < 4600);
    assert.ok(witness, '需要一座落成的奇观');
    const hit = fact('quake', witness.r, HistoryDate.ceil(witness.done) + 0.25);
    hit.eventId = 'single_quake';
    w.Hc.Pol.events.push({ ...hit, kind: 'disaster', year: hit.occurredAt, r: hit.sourceRegion });
    HistoryApply.rebuildWondersOnly(w, w.Hc, 0);
    const row = w.Cv.wonderEvents.find((e) => e.eventId === hit.eventId && e.wonderId === witness.id);
    assert.ok(row);
    assert.equal(row.occurredAt, hit.occurredAt);
    assert.equal(HistoryDate.event(row).time, hit.occurredAt);
    for (const e of w.Cv.wonderEvents.filter((e) => e.text.includes('地大震')))
        assert.ok(w.Hc.Pol.events.some((f) => f.eventId === e.eventId && f.occurredAt === e.year));
});
