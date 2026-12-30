'use strict';
// 高精度连续雪线专项测试：
// 验证常规地形、季节模式、干旱雨影高谷、沿海雪山、低纬雪山脚、极地海冰、跨经线接缝、
// 无 snowLine 旧存档兼容与 TileStore 缓存版本盐。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const CORE = path.join(__dirname, '../site/engine/core');

function loadRenderContext() {
    const ctx = { console };
    ctx.self = ctx;
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    for (const f of ['noise-core.js', 'noise.js', 'edges.js', 'climate.js', 'soil.js', 'hydro.js', 'render.js']) {
        vm.runInContext(fs.readFileSync(path.join(CORE, f), 'utf8'), ctx);
    }
    return ctx;
}

function makeSnowWorld(opts = {}) {
    const W = opts.W || 64;
    const H = opts.H || 32;
    const N = W * H;
    const elev = new Float32Array(N).fill(1800);
    const snowLine = new Float32Array(N).fill(4200);
    const Pann = new Float32Array(N).fill(900);
    const Tann = new Float32Array(N).fill(8);
    const snow = new Uint8Array(N);
    const lake = new Uint8Array(N);

    if (opts.fill) opts.fill({ W, H, elev, snowLine, Pann, Tann, snow, lake });

    const T0 = [];
    const Ps = [];
    for (let s = 0; s < 4; s++) {
        T0.push(new Float32Array(N).fill(opts.seaLevelTemp ?? 28));
        Ps.push(new Float32Array(N).fill(220));
    }
    const lakeRel = new Float32Array(N);
    for (let i = 0; i < N; i++) lakeRel[i] = elev[i] + 500;

    return {
        cfg: { seed: 4242, radius: 6371, terrainV: 2 },
        P: { W, H, cW: W, cH: H, elev, plates: [], maxE: 7000 },
        Hy: {
            dispElev: elev,
            lakeRel,
            lakeLv: new Float32Array(N).fill(-500),
            lakeNear: new Float32Array(N).fill(1),
            lake,
            lakeSoft: new Float32Array(N),
            lakeView: new Float32Array(N),
            lakeSize: new Uint32Array(N),
            basinCount: 0,
            wetSoft: new Float32Array(N),
            deltaSoft: new Float32Array(N)
        },
        Cv: {
            W,
            H,
            countries: [],
            provinces: [],
            speciesLibraries: [],
            country: new Int32Array(N).fill(-1),
            countryF: new Int32Array(N).fill(-1),
            cultures: [],
            languages: [],
            religions: [],
            province: new Int32Array(N).fill(-1),
            dejureTitles: [],
            stats: { populationDensityUniform: true }
        },
        K: { T0, Ps },
        Cl: {
            snow,
            snowLine: opts.omitSnowLine ? undefined : snowLine,
            Pann,
            Tann,
            biome: new Uint8Array(N),
            frost: new Uint8Array(N),
            veg: new Uint8Array(N).fill(80)
        }
    };
}

function lumaDelta(withSnow, noSnow, idx) {
    const o = idx * 4;
    const l1 = 0.299 * withSnow[o] + 0.587 * withSnow[o + 1] + 0.114 * withSnow[o + 2];
    const l0 = 0.299 * noSnow[o] + 0.587 * noSnow[o + 1] + 0.114 * noSnow[o + 2];
    return l1 - l0;
}

test('雪线连续性：高倍放大圆锥雪山沿连续高程平滑过渡，无粗格方角与突跳', () => {
    const G = loadRenderContext();
    const cx = 32;
    const cy = 16;
    const world = makeSnowWorld({
        fill({ W, H, elev, snowLine, snow }) {
            for (let y = 0; y < H; y++) {
                for (let x = 0; x < W; x++) {
                    const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
                    const h = Math.max(800, 6800 - d * 680);
                    const i = y * W + x;
                    elev[i] = h;
                    snowLine[i] = 4300;
                    snow[i] = h > 4300 ? 2 : 0;
                }
            }
        }
    });
    const R = G.Render.create(world);
    const reqBase = {
        w: 160,
        h: 160,
        pad: 1,
        x0: cx - 6,
        y0: cy - 6,
        s: 12 / 160,
        topic: 'terrain',
        season: 0
    };
    const withSnow = R.render({ ...reqBase, aux: { elev: true, coast: false, lakes: false, landform: false, snow: true } });
    const noSnow = R.render({ ...reqBase, aux: { elev: true, coast: false, lakes: false, landform: false, snow: false } });

    // 雪线之上（海拔 ~4500–5200m 棕色山地带）应显著覆雪提亮，山脚严格无雪（不渗出粗格冬雪白晕）
    // 注：地形色带在 6000m+ 本身已接近白色，因此沿剖面取峰值雪增量作为归一化基准
    let peakDelta = 0;
    for (let k = 0; k < 78; k++) {
        peakDelta = Math.max(peakDelta, lumaDelta(withSnow, noSnow, 80 * 160 + (80 + k)));
    }
    const cornerDelta = lumaDelta(withSnow, noSnow, 4 * 160 + 4);
    assert.ok(peakDelta > 40, `雪线之上山地带应有明显雪冠提亮，实测峰值 Δluma=${peakDelta}`);
    assert.ok(Math.abs(cornerDelta) < 0.5, `热带雪山脚不应渗出冬雪白晕，实测 ${cornerDelta}`);

    // 沿中心水平剖面与 45° 对角剖面检查平滑度：单像素增量平滑且两方向雪线半径近似（无粗格方角）
    let maxStep = 0;
    let axisRadius = -1;
    let diagRadius = -1;
    let axisPeakK = 0;
    for (let k = 1; k < 78; k++) {
        const dPrev = lumaDelta(withSnow, noSnow, 80 * 160 + (80 + k - 1));
        const dCur = lumaDelta(withSnow, noSnow, 80 * 160 + (80 + k));
        maxStep = Math.max(maxStep, Math.abs(dCur - dPrev));
        if (dCur >= peakDelta * 0.95) axisPeakK = k;
        if (axisPeakK > 0 && axisRadius < 0 && dCur < peakDelta * 0.45) axisRadius = k;
    }
    let diagPeak = 0;
    for (let k = 1; k < 56; k++) {
        diagPeak = Math.max(diagPeak, lumaDelta(withSnow, noSnow, (80 + k) * 160 + (80 + k)));
    }
    let diagPeakK = 0;
    for (let k = 1; k < 56; k++) {
        const dCur = lumaDelta(withSnow, noSnow, (80 + k) * 160 + (80 + k));
        if (dCur >= diagPeak * 0.95) diagPeakK = k;
        if (diagPeakK > 0 && diagRadius < 0 && dCur < diagPeak * 0.45) diagRadius = k * Math.SQRT2;
    }
    assert.ok(maxStep < 14, `雪线边缘逐像素变化应平滑无阶跃突跳，实测最大步长 ${maxStep}`);
    assert.ok(axisRadius > 20 && diagRadius > 20, `应检测到清晰的轴向(${axisRadius})与对角(${diagRadius})雪线半径`);
    const anisotropy = Math.abs(axisRadius - diagRadius) / Math.max(axisRadius, diagRadius);
    assert.ok(anisotropy < 0.22, `圆锥雪山雪冠应接近圆形而非粗格方块，各向异性=${anisotropy.toFixed(3)}`);
});

test('干旱雨影高谷不被误涂白，沿海雪山不被海面 0 冲淡', () => {
    const G = loadRenderContext();
    const world = makeSnowWorld({
        fill({ W, H, elev, snowLine, Pann, snow }) {
            for (let y = 0; y < H; y++) {
                for (let x = 0; x < W; x++) {
                    const i = y * W + x;
                    snowLine[i] = 4200;
                    if (x >= 10 && x <= 20 && y >= 10 && y <= 20) {
                        // 干旱高谷：海拔 5600m > 雪线，但气候引擎因干旱判 snow = 0
                        elev[i] = 5600;
                        Pann[i] = 8;
                        snow[i] = 0;
                    } else if (x >= 38 && x <= 44 && y >= 10 && y <= 20) {
                        // 沿海雪山：紧贴西侧大海 x < 38（海拔 4650m > 3800m 雪线，底色深棕以便高对比检验雪冠）
                        elev[i] = 4650;
                        snowLine[i] = 3800;
                        Pann[i] = 1100;
                        snow[i] = 2;
                    } else if (x >= 30 && x < 38) {
                        // 紧邻雪山的大海
                        elev[i] = -1200;
                        snowLine[i] = 3800;
                        Pann[i] = 1200;
                        snow[i] = 0;
                    } else {
                        elev[i] = 1200;
                        Pann[i] = 600;
                        snow[i] = 0;
                    }
                }
            }
        }
    });
    const R = G.Render.create(world);
    // 1) 干旱高谷中心
    const dryOn = R.render({ w: 32, h: 32, pad: 1, x0: 14, y0: 14, s: 2 / 32, topic: 'terrain', aux: { elev: true, coast: false, lakes: false, landform: false, snow: true } });
    const dryOff = R.render({ w: 32, h: 32, pad: 1, x0: 14, y0: 14, s: 2 / 32, topic: 'terrain', aux: { elev: true, coast: false, lakes: false, landform: false, snow: false } });
    const dryDelta = lumaDelta(dryOn, dryOff, 16 * 32 + 16);
    assert.ok(dryDelta < 1, `干旱无雪高谷不应被误涂白，实测 Δluma=${dryDelta}`);

    // 2) 沿海雪山紧邻海岸的陆地一侧（x = 39.2，距离岸线 ~1.2 格且已稳定在山体上）
    const coastOn = R.render({ w: 32, h: 32, pad: 1, x0: 38.6, y0: 14, s: 2 / 32, topic: 'terrain', aux: { elev: true, coast: false, lakes: false, landform: false, snow: true } });
    const coastOff = R.render({ w: 32, h: 32, pad: 1, x0: 38.6, y0: 14, s: 2 / 32, topic: 'terrain', aux: { elev: true, coast: false, lakes: false, landform: false, snow: false } });
    const coastDelta = lumaDelta(coastOn, coastOff, 16 * 32 + 16);
    assert.ok(coastDelta > 40, `沿海雪山靠海一侧不应被海面 0 冲淡，实测 Δluma=${coastDelta}`);
});

test('季节模式消除 >= 1.5 硬阶跃锯齿，且跨 0°/360° 经线雪线无缝连续', () => {
    const G = loadRenderContext();
    const world = makeSnowWorld({
        seaLevelTemp: 28,
        fill({ W, H, elev, snowLine, snow }) {
            for (let y = 0; y < H; y++) {
                for (let x = 0; x < W; x++) {
                    // 跨 0°/360° 经线的圆锥雪山（山峰位于 x = 0 / W 接缝处）
                    const dx = Math.min(Math.abs(x + 0.5), W - Math.abs(x + 0.5));
                    const dy = y + 0.5 - 16;
                    const h = Math.max(800, 6600 - Math.hypot(dx, dy) * 700);
                    const i = y * W + x;
                    elev[i] = h;
                    snowLine[i] = 4300;
                    snow[i] = h > 4300 ? 2 : 0;
                }
            }
        }
    });
    const R = G.Render.create(world);
    // 季节温度图：检查从山顶往外不存在 0 -> 0.86 硬跳变
    const sOn = R.render({ w: 96, h: 16, pad: 1, x0: 0, y0: 15.5, s: 6 / 96, topic: 'stemp', season: 1, aux: { elev: true, coast: false, lakes: false, landform: false, snow: true } });
    const sOff = R.render({ w: 96, h: 16, pad: 1, x0: 0, y0: 15.5, s: 6 / 96, topic: 'stemp', season: 1, aux: { elev: true, coast: false, lakes: false, landform: false, snow: false } });
    let maxSeasonStep = 0;
    let midPoints = 0;
    const peakDelta = lumaDelta(sOn, sOff, 8 * 96 + 2);
    for (let x = 1; x < 95; x++) {
        const d0 = lumaDelta(sOn, sOff, 8 * 96 + x - 1);
        const d1 = lumaDelta(sOn, sOff, 8 * 96 + x);
        maxSeasonStep = Math.max(maxSeasonStep, Math.abs(d1 - d0));
        if (d1 > peakDelta * 0.15 && d1 < peakDelta * 0.85) midPoints++;
    }
    assert.ok(peakDelta > 30, `季节模式雪峰应有常年雪覆盖，实测 ${peakDelta}`);
    assert.ok(maxSeasonStep < 15, `季节模式雪线不应存在硬阶跃跳变，实测最大单步 ${maxSeasonStep}`);
    assert.ok(midPoints >= 4, `季节模式雪线应存在平滑羽化过渡带，实测中间像素数=${midPoints}`);

    // 跨 0°/360° 经线拼接：从 x0 = W - 2 连续画与从 x0 = -2 连续画应逐像素完全一致
    const wrapA = R.render({ w: 64, h: 32, pad: 1, x0: 62, y0: 14, s: 4 / 64, topic: 'terrain', aux: { elev: true, coast: false, lakes: false, landform: false, snow: true } });
    const wrapB = R.render({ w: 64, h: 32, pad: 1, x0: -2, y0: 14, s: 4 / 64, topic: 'terrain', aux: { elev: true, coast: false, lakes: false, landform: false, snow: true } });
    assert.deepEqual(wrapA, wrapB, '跨 0°/360° 经线的雪线渲染应逐像素完全一致');
});

test('旧存档缺失 Cl.snowLine 时安全回退不崩溃，且 TileStore 瓦片前缀已更新防旧缓存命中', () => {
    const G = loadRenderContext();
    const world = makeSnowWorld({
        omitSnowLine: true,
        fill({ W, H, elev, snow }) {
            for (let y = 0; y < H; y++) {
                for (let x = 0; x < W; x++) {
                    const i = y * W + x;
                    elev[i] = x < 32 ? 5500 : -500;
                    snow[i] = x < 32 ? 2 : 4;
                }
            }
        }
    });
    const R = G.Render.create(world);
    const bufTerrain = R.render({ w: 32, h: 16, pad: 1, x0: 28, y0: 12, s: 8 / 32, topic: 'terrain', aux: { elev: true, coast: false, lakes: false, landform: false, snow: true } });
    const bufSeason = R.render({ w: 32, h: 16, pad: 1, x0: 28, y0: 12, s: 8 / 32, topic: 'stemp', season: 0, aux: { elev: true, coast: false, lakes: false, landform: false, snow: true } });
    assert.equal(bufTerrain.length, 32 * 16 * 4);
    assert.equal(bufSeason.length, 32 * 16 * 4);

    const tileStoreSrc = fs.readFileSync(path.join(__dirname, '../src/ui/tile-store.ts'), 'utf8');
    assert.match(tileStoreSrc, /TILE_REV\s*=\s*'180010'/, '保持 TILE_REV 与批次戳一致');
    assert.match(tileStoreSrc, /RASTER_REV\s*=\s*'snow3'/, '包含新渲染版本盐以自动淘汰旧缓存瓦片');
});

test('资源与贸易地图在无数据/无贸易区呈现与兴趣点地图一致的淡雅国家底色，无主地保持中性纸底', () => {
    const G = loadRenderContext();
    // 补充最小 DistributionAtlas / ResourceBalance / TradeAtlas 桩
    G.DistributionAtlas = {
        heat: () => ({ palette: new Uint8Array(12).fill(235) }),
        query: () => [],
        mines: () => ({ belts: [], products: {} })
    };
    G.ResourceBalance = {
        paint: () => () => [235, 231, 220]
    };
    G.TradeAtlas = {
        display: () => ({ panel: { countries: [] } })
    };
    const world = makeSnowWorld({
        fill({ W, H, elev }) {
            for (let i = 0; i < W * H; i++) elev[i] = 600;
        }
    });
    const { W, H } = world.P;
    const N = W * H;
    // 构造 2 个颜色鲜明的相邻国家（左半国0、中间国1、右半无主地 -1）
    world.Cv.countries = [
        { name: '甲国', short: '甲', fromHistory: 10, color: [48, 120, 210], gradKm: 0 },
        { name: '乙国', short: '乙', fromHistory: 20, color: [210, 72, 68], gradKm: 0 }
    ];
    world.Cv.provinces = [{ country: 0 }, { country: 1 }];
    world.Cv.country.fill(-1);
    world.Cv.countryF.fill(-1);
    world.Cv.provinceF = new Int32Array(N).fill(-1);
    world.Cv.nominal = new Int32Array(N).fill(-1);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const i = y * W + x;
            const c = x < 22 ? 0 : x < 44 ? 1 : -1;
            world.Cv.country[i] = c;
            world.Cv.countryF[i] = c;
            world.Cv.provinceF[i] = c;
        }
    }
    world.Hc = { regionF: new Int32Array(N).fill(1) };

    const R = G.Render.create(world);
    const req = { w: 64, h: 16, pad: 1, x0: 0, y0: 8, s: 1, aux: { elev: false, coast: false, lakes: false, landform: false, snow: false } };
    const poiBuf = R.render({ ...req, topic: 'poi' });
    const resBuf = R.render({ ...req, topic: 'resources', balanceLayer: 'needs', balanceTrade: 'impact' });
    const trdBuf = R.render({ ...req, topic: 'trade' });

    const rgbAt = (buf, x) => {
        const o = (8 * 64 + x) * 4;
        return [buf[o], buf[o + 1], buf[o + 2]];
    };
    const assertNearRgb = (actual, expected, msg) => {
        for (let k = 0; k < 3; k++) {
            assert.ok(Math.abs(actual[k] - expected[k]) <= 1, `${msg}: actual=${actual} expected=${expected}`);
        }
    };
    // 国家 0（x=10）与国家 1（x=32）在资源图和贸易图应与兴趣点地图(poi)底色一致（仅允许 Uint8 舍入 ±1），且两国彼此可区分
    assertNearRgb(rgbAt(resBuf, 10), rgbAt(poiBuf, 10), '资源图空白国家区域应呈现与 poi 一致的淡雅国家底色');
    assertNearRgb(rgbAt(resBuf, 32), rgbAt(poiBuf, 32), '资源图邻国区域应呈现各自淡雅国家底色');
    assert.notDeepEqual(rgbAt(resBuf, 10), rgbAt(resBuf, 32), '资源图相邻不同国家底色应彼此区分');

    assertNearRgb(rgbAt(trdBuf, 10), rgbAt(poiBuf, 10), '贸易图无成交国家应呈现与 poi 一致的淡雅国家底色');
    assertNearRgb(rgbAt(trdBuf, 32), rgbAt(poiBuf, 32), '贸易图邻国无成交区应呈现各自淡雅国家底色');
    assert.notDeepEqual(rgbAt(trdBuf, 10), rgbAt(trdBuf, 32), '贸易图相邻无成交国家底色应彼此区分');

    // 无主地（x=54）保持中性纸底 [235, 231, 220]
    assert.deepEqual(rgbAt(resBuf, 54), [235, 231, 220], '资源图无主地应保持中性纸底');
    assert.deepEqual(rgbAt(trdBuf, 54), [235, 231, 220], '贸易图无主地应保持中性纸底');
});
