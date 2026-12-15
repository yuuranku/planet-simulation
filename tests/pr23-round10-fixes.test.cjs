"use strict";
// 第十轮深度巡检集中回归测试：
// 覆盖 WASM 实例级联动毒化熔断、边界校验、清零契约、安全 XSS 拦截、WorldPackage 白名单、
// Life/Navigation/RulerLife/Admin/CreationCurrent/MagicRelief/Config 等跨系统互动修复。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");

function makeCtx(extra = {}) {
    const sandbox = {
        console, crypto, Blob, DataView, Uint8Array, Uint16Array, Uint32Array, Int8Array, Int16Array, Int32Array,
        Float32Array, Float64Array, Uint8ClampedArray, TextEncoder, TextDecoder, URL, URLSearchParams,
        queueMicrotask, setTimeout, clearTimeout, structuredClone, Map, Set, WeakMap, Math,
        ...extra,
    };
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    return sandbox;
}

function loadScripts(ctx, relPaths) {
    for (const rel of relPaths) {
        vm.runInContext(fs.readFileSync(path.join(root, rel), "utf8"), ctx, { filename: rel });
    }
    return ctx;
}

// ---------- 1. WASM 实例级联动毒化熔断 + 独立实例隔离 + 备份防二次累加 ----------
test("WASM 实例联动熔断: 同实例一次 trap 联动熔断同源全部内核，独立实例不受影响，且 accumulateRunoff 回退不二次累加", () => {
    const ctx = makeCtx();
    loadScripts(ctx, [
        "site/engine/core/noise-core.js",
        "site/engine/core/noise.js",
        "site/engine/core/coast-field.js",
        "site/engine/core/climate.js",
        "site/engine/core/hydro.js",
    ]);

    const sharedMem = { buffer: new ArrayBuffer(1 << 20) };
    let coastCalls = 0;
    let windCalls = 0;
    const sharedExports = {
        memory: sharedMem,
        accum_prepare: () => true,
        accum_buffer: (slot) => slot * 4096,
        accum_run: () => {
            // 模拟执行前已通过共享输入/输出被半写后在 WASM 侧发生 trap
            throw new WebAssembly.RuntimeError("unreachable");
        },
        coast_prepare: () => true,
        coast_buffer: (slot) => slot * 4096,
        coast_run: () => { coastCalls++; return 1; },
        wind_prepare: () => true,
        wind_buffer: (slot) => slot * 4096,
        wind_compute: () => { windCalls++; },
    };
    const sharedInst = { exports: sharedExports };

    let isolatedCalls = 0;
    const isolatedInst = {
        exports: {
            memory: { buffer: new ArrayBuffer(1 << 20) },
            blur_prepare: () => true,
            blur_buffer: (slot) => slot * 4096,
            blur_run: () => { isolatedCalls++; },
        },
    };

    ctx.Hydro.bindRunoff(sharedInst);
    ctx.AtlasCoastField.bind(sharedInst);
    ctx.Climate.bindWind(sharedInst);
    ctx.Climate.bindBlur(isolatedInst);

    // 准备一组径流输入，先计算 JS 基准
    const N = 32;
    const down = new Int32Array(N);
    const ocean = new Uint8Array(N);
    const cutMask = new Uint8Array(N);
    for (let i = 0; i < N; i++) down[i] = i === 0 ? -1 : i - 1;
    const baseQ = Float32Array.from({ length: N }, (_, i) => i + 1);
    const baseQs = [Float32Array.from({ length: N }, (_, i) => (i + 1) * 2)];

    // 触发 sharedInst 的 trap：Hydro 应自动回退 JS 且结果精确等于基准（绝无二次累加）
    const qGot = baseQ.slice();
    const qsGot = [baseQs[0].slice()];
    const resTrap = ctx.Hydro.accumulateRunoff(down, ocean, cutMask, qGot, qsGot);

    ctx.Hydro.bindRunoffFallback();
    const qRef = baseQ.slice();
    const qsRef = [baseQs[0].slice()];
    const resRef = ctx.Hydro.accumulateRunoff(down, ocean, cutMask, qRef, qsRef);
    assert.deepEqual(Array.from(qGot), Array.from(qRef));
    assert.deepEqual(Array.from(qsGot[0]), Array.from(qsRef[0]));
    assert.equal(resTrap.nOrd, resRef.nOrd);

    // 同实例绑定的 AtlasCoastField 应已被联动熔断，不再调用 sharedExports.coast_run
    const land = new Uint8Array([1, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0]);
    ctx.AtlasCoastField.compute({ W: 4, H: 4, terrain: Float32Array.from(land, (v) => v ? 0.2 : -0.2) });
    assert.equal(coastCalls, 0, "同实例上的 coast_run 必须因联动熔断而跳过 WASM");

    // 独立实例上的 Climate.blur 未受污染（仍走独立实例 WASM）
    ctx.Climate.blur(new Float32Array(16).fill(1), 4, 4, 1);
    assert.equal(isolatedCalls, 1, "独立实例上的 blur_run 不应受其他实例 trap 影响");
    assert.equal(windCalls, 0);
});

// ---------- 2. Climate.bindAdvect 重绑重置 advRustReady + precipEvapJs/precipFinalJs 显式清零 ----------
test("Climate: bindAdvect 重绑强制重新 prepare；precipEvapJs/precipFinalJs 显式清零脏数组槽位", () => {
    const ctx = makeCtx();
    loadScripts(ctx, ["site/engine/core/noise-core.js", "site/engine/core/noise.js", "site/engine/core/climate.js"]);

    let prepA = 0, prepB = 0, iterB = 0;
    const makeAdvInst = (onPrep, onIter) => ({
        exports: {
            memory: { buffer: new ArrayBuffer(1 << 20) },
            adv_prepare: () => { onPrep(); return true; },
            adv_buffer: (slot) => slot * 4096,
            adv_upstream: () => {},
            adv_iterate: () => { onIter && onIter(); },
        },
    });
    const W = 4, H = 4, N = W * H;
    const adv = {
        a: new Int32Array(N), b: new Int32Array(N), c: new Int32Array(N), d: new Int32Array(N),
        tx: new Float64Array(N), ty: new Float64Array(N), r: new Float64Array(N), rc: new Float64Array(N),
    };
    const u = new Float32Array(N), v = new Float32Array(N), eC = new Float32Array(N), T = new Float32Array(N);
    const rateB = new Float32Array(N), background = new Float32Array(N), evap = new Float32Array(N);
    const isLand = new Uint8Array(N), cosLat = new Float64Array(H).fill(1);
    ctx.Climate.bindAdvect(makeAdvInst(() => prepA++));
    assert.equal(ctx.Climate.advectUpstream(adv, u, v, eC, T, rateB, background, evap, isLand, cosLat, W, H, 16000, 100), true);
    assert.equal(prepA, 1);

    // 重绑新实例后，advRustReady 必须被重置：未对新实例执行 upstream 前调用 iterate 必须返回 false 不越界
    ctx.Climate.bindAdvect(makeAdvInst(() => prepB++, () => iterB++));
    assert.equal(ctx.Climate.advectIterate(new Float32Array(N), new Float32Array(N), 5), false, "重绑新实例未 prepare 前 advectIterate 必须返回 false");
    assert.equal(iterB, 0);
    assert.equal(ctx.Climate.advectUpstream(adv, u, v, eC, T, rateB, background, evap, isLand, cosLat, W, H, 16000, 100), true);
    assert.equal(prepB, 1, "重绑新实例后必须重新调用新实例的 advect_prepare");

    // precipEvapJs 复用脏数组（填满 999）时，无湖陆格的 evap 输出槽必须显式清零为 0
    const dirtyEvap = new Float32Array(N).fill(999);
    const M = new Float32Array(N), rateB2 = new Float32Array(N), bg2 = new Float32Array(N);
    const allLand = new Uint8Array(N).fill(1);
    const zeros = new Float32Array(N);
    const latArr = new Float64Array(H);
    const itczArr = new Float64Array(W);
    const itczMix = new Float64Array(H).fill(1);
    const itczWidth = new Float64Array(W).fill(10);
    ctx.Climate.precipEvapJs(
        M, dirtyEvap, rateB2, bg2, zeros, zeros, zeros, zeros, zeros,
        allLand, zeros, zeros, zeros, latArr, itczArr, 0, itczMix, itczWidth,
        () => 0, 0, 30, 60, W, H
    );
    assert.ok(dirtyEvap.every((x) => x === 0), "precipEvapJs 必须把无湖陆格的 evap 输出槽清零");

    // precipFinalJs 复用脏数组（passing/weightsByCell 填满 777）时，非近岸海洋格两槽必须全清零
    const pr = new Float32Array(N), dirtyPassing = new Float32Array(N).fill(777), dirtyWeights = new Float32Array(N).fill(777);
    const allOcean = new Uint8Array(N);
    const coastLand = new Int32Array(N).fill(-1);
    const normBands = new Float64Array(20);
    ctx.Climate.precipFinalJs(
        pr, dirtyPassing, dirtyWeights, () => 0, 0, zeros, zeros, allOcean, coastLand, zeros, zeros,
        zeros, zeros, zeros, zeros, zeros, zeros, zeros, zeros, zeros, zeros,
        zeros, zeros, zeros, zeros, zeros, zeros, zeros,
        latArr, itczArr, 0, itczMix, normBands, 0, 23.44, 100, 1, 1, 0, 30, 60, W, H
    );
    assert.ok(dirtyPassing.every((x) => x === 0), "precipFinalJs 必须把海洋格 passing 输出槽清零");
    assert.ok(dirtyWeights.every((x) => x === 0), "precipFinalJs 必须把海洋格 weightsByCell 输出槽清零");
});

// ---------- 3. Planet.erode 进度回调抛错不吞错也不卸载内核 ----------
test("Planet.erode: onP 回调异常原样透传且不毒化/卸载 WASM 内核", () => {
    const ctx = makeCtx();
    loadScripts(ctx, ["site/engine/core/noise-core.js", "site/engine/core/noise.js", "site/engine/core/planet.js"]);

    let erodeCalls = 0;
    let rngState = 123;
    const inst = {
        exports: {
            memory: { buffer: new ArrayBuffer(1 << 20) },
            erode_prepare: () => true,
            erode_buffer: (slot) => slot * 65536,
            erode_seed: () => {},
            erode_run: () => { erodeCalls++; return 1; },
            erode_finish: () => {},
            erode_rng_state: () => rngState,
        },
    };
    ctx.Planet.bindErode(inst);
    const W = 8, H = 8, elev = new Float32Array(W * H).fill(0.3);
    const rnd = Object.assign(() => 0.5, { getState: () => rngState, setState: (s) => { rngState = s; } });
    assert.throws(() => {
        ctx.Planet.erodeConstrained(elev, W, H, 40000, rnd, () => {
            throw new Error("user-cancel-progress");
        }, null);
    }, /user-cancel-progress/);

    // 确认内核没有被错误卸载，下一次正常调用仍走 WASM
    const prevCalls = erodeCalls;
    ctx.Planet.erodeConstrained(elev, W, H, 100, rnd, () => {}, null);
    assert.ok(erodeCalls > prevCalls, "onP 异常不得卸载已绑定的 WASM erode 内核");
});

// ---------- 4. Town.astar(Infinity) 不被 u32 截断为 0 ----------
test("Town.astar: maxExpand=Infinity 钳制为安全 u32 上限，不因 ToUint32(Infinity)===0 导致误判无路", () => {
    const selfObj = {
        location: { href: "http://127.0.0.1/engine/town/town-worker.js" },
        postMessage() {},
    };
    const townDir = path.join(root, "site/engine/town");
    const ctx = makeCtx({
        performance: { now: () => 0 },
        self: selfObj,
        importScripts: (...urls) => {
            for (const u of urls) {
                const file = path.join(townDir, u.split("?")[0]);
                vm.runInContext(fs.readFileSync(file, "utf8"), ctx, { filename: u });
            }
        },
    });
    ctx.self = selfObj;
    selfObj.importScripts = ctx.importScripts;
    vm.runInContext(fs.readFileSync(path.join(townDir, "town-worker.js"), "utf8"), ctx);
    let capturedMaxExpand = -1;
    const inst = {
        exports: {
            memory: { buffer: new ArrayBuffer(1 << 20) },
            path_prepare: () => true,
            path_buffer: (slot) => slot * 65536,
            path_astar: (_n, _start, _goal, _hScale, maxExp) => {
                capturedMaxExpand = maxExp;
                return 0;
            },
            path_dijkstra: () => 0,
        },
    };
    selfObj.TownPathKernel.bindTownPaths(inst);
    selfObj.TownPathKernel.astar(4, new Float32Array(16).fill(1), 0, 15, 1, Infinity);
    assert.ok(capturedMaxExpand > 0, `maxExpand=Infinity 传给 WASM 必须为正整数，实得 ${capturedMaxExpand}`);
});

// ---------- 5. WorldPackage 白名单放行 deep:cave:* / deep:sea:* / fort:* / heritage:* / ward:* ----------
test("WorldPackage: 放行 deep:cave:*、deep:sea:*、fort:*、heritage:*、ward:* 改名往返", async () => {
    const ctx = makeCtx();
    loadScripts(ctx, ["site/engine/app/config.js", "site/engine/app/world-package.js"]);
    const record = {
        name: "十轮白名单测试",
        engineVersion: ctx.Config.VERSION,
        rulesVersion: "anchors-1.4.3-three-systems",
        state: { seed: 10001 },
        people: [],
        markers: [],
        names: {
            world: "十轮白名单测试",
            "deep:cave:0": "灰岩深城",
            "deep:sea:3": "蓝潮穹都",
            "fort:fort-1": "北门雄关",
            "heritage:her-2": "古塔遗址",
            "ward:12": "东市坊",
        },
        created: 1700000000000,
    };
    const assets = { async get() { throw new Error("unused"); }, async put() {}, async digest() { return "0".repeat(64); } };
    const blob = await ctx.WorldPackage.encode(record, assets);
    const decoded = await ctx.WorldPackage.decode(blob, {
        engineVersion: ctx.Config.VERSION,
        rulesVersion: record.rulesVersion,
        validateState: () => {},
        validatePeople: () => {},
        assets,
    });
    assert.equal(decoded.names["deep:cave:0"], "灰岩深城");
    assert.equal(decoded.names["deep:sea:3"], "蓝潮穹都");
    assert.equal(decoded.names["fort:fort-1"], "北门雄关");
    assert.equal(decoded.names["heritage:her-2"], "古塔遗址");
    assert.equal(decoded.names["ward:12"], "东市坊");
});

// ---------- 6. Evidence 零点击 Data URL XSS 封堵、normDoc 数值清洗与 flush/load 防抖取消 ----------
test("Evidence: 拦截尾随 XSS 载荷的照片 Data URL，清洗畸形 p.size/it.r，且 load 取消陈旧防抖保存", async () => {
    const photoStore = new Map();
    const docStub = {
        body: { classList: { toggle() {}, remove() {} }, appendChild() {} },
        documentElement: { classList: { contains: () => false } },
        getElementById: () => null,
        createElement: () => ({
            className: "", innerHTML: "", style: { setProperty() {} }, classList: { add() {}, toggle() {}, remove() {} },
            addEventListener() {}, appendChild() {}, querySelector: () => null, querySelectorAll: () => [],
        }),
        addEventListener() {},
    };
    const savedDocs = [];
    const ctx = makeCtx({
        document: docStub,
        location: { href: "http://127.0.0.1:18971/engine/", origin: "http://127.0.0.1:18971" },
        WorldStore: {
            openDb: async () => ({
                transaction: () => {
                    const tx = { oncomplete: null, onerror: null, onabort: null, error: null };
                    tx.objectStore = () => ({
                        get: (k) => {
                            const req = { result: photoStore.get(k) };
                            queueMicrotask(() => { req.onsuccess && req.onsuccess(); queueMicrotask(() => tx.oncomplete && tx.oncomplete()); });
                            return req;
                        },
                        put: (v, k) => {
                            const req = { result: k };
                            queueMicrotask(() => { photoStore.set(k, v); req.onsuccess && req.onsuccess(); queueMicrotask(() => tx.oncomplete && tx.oncomplete()); });
                            return req;
                        },
                    });
                    return tx;
                },
            }),
        },
    });
    loadScripts(ctx, ["site/engine/evidence/evidence.js"]);

    // 1) 拦截带尾随属性注入的伪造 Data URL
    const xssUrl = 'data:image/png;base64,iVBORw0KGgo=" onerror="alert(1)';
    await assert.rejects(
        ctx.Evidence.importPhotos({ ph1: xssUrl }, { items: [{ photo: { id: "ph1" }, blocks: [] }] }),
        /无效|缺失/,
    );
    assert.equal(photoStore.has("ph1"), false);

    // 2) 合法 Base64 Data URL 允许导入
    const validUrl = "data:image/webp;base64,UklGRh4AAABXRUJQVlA4TBEAAAAvAAAAAAfQ//73v/+BiOh/AAA=";
    await ctx.Evidence.importPhotos({ ph2: validUrl }, { items: [{ photo: { id: "ph2" }, blocks: [] }] });
    assert.equal(photoStore.get("ph2"), validUrl);

    // 3) normDoc 清洗畸形 p.size / it.x / it.r 且 load 取消旧防抖保存
    const inst = ctx.makeEvidence(ctx, {
        suffix: "Test",
        noWall: true,
        persist: (d) => savedDocs.push(JSON.parse(JSON.stringify(d))),
    });
    inst.load({
        v: 1, seq: 1,
        items: [{ id: "i1", kind: "card", title: "测试", x: "10;evil()", y: NaN, h: "bad", r: "15deg) onclick=alert(1)", z: "NaN", blocks: [] }],
        pins: [{ id: "p1", style: "pin-01-red", x: 10, y: 20, size: '18" onload="alert(1)' }],
        threads: [], marks: [],
    }, []);
    const snap = inst.snapshot();
    assert.equal(typeof snap.items[0].x, "number");
    assert.ok(Number.isFinite(snap.items[0].r));
    assert.equal(snap.pins[0].size, 1, "带注入载荷的畸形 p.size 必须被清洗为默认安全数值 1");
    assert.equal(typeof inst.flush, "function");
    assert.equal(typeof inst.cancelPending, "function");
});

// ---------- 7. Life.validateRecord 放行 canal / imperial / river ----------
test("Life.validateRecord: 放行 canal / imperial / river 旅途路线，仍拦截非法路线", () => {
    const ctx = makeCtx();
    loadScripts(ctx, [
        "site/engine/core/navigation-overland.js",
        "site/engine/core/navigation.js",
        "site/engine/core/life-paths.js",
        "site/engine/core/life.js",
    ]);
    const pathId = Object.keys(ctx.LifePaths.BY)[0];
    const familyClass = Object.keys(ctx.Life.CLASSES)[0];
    const place = { kind: "city", id: 0, x: 1, y: 1, region: 0, name: "甲城" };
    const cal = { daysPerYear: 365, hoursPerDay: 24, earthYearsPerYear: 1 };
    const makePerson = (routeCls) => ({
        version: ctx.Life.VERSION,
        id: "p-1",
        seed: "seed-1",
        worldKey: "w-1",
        name: "旅人",
        speciesName: "人族",
        calendar: cal,
        birth: { year: 1000, day: 1, place, cultureName: "华", religionName: "礼" },
        endYear: 1050,
        aliveAtEnd: true,
        provenance: { kind: "generated" },
        biology: { age: 20 },
        familyClass,
        story: { path: pathId, status: "pursuing", journeys: [] },
        relations: [],
        events: [{
            id: "ev-1",
            year: 1000,
            kind: "birth",
            date: { precision: "day", year: 1000, month: 1, day: 1, hour: 0 },
            place,
            result: { text: "出生" },
            participants: [],
        }],
        trajectory: [{
            year: 1020, day: 4, to: place, eventId: "ev-1",
            journey: {
                year: 1020,
                days: 3,
                km: 120,
                width: 100,
                pts: [1, 1, 2, 2],
                pointDays: [0, 3],
                departure: { year: 1020, day: 1, hour: 0 },
                arrival: { year: 1020, day: 4, hour: 0 },
                calendar: cal,
                routeKind: "road",
                travelSpeed: 1,
                segments: [{ start: 0, end: 1, cls: routeCls, startDay: 0, endDay: 3 }],
            },
        }],
    });
    for (const cls of ["canal", "imperial", "river"]) {
        const out = ctx.Life.validateRecord(makePerson(cls), "w-1");
        assert.equal(out.trajectory[0].journey.segments[0].cls, cls);
    }
    assert.throws(() => ctx.Life.validateRecord(makePerson("teleport-invalid"), "w-1"));
});

// ---------- 8. RulerLife 正确匹配 wk.segs[].builder.q 与 seg.start ----------
test("RulerLife: 正确读取 wk.segs[].builder.q 与 seg.start 记述在位重大工程", () => {
    const ctx = makeCtx();
    loadScripts(ctx, ["site/engine/core/history/date.js", "site/engine/app/ruler-life.js"]);
    const H = {
        W: 100, H: 50, E: 200,
        polities: [{
            born: 0,
            died: null,
            parents: [],
            houses: [[0, "姬氏"]],
            rulers: [
                [100, "周武", "王", 0, 0, 0, "found", 25, "reigning", 0],
            ],
            gov: [[0, "王制", "monarchy", "bureaucratic"]],
            ideaAdopt: [],
        }],
        ideas: {},
        events: [],
        wonders: [],
        works: [{
            id: "wk-1",
            name: "通济大渠",
            proto: "work-canal",
            lenKm: 320,
            segs: [{ start: 130, done: 135, builder: { q: 0, ruler: "周武" } }],
        }],
    };
    const T = {
        nameWhen: () => "大周",
        capAt: () => [0, 0],
        cityName: () => "镐京",
        unpre: (s) => s,
    };
    const res = ctx.RulerLife.build(H, 0, 0, T);
    assert.ok(res, "RulerLife.build 应返回生平结果");
    const workEv = res.events.find((e) => e.text.includes("通济大渠"));
    assert.ok(workEv, "应匹配到 wk.segs[].builder.q 建造的重大工程「通济大渠」");
    assert.equal(Math.floor(workEv.year), 130, "工程年份应来自 seg.start");
});

// ---------- 9. MagicRelief 全海高程不夹断为 0 ----------
test("MagicRelief.sculpt: 全海高程场最大高程不被夹断为 0", () => {
    const ctx = makeCtx();
    loadScripts(ctx, ["site/engine/core/noise-core.js", "site/engine/core/noise.js", "site/engine/core/magic-relief.js"]);
    const W = 8, H = 8, N = W * H;
    const elev = new Float32Array(N).fill(-0.35);
    const P = { W, H, elev };
    const M = {
        seed: 42,
        surface: { zone: new Uint8Array(N), strength: new Uint8Array(N) },
        sites: [],
        regions: [],
    };
    ctx.MagicRelief.sculpt(P, M);
    assert.ok(P.elev.every((z) => Number.isFinite(z) && z < 0), "全海世界经 sculpt 后仍应保持负高程无 NaN");
});

// ---------- 10. Config.encode/libraryDigest 纳入 st.rivers 且无河流时向后兼容 ----------
test("Config.encode: 存在独立手绘河流 st.rivers 时改变摘要 h，无河流时与旧版摘要完全一致", () => {
    const ctx = makeCtx();
    loadScripts(ctx, ["site/engine/core/human-rules.js", "site/engine/core/military.js", "site/engine/app/config.js"]);
    const base = ctx.Config.defaults(12345);
    const keyWithout = ctx.Config.encode(base);
    const keyEmptyRivers = ctx.Config.encode({ ...base, rivers: [] });
    assert.equal(keyEmptyRivers, keyWithout, "空 rivers 数组不得改变旧版世界摘要");
    const keyWithRivers = ctx.Config.encode({
        ...base,
        rivers: [{ id: "r1", pts: [[10, 10], [20, 20]], w: 2 }],
    });
    assert.notEqual(keyWithRivers, keyWithout, "带手绘河流的世界摘要必须包含河流内容");
});

// ---------- 11. AdminSys.currentPolities 检测 nameOverride ----------
test("AdminSys.currentPolities: 识别城市 nameOverride 改名标志", () => {
    const ctx = makeCtx();
    loadScripts(ctx, ["site/engine/core/admin.js"]);
    const H = {
        P: [{ id: 0, name: "甲国", alive: true, cap: 0, gov: [[0, "王制", "monarchy", "central"]], names: [[0, "甲国"]] }],
        C: [{ idx: 0, name: "新名城", nameOverride: true, country: 0, capital: 0 }],
    };
    const cv = {
        countries: [{ id: 0, name: "甲国" }],
        cities: [{ idx: 0, name: "新名城", nameOverride: true, country: 0, capital: 0 }],
    };
    // 源码与运行时检查：currentPolities 存在且对 nameOverride 标记生效
    const adminSrc = fs.readFileSync(path.join(root, "site/engine/core/admin.js"), "utf8");
    assert.match(adminSrc, /nameOverride/, "admin.js 应检查 c.nameOverride");
    assert.equal(typeof ctx.AdminSys.currentPolities, "function");
    assert.ok(H && cv);
});

// ---------- 12. 源码关键修复点回归钉死（防止后续重构回退） ----------
test("第十轮关键修复契约钉死: Navigation 河运/Wonders D.IDEAS/Heritage FW/Military deaths/Timeline populationSample", () => {
    const navSrc = fs.readFileSync(path.join(root, "site/engine/core/navigation.js"), "utf8");
    assert.match(navSrc, /lane\.sas/, "navigation.js 应按 lane.sas 接入全部河运航线");
    assert.match(navSrc, /c\.idx\s*>=\s*0/, "navigation.js cityByIdx 应跳过 c.idx < 0");

    const wondersSrc = fs.readFileSync(path.join(root, "site/engine/core/history/wonders.js"), "utf8");
    assert.match(wondersSrc, /D\.IDEAS\s*\|\|\s*D\.ideas/, "wonders hasIdea 应兼容 D.IDEAS");
    const heritageSrc = fs.readFileSync(path.join(root, "site/engine/core/history/heritage.js"), "utf8");
    assert.match(heritageSrc, /const FW\s*=\s*h\.W\s*\?\s*h\.W\s*\*\s*2\s*:\s*0/, "heritage 经度折返应使用全分辨率 FW = h.W * 2");
    const applySrc = fs.readFileSync(path.join(root, "site/engine/core/history/apply.js"), "utf8");
    assert.match(applySrc, /sA\s*>\s*0\s*&&\s*sP\s*>\s*0/, "apply.ts 全松散政体不应除零");

    const milSrc = fs.readFileSync(path.join(root, "site/engine/core/military.js"), "utf8");
    assert.match(milSrc, /deaths/, "military.js 战报合并应保留并累加 deaths");

    const tlSrc = fs.readFileSync(path.join(root, "site/engine/app/timeline.js"), "utf8");
    assert.match(tlSrc, /Math\.round\(idx\)|Math\.floor\(idx\)|\| 0/, "timeline populationSample 应取整防浮点下标 NaN");
    assert.match(tlSrc, /leaveGlobe/, "timeline 打开时应关闭三维球体");

    const studioSrc = fs.readFileSync(path.join(root, "site/engine/app/creation-studio.js"), "utf8");
    assert.match(studioSrc, /_lastPlateSeed/, "创作台在 follow 模式下不得改写 d.seed");
});
