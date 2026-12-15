"use strict";
// 第十一轮主线全仓 Bug 修复集中回归测试：
// 覆盖 Config 人口区间/解码安全、WorldPackage deep:seabed:*、Inscribe NaN 清洗、RulerLife 建筑师对象格式化、
// WorldStore 并发与重连、TileStore 失败重试、WASM 边界/实例隔离/prepFailed 不误熔断、CreationCurrent.reconcile、
// Naturals 活火山汇聚带判定、Dawn 低终局年份与多端外壳/历史契约守门。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");

function makeCtx(extra = {}) {
    const sandbox = {
        console,
        crypto,
        Blob,
        DataView,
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
        queueMicrotask,
        setTimeout,
        clearTimeout,
        structuredClone,
        Map,
        Set,
        WeakMap,
        Math,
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

// ---------- 1. Config: 人口区间 encode/decode、u 段原型安全与 validateState (Bug #32 / #38) ----------
test("Config: popMode=range 不产出 pnull，decode 拦截畸形气候/人口与原型污染键，validateState 补全校验", () => {
    const ctx = makeCtx();
    loadScripts(ctx, ["site/engine/core/human-rules.js", "site/engine/core/military.js", "site/engine/app/config.js"]);

    const st = ctx.Config.defaults(2026);
    st.popMode = "range";
    st.popLo = null;
    st.popHi = undefined;
    const encoded = ctx.Config.encode(st);
    assert.ok(!encoded.includes("pnull"), `popMode=range 下不得产出 pnull: ${encoded}`);
    const decoded = ctx.Config.decode(encoded);
    assert.ok(decoded, "合法编码应可无损解码");
    assert.equal(decoded.popMode, "range");
    assert.ok(Number.isFinite(decoded.popLo) && Number.isFinite(decoded.popHi) && decoded.popLo <= decoded.popHi);

    // 畸形气候或人口区间编码返回 null
    const baseKey = ctx.Config.encode(ctx.Config.defaults(777));
    assert.equal(ctx.Config.decode(baseKey + "-cNaN,0"), null, "cNaN 必须解码返回 null");
    assert.equal(ctx.Config.decode(baseKey + "-c999,0"), null, "越界气候偏移必须解码返回 null");
    assert.equal(ctx.Config.decode(baseKey + "-pNaN-50"), null, "pNaN-50 必须解码返回 null");
    assert.equal(ctx.Config.decode(baseKey + "-p80-10"), null, "p80-10 倒置区间必须解码返回 null");

    // u 段原型键/非白名单键不可污染 Object.prototype 或写入非法自定义键
    const injectedU = encodeURIComponent(JSON.stringify({ __proto__: { polluted: 1 }, q1: { __proto__: { bad: 1 }, unknownKey: 99 } }));
    const decU = ctx.Config.decode(baseKey + "-u" + injectedU);
    assert.equal(({}).polluted, undefined, "不得污染 Object.prototype");
    if (decU && decU.custom) {
        assert.equal(Object.prototype.hasOwnProperty.call(decU.custom, "__proto__"), false);
        assert.equal(decU.custom.q1?.v?.unknownKey, undefined, "非白名单自定义字段应被过滤");
    }

    // validateState 拦截越界气候与非法人口区间
    const badClim = ctx.Config.defaults(101);
    badClim.climateCustom = true;
    badClim.tempBias = 999;
    badClim.moisture = 1;
    assert.throws(() => ctx.Config.validateState(badClim), /冷热|水汽/);

    const badPop = ctx.Config.defaults(102);
    badPop.popMode = "range";
    badPop.popLo = 10;
    badPop.popHi = 5;
    assert.throws(() => ctx.Config.validateState(badPop), /人口/);
});

// ---------- 2. WorldPackage: 放行 deep:seabed:* 改名键 (Bug #31) ----------
test("WorldPackage: 放行 deep:seabed:*、deep:cave:*、deep:sea:* 改名键往返", async () => {
    const ctx = makeCtx();
    loadScripts(ctx, ["site/engine/app/config.js", "site/engine/app/world-package.js"]);
    const record = {
        name: "十一轮深域改名测试",
        engineVersion: ctx.Config.VERSION,
        rulesVersion: "anchors-1.4.3-three-systems",
        state: { seed: 11001 },
        people: [],
        markers: [],
        names: {
            world: "十一轮深域改名测试",
            "deep:seabed:0": "潮渊城",
            "deep:cave:4": "幽岩城",
            "deep:sea:2": "碧穹城",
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
    assert.equal(decoded.names["deep:seabed:0"], "潮渊城");
    assert.equal(decoded.names["deep:cave:4"], "幽岩城");
    assert.equal(decoded.names["deep:sea:2"], "碧穹城");
});

// ---------- 3. Inscribe: normalizeList 拦截 NaN 防崩溃 (Bug #39) ----------
test("Inscribe.normalizeList: 畸形 NaN 的 minLv/maxLv/halo 安全回退为有限默认值", () => {
    const ctx = makeCtx();
    loadScripts(ctx, ["site/engine/app/inscribe.js"]);
    const out = ctx.Inscribe.normalizeList([
        {
            id: "bad-nan",
            text: "沧溟海",
            preset: "ocean",
            pts: [[10, 20]],
            minLv: NaN,
            maxLv: "not-a-num",
            halo: "NaN",
            ls: "Infinity",
        },
    ]);
    assert.equal(out.length, 1);
    assert.ok(Number.isFinite(out[0].minLv) && out[0].minLv >= 0 && out[0].minLv <= 3);
    assert.ok(Number.isFinite(out[0].maxLv) && out[0].maxLv >= out[0].minLv && out[0].maxLv <= 3);
    assert.ok(Number.isFinite(out[0].halo) && out[0].halo >= 0 && out[0].halo <= 8);
    assert.ok(Number.isFinite(out[0].ls) && out[0].ls >= 0 && out[0].ls <= 20);
});

// ---------- 4. RulerLife: 奇观营造师对象正确提取 .name 且不重复“大匠” (Bug #19) ----------
test("RulerLife: w.builder.architect 为对象时不渲染 [object Object] 且不重复头衔", () => {
    const ctx = makeCtx();
    loadScripts(ctx, ["site/engine/core/history/date.js", "site/engine/app/ruler-life.js"]);
    const H = {
        W: 100,
        H: 50,
        E: 200,
        polities: [
            {
                born: 0,
                died: null,
                parents: [],
                houses: [[0, "公输氏"]],
                rulers: [[100, "宣王", "王", 0, 0, 0, "found", 28, "reigning", 0]],
                gov: [[0, "王制", "monarchy", "bureaucratic"]],
                ideaAdopt: [],
            },
        ],
        ideas: {},
        events: [],
        wonders: [
            {
                id: "w-1",
                name: "天星高台",
                start: 110,
                done: 115,
                builder: { p: 0, architect: { name: "大匠鲁班", note: "名匠" } },
            },
        ],
        works: [],
    };
    const T = { nameWhen: () => "齐国", capAt: () => [0, 0], cityName: () => "临淄", unpre: (s) => s };
    const res = ctx.RulerLife.build(H, 0, 0, T);
    assert.ok(res);
    const ev = res.events.find((e) => e.text.includes("天星高台"));
    assert.ok(ev, "应生成奇观营造条目");
    assert.ok(!ev.text.includes("[object Object]"), `不得出现 [object Object]: ${ev.text}`);
    assert.ok(!ev.text.includes("大匠大匠"), `不得重复头衔: ${ev.text}`);
    assert.ok(ev.text.includes("大匠鲁班"), `应包含营造师姓名: ${ev.text}`);
});

// ---------- 5. WorldStore: init 迟到 onsuccess、双通道广播计数、3-way merge 与断线重连 (Bug #34) ----------
test("WorldStore: init 阻塞迟到关闭、广播独立计数、前序失败后 3-way merge 与断线自动重连", async () => {
    // 5a) init onblocked 后迟到 onsuccess 必须关闭旧连接，不覆写新连接
    const reqs = [];
    const data5a = new Map([["worlds", []], ["earth-seed", 7]]);
    const makeDb = (id) => ({
        id,
        closed: false,
        objectStoreNames: { contains: () => true },
        createObjectStore() {},
        close() { this.closed = true; },
        onversionchange: null,
        onclose: null,
        transaction() {
            const tx = { oncomplete: null, onerror: null, onabort: null, _ops: 0 };
            tx.objectStore = () => ({
                get(k) {
                    const r = { result: undefined, onsuccess: null, onerror: null };
                    tx._ops++;
                    queueMicrotask(() => {
                        r.result = data5a.has(k) ? structuredClone(data5a.get(k)) : undefined;
                        r.onsuccess && r.onsuccess();
                        tx._ops--;
                        if (tx._ops === 0) tx.oncomplete && tx.oncomplete();
                    });
                    return r;
                },
                put(v, k) { data5a.set(k, structuredClone(v)); return { result: k }; },
                add(v, k) { if (!data5a.has(k)) data5a.set(k, structuredClone(v)); return { result: k }; },
            });
            return tx;
        },
    });
    const idb5a = {
        open() {
            const db = makeDb(reqs.length + 1);
            const r = { result: db };
            reqs.push(r);
            return r;
        },
    };
    const ctx5a = makeCtx({
        indexedDB: idb5a,
        BuiltinEarth: { record: { key: "builtin-earth", name: "地球", builtin: true }, matches: (k) => k === "builtin-earth", newSeed: () => 1, state: (s) => ({ seed: s }) },
    });
    loadScripts(ctx5a, ["site/engine/app/world-store.js"]);
    const p1 = ctx5a.WorldStore.init();
    reqs[0].onblocked();
    await assert.rejects(p1, /占用/);
    const p2 = ctx5a.WorldStore.init();
    reqs[1].onsuccess();
    await p2;
    reqs[0].onsuccess(); // 迟到回调
    assert.equal(reqs[0].result.closed, true, "init onblocked 后迟到的连接必须立即关闭");
    assert.equal(reqs[1].result.closed, false, "新健康连接不得受迟到回调影响");

    // 5b) 3-way merge（前序修改失败 + 后续新增成功）、双通道广播独立计数、onversionchange 后自动重连
    const sharedData = new Map([
        ["worlds", [{ key: "A", engineVersion: "1.7.0.5", rulesVersion: "1.4.7", name: "旧A" }]],
        ["earth-seed", 9],
    ]);
    let failNextPut = false;
    let openCount = 0;
    const openedDbs = [];
    const channels = [];
    class FakeBroadcastChannel {
        constructor(name) { this.name = name; this.onmessage = null; channels.push(this); }
        postMessage(data) {
            for (const ch of channels) {
                if (ch !== this && ch.name === this.name && ch.onmessage) {
                    ch.onmessage({ data: structuredClone(data) });
                }
            }
        }
    }
    const idb5b = {
        open() {
            openCount++;
            const db = {
                closed: false,
                objectStoreNames: { contains: () => true },
                createObjectStore() {},
                close() { this.closed = true; },
                onversionchange: null,
                onclose: null,
                transaction() {
                    const tx = { oncomplete: null, onerror: null, onabort: null, error: null, _ops: 0 };
                    tx.objectStore = () => ({
                        get(k) {
                            const r = { result: undefined, onsuccess: null, onerror: null };
                            tx._ops++;
                            queueMicrotask(() => {
                                r.result = sharedData.has(k) ? structuredClone(sharedData.get(k)) : undefined;
                                r.onsuccess && r.onsuccess();
                                tx._ops--;
                                if (tx._ops === 0 && !tx.error) tx.oncomplete && tx.oncomplete();
                            });
                            return r;
                        },
                        put(v, k) {
                            const r = { result: k, onerror: null, error: null };
                            if (failNextPut && k === "worlds") {
                                failNextPut = false;
                                tx.error = new Error("模拟瞬时写入失败");
                                r.error = tx.error;
                                queueMicrotask(() => { r.onerror && r.onerror(); tx.onerror && tx.onerror(); });
                                return r;
                            }
                            sharedData.set(k, structuredClone(v));
                            queueMicrotask(() => { if (tx._ops === 0 && !tx.error) tx.oncomplete && tx.oncomplete(); });
                            return r;
                        },
                        add(v, k) { if (!sharedData.has(k)) sharedData.set(k, structuredClone(v)); return { result: k }; },
                    });
                    return tx;
                },
            };
            openedDbs.push(db);
            const req = { result: db };
            queueMicrotask(() => req.onsuccess && req.onsuccess());
            return req;
        },
    };
    const makeWin = () => {
        const c = makeCtx({
            indexedDB: idb5b,
            BroadcastChannel: FakeBroadcastChannel,
            BuiltinEarth: { record: { key: "builtin-earth", name: "地球", builtin: true }, matches: (k) => k === "builtin-earth", newSeed: () => 9, state: (s) => ({ seed: s }) },
        });
        loadScripts(c, ["site/engine/app/world-store.js"]);
        return c.WorldStore;
    };
    const w1 = makeWin();
    const w2 = makeWin();
    await Promise.all([w1.init(), w2.init()]);

    // 前序改名失败 + 紧接着新增 B 成功 -> 3-way merge 必须保留 A 的改名不丢
    failNextPut = true;
    const pEditA = w1.save([{ key: "A", engineVersion: "1.7.0.5", rulesVersion: "1.4.7", name: "新A" }]);
    const pAddB = w1.save([
        { key: "B", engineVersion: "1.7.0.5", rulesVersion: "1.4.7", name: "世界B" },
        { key: "A", engineVersion: "1.7.0.5", rulesVersion: "1.4.7", name: "新A" },
    ]);
    await assert.rejects(pEditA, /模拟瞬时写入失败/);
    await pAddB;
    const afterMerge = sharedData.get("worlds");
    assert.equal(afterMerge.find((x) => x.key === "A")?.name, "新A", "前序修改失败后的后续新增应通过 3-way merge 保住前序改名");
    assert.ok(afterMerge.some((x) => x.key === "B"), "后续新增 B 必须落盘");

    // 触发 onversionchange 断开连接后，再次 save 应自动重连成功
    const prevOpen = openCount;
    openedDbs[0].onversionchange();
    assert.equal(openedDbs[0].closed, true);
    await w1.save([
        { key: "C", engineVersion: "1.7.0.5", rulesVersion: "1.4.7", name: "世界C" },
        ...w1.list(),
    ]);
    assert.ok(openCount > prevOpen, "onversionchange 关闭连接后 save() 应自动重连打开新连接");
    assert.ok(sharedData.get("worlds").some((x) => x.key === "C"));

    // w2 广播 earth 更新，确认 w1 的 earth 被更新（独立通道）
    await w2.saveEarth({ name: "新地球", updated: 12345 });
    assert.equal(w1.list()[0].name, "新地球", "earth 广播应同步到另一窗口");
});

// ---------- 6. TileStore: 打开失败后清零缓存允许重试 (Bug #37) ----------
test("TileStore: 首次打开 IndexedDB 失败后不永久锁定，后续请求自动重试恢复", async () => {
    let attempt = 0;
    const storeMap = new Map();
    const fakeIDB = {
        open() {
            attempt++;
            const req = {};
            if (attempt === 1) {
                queueMicrotask(() => { req.error = new Error("transient-open-fail"); req.onerror && req.onerror(); });
                return req;
            }
            const db = {
                objectStoreNames: { contains: () => true },
                createObjectStore() {},
                close() {},
                onversionchange: null,
                onclose: null,
                transaction() {
                    const tx = { oncomplete: null, onerror: null, onabort: null };
                    tx.objectStore = () => ({
                        getAllKeys() {
                            const r = { result: [...storeMap.keys()], onsuccess: null, onerror: null };
                            queueMicrotask(() => { r.onsuccess && r.onsuccess(); });
                            return r;
                        },
                        put(v, k) {
                            storeMap.set(k, v);
                            return {};
                        },
                        count() {
                            const r = { result: storeMap.size, onsuccess: null, onerror: null };
                            queueMicrotask(() => { r.onsuccess && r.onsuccess(); tx.oncomplete && tx.oncomplete(); });
                            return r;
                        },
                        get(k) {
                            const r = { result: storeMap.get(k), onsuccess: null, onerror: null };
                            queueMicrotask(() => { r.onsuccess && r.onsuccess(); tx.oncomplete && tx.oncomplete(); });
                            return r;
                        },
                    });
                    return tx;
                },
            };
            req.result = db;
            queueMicrotask(() => req.onsuccess && req.onsuccess());
            return req;
        },
    };
    const ctx = makeCtx({ indexedDB: fakeIDB, AtlasViewport: { android: false } });
    loadScripts(ctx, ["site/engine/app/tile-store.js"]);
    assert.equal(await ctx.TileStore.forWorld("w1", 360, 180), null, "首次失败静默降级返回 null");
    const store = await ctx.TileStore.forWorld("w1", 360, 180);
    assert.equal(attempt, 2, "失败后第二次访问应重试 indexedDB.open");
    assert.ok(store, "重试成功后应返回有效 TileStore 句柄");
    const px = new Uint8ClampedArray(256 * 256 * 4);
    px[0] = 42;
    store.write("k1", px);
    await new Promise((r) => setTimeout(r, 10));
    const got = await store.read("k1");
    assert.ok(got && got[0] === 42);
});

// ---------- 7. WASM 边界校验、实例隔离与 prepFailed 不误熔断 (Bug #5 - #10) ----------
test("WASM 边界与实例隔离: prepFailed 不误熔断、旧实例 trap 不影响新实例、Hydro/Town/Planet/Climate 非法参数前置拦截", () => {
    const ctx = makeCtx();
    loadScripts(ctx, [
        "site/engine/core/noise-core.js",
        "site/engine/core/noise.js",
        "site/engine/core/coast-field.js",
        "site/engine/core/hydro.js",
        "site/engine/core/planet.js",
        "site/engine/core/climate.js",
    ]);

    // 7a) AtlasCoastField prepare 返回 0 不熔断同实例内核
    let blurCalls = 0;
    const sharedExports = {
        memory: { buffer: new ArrayBuffer(1 << 20) },
        coast_prepare: () => 0,
        coast_buffer: (s) => s * 4096,
        coast_run: () => {},
        blur_prepare: () => 1,
        blur_buffer: (s) => s * 4096,
        blur_run: () => { blurCalls++; },
    };
    const sharedInst = { exports: sharedExports };
    ctx.AtlasCoastField.bind(sharedInst);
    ctx.Climate.bindBlur(sharedInst);
    assert.throws(() => {
        ctx.AtlasCoastField.compute({ W: 4, H: 4, terrain: new Float32Array(16) });
    }, /海岸计算网格尺寸返回无效/);
    ctx.Climate.blur(new Float32Array(16).fill(1), 4, 4, 1);
    assert.equal(blurCalls, 1, "coast_prepare 返回 0 不应熔断同实例的 blur 内核");

    // 7b) 重绑新实例后，旧实例 trap 不得卸载健康新实例
    let newBlurCalls = 0;
    const oldInst = {
        exports: {
            memory: { buffer: new ArrayBuffer(1 << 20) },
            accum_prepare: () => 1,
            accum_buffer: (s) => s * 4096,
            accum_run: () => { throw new WebAssembly.RuntimeError("old-trap"); },
            blur_prepare: () => 1,
            blur_buffer: (s) => s * 4096,
            blur_run: () => {},
        },
    };
    const newInst = {
        exports: {
            memory: { buffer: new ArrayBuffer(1 << 20) },
            blur_prepare: () => 1,
            blur_buffer: (s) => s * 4096,
            blur_run: () => { newBlurCalls++; },
        },
    };
    ctx.Hydro.bindRunoff(oldInst);
    ctx.Climate.bindBlur(oldInst);
    ctx.Climate.bindBlur(newInst); // blur 重绑到新实例
    // 触发 oldInst 上的 accum_run trap
    ctx.Hydro.accumulateRunoff(new Int32Array([-1, 0, 1, 2]), new Uint8Array(4), new Uint8Array(4), new Float32Array([1, 1, 1, 1]), []);
    // 新实例上的 blur 必须依然可用
    ctx.Climate.blur(new Float32Array(16).fill(1), 4, 4, 1);
    assert.equal(newBlurCalls, 1, "旧实例 trap 不得卸载已重绑到新实例的 blur 内核");

    // 7c) Hydro.accumulateRunoffJs 越界 down[i] >= N 必须回退到自身而非写入越界 basin
    ctx.Hydro.bindRunoffFallback();
    const badDown = new Int32Array([999, 0, -5, 100]);
    const resHydro = ctx.Hydro.accumulateRunoff(badDown, new Uint8Array(4), new Uint8Array(4), new Float32Array([1, 1, 1, 1]), []);
    assert.equal(resHydro.basin[0], 0, "越界 down[0]=999 时 basin[0] 应落回自身 0");
    assert.equal(resHydro.basin[3], 3, "越界 down[3]=100 时 basin[3] 应落回自身 3");

    // 7d) Planet.downsample 遇到非整数或非等比缩放维度时不进入 WASM 内核
    let dsWasmCalls = 0;
    ctx.Planet.bindResample({
        exports: {
            memory: { buffer: new ArrayBuffer(1 << 20) },
            upsample_prepare: () => 1,
            upsample_buffer: (s) => s * 4096,
            upsample_run: () => {},
            downsample_prepare: () => 1,
            downsample_buffer: (s) => s * 4096,
            downsample_run: () => { dsWasmCalls++; },
        },
    });
    ctx.Planet.downsample(new Float32Array(16), 4.5, 4, 2, 2);
    assert.equal(dsWasmCalls, 0, "非整数维度不得调用 WASM downsample_run");

    // 7e) Town.astar maxExpand=0 且 start===goal 在不可通行格返回 null；dijkstra 过滤越界源点不崩溃
    const selfObj = {
        location: { href: "http://127.0.0.1/engine/town/town-worker.js" },
        postMessage() {},
    };
    const townDir = path.join(root, "site/engine/town");
    const townCtx = makeCtx({
        performance: { now: () => 0 },
        self: selfObj,
        importScripts: (...urls) => {
            for (const u of urls) {
                const file = path.join(townDir, u.split("?")[0]);
                vm.runInContext(fs.readFileSync(file, "utf8"), townCtx, { filename: u });
            }
        },
    });
    townCtx.self = selfObj;
    selfObj.importScripts = townCtx.importScripts;
    vm.runInContext(fs.readFileSync(path.join(townDir, "town-worker.js"), "utf8"), townCtx);
    selfObj.TownPathKernel.bindTownPathsFallback();
    const blockedCost = new Float32Array(16).fill(1);
    blockedCost[0] = Infinity;
    assert.equal(selfObj.TownPathKernel.astar(4, blockedCost, 0, 0, 1, 0), null, "不可通行格上 start===goal 且 maxExpand=0 必须返回 null");
    const dOut = selfObj.TownPathKernel.dijkstra(4, new Float32Array(16).fill(1), [-1, 999, 1.5, 2]);
    assert.equal(dOut[2], 0, "合法源点 2 距离为 0，非法源点已被安全忽略");
});

// ---------- 8. CreationCurrent.reconcile 保留已重映射的 cv.works 引用 (Bug #13) ----------
test("CreationCurrent.reconcile: 地理变动标记 siteLost 时基于已重映射的 cv.works 而非 base.works 覆盖", () => {
    const ctx = makeCtx();
    loadScripts(ctx, ["site/engine/core/creation-current.js"]);
    ctx.HistoryWorksSim = {
        shapeLand: (terrain) => ({ agriculture: Float32Array.from(terrain.pot) }),
    };
    const W = 4, H = 2, N = W * H;
    const base = {
        W: 2,
        H: 1,
        countries: [{ pop: 100, area: 10 }],
        countryF: new Int16Array(N).fill(0),
        popDensity: new Float32Array(2).fill(10),
        cities: [{ country: 0, pop: 50 }],
        stats: { population: 100 },
        hist: { R: 6371, oasisSites: [] },
        works: [{ id: "wk-1", segs: [{ sourceId: "s-1", cityIdx: 0 }, { sourceId: "s-2", cityIdx: 0 }] }],
    };
    // cv.works 已在上游被重映射到新城市索引 cityIdx: 2
    const cv = {
        W: 2,
        H: 1,
        countries: [{ baseIndex: 0, pop: 100, area: 10 }],
        countryF: new Int16Array(N).fill(0),
        cities: [{ country: 0, pop: 50 }],
        works: [{ id: "wk-1", segs: [{ sourceId: "s-1", cityIdx: 2 }, { sourceId: "s-2", cityIdx: 2 }] }],
    };
    const world = {
        P: { W, H },
        historyCv: base,
        Cv: cv,
        Hc: {
            R: 6371,
            Pol: {
                worksRaw: [{ id: "wk-1", segs: [{ sourceId: "s-1", siteCell: 0 }, { sourceId: "s-2", siteCell: 1 }] }],
            },
        },
    };
    const geography = {
        domain: new Uint8Array([0, 1]), // 格 0 被淹导致 s-1 失效，s-2 保留
        ice: new Uint8Array([0, 0]),
        agri: new Float32Array([0.5, 0.5]),
    };
    ctx.CreationCurrent.reconcile(world, base, geography, false);
    assert.equal(cv.works[0].segs[0].cityIdx, 2, "必须保留已重映射的新城市索引 2，不得被 base.works 覆写回 0");
    assert.equal(cv.works[0].segs[0].siteLost, true, "被淹工址的 s-1 应标为 siteLost");
    assert.equal(cv.works[0].segs[1].siteLost, undefined, "未淹没工址的 s-2 不应标为 siteLost");
});

// ---------- 9. 第十一轮跨模块关键修复契约守门 ----------
test("第十一轮关键修复契约守门: 火山/黎明/军政/人物/前端生命周期/多端外壳", () => {
    // 火山汇聚带判定 (Bug #18)
    const natSrc = fs.readFileSync(path.join(root, "site/engine/core/naturals.js"), "utf8");
    assert.match(natSrc, /tp\s*!==\s*0/, "naturals.js 活火山汇聚带判定必须跳过 tp !== 0");

    // Dawn 低终局年份 clamp 防倒置 (Bug #23)
    const dawnSrc = fs.readFileSync(path.join(root, "site/engine/core/history/dawn.js"), "utf8");
    assert.match(dawnSrc, /const fallHi = Math\.max\(200,\s*E - 600\)/, "dawn.js fall 上下界应受 E 钳制防倒置");
    assert.match(dawnSrc, /const relHi = Math\.max\(200,\s*E - 1100\)/, "dawn.js relFounded 上下界应受 E 钳制防倒置");

    // Polity 工程周期对齐与四处夺地迁都/灭国兜底 (Bug #21 / #22)
    const polSrc = fs.readFileSync(path.join(root, "site/engine/core/history/polity.js"), "utf8");
    assert.match(polSrc, /y\s*%\s*20\s*===\s*0/, "polity.js worksSim.step 必须按 y % 20 === 0 与 TICK=20 对齐");
    assert.match(polSrc, /owner\[q\.cap\]\s*!==\s*p/, "polity.js reviewCapitals 必须兜底检查首都是否已失守");

    // Life 叛乱过滤未来与入仕前守卫 (Bug #25 / #26 / #27)
    const lifeSrc = fs.readFileSync(path.join(root, "site/engine/core/life.js"), "utf8");
    assert.match(lifeSrc, /e\.time\s*<=\s*clock/, "life.js rebel 过滤必须检查 e.time <= clock");
    assert.match(lifeSrc, /if\s*\(service\)\s*continue;/, "life.js 主循环在 court(year) 前必须跳过已在任人物");

    // Military put 合并同区域同兵种 (Bug #28)
    const milSrc = fs.readFileSync(path.join(root, "site/engine/core/military.js"), "utf8");
    assert.match(milSrc, /unit\.stations\.find\(\(s\)\s*=>\s*s\.r\s*===\s*r\)/, "military.js put 应合并同区域同兵种驻军");

    // Evidence pagehide 落盘 + TownView 零长与 failedIds + Planet isConnected + GlobeMagic file:// origin
    const evSrc = fs.readFileSync(path.join(root, "site/engine/evidence/evidence.js"), "utf8");
    assert.match(evSrc, /pagehide/, "evidence.js 应监听 pagehide 立即落盘");
    const tvSrc = fs.readFileSync(path.join(root, "site/engine/town/town-view.js"), "utf8");
    assert.match(tvSrc, /failedIds/, "town-view.js 应清理 failedIds 避免永久卡死");
    assert.match(tvSrc, /lostpointercapture/, "town-view.js 应监听 lostpointercapture 清理拖拽状态");
    const planetSrc = fs.readFileSync(path.join(root, "site/app/planet.js"), "utf8");
    assert.match(planetSrc, /canvas\.isConnected/, "planet.js spin 应检查 canvas.isConnected 防离屏空转");
    const gmSrc = fs.readFileSync(path.join(root, "site/engine/globe/globe-magic.js"), "utf8");
    assert.match(gmSrc, /location\.origin\s*!==\s*'null'/, "globe-magic.js 应兼容 file:// 的 'null' origin");

    // 多端外壳 (Bug #46 / #47 / #48.3 / #48.4)
    const pySrc = fs.readFileSync(path.join(root, "windows/server.py"), "utf8");
    assert.match(pySrc, /import\s+http\.client/, "server.py 必须导入 http.client");
    assert.match(pySrc, /http\.client\.HTTPException/, "server.py 探测须捕获 HTTPException");
    assert.match(pySrc, /status_code\s+in\s+\(200,\s*304\)/, "server.py 304 应保留 immutable 缓存头");

    const goSelfSrc = fs.readFileSync(path.join(root, "server-go/selfextract.go"), "utf8");
    assert.match(goSelfSrc, /resp\.StatusCode\s*!=\s*http\.StatusOK/, "selfextract.go probeInstance 必须校验 HTTP 200");
    const goMainSrc = fs.readFileSync(path.join(root, "server-go/main.go"), "utf8");
    assert.match(goMainSrc, /http\.StatusNotModified/, "server-go/main.go 应允许 304 保留 immutable 缓存头");
    assert.match(goMainSrc, /multipart\//, "server-go/main.go 不应覆写 multipart 206 Content-Type");

    const androidSrc = fs.readFileSync(path.join(root, "android/src/cn/planet/world/MainActivity.java"), "utf8");
    assert.match(androidSrc, /normalizeMimeType/, "MainActivity.java 应规范化 MIME 类型");
    const winDesktopSrc = fs.readFileSync(path.join(root, "windows/desktop/MainWindow.xaml.cs"), "utf8");
    assert.match(winDesktopSrc, /initialLoaded/, "MainWindow.xaml.cs 应区分首屏加载与后续导航失败");
});
