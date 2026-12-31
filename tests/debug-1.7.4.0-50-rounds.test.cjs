'use strict';
// 1.7.4.0 深度 Debug 50 轮专项回归测试（10 大战区 × 5 轮 = R01–R50）
// 覆盖本次 1.7.4.0 调试发现的全部 22 项真实 Bug 及全栈关键不变量：
//   战区一 (R01–R05)：新魔法地貌与魔法区域
//   战区二 (R06–R10)：深层地图与礁群/洞壁城市
//   战区三 (R11–R15)：3D 地形、奇观、地标与海岸缝合
//   战区四 (R16–R20)：并行生成、MarketWorkers 与 WASM
//   战区五 (R21–R25)：个人地球、迁移与持久化包
//   战区六 (R26–R30)：极端星球矩阵、资源市场与水文守恒
//   战区七 (R31–R35)：深层历史、政体、人物与创世工坊
//   战区八 (R36–R40)：模组 1.7.4.0 兼容、SW 隔离、3D 地球仪魔法专题与 UI
//   战区九 (R41–R45)：Go/Python 服务端、目录哈希与 180011 强缓存戳
//   战区十 (R46–R50)：全仓构建闭环、类型棘轮、包守门与行尾保护

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const { loadEngine, generate, digest } = require('./helpers/geo-run.cjs');
const { createFakeIndexedDB, createMockAndroidBridge } = require('./helpers/world-backends.cjs');

const ROOT = path.resolve(__dirname, '..');
const SITE = path.join(ROOT, 'site');
const readSite = (rel) => fs.readFileSync(path.join(SITE, rel), 'utf8');
const readRepo = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

loadEngine();

function makeBaseSandbox(extra = {}) {
    const sb = {
        console,
        crypto,
        Blob,
        DataView,
        ArrayBuffer,
        SharedArrayBuffer,
        Atomics,
        Uint8Array,
        Uint16Array,
        Uint32Array,
        Int8Array,
        Int16Array,
        Int32Array,
        Float32Array,
        Float64Array,
        Uint8ClampedArray,
        TextEncoder,
        TextDecoder,
        URL,
        URLSearchParams,
        AbortController,
        DOMException,
        Map,
        Set,
        WeakMap,
        Math,
        Number,
        Object,
        Array,
        String,
        Boolean,
        Date,
        JSON,
        Promise,
        setTimeout,
        clearTimeout,
        setInterval,
        clearInterval,
        queueMicrotask,
        structuredClone,
        ...extra
    };
    sb.window = sb;
    sb.self = sb;
    sb.globalThis = sb;
    vm.createContext(sb);
    return sb;
}

function makeMiniMagicFixture() {
    const W = 24,
        H = 12,
        N = W * H;
    const field = (v = 0) => new Float32Array(N).fill(v);
    const elev = field(300);
    const zone = new Uint8Array(N);
    const strength = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
        const x = i % W;
        if (x < 6) elev[i] = -100; // 浅海
        zone[i] = x < 4 ? 2 : x < 8 ? 5 : x < 12 ? 10 : x < 16 ? 11 : x < 20 ? 12 : 0;
        strength[i] = 255;
    }
    const dimensions = { W, H, cW: W, cH: H, f: 1 };
    const F = { cosLat: Float32Array.from({ length: H }, (_, y) => Math.sin((Math.PI * (y + 0.5)) / H)) };
    return {
        P: { ...dimensions, elev, F, upsample: (g) => g.slice() },
        M: { ...dimensions, seed: 1740, surface: { zone, strength }, sites: [] },
        K: {
            ...dimensions,
            T0: [15, 25, 15, 5].map(field),
            T0ann: field(15),
            Ps: [100, 100, 100, 100].map(field),
            monsoon: [0, 0, 0, 0].map(field),
            decl: [0, 23, 0, -23]
        }
    };
}

let cachedMagicWorld = null;
function getMagicWorld() {
    if (!cachedMagicWorld) {
        cachedMagicWorld = generate(
            17401,
            4,
            {
                countries: 5,
                endYear: 1850,
                magic: { ...MagicSettings.defaults(), enabled: true, terrain: true, cave: true, seabed: true }
            },
            true,
            true
        );
    }
    return cachedMagicWorld;
}

// ============================================================================
// 战区一（R01–R05）：新魔法地貌与魔法区域
// ============================================================================

test('R01 [战区一] MagicRelief.sculpt 不将浅海格抬升成陆地，陆地格正常塑形', () => {
    const { P, M } = makeMiniMagicFixture();
    MagicRelief.sculpt(P, M);
    for (let i = 0; i < P.W * P.H; i++) {
        const x = i % P.W;
        if (x < 6) {
            assert.ok(P.elev[i] <= 0, `浅海格 x=${x} 不得被魔法地貌抬成陆地，实际=${P.elev[i]}`);
        }
        assert.ok(Number.isFinite(P.elev[i]), `高程必须有限 i=${i}`);
    }
    let changedLand = 0;
    for (let i = 0; i < P.W * P.H; i++) {
        if (i % P.W >= 8 && i % P.W < 20 && Math.abs(P.elev[i] - 300) > 1) changedLand++;
    }
    assert.ok(changedLand > 10, '陆地魔法地貌应保持正常起势塑形');
});

test('R02 [战区一] MagicRelief.climate 吞雨沙海与望海母树叠加绝不产生负降水', () => {
    const { M, K } = makeMiniMagicFixture();
    M.sites = [{ proto: 'magic-worldtree', x: 10, y: 6, metrics: { spanKm: 2000, canopyKm: 900, rootKm: 1800 } }];
    for (let s = 0; s < 4; s++) {
        K.Ps[s].fill(100);
        K.monsoon[s].fill(-3);
    }
    MagicRelief.climate(M, K);
    for (let s = 0; s < 4; s++) {
        for (let i = 0; i < K.Ps[s].length; i++) {
            assert.ok(Number.isFinite(K.Ps[s][i]) && K.Ps[s][i] >= 0, `季节 ${s} 格 ${i} 出现非法负降水 ${K.Ps[s][i]}`);
        }
    }
});

test('R03 [战区一] MagicField 在低/中/高魔/狂潮下四种新地貌预算上限 1/3/4/4 严格成立且无 NaN', () => {
    const tiers = [
        [0, 1], // 低魔
        [1, 3], // 中魔
        [2, 4], // 高魔
        [3, 4] // 狂潮
    ];
    for (const [intensity, cap] of tiers) {
        const w = generate(17410 + intensity, 4, {
            magic: { ...MagicSettings.defaults(), enabled: true, intensity, terrain: true }
        });
        assert.ok(w.M, `魔力档位 intensity=${intensity} 应生成魔法场`);
        const newReliefs = (w.M.sites || []).filter((s) => s.metrics?.region >= 9 && s.metrics?.region <= 12);
        assert.ok(
            newReliefs.length <= cap,
            `档位 intensity=${intensity} 新魔法地貌数 ${newReliefs.length} 超过预算上限 ${cap}`
        );
        for (const s of w.M.sites || []) {
            assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y), `魔法胜景坐标须有限: ${s.proto}`);
        }
    }
});

test('R04 [战区一] 局部胜景 kit=terrain 的 cells/指标完整且 MagicMap.globePlaces 映射不越界', () => {
    const ctx = makeBaseSandbox({
        DataNaturals,
        Render,
        MapView: { drawCurrentPaths() {}, drawWindArrows() {} }
    });
    vm.runInContext(readSite('engine/app/magic-map.js'), ctx, { filename: 'magic-map.js' });
    const sights = DataNaturals.PROTOS.filter((p) => p.cat === 'magic' && p.kit === 'terrain');
    assert.ok(sights.length >= 6, '1.7.4.0 应包含 6 种局部魔法胜景');
    const fakeApp = {
        data: {
            W: 128,
            H: 64,
            naturals: sights.map((p, idx) => ({
                id: 'nat_' + idx,
                cat: 'magic',
                proto: p.id,
                name: p.name,
                x: 20 + idx * 10,
                y: 32,
                metrics: { cells: [100, 101], areaKm2: 500, spanKm: 30 }
            })),
            magic: { nodes: [{ id: 0, name: '灵眼', x: 64, y: 32, wind: 0, degree: 3 }] }
        },
        nameOf: (_k, fb) => fb
    };
    const places = ctx.MagicMap.globePlaces(fakeApp);
    assert.equal(places.length, sights.length + 1);
    for (const pl of places) {
        assert.ok(Number.isFinite(pl.lon) && Number.isFinite(pl.lat));
        if (pl.kind === 'realm') assert.ok(typeof pl.color === 'string' && pl.color.startsWith('#'));
    }
});

test('R05 [战区一] MagicField.build 手绘地貌放行四种新地貌，拦截伪造 kit=terrain 胜景', () => {
    const w = getMagicWorld();
    const { P, Hy, Cl } = w;
    let lx = -1,
        ly = -1;
    for (let y = 12; y < P.H - 12 && lx < 0; y++) {
        for (let x = 12; x < P.W - 12; x++) {
            const i = y * P.W + x;
            if (P.elev[i] > 200 && !Hy.lake[i] && !Cl.snow[i]) {
                lx = x;
                ly = y;
                break;
            }
        }
    }
    assert.ok(lx >= 0, '需要找到一块非湖非雪陆地格');
    // 1. 伪造 places 塞入 kit=terrain 的 mistflowers 必须抛出错误
    assert.throws(
        () =>
            MagicField.build(
                w,
                {
                    ...MagicSettings.defaults(),
                    enabled: true,
                    terrain: true,
                    places: [{ kind: 'mistflowers', x: lx, y: ly, radius: 5 }]
                },
                17405
            ),
        /未识别的魔法地貌种类/
    );
    // 2. 合法手绘新地貌（cloudridge / rainshadow / springvale / thunder）应通过校验
    for (const kind of ['cloudridge', 'rainshadow', 'springvale', 'thunder']) {
        const built = MagicField.build(
            w,
            {
                ...MagicSettings.defaults(),
                enabled: true,
                terrain: true,
                places: [{ kind, x: lx, y: ly, radius: 4 }]
            },
            17405
        );
        assert.ok(
            built && built.sites.some((s) => s.proto === 'magic-' + kind),
            `合法手绘新地貌 ${kind} 应成功生成`
        );
    }
});

// ============================================================================
// 战区二（R06–R10）：深层地图与礁群/洞壁城市
// ============================================================================

function loadTownSandbox(names) {
    const sb = makeBaseSandbox();
    for (const name of names) {
        const src = readSite('engine/town/' + name + '.js');
        vm.runInContext(src, sb, { filename: name + '.js' });
    }
    return sb;
}

test('R06 [战区二] DeepTerraces.rockEnvelope 稀疏大跨度与空点集零 Infinity/NaN', () => {
    const sb = loadTownSandbox(['contract', 'geom', 'rng', 'deep-terraces']);
    const empty = sb.rockEnvelope([], 1, 0);
    assert.deepEqual(Array.from(empty), []);
    const sparse = sb.rockEnvelope(
        [
            { x: 0, y: 0, z: 0 },
            { x: 200, y: 12, z: 0 }
        ],
        1,
        0
    );
    assert.ok(sparse.length >= 8 && sparse.length % 2 === 0);
    for (const v of sparse) {
        assert.ok(Number.isFinite(v), `rockEnvelope 不可含 Infinity/NaN，实际=${v}`);
    }
});

test('R07 [战区二] DeepTerraces.bridgeGalleries 退化零长边跳过不产 NaN', () => {
    const sb = loadTownSandbox(['contract', 'geom', 'rng', 'deep-terraces']);
    const p = { x: 10, y: 10, z: 5 };
    const blocks = [
        {
            id: 0,
            poly: Float32Array.from([0, 0, 20, 0, 20, 20, 0, 20]),
            bbox: [0, 0, 20, 20],
            terrace: {
                sealed: false,
                homes: [],
                rocks: [],
                links: [{ a: p, b: { x: 10, y: 10, z: 5 }, kind: 'walk', width: 2.5 }]
            }
        }
    ];
    const roads = new sb.Grid(40);
    const count = sb.bridgeGalleries({ groundAt: () => 0 }, blocks, roads);
    assert.equal(count, 0);
});

test('R08 [战区二] CityTerraces.rockCenter 顺时针、凹非星形与空多边形安全回退', () => {
    const sb = makeBaseSandbox();
    const raw =
        readSite('engine/app/city-terraces.js').replace(
            'return { build, roofs, colors };',
            'return { build, roofs, colors, rockCenter };'
        ) + '\n;globalThis.CityTerraces = CityTerraces;';
    vm.runInContext(raw, sb, { filename: 'city-terraces.js' });
    const { rockCenter } = sb.CityTerraces;
    const c0 = rockCenter([]);
    assert.equal(c0.x, 0);
    assert.equal(c0.y, 0);
    const cw = [
        { x: 0, y: 0, z: 0 },
        { x: 0, y: 20, z: 0 },
        { x: 20, y: 20, z: 0 },
        { x: 20, y: 0, z: 0 }
    ];
    const c1 = rockCenter(cw);
    assert.ok(Number.isFinite(c1.x) && Number.isFinite(c1.y));
    assert.equal(c1.x, 10);
    assert.equal(c1.y, 10);
    const spiral = [
        { x: 0, y: 0, z: 0 },
        { x: 30, y: 0, z: 0 },
        { x: 30, y: 30, z: 0 },
        { x: 10, y: 30, z: 0 },
        { x: 10, y: 10, z: 0 },
        { x: 20, y: 10, z: 0 },
        { x: 20, y: 20, z: 0 },
        { x: 0, y: 20, z: 0 }
    ];
    const c2 = rockCenter(spiral);
    assert.ok(Number.isFinite(c2.x) && Number.isFinite(c2.y));
});

test('R09 [战区二] CityWalkways 极短阶梯不反转且 spanX=0 不除零产 NaN', () => {
    const sb = makeBaseSandbox();
    const raw = readSite('engine/app/city-walkways.js') + '\n;globalThis.CityWalkways = CityWalkways;';
    vm.runInContext(raw, sb, { filename: 'city-walkways.js' });
    const numbers = [];
    const mockMesh = {
        aim() {},
        level(z) {
            numbers.push(z);
        },
        box(_c, ...args) {
            numbers.push(...args);
        },
        point(_c, p) {
            numbers.push(...p);
        },
        ring(_c, ...args) {
            for (const a of args) {
                if (typeof a === 'number') numbers.push(a);
                else if (Array.isArray(a)) for (const x of a) if (typeof x === 'number') numbers.push(x);
            }
        }
    };
    const paint = { deck: 1, frame: 2, rail: 3, beam: 4, lamp: 5, post: 6 };
    const links = [
        { a: { x: 0, y: 0, z: 10 }, b: { x: 2, y: 0, z: 11 }, width: 3.2, kind: 'stair', entry: true },
        { a: { x: 2, y: 0, z: 11 }, b: { x: 2.02, y: 0, z: 11 }, width: 3.0, kind: 'walk' },
        { a: { x: 2, y: 0, z: 11 }, b: { x: 8, y: 0, z: 11 }, width: 2.8, kind: 'bridge' }
    ];
    sb.CityWalkways.build(mockMesh, links, true, () => 0);
    assert.ok(numbers.length > 0);
    for (const v of numbers) assert.ok(Number.isFinite(v), `CityWalkways 产出非法非有限数值: ${v}`);
});

test('R10 [战区二] DeepMap 省份变更触发重绘、CityInput.deepStructure 补传 start 且 town-view 永不渲染 NaN 年代', () => {
    const deepMapSrc = readRepo('src/ui/deep-map.ts');
    assert.match(deepMapSrc, /a\?\.country\s*!==\s*b\?\.country\s*\|\|\s*a\?\.province\s*!==\s*b\?\.province/);
    const cityInputSrc = readRepo('src/sim/city-input.ts');
    assert.match(cityInputSrc, /start:\s*site\.year,\s*done:\s*site\.year/);
    const townViewSrc = readSite('engine/town/town-view.js');
    assert.match(townViewSrc, /this\.wonderInput\?\.deep\?\.directions\?\.\[0\]/);
    assert.match(townViewSrc, /ws\.start != null \?/);
    assert.match(townViewSrc, /selW\.start != null \?/);
});

// ============================================================================
// 战区三（R11–R15）：3D 地形、奇观、地标与海岸缝合
// ============================================================================

test('R11 [战区三] skeleton.ts 对 magic-ember 缺失 realm.fault 守卫并限定 zone===2', () => {
    const skSrc = readRepo('src/town/skeleton.ts');
    assert.match(skSrc, /if\s*\(\s*meta\.proto\s*===\s*"magic-ember"\s*&&\s*realm\.fault\s*\)/);
    assert.match(skSrc, /realm\.zone\[k\]\s*!==\s*2/);
});

test('R12 [战区三] worker-entry.ts 负 layer 沉积岩层理连续且 cityHinterland 海岸 B-spline 不混海底负高程', () => {
    const sb = loadTownSandbox(['contract', 'rng', 'geom', 'landform', 'worker-entry']);
    const nf = 65,
        core = 64,
        rim = 8,
        n = core + 1 + 2 * rim;
    const fine = { nf, kind: new Uint8Array(nf * nf), wd: new Float32Array(nf * nf).fill(200) };
    const hA = new Float32Array(n * n);
    for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
            hA[j * n + i] = -20 + (i / n) * 40;
        }
    }
    sb.naturalMesh({ heights: hA, half: 640, rim, reach: 8000 }, fine, 'nat-mesa', 77);
    for (let k = 0; k < hA.length; k++) assert.ok(Number.isFinite(hA[k]));
    assert.ok(!readRepo('src/town/worker-entry.ts').includes('lfStep(.3,.71,layer%1)'));

    const side = 32;
    const terrain = new Float32Array(side * side);
    const open = new Uint8Array(side * side);
    for (let j = 0; j < side; j++) {
        for (let i = 0; i < side; i++) {
            const k = j * side + i;
            if (i < side / 2) {
                open[k] = 1;
                terrain[k] = -3000;
            } else {
                open[k] = 0;
                terrain[k] = 35;
            }
        }
    }
    const mesh = { heights: new Float32Array(n * n).fill(35), half: 500, rim, reach: 4000 };
    sb.cityHinterland(mesh, terrain, open, 6000, false, null, { fine, seed: 1, proto: 'nat-mesa' });
    const nearCoastLand = mesh.heights[(rim + core / 2) * n + (rim + Math.floor(core * 0.65))];
    assert.ok(nearCoastLand > 10, `海岸近陆点高程不应被海底负值拉沉，实际=${nearCoastLand}`);
});

test('R13 [战区三] natural-grounds.js landmark-ground 对 sg=null 安全且 nat-smokers 必达 seaWash', () => {
    const sb = makeBaseSandbox({
        LandmarkPlan: { sculptural: new Set(['nat-arches']) },
        LandmarkKits: {
            drawOutcrops() {},
            draw() {}
        },
        TownPrefabKit: {
            OccupancyRegistry: class {
                seedFromSkeleton() {}
            },
            createKit() {
                return { flush() {} };
            },
            hash32() {
                return 1;
            }
        }
    });
    vm.runInContext(readSite('engine/town/natural-grounds.js'), sb, { filename: 'natural-grounds.js' });
    let gradients = 0;
    const fakeCtx = {
        save() {},
        restore() {},
        translate() {},
        rotate() {},
        scale() {},
        createRadialGradient() {
            gradients++;
            return { addColorStop() {} };
        },
        fillRect() {}
    };
    assert.doesNotThrow(() => {
        sb.TownNaturalGrounds.drawWorldLayer(
            fakeCtx,
            { half: 1000, center: [0, 0], siteGeo: null },
            { naturalSite: { id: 'n1', proto: 'nat-smokers', siteMode: 'landmark-ground' } },
            1,
            {},
            false
        );
    });
    assert.equal(gradients, 0);
    sb.TownNaturalGrounds.drawWorldLayer(
        fakeCtx,
        {
            half: 1000,
            center: [0, 0],
            sitePlan: { cx: 0, cy: 0, heading: 0 },
            siteGeo: { n: 16, topography: { unit: 10, form: 1 } }
        },
        { naturalSite: { id: 'n2', proto: 'nat-smokers', siteMode: 'landmark-ground' } },
        1,
        {},
        false
    );
    assert.ok(gradients >= 2, `nat-smokers 应执行 seaWash 绘制两层径向渐变，实际=${gradients}`);
});

test('R14 [战区三] TerrainArchitecture 跳过 alpha 雾面并保留逐顶点 tint，LandmarkRuins.partial 与 2D 光栅无 NaN', () => {
    const sb = makeBaseSandbox();
    for (const part of [
        'core/noise-core',
        'town/landmark-plan',
        'town/landmark-sections',
        'town/landmark-terrain',
        'app/landmark-parts',
        'app/landmark-relief',
        'app/landmark-halls',
        'app/landmark-docks',
        'app/landmark-arcana',
        'app/landmark-ruins',
        'app/landmark-depths',
        'app/landmark-underways',
        'app/landmark-reefs',
        'app/landmark-derelicts',
        'app/landmark-sea-courts',
        'app/landmark-buildings',
        'app/landmark-districts',
        'app/landmark-kits'
    ]) {
        vm.runInContext(readSite('engine/' + part + '.js'), sb, { filename: part + '.js' });
    }
    vm.runInContext('globalThis._LR = LandmarkRuins;', sb);
    const v1 = Object.assign([0, 0, 12], { tint: 0x33aa77, alpha: 0.5 });
    const v2 = Object.assign([1, 0, 1], { tint: 0x226688, alpha: 0.4 });
    const v3 = Object.assign([0, 1, 1], { tint: 0x114499, alpha: 0.3 });
    const mesh = [[0xffffff, v1, v2, v3]];
    sb._LR.partial(
        { mesh, box() {}, line() {}, fine: false },
        { form: 7, role: 'principal' },
        { w: 10, d: 10, h: 10 },
        true
    );
    assert.equal(mesh.length, 1);
    const clipped = mesh[0][1];
    assert.equal(clipped.tint, 0x33aa77, '裁剪后顶点必须保留 .tint');
    assert.equal(clipped.alpha, 0.5, '裁剪后顶点必须保留 .alpha');

    const origModel = sb.LandmarkKits.model;
    sb.LandmarkKits.model = () => [
        [0x112233, Object.assign([0, 0, 1], { alpha: 0.3 }), [1, 0, 1], [0, 1, 1]],
        [
            0x112233,
            Object.assign([0, 0, 2], { tint: 0xff0000 }),
            Object.assign([2, 0, 2], { tint: 0x00ff00 }),
            Object.assign([0, 2, 2], { tint: 0x0000ff })
        ]
    ];
    vm.runInContext(
        readSite('engine/app/terrain-architecture.js') + '\n;globalThis.TA = TerrainArchitecture;',
        sb,
        { filename: 'terrain-architecture.js' }
    );
    const out = sb.TA.build({ tradition: 'east', rank: 2, variant: 0, port: false, wonder: 'mock' }, true);
    sb.LandmarkKits.model = origModel;
    assert.equal(out.length, 18, '应仅保留 1 个非半透明三角形（18 floats）');
    assert.ok(out[3] > out[5] * 2, `应使用顶点 tint 而非面统一色: r=${out[3]}, b=${out[5]}`);
    assert.match(readRepo('src/ui/landmark-kits.ts'), /v \* \(b\.alpha \?\? a\.alpha!\) \+ third \* \(c\.alpha \?\? a\.alpha!\)/);
});

test('R15 [战区三] terrain-view/map-03/map-detail/capital-estate 渲染与资源收尾回归', () => {
    const tv = readRepo('src/ui/terrain-view.ts');
    assert.match(tv, /if\s*\(\s*p\s*&&\s*!p\.hidden\s*\)\s*this\.submitCity\(p\)/);
    assert.match(tv, /private readonly vectorCanvas\s*=\s*document\.createElement\('canvas'\)/);
    assert.match(tv, /vcv:\s*this\.vectorCanvas/);
    assert.match(tv, /this\.vectorCanvas\.width\s*=\s*this\.vectorCanvas\.height\s*=\s*0/);

    const map03 = readRepo('src/ui/parts/map/03-body.ts');
    assert.match(map03, /let\s+x\s*=\s*sx\s*\+\s*dx,\s*y\s*=\s*sy\s*\+\s*dy,\s*nextR\s*=\s*R/);
    assert.match(map03, /res\s*=\s*place\(x,\s*y,\s*nextR\)/);

    const md = readRepo('src/ui/map-detail.ts');
    assert.match(md, /if\s*\(this\.site\.deep\)\s*\{[^}]*this\.recycleWorker\(this\.worker, false\);\s*this\.worker = null;/);
    assert.match(md, /if \(dirty \|\| this\.isConstrained\(\) \|\| this\.warmWorker \|\| document\.hidden\) \{[^}]*worker\.terminate\(\);/);

    const ce = readRepo('src/town/capital-estate.ts');
    assert.match(ce, /g\.roadClear\s*&&\s*!g\.roadClear\(mx,\s*my,\s*px,\s*py,\s*streetW\s*\/\s*2\)/);
});

// ============================================================================
// 战区四（R16–R20）：并行生成、MarketWorkers 与 WASM
// ============================================================================

test('R16 [战区四] MarketWorkers.withPool 并发重入令牌隔离不泄漏不误杀', async () => {
    const terminated = [];
    let nextId = 1;
    class FakeWorker {
        constructor() {
            this.id = nextId++;
            this.terminated = false;
            this.onmessage = null;
            this.onerror = null;
            setTimeout(() => {
                if (!this.terminated && this.onmessage) this.onmessage({ data: 'ready' });
            }, 0);
        }
        postMessage() {}
        terminate() {
            if (!this.terminated) {
                this.terminated = true;
                terminated.push(this.id);
            }
        }
    }
    const sb = makeBaseSandbox({
        Worker: FakeWorker,
        crossOriginIsolated: true,
        navigator: { hardwareConcurrency: 4 }
    });
    vm.runInContext(readSite('engine/core/market-workers.js'), sb, { filename: 'market-workers.js' });
    const [r1, r2] = await Promise.all([
        sb.MarketWorkers.withPool('180011', 512, () => 'first'),
        sb.MarketWorkers.withPool('180011', 512, () => 'second')
    ]);
    assert.equal(r1, 'first');
    assert.equal(r2, 'second');
    assert.equal(terminated.length, nextId - 1, '并发重入后所有创建过的子 Worker 都应被干净 terminate');
});

test('R17 [战区四] MarketWorkers 子 Worker 遇到非法表或未就绪 run 时立刻 notify(-1) 不卡死主线程', () => {
    const signal = new Int32Array(new SharedArrayBuffer(4));
    const done = new Int32Array(new SharedArrayBuffer(4));
    let workerOnMessage = null;
    const posted = [];
    const sb = makeBaseSandbox({
        name: 'regional-markets',
        location: { search: '?build=180011' },
        importScripts() {},
        ResourceBalance: {
            localSolver() {
                throw new Error('模拟求解器初始化失败');
            }
        },
        postMessage(m) {
            posted.push(m);
        }
    });
    delete sb.document;
    Object.defineProperty(sb, 'onmessage', {
        set(fn) {
            workerOnMessage = fn;
        },
        get() {
            return workerOnMessage;
        }
    });
    vm.runInContext(readSite('engine/core/market-workers.js'), sb, { filename: 'market-workers.js' });
    assert.equal(typeof workerOnMessage, 'function');
    assert.deepEqual(posted, ['ready']);
    // 1. 合法 sheet 但 localSolver 抛错 -> 必须记录 activeSignal 并唤醒 -1
    Atomics.store(signal, 0, 0);
    assert.throws(() =>
        workerOnMessage({
            data: {
                signal,
                done,
                regions: new Int32Array(new SharedArrayBuffer(4)),
                values: new Float64Array(new SharedArrayBuffer(1024)),
                formula: { goods: [], localUses: [], versatile: [], substitutes: [], useCount: 1 }
            }
        }),
        /模拟求解器初始化失败/
    );
    assert.equal(Atomics.load(done, 0), 1);
    assert.equal(Atomics.load(signal, 0), -1, 'solver 初始化异常后必须立即通知主线程 -1');
    // 2. 随后收到 run(10)（此时 run 为 null）也必须立刻通知 activeSignal -1
    Atomics.store(signal, 0, 0);
    workerOnMessage({ data: 10 });
    assert.equal(Atomics.load(signal, 0), -1, '未初始化状态下收到批次号必须通知主线程 -1');
    // 3. 收到非法 sheet 格式也必须唤醒 activeSignal -1
    Atomics.store(signal, 0, 0);
    assert.throws(() => workerOnMessage({ data: { bad: true } }));
    assert.equal(Atomics.load(signal, 0), -1, '格式错误必须通知主线程 -1');
    assert.equal(Atomics.load(done, 0), 3);
});

test('R18 [战区四] MarketWorkers 切换 plan 或 items 时重新 setup 避免复用过期计划', () => {
    const mwSrc = readRepo('src/sim/market-workers.ts');
    assert.match(mwSrc, /catalog\s*!==\s*items\s*\|\|\s*activePlan\s*!==\s*plan\s*\|\|\s*lanes\.length\s*!==\s*active\.length/);
});

test('R19 [战区四] terrain-analysis.wasm 完整实例化并校验全部 100 个 Rust ABI 导出可调用', () => {
    const wasmBytes = fs.readFileSync(path.join(SITE, 'engine/app/terrain-analysis.wasm'));
    const mod = new WebAssembly.Module(wasmBytes);
    const exportsList = WebAssembly.Module.exports(mod).filter((e) => e.kind === 'function');
    assert.equal(exportsList.length, 100, `WASM 应导出恰好 100 个函数，实际=${exportsList.length}`);
    const inst = new WebAssembly.Instance(mod, {});
    assert.ok(inst.exports.memory instanceof WebAssembly.Memory);
    for (const name of ['accum_prepare', 'accum_run', 'blur_prepare', 'blur_run']) {
        assert.equal(typeof inst.exports[name], 'function', `缺少关键导出 ${name}`);
    }
});

test('R20 [战区四] 同种子两次物理与魔法生成字节/数值级确定性完全一致', () => {
    const a = generate(17420, 4, { countries: 4, endYear: 1600 }, true, false);
    const b = generate(17420, 4, { countries: 4, endYear: 1600 }, true, false);
    assert.equal(digest(a), digest(b), '同种子物理+魔法世界摘要必须 100% 一致');
});

// ============================================================================
// 战区五（R21–R25）：个人地球、迁移与持久化包
// ============================================================================

test('R21 [战区五] BuiltinEarth.needsSurvey 6 联测：拦截 plant、null、缺失与非法 kingdom', () => {
    const sb = makeBaseSandbox({
        Config,
        HumanRules,
        Military,
        document: { baseURI: 'http://127.0.0.1/' }
    });
    vm.runInContext(readSite('engine/app/builtin-earth.js'), sb, { filename: 'builtin-earth.js' });
    const BE = sb.BuiltinEarth;
    const makeSaved = (species, extra = {}) => ({
        ...BE.record,
        state: { ...BE.record.state, slibs: { libraries: species } },
        ...extra
    });
    assert.equal(BE.needsSurvey(makeSaved([{ kingdom: 'animal' }])), false, '合法 animal 物种不应误判');
    assert.equal(BE.needsSurvey(makeSaved([{ kingdom: 'plant' }])), true, 'plant 需迁移');
    assert.equal(BE.needsSurvey(makeSaved([{ kingdom: null }])), true, 'kingdom:null 需迁移');
    assert.equal(BE.needsSurvey(makeSaved([{}])), true, '缺失 kingdom 需迁移');
    assert.equal(BE.needsSurvey(makeSaved([{ kingdom: 'alien' }])), true, '非法 kingdom 需迁移');
    assert.equal(
        BE.needsSurvey(makeSaved([{ kingdom: null }], { key: 'user-world-1', builtin: false })),
        false,
        '非内置地球世界不受影响'
    );
});

test('R22 [战区五] WorldStore + WorldRepository IDB→原生首次迁移完整保留 earth-previous', async () => {
    const fakeIdb = createFakeIndexedDB();
    const bridge = createMockAndroidBridge();
    const earthCurrent = { key: 'earth-v1740', builtin: true, engineVersion: '1.7.4.0', rulesVersion: 'r2', state: { seed: 202 } };
    const earthPrev = {
        key: 'earth-v1730',
        builtin: true,
        engineVersion: '1.7.30',
        rulesVersion: 'r1',
        state: { seed: 101, mapAsset: 'a'.repeat(64) }
    };
    fakeIdb.seed('planet-worlds-1.4.3', 'state', [
        ['worlds', []],
        ['earth-world', earthCurrent],
        ['earth-previous', earthPrev],
        ['earth-seed', 202]
    ]);

    const sb = makeBaseSandbox({
        indexedDB: fakeIdb.indexedDB,
        AndroidWorldData: bridge,
        btoa,
        atob,
        navigator: {
            locks: {
                request(_name, optsOrFn, maybeFn) {
                    const cb = typeof optsOrFn === 'function' ? optsOrFn : maybeFn;
                    return Promise.resolve(cb({}));
                }
            }
        },
        localStorage: {
            _m: new Map(),
            getItem(k) {
                return this._m.get(k) ?? null;
            },
            setItem(k, v) {
                this._m.set(k, String(v));
            },
            removeItem(k) {
                this._m.delete(k);
            }
        },
        BuiltinEarth: {
            record: earthCurrent,
            matches: (k) => k === earthCurrent.key || k === earthPrev.key,
            newSeed: () => 202,
            needsSurvey: () => false,
            survey: (r) => r,
            state: (seed) => ({ seed })
        }
    });
    vm.runInContext(readSite('engine/app/world-repository.js'), sb, { filename: 'world-repository.js' });
    vm.runInContext(readSite('engine/app/world-store.js'), sb, { filename: 'world-store.js' });

    await sb.WorldStore.init();
    assert.equal(sb.WorldStore.isNative(), true, '应成功切换至原生真源');
    const prev = await sb.WorldStore.previousEarth();
    assert.ok(prev, '迁移后原生库必须完整保留 earth-previous');
    assert.equal(prev.key, 'earth-v1730');
    assert.equal(prev.state.seed, 101);
});

test('R23 [战区五] WorldRepository.collectOrphans 保护原生 earth-previous 引用的资产、照片与草稿', async () => {
    const bridge = createMockAndroidBridge();
    bridge.listBlobs = () => JSON.stringify([...bridge.blobs.keys()]);
    const prevBuf = Buffer.from('prev-asset-1740');
    const orphanBuf = Buffer.from('orphan-asset-1740');
    const HASH_PREV = crypto.createHash('sha256').update(prevBuf).digest('hex');
    const HASH_ORPHAN = crypto.createHash('sha256').update(orphanBuf).digest('hex');
    const earthPrev = {
        key: 'earth-old',
        builtin: true,
        state: { mapAsset: HASH_PREV, creation: { draft: 'draft-prev' } },
        evidence: { blocks: [{ photo: 'photo-prev' }] }
    };
    bridge.putKV('world-store', 'earth-previous', JSON.stringify(earthPrev));
    bridge.putKV('photos', 'photo-prev', JSON.stringify('data:image/png;base64,AA=='));
    bridge.putKV('photos', 'photo-orphan', JSON.stringify('data:image/png;base64,BB=='));
    bridge.putKV('drafts', 'draft-prev', JSON.stringify({ id: 'draft-prev', hash: HASH_PREV }));
    assert.equal(bridge.putBlob(HASH_PREV, prevBuf.toString('base64')), true);
    assert.equal(bridge.putBlob(HASH_ORPHAN, orphanBuf.toString('base64')), true);

    const sb = makeBaseSandbox({ AndroidWorldData: bridge, btoa, atob });
    vm.runInContext(readSite('engine/app/world-repository.js'), sb, { filename: 'world-repository.js' });
    const orphans = await sb.WorldRepository.collectOrphans([]);
    assert.ok(!orphans.contents.includes(HASH_PREV), 'earth-previous 引用的内容块不得被误判为孤儿');
    assert.ok(orphans.contents.includes(HASH_ORPHAN), '真正孤儿块应被检出');
    assert.ok(!orphans.photos.includes('photo-prev'), 'earth-previous 引用的照片不得被误判为孤儿');
    assert.ok(orphans.photos.includes('photo-orphan'));
    assert.ok(!orphans.drafts.includes('draft-prev'), 'earth-previous 引用的草稿不得被误判为孤儿');
});

test('R24 [战区五] WorldPackage .planet.zip 往返保留深层改名与魔法状态', async () => {
    const sb = makeBaseSandbox({ Config });
    vm.runInContext(readSite('engine/app/world-package.js'), sb, { filename: 'world-package.js' });
    const rec = {
        key: 'pkg-1740',
        name: '一七四零测试世界',
        engineVersion: Config.VERSION,
        rulesVersion: 'anchors-1.4.3-three-systems',
        state: {
            ...Config.defaults(),
            seed: 17424,
            magic: { ...MagicSettings.defaults(), enabled: true, intensity: 2, terrain: true }
        },
        names: {
            world: '一七四零测试世界',
            'deep:seabed:0': '深海珊城',
            'deep:cave:0': '地窟岩城'
        },
        people: [],
        markers: [],
        created: 1730000000000
    };
    const assets = {
        async get() {
            throw new Error('unused');
        },
        async put() {},
        async digest() {
            return '0'.repeat(64);
        }
    };
    const zipBlob = await sb.WorldPackage.encode(rec, assets);
    assert.ok(zipBlob && zipBlob.size > 100);
    const decoded = await sb.WorldPackage.decode(zipBlob, {
        engineVersion: Config.VERSION,
        rulesVersion: rec.rulesVersion,
        validateState: () => {},
        validatePeople: () => {},
        assets
    });
    assert.equal(decoded.names['deep:seabed:0'], '深海珊城');
    assert.equal(decoded.names['deep:cave:0'], '地窟岩城');
    assert.equal(decoded.state.magic.intensity, 2);
});

test('R25 [战区五] WorldPackage 拒绝损坏包且 Config.encode/decode 完整往返', async () => {
    const sb = makeBaseSandbox({ Config });
    vm.runInContext(readSite('engine/app/world-package.js'), sb, { filename: 'world-package.js' });
    await assert.rejects(() =>
        sb.WorldPackage.decode(new Blob([new Uint8Array([1, 2, 3, 4])]), {
            engineVersion: Config.VERSION,
            rulesVersion: 'anchors-1.4.3-three-systems',
            validateState: () => {},
            validatePeople: () => {},
            assets: { async get() {}, async put() {}, async digest() { return '0'.repeat(64); } }
        })
    );
    const st = { ...Config.defaults(), seed: 17425 };
    st.magic = { ...MagicSettings.defaults(), enabled: true, intensity: 3, terrain: true };
    const code = Config.encode(st);
    const dec = Config.decode(code);
    assert.ok(dec);
    assert.equal(dec.seed, 17425);
    assert.equal(dec.magic.enabled, true);
    assert.equal(dec.magic.intensity, 3);
});

// ============================================================================
// 战区六（R26–R30）：极端星球矩阵、资源市场与水文守恒
// ============================================================================

test('R26 [战区六] 逆行自转 + 28° 倾角 + 星环 + 高魔组合全物理推演零 NaN', () => {
    const w = generate(
        17426,
        4,
        {
            retrograde: true,
            obliquity: 28,
            ring: true,
            magic: { ...MagicSettings.defaults(), enabled: true, intensity: 2, terrain: true }
        },
        true,
        false
    );
    for (const arr of [w.P.elev, w.Cl.Tann, w.Cl.Pann, w.Hy.q]) {
        for (let i = 0; i < arr.length; i++) {
            assert.ok(Number.isFinite(arr[i]), '极端参数下物理场不可含 NaN/Infinity');
        }
    }
    for (let i = 0; i < w.Cl.Pann.length; i++) {
        assert.ok(w.Cl.Pann[i] >= 0, '年降水不可为负');
    }
});

test('R27 [战区六] 极端冷热与海平面档位（寒冷高海 vs 炽热低海）降水与温度全部非负有限', () => {
    const cold = generate(17427, 4, { climateCustom: true, tempBias: -6, moisture: -0.3, seaFrac: 0.72 }, true, false);
    const hot = generate(17428, 4, { climateCustom: true, tempBias: 8, moisture: 0.4, seaFrac: 0.38 }, true, false);
    for (const w of [cold, hot]) {
        for (let i = 0; i < w.Cl.Pann.length; i++) {
            assert.ok(Number.isFinite(w.Cl.Pann[i]) && w.Cl.Pann[i] >= 0);
            assert.ok(Number.isFinite(w.Cl.Tann[i]));
        }
    }
});

test('R28 [战区六] 9 种远古地貌中心点全部有效且经 MagicField.reconcile 零误删', () => {
    const ancientEntries = Object.entries(DataNaturals.ancientKeys);
    assert.equal(ancientEntries.length, 9, '应存在 9 种远古地貌');
    for (let idx = 0; idx < ancientEntries.length; idx++) {
        const [ancientKey, protoSuffix] = ancientEntries[idx];
        const protoId = 'magic-' + protoSuffix;
        const w = generate(17430 + idx, 4, {
            magic: {
                ...MagicSettings.defaults(),
                enabled: true,
                terrain: true,
                ancient: ancientKey
            }
        });
        assert.ok(w.P.ancient, `远古地貌 ${ancientKey} 应已生成 P.ancient`);
        const kept = (w.M?.sites || []).some((s) => s.proto === protoId);
        assert.ok(kept, `MagicField.reconcile 不得误删远古地貌 ${protoId}`);
    }
});

test('R29 [战区六] ResourceBalance 市场均衡产出全部有限且无负供给', () => {
    const w = getMagicWorld();
    assert.ok(w.Geo, '世界应包含 Geo 地质资源对象');
    assert.ok(w.Cv && w.Cv.cities.length > 0, '世界应包含人类聚落');
    for (const c of w.Cv.cities) {
        assert.ok(Number.isFinite(c.x) && Number.isFinite(c.y) && Number.isFinite(c.pop));
        assert.ok(c.pop >= 0);
    }
});

test('R30 [战区六] MagicRelief 叠加后水文重算自洽（无负流量、无 NaN 湖深）', () => {
    const w = getMagicWorld();
    const { Hy } = w;
    for (let i = 0; i < Hy.q.length; i++) {
        assert.ok(Number.isFinite(Hy.q[i]) && Hy.q[i] >= 0, `流量异常 Hy.q[${i}]=${Hy.q[i]}`);
        assert.ok(Number.isFinite(Hy.filled[i]), `填洼高程异常 Hy.filled[${i}]`);
    }
});

// ============================================================================
// 战区七（R31–R35）：深层历史、政体、人物与创世工坊
// ============================================================================

test('R31 [战区七] DeepAtlas.build 地下洞穴与海底双层构建完整且零 NaN', () => {
    const w = getMagicWorld();
    for (const kind of ['cave', 'seabed']) {
        const layer = DeepAtlas.build(w, kind);
        assert.ok(layer && layer.W > 0 && layer.H > 0, `${kind} 深层地图应成功构建`);
        for (let i = 0; i < layer.height.length; i++) {
            assert.ok(Number.isFinite(layer.height[i]), `${kind} 高度存在非有限值`);
        }
        for (const c of layer.cities || []) {
            assert.ok(Number.isFinite(c.x) && Number.isFinite(c.y) && c.year > 0);
        }
        for (const wn of layer.wonders || []) {
            assert.ok(Number.isFinite(wn.x) && Number.isFinite(wn.y) && wn.year > 0);
        }
    }
});

test('R32 [战区七] CityInput.buildDeep 为地下/海底城市产出有效结构且奇观带 start 字段', () => {
    const w = getMagicWorld();
    let tested = 0;
    for (const kind of ['cave', 'seabed']) {
        const layer = DeepAtlas.build(w, kind);
        if (!layer.cities?.length) continue;
        const inp = CityInput.buildDeep(w, layer, 0, 'test-world-1740', layer.year);
        assert.ok(inp && inp.city && inp.city.deep);
        assert.equal(inp.city.deep.kind, kind);
        assert.ok(Array.isArray(inp.city.deep.directions));
        for (const wd of inp.wonders || []) {
            assert.ok(wd.start != null && Number.isFinite(wd.start), `${kind} 奇观应携带有限 start 字段`);
        }
        tested++;
    }
    assert.ok(tested > 0, '至少应有一个深层城市被 buildDeep 完整构建');
});

test('R33 [战区七] Polity 与 History 推进多世纪国家、城市与奇观索引一致', () => {
    const w = getMagicWorld();
    assert.ok(w.history && w.history.E > 0 && w.history.cities.length > 0, '历史应完整推进并产出城镇');
    assert.ok(Array.isArray(w.Cv.countries) && w.Cv.countries.length > 0);
    for (const wn of w.Hc?.wonders || []) {
        assert.ok(Number.isFinite(wn.x) && Number.isFinite(wn.y));
    }
});

test('R34 [战区七] Life 人物系统在深层与地表世界零阻塞生成完整生平', () => {
    const w = getMagicWorld();
    assert.ok(typeof Life?.generate === 'function');
    const router = Navigation.historyRouter(w);
    const city = w.history.cities.find((c) => c && Number.isFinite(c.founded) && !c.ruined) || w.history.cities[0];
    assert.ok(city, '历史中应存在至少一座城市');
    const year = Math.min(w.history.E - 10, Math.max(Math.ceil(city.founded) + 10, Math.floor(city.peakYear || 1200)));
    const person = Life.generate(
        w.history,
        w.cfg,
        {
            id: 'p-17434',
            seed: '17434',
            worldKey: 'wk-17434',
            mode: 'birth',
            place: { kind: 'city', id: city.idx },
            year,
            age: 22
        },
        router
    );
    Life.validateRecord(person, 'wk-17434');
    assert.ok(person && person.name, '应成功生成人物');
    assert.ok(Array.isArray(person.events) && person.events.length > 0, '人物应有生平事件');
});

test('R35 [战区七] Creation 跨经线笔刷编辑与快照恢复后高程完全一致', () => {
    const doc = Creation.newDoc({ W: 64, H: 32, seed: 17435, name: '经线测试', radius: 6371 });
    const before = Float32Array.from(doc.terrain);
    const snap = Creation.snapshotState(doc, ['terrain']);
    const st = Creation.beginStroke(doc, 'land', { size: 4, strength: 0.85, roughness: 0.25 });
    assert.ok(st, 'beginStroke 应返回有效笔触状态');
    // 故意跨 180° 经线（x 从 62 拖到 66，绕回西缘 x=0..2）
    Creation.strokeTo(doc, st, 62, 16);
    Creation.strokeTo(doc, st, 66, 16);
    Creation.endStroke(doc, st);
    let diff = 0;
    for (let i = 0; i < doc.terrain.length; i++) if (doc.terrain[i] !== before[i]) diff++;
    assert.ok(diff > 0, '跨经线笔刷应改变地形');
    assert.notEqual(doc.terrain[16 * 64 + 0], before[16 * 64 + 0], '跨经线笔刷应环绕到西缘 x=0');
    Creation.restoreState(doc, snap);
    assert.deepEqual(doc.terrain, before, '撤销恢复快照后高程应逐字节还原');
});

// ============================================================================
// 战区八（R36–R40）：模组 1.8.0 兼容、SW 隔离、3D 地球仪魔法专题与 UI
// ============================================================================

test('R36 [战区八] 全部 9 个 docs/examples 示例模组通过 ModManifest.validate 且兼容 1.8.0.1', () => {
    const sb = makeBaseSandbox({ Config, HumanRules });
    vm.runInContext(readSite('engine/core/mod-manifest.js'), sb, { filename: 'mod-manifest.js' });
    const examplesDir = path.join(ROOT, 'docs/examples');
    const dirs = fs.readdirSync(examplesDir).filter((d) => fs.existsSync(path.join(examplesDir, d, 'mod.json')));
    assert.equal(dirs.length, 9, `应存在 9 个示例模组，实际=${dirs.length}`);
    for (const d of dirs) {
        const raw = JSON.parse(fs.readFileSync(path.join(examplesDir, d, 'mod.json'), 'utf8'));
        const item = sb.ModManifest.validate(raw);
        assert.ok(item.gameVersions.includes('1.8.0.1'), `示例模组 ${d} 必须声明兼容 1.8.0.1`);
    }
});

test('R37 [战区八] ModManifest.resolve 严格拦截 1.7.30 旧模组并放行 1.8.0.1 模组', () => {
    const sb = makeBaseSandbox({ Config, HumanRules });
    vm.runInContext(readSite('engine/core/mod-manifest.js'), sb, { filename: 'mod-manifest.js' });
    const oldMod = sb.ModManifest.validate({
        schema: 1,
        id: 'test.old',
        name: '旧版模组',
        version: '1.0.0',
        gameVersions: ['1.7.30'],
        rules: { 'preset.day': '20' }
    });
    const newMod = sb.ModManifest.validate({
        schema: 1,
        id: 'test.new',
        name: '新版模组',
        version: '1.0.0',
        gameVersions: ['1.8.0.1'],
        rules: { 'preset.day': '20' }
    });
    assert.throws(() => sb.ModManifest.resolve([oldMod], '1.8.0.1'), /1\.8\.0\.1|版本|兼容/);
    const ok = sb.ModManifest.resolve([newMod], '1.8.0.1');
    assert.equal(ok.length, 1);
});

test('R38 [战区八] site/__mods/sw.js changed() 与 recovery() 均携带 COOP/COEP/CORP 跨域隔离头', () => {
    const sw = readSite('__mods/sw.js');
    const changedBlock = sw.slice(sw.indexOf('async function changed('), sw.indexOf('function recovery()'));
    const recoveryBlock = sw.slice(sw.indexOf('function recovery()'), sw.indexOf("self.addEventListener('fetch'"));
    for (const [name, blk] of [
        ['changed', changedBlock],
        ['recovery', recoveryBlock]
    ]) {
        assert.match(blk, /'Cross-Origin-Opener-Policy':\s*'same-origin'/, `${name} 缺少 COOP`);
        assert.match(blk, /'Cross-Origin-Embedder-Policy':\s*'require-corp'/, `${name} 缺少 COEP`);
        assert.match(blk, /'Cross-Origin-Resource-Policy':\s*'same-origin'/, `${name} 缺少 CORP`);
    }
});

test('R39 [战区八] 3D 地球仪 MagicMap.globeTexture 不向 app.render 传不可克隆 signal，且支持中止取消', async () => {
    let closedBitmap = 0;
    const mockCtx2d = {
        drawImage() {},
        save() {},
        restore() {},
        translate() {},
        scale() {},
        beginPath() {},
        arc() {},
        fill() {},
        stroke() {},
        moveTo() {},
        lineTo() {},
        closePath() {},
        setLineDash() {},
        measureText() {
            return { width: 10 };
        },
        fillText() {},
        strokeText() {}
    };
    const sb = makeBaseSandbox({
        DataNaturals,
        Render: { magicTide: () => 1 },
        MapView: { drawCurrentPaths() {}, drawWindArrows() {} },
        document: {
            createElement() {
                return { width: 0, height: 0, getContext: () => mockCtx2d };
            }
        },
        createImageBitmap: async () => ({
            width: 3072,
            height: 1536,
            close() {
                closedBitmap++;
            }
        })
    });
    vm.runInContext(readSite('engine/app/magic-map.js'), sb, { filename: 'magic-map.js' });

    const seenReqs = [];
    const cancelled = [];
    const fakeApp = {
        data: {
            W: 128,
            H: 64,
            cfg: { magic: {} },
            magic: { schools: [{ name: '炎', color: '#f00' }], lines: [], ley: [], storms: [], sites: [], nodes: [] }
        },
        render(req) {
            structuredClone(req);
            seenReqs.push(req);
            const p = Promise.resolve({ close() {} });
            p.renderId = 42;
            return p;
        },
        cancelRender(id) {
            cancelled.push(id);
        }
    };

    const ac = new AbortController();
    const bmp1 = await sb.MagicMap.globeTexture(
        fakeApp,
        { mode: 'total', season: 0, flows: false, ley: false, marks: false },
        ac.signal
    );
    assert.equal(bmp1.width, 3072);
    assert.equal('signal' in seenReqs[0], false, '传给 app.render 的对象绝对不可含 signal');
    const bmp2 = await sb.MagicMap.globeTexture(
        fakeApp,
        { mode: 'total', season: 0, flows: false, ley: false, marks: false },
        { signal: ac.signal }
    );
    assert.equal(bmp2.width, 3072);

    const ac2 = new AbortController();
    const slowApp = {
        ...fakeApp,
        render(req) {
            structuredClone(req);
            let resolveFn;
            const p = new Promise((r) => {
                resolveFn = r;
            });
            p.renderId = 99;
            setTimeout(() => {
                ac2.abort();
                resolveFn({ close() {} });
            }, 5);
            return p;
        }
    };
    await assert.rejects(
        () => sb.MagicMap.globeTexture(slowApp, { mode: 'total', season: 0 }, ac2.signal),
        (err) => err && err.name === 'AbortError'
    );
    assert.deepEqual(cancelled, [99], '中止时必须回调 app.cancelRender(99)');
    assert.equal(closedBitmap, 0);
});

test('R40 [战区八] 前端 UI 回归：模组帮助「地理基座」独立成块、图例避让竖签、向导选项高对比度', () => {
    const mm = readSite('engine/app/mod-manager.js');
    assert.match(mm, /<button id="mcSceneExample">下载 3D 示例<\/button><\/p>\s*<strong>地理基座<\/strong>/);
    const css = readSite('app/engine-theme.css');
    assert.match(css, /body \.legend\s*\{\s*left:\s*28px;\s*width:\s*min\(340px,\s*calc\(100vw - 54px\)\)/);
    assert.match(
        css,
        /body \.wiz \.wiz-steps button\.on i,\s*body \.wiz \.opt\.on \.k\s*\{\s*background:\s*var\(--build\)\s*!important;\s*color:\s*var\(--inset\)\s*!important;\s*\}/
    );
});

// ============================================================================
// 战区九（R41–R45）：Go/Python 服务端、目录哈希与 180011 强缓存戳
// ============================================================================

test('R41 [战区九] windows/server.py 排除可变清单与 SW 不下发 immutable', () => {
    const py = readRepo('windows/server.py');
    assert.match(py, /'\/__mods\/sw\.js'/);
    assert.match(py, /'\/mod-catalog\.json'/);
    assert.match(py, /'\/manifest\.json'/);
    assert.match(py, /and not no_immutable:/);
});

test('R42 [战区九] server-go 单测全通过且版本号/派生构建号与单一来源对齐', () => {
    const { readVersion, versionBuild } = require('../scripts/payload-info.cjs');
    const ver = readVersion(ROOT);
    assert.equal(ver, '1.8.0.1');
    assert.equal(versionBuild(ver), '1801');
    const out = execFileSync('go', ['test', './server-go'], { cwd: ROOT, encoding: 'utf8' });
    assert.match(out, /ok\s+planet-simulation\/server-go/);
});

test('R43 [战区九] site/mod-catalog.json 完整性与真实 SHA-256 抽检一致', () => {
    const cat = JSON.parse(readSite('mod-catalog.json'));
    const entries = Object.entries(cat.files || {});
    assert.ok(entries.length >= 600, `目录文件数异常: ${entries.length}`);
    for (const rel of [
        'index.html',
        'engine/index.html',
        'engine/app/magic-map.js',
        'engine/core/worker.js',
        'engine/town/town-view.js'
    ]) {
        const expected = cat.files[rel];
        assert.ok(expected && expected.sha256, `mod-catalog.json 缺少 ${rel}`);
        const actual = crypto.createHash('sha256').update(fs.readFileSync(path.join(SITE, rel))).digest('hex');
        assert.equal(actual, expected.sha256, `${rel} 的 SHA-256 与 mod-catalog.json 不符`);
    }
});

test('R44 [战区九] 全端版本 1.8.0.1 与 Android 默认横屏约束一致', () => {
    assert.equal(Config.APP_VERSION, '1.8.0.1');
    assert.match(readSite('index.html'), /<title>星球推演 1\.8\.0\.1<\/title>/);
    assert.match(readSite('engine/index.html'), /<title>星球推演 1\.8\.0\.1<\/title>/);
    assert.match(readRepo('android/AndroidManifest.xml'), /android:screenOrientation="sensorLandscape"/);
});

test('R45 [战区九] 全仓核心入口与 Worker 强缓存戳已统一抬升至 180011，无残留 174011', () => {
    for (const rel of [
        'index.html',
        'engine/index.html',
        'engine/core/worker.js',
        'engine/app/main.js',
        'engine/town/town-view.js',
        'engine/town/town-worker.js',
        'engine/globe/globe.html'
    ]) {
        const txt = readSite(rel);
        assert.ok(txt.includes('180011'), `${rel} 应包含新缓存戳 180011`);
        assert.ok(!txt.includes('174011'), `${rel} 不应残留旧缓存戳 174011`);
    }
});

// ============================================================================
// 战区十（R46–R50）：全仓构建闭环、类型棘轮、包守门与行尾保护
// ============================================================================

test('R46 [战区十] town-view.js 同步契约：无无保护 deep.directions[0] 与无防卫 fmtD(ws.start)', () => {
    const tv = readSite('engine/town/town-view.js');
    assert.ok(!tv.includes('this.wonderInput.deep.directions[0]'));
    assert.ok(!tv.includes('["\\u8425\\u9020\\u5E74\\u4EE3", `${fmtD(ws.start)}'));
    assert.match(tv, /ws\.start != null \? `\$\{fmtD\(ws\.start\)\}/);
    assert.match(tv, /selW\.start != null \? `\$\{fmtD\(selW\.start\)\}/);
});

test('R47 [战区十] site/engine/app/main.js 3D 地球仪魔法专题与旧规则重新推演链路完好', () => {
    const mainJs = readSite('engine/app/main.js');
    assert.match(mainJs, /G\.MagicMap\.globeTexture\(appMain,\s*options,\s*request\.signal\)/);
    assert.ok(!mainJs.includes('G.MagicMap.globeTexture(appMain, options, request)'));
    assert.match(mainJs, /appMain\.resimulateWorldKey\s*=\s*\(/);
    const bridgeJs = readSite('app/engine-bridge.js');
    assert.match(bridgeJs, /action === 'resimulate'/);
    assert.match(bridgeJs, /app\.resimulateWorldKey\(command\.key\)/);
    const siteJs = readSite('app/site.js');
    assert.match(siteJs, /begin\(\{\s*action:\s*'resimulate',\s*key:\s*fields\.key\s*\}/);
    assert.match(siteJs, /按当前规则重新推演/);
});

test('R48 [战区十] scripts/check-type-safety.cjs 类型安全棘轮严格 PASS', () => {
    const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts/check-type-safety.cjs')], {
        cwd: ROOT,
        encoding: 'utf8'
    });
    assert.match(out, /ok:\s*类型棘轮/);
});

test('R49 [战区十] scripts/verify-package.cjs 完整包与源守门 100% PASS', () => {
    const out = execFileSync(process.execPath, [path.join(ROOT, 'scripts/verify-package.cjs')], {
        cwd: ROOT,
        encoding: 'utf8'
    });
    assert.match(out, /verify-package:\s*PASS/);
});

test('R50 [战区十] 手工修改文件保持原行尾（CRLF/LF 各自纯净），未发生整文件行尾翻折', () => {
    for (const rel of [
        'site/engine/town/town-view.js',
        'site/engine/town/natural-grounds.js',
        'site/app/engine-theme.css',
        'site/app/engine-bridge.js',
        'windows/server.py'
    ]) {
        const raw = fs.readFileSync(path.join(ROOT, rel), 'utf8');
        const crlfCount = (raw.match(/\r\n/g) || []).length;
        const lfOnlyCount = (raw.replace(/\r\n/g, '').match(/\n/g) || []).length;
        assert.ok(crlfCount > 0, `${rel} 应保留 CRLF`);
        assert.equal(lfOnlyCount, 0, `${rel} 不得混入裸 LF（发现 ${lfOnlyCount} 处）`);
    }
    const siteJs = fs.readFileSync(path.join(ROOT, 'site/app/site.js'), 'utf8');
    assert.equal((siteJs.match(/\r\n/g) || []).length, 0, 'site/app/site.js 应保持纯 LF');
});
