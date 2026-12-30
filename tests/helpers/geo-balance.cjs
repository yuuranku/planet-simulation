'use strict';
// node tests/helpers/geo-balance.cjs 100，使用和阻断测试相同的完整 Worker 入口。
const { Worker, parentPort, workerData } = require('node:worker_threads');
const { availableParallelism } = require('node:os');
const assert = require('node:assert/strict');
const { loadEngine, generate } = require('./geo-run.cjs');
const median = (values) => {
    const a = [...values].sort((x, y) => x - y);
    return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2;
};

function terrain(seed) {
    const width = 128,
        height = 64;
    const elev = Float32Array.from({ length: width * height }, (_, i) => {
        const x = i % width,
            y = Math.floor(i / width);
        return 950 * (1 - ((x - 60) / 40) ** 2 - ((y - 30) / 23) ** 2) + 120 * Math.cos((x + seed) / 5);
    });
    return {
        terrainRaster: { width, height, elev },
        terrainInput: {
            version: 1,
            kind: 'heightmap-png',
            width,
            height,
            bitDepth: 8,
            projection: 'equirectangular',
            asset: { hash: 'a'.repeat(64), mime: 'image/png', byteLength: 65536 },
            intervention: 0,
            protectCoast: true,
            protectIslands: true,
            protectLakes: true,
            invert: false,
            seaGray: 128,
            minElevation: -6000,
            maxElevation: 3000
        }
    };
}

function sample(index, gv, pulse = 0) {
    const seed = 602423356 + index * 3571;
    const cfg = { countries: 16, endYear: 1803 + 100 * (index % 5) };
    const inputs = {};
    const scenario = index % 12;
    const absent = scenario === 1 ? ['coal'] : scenario === 2 ? ['copper', 'tin'] : [];
    if (scenario === 3) {
        const { terrainRaster, terrainInput } = terrain(seed);
        Object.assign(cfg, { terrainInput, creationTerrain: true });
        inputs.terrainRaster = terrainRaster;
    }
    if (scenario === 4) Object.assign(cfg, { land: 0.22, cores: [14, 16], coreSpread: 170 });
    if (scenario === 5) cfg.flux = 1160;
    const build = GeoSubstrate.buildWorldGeo;
    if (pulse || absent.length)
        GeoSubstrate.buildWorldGeo = (...args) => {
            const g = build(...args);
            if (pulse) {
                // 同一片中晚期历史窗口，分别施加冷谷和暖峰。其余年代补偿由真实气候校准完成。
                for (const series of [g.pulse.dT, g.pulse.dMoisture]) {
                    series.fill(0);
                    series.fill(pulse, 100, 160);
                }
            }
            if (!absent.length) return g;
            // 在模拟入口注入完全缺矿的测试条件，同时剔除稀疏表与矿带。
            const keep = Array.from(g.deposits.resource, (id) => !absent.includes(Geology.resources[id]));
            for (const k of absent) g.coarse.res[k].fill(0);
            for (const [key, col] of Object.entries(g.deposits))
                if (ArrayBuffer.isView(col)) g.deposits[key] = col.filter((_, i) => keep[i]);
            g.deposits.count = g.deposits.grade.length;
            g.belts = g.belts.filter((b) => !absent.includes(b.resource));
            return g;
        };
    let w;
    try {
        w = generate(seed, gv, cfg, scenario === 6, false, inputs);
    } finally {
        GeoSubstrate.buildWorldGeo = build;
    }
    const { Pol, D } = w.Hc;
    const states = Pol.polities.filter(
        (q) => q.peakN > 0 && (!q.rtype || (q.rebelUntil != null && q.rebelUntil < (q.died ?? D.E)))
    );
    const { initial, births, deaths } = Pol.human.ledger;
    // 和时间轴同读易手记录。无地者与尚未转为独立政权的起义军不计入有效国家数。
    const count = (year) => {
        const active = new Set(),
            { off, owner, year: times } = Pol.own;
        for (let r = 1; r < off.length - 1; r++) {
            let p = -1;
            for (let i = off[r]; i < off[r + 1] && times[i] <= year; i++) p = owner[i];
            if (p < 0) continue;
            const q = Pol.polities[p];
            if (!q.rtype || year < q.rebelSince || (q.rebelUntil != null && year >= q.rebelUntil)) active.add(p);
        }
        return active.size;
    };
    const start = Math.max(0, Math.min(D.E, Math.floor(Math.min(...D.Y.subarray(3 * D.NN + 1, 4 * D.NN)) / 10) * 10));
    const before =
        Math.max(start + 10, Math.floor((D.E - Math.max(300, Math.round(0.15 * (D.E - start)))) / 10) * 10) - 10;
    const series = Array.from({ length: Math.floor(D.E / 100) }, (_, i) => count((i + 1) * 100));
    const share = (f) => states.filter(f).length / states.length;
    assert.ok(Number.isFinite(initial + births - deaths) && initial + births > deaths, String(seed));
    const quota = Pol.end.countries.filter((q) => w.Hc.R.newW[q.capRegion] <= 0.5).length;
    assert.ok(Pol.stats.alive > 0, '终局无国家，种子 ' + seed);
    if (gv === 2) {
        assert.equal(w.Geo.dynamic.year, D.E);
        for (const key of absent) assert.ok(!w.Geo.regionSummary.resPotential[key].some(Boolean));
    }
    return {
        climate: require('node:crypto').createHash('sha256').update(w.Cl.Pann).update(w.Cl.koppen).digest('hex'),
        pop: initial + births - deaths,
        series,
        before: count(before),
        quota,
        terminal: Pol.stats.alive,
        onTarget: Number(quota >= cfg.countries && quota <= cfg.countries + Math.floor(cfg.countries / 10)),
        life: median(states.map((q) => (q.died ?? D.E) - q.born)),
        pastoral: share((q) => q.nomad || q.type === 'pastoral'),
        maritime: share((q) => !q.nomad && q.type === 'maritime'),
        agrarian: share((q) => !q.nomad && q.type === 'agrarian'),
        raids: Pol.military.campaigns.filter(
            (c) =>
                c.objective === 'raid' &&
                (!pulse || (c.calculatedThroughYear >= 1000 && c.calculatedThroughYear < 1600))
        ).length,
        migration: Pol.human.migration.filter(
            (m) => m.reason === '逐水草避荒' && (!pulse || (m.year >= 1000 && m.year < 1600))
        ).length,
        disasters: Pol.events.filter((e) => e.kind === 'disaster').length
    };
}

async function run(count, compareClimate = false) {
    const n = Math.min(8, count, Math.max(1, availableParallelism() - 2));
    const rows = (
        await Promise.all(
            Array.from(
                { length: n },
                (_, start) =>
                    new Promise((resolve, reject) => {
                        const worker = new Worker(__filename, { workerData: { start, n, count, compareClimate } });
                        worker.once('error', reject);
                        worker.once('message', resolve);
                        worker.once('exit', (code) => {
                            if (code) reject(new Error('地理配对线程退出 ' + code));
                        });
                    })
            )
        )
    )
        .flat()
        .sort((a, b) => a.index - b.index);
    const stats = ['prior', 'current'].map((key) => {
        const worlds = rows.map((r) => r[key]);
        const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
        const series = Array.from({ length: Math.max(...worlds.map((w) => w.series.length)) }, (_, i) =>
            mean(worlds.map((w) => w.series[i]).filter(Number.isFinite))
        );
        return {
            series,
            life: median(worlds.map((w) => w.life)),
            ...Object.fromEntries(
                [
                    'before',
                    'quota',
                    'terminal',
                    'onTarget',
                    'pastoral',
                    'agrarian',
                    'maritime',
                    'raids',
                    'migration',
                    'disasters'
                ].map((k) => [k, mean(worlds.map((w) => w[k]))])
            )
        };
    });
    return {
        count: rows.length,
        populationChange: median(rows.map((r) => r.current.pop / r.prior.pop - 1)),
        prior: stats[0],
        current: stats[1]
    };
}
if (parentPort) {
    const { start, n, count, compareClimate } = workerData,
        rows = [];
    loadEngine();
    for (let i = start; i < count; i += n) {
        try {
            rows.push(
                compareClimate
                    ? { index: i, prior: sample(i, 2, 4), current: sample(i, 2, -4) }
                    : { index: i, prior: sample(i, 1), current: sample(i, 2) }
            );
            const pair = rows.at(-1);
            assert.equal(pair.current.climate, pair.prior.climate, '地理反馈意外修改年降水或柯本气候');
        } catch (e) {
            throw Error('配对编号 ' + i + ' 失败\n' + e.stack);
        }
    }
    parentPort.postMessage(rows);
} else if (require.main === module)
    run(Number(process.argv[2]) || 100, process.argv[3] === 'climate').then((v) =>
        console.log(JSON.stringify(v, null, 2))
    );

module.exports = run;
