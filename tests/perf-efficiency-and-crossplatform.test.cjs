'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function evalViewport({ ua = '', platform = 'Win32', maxTouchPoints = 0, deviceMemory, hardwareConcurrency = 8, android = false, coarse = false, dpr = 2, w = 1280, h = 800 } = {}) {
    const classes = new Set();
    const win = {
        AndroidDownload: android ? {} : undefined,
        devicePixelRatio: dpr,
        innerWidth: w,
        innerHeight: h,
        matchMedia: (q) => ({ matches: coarse && q.includes('pointer: coarse') }),
        document: { documentElement: { classList: { add: (c) => classes.add(c) } } },
        navigator: {
            userAgent: ua,
            platform,
            maxTouchPoints,
            hardwareConcurrency,
            ...(deviceMemory !== undefined ? { deviceMemory } : {})
        },
        requestAnimationFrame: (fn) => setTimeout(fn, 0)
    };
    win.window = win;
    const ctx = vm.createContext(win);
    vm.runInContext(read('site/app/viewport.js'), ctx, { filename: 'viewport.js' });
    return { vp: win.AtlasViewport, classes };
}

test('跨平台能力画像：桌面 PC / Mac Safari 满血不降格，iPhone / iPad / Android / 低内存机自动进入受限档', () => {
    // 1. Windows 高配桌面
    const winPc = evalViewport({ ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130', deviceMemory: 16, hardwareConcurrency: 16, dpr: 2 });
    assert.equal(winPc.vp.mobile, false);
    assert.equal(winPc.vp.lowMemory, false);
    assert.equal(winPc.vp.constrained, false);
    assert.equal(winPc.vp.pixelRatio(2), 2);

    // 2. macOS Safari（无 deviceMemory 字段，不得误判为低内存桌面！）
    const macSafari = evalViewport({ ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Safari/605.1.15', platform: 'MacIntel', maxTouchPoints: 0, deviceMemory: undefined, hardwareConcurrency: 10, dpr: 2 });
    assert.equal(macSafari.vp.mobile, false);
    assert.equal(macSafari.vp.lowMemory, false);
    assert.equal(macSafari.vp.constrained, false);
    assert.equal(macSafari.vp.pixelRatio(2), 2);

    // 3. iPadOS（MacIntel + maxTouchPoints > 1）
    const ipad = evalViewport({ ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', platform: 'MacIntel', maxTouchPoints: 5, dpr: 2, w: 1024, h: 768 });
    assert.equal(ipad.vp.mobile, true);
    assert.equal(ipad.vp.constrained, true);
    assert.ok(ipad.vp.pixelRatio(2) <= 1.5);

    // 4. iPhone Safari（3x Retina 屏幕需受控在 <= 1.5x 防爆显存/发烫）
    const iphone = evalViewport({ ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 Safari/604.1', platform: 'iPhone', maxTouchPoints: 5, dpr: 3, w: 390, h: 844 });
    assert.equal(iphone.vp.mobile, true);
    assert.equal(iphone.vp.constrained, true);
    assert.ok(iphone.vp.pixelRatio(2) <= 1.5);

    // 5. Android Chrome 网页版（非 APK，无 AndroidDownload 桥）
    const androidWeb = evalViewport({ ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile Chrome/130', platform: 'Linux armv8l', maxTouchPoints: 5, deviceMemory: 8, dpr: 2.6, w: 412, h: 915 });
    assert.equal(androidWeb.vp.android, false);
    assert.equal(androidWeb.vp.mobile, true);
    assert.equal(androidWeb.vp.constrained, true);
    assert.ok(androidWeb.vp.pixelRatio(2) <= 1.5);

    // 6. 4GB 低内存旧电脑（即使桌面端也标记 lowMemory/constrained 控内存峰值）
    const lowPc = evalViewport({ ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130', deviceMemory: 4, hardwareConcurrency: 4, dpr: 1 });
    assert.equal(lowPc.vp.mobile, false);
    assert.equal(lowPc.vp.lowMemory, true);
    assert.equal(lowPc.vp.constrained, true);
});

test('MarketWorkers 跨平台线程数矩阵与无队头阻塞乱序完成确定性', async () => {
    const src = read('site/engine/core/market-workers.js');
    function makeEnv(opts) {
        const ctx = {
            crossOriginIsolated: opts.isolated ?? true,
            Worker: opts.hasWorker === false ? undefined : function MockW() {},
            SharedArrayBuffer: opts.hasSAB === false ? undefined : SharedArrayBuffer,
            Atomics: opts.hasAtomics === false ? undefined : Atomics,
            navigator: {
                hardwareConcurrency: opts.cores ?? 8,
                userAgent: opts.ua ?? 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130',
                ...(opts.mem !== undefined ? { deviceMemory: opts.mem } : {})
            },
            Int32Array, Float64Array, Map, Set, Array, Number, Math, Date, Error, Promise,
            setTimeout, clearTimeout, console
        };
        ctx.globalThis = ctx;
        vm.createContext(ctx);
        vm.runInContext(src, ctx, { filename: 'market-workers.js' });
        return ctx.MarketWorkers;
    }

    // 非隔离 / 缺 SAB / 低核 / 低内存全部优雅退回 0（单线程）
    assert.equal(makeEnv({ isolated: false, cores: 16 }).workerCount(2720), 0);
    assert.equal(makeEnv({ hasSAB: false, cores: 16 }).workerCount(2720), 0);
    for (const cores of [0, 1, 2, 3, NaN, Infinity]) {
        const low = makeEnv({ cores });
        assert.equal(low.workerCount(2720), 0);
        let runs = 0;
        const result = low.withPool('test', 2720, () => {
            runs++;
            assert.equal(low.available(5000), false);
        });
        assert.equal(result, undefined);
        assert.equal(runs, 1);
    }
    assert.equal(makeEnv({ cores: 8, mem: 4 }).workerCount(2720), 0);

    assert.equal(makeEnv({ cores: 24, mem: 4 }).workerCount(1088), 0);
    // 低核最多占半数，给主推演和界面至少留两个逻辑处理器。
    for (const [cores, expected] of [[4, 2], [5, 2], [6, 3], [7, 3], [8, 4], [10, 5], [24, 5]]) {
        const desktop = makeEnv({ cores, mem: 8 });
        assert.equal(desktop.workerCount(2720), expected);
        assert.equal(desktop.workerCount(512), 2);
        assert.equal(desktop.workerCount(1088), Math.min(4, expected));
    }
    assert.equal(makeEnv({ cores: 4, mem: 4 }).workerCount(2176), 0);
    assert.equal(makeEnv({ cores: 4, hasWorker: false }).workerCount(2176), 0);
    assert.equal(makeEnv({ hasAtomics: false }).workerCount(1088), 0);

    // 桌面端按图宽扩展，至少为推演和界面预留两个逻辑核。
    const mac12 = makeEnv({ cores: 12, ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15' });
    assert.equal(mac12.workerCount(511), 0);
    assert.equal(mac12.workerCount(512), 2);
    assert.equal(mac12.workerCount(768), 3);
    assert.equal(mac12.workerCount(1088), 4);
    assert.equal(mac12.workerCount(1632), 5);
    assert.equal(mac12.workerCount(2176), 5);
    assert.equal(mac12.workerCount(2720), 5);

    // 8 核大内存手机上限克制在 2 线程
    const phone = makeEnv({ cores: 8, mem: 8, ua: 'Mozilla/5.0 (Linux; Android 14) Mobile Chrome/130' });
    assert.equal(phone.workerCount(512), 1);
    assert.equal(phone.workerCount(1088), 2);
    assert.equal(phone.workerCount(2720), 2);

    // 真实多线程（worker_threads）在 5 通道 2176 大图上验证动态完成收割与跨批次零串账确定性
    const LocalWorker = require('./helpers/core-worker.cjs');
    const ctx = {
        crossOriginIsolated: true,
        SharedArrayBuffer,
        Atomics,
        navigator: { hardwareConcurrency: 12, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' },
        Int32Array, Float64Array, Map, Set, Array, Number, Math, Date, Error, Promise,
        setTimeout, clearTimeout, console,
        Worker: LocalWorker
    };
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    vm.runInContext(read('site/engine/core/human-rules.js'), ctx);
    vm.runInContext(read('site/engine/core/geology.js'), ctx);
    vm.runInContext(read('site/engine/core/resource-rules.js'), ctx);
    vm.runInContext(read('site/engine/core/resource-balance.js'), ctx);
    vm.runInContext(src, ctx);

    const plan = {
        localUses: [],
        versatile: [],
        substitutes: [[], []],
        goods: [{ uses: [] }, { uses: [] }],
        useCount: 0
    };
    const pop = new Float64Array(1200);
    for (let i = 1; i < pop.length; i++) pop[i] = i % 3 ? 500 + i : 0;
    const consumed = new Map();
    await ctx.MarketWorkers.withPool('test', 2176, () => {
        const ok = ctx.MarketWorkers.run(
            [],
            plan,
            pop,
            (region, row) => {
                row.free[0] = region * 2;
                row.missing[0] = region;
                return { region, free: row.free, missing: row.missing };
            },
            (region, stock) => {
                consumed.set(region, [stock.free[0], stock.missing[0]]);
            }
        );
        assert.equal(ok, true);
    });
    let expectedCount = 0;
    for (let i = 1; i < pop.length; i++) {
        if (pop[i] > 0) {
            expectedCount++;
            assert.deepEqual(consumed.get(i), [i * 2, i]);
        }
    }
    assert.equal(consumed.size, expectedCount);
});

test('WorldSnapshot V2 合并 Range 单次拉取全部 body+packed，失败时无缝回退逐块读取', async () => {
    const src = read('site/engine/core/world-snapshot.js');
    const store = { pack: null, manifest: null };
    let rangeCalls = 0;
    let rejectCoalesced = false;

    const mockFetch = async (url, init = {}) => {
        const method = (init.method || 'GET').toUpperCase();
        if (url === '/__planet_data__/ping') {
            return new Response('ok', { status: 200, headers: { 'X-Planet-Storage-Layout': 'v2' } });
        }
        if (url === '/__planet_data__/location') {
            return new Response(JSON.stringify({ currentDir: 'C:\\mock' }), { status: 200 });
        }
        if (url.endsWith('/snapshot/pack')) {
            if (method === 'PUT') {
                const buf = Buffer.from(await init.body.arrayBuffer());
                store.pack = buf;
                const digest = await globalThis.crypto.subtle.digest('SHA-256', buf);
                const sha256 = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
                return new Response(JSON.stringify({ size: buf.byteLength, sha256 }), { status: 201 });
            }
            if (method === 'GET') {
                rangeCalls++;
                const range = init.headers?.Range || '';
                const m = /^bytes=(\d+)-(\d+)$/.exec(range);
                assert.ok(m, '期望带 Range 头');
                const start = Number(m[1]), end = Number(m[2]);
                if (rejectCoalesced && start === 0 && end >= store.pack.byteLength - 1) {
                    return new Response(null, { status: 416 });
                }
                return new Response(store.pack.subarray(start, end + 1), { status: 206 });
            }
        }
        if (url.endsWith('/snapshot/manifest')) {
            if (method === 'PUT') {
                store.manifest = String(init.body);
                return new Response(null, { status: 201 });
            }
            if (method === 'GET') {
                return store.manifest ? new Response(store.manifest, { status: 200 }) : new Response(null, { status: 404 });
            }
        }
        return new Response(null, { status: 404 });
    };

    const makeSnap = (nav) => {
        const sandbox = {
            fetch: mockFetch,
            CompressionStream: globalThis.CompressionStream,
            DecompressionStream: globalThis.DecompressionStream,
            Response: globalThis.Response,
            Blob: globalThis.Blob,
            AbortController: globalThis.AbortController,
            crypto: globalThis.crypto,
            navigator: nav,
            btoa: globalThis.btoa,
            atob: globalThis.atob,
            Float32Array, Uint8Array, Uint32Array, console, setTimeout, clearTimeout, queueMicrotask,
            WeakMap, WeakSet, Map, Set, ArrayBuffer, Object, JSON, Promise, Error
        };
        sandbox.self = sandbox;
        sandbox.window = sandbox;
        vm.createContext(sandbox);
        vm.runInContext(src, sandbox, { filename: 'world-snapshot.js' });
        return sandbox.WorldSnapshot;
    };

    const sig = 'w=1088&s=1\x001.7.4.0\x001|t';
    const world = {
        K: { arrs: Array.from({ length: 10 }, (_, i) => new Float32Array(12000).fill(i + 0.5)) },
        generationMs: 7
    };
    const desktopSnap = makeSnap({ hardwareConcurrency: 12, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' });
    await desktopSnap.save(sig, world);
    assert.ok(store.pack && store.manifest);

    // 1) 正常 V2 读取：10 个大数组 + 1 个正文只发 1 次合并 Range！
    rangeCalls = 0;
    const loaded1 = await desktopSnap.read(sig);
    assert.equal(rangeCalls, 1, '应合并为 1 次 HTTP Range 请求读取全部 body+packed');
    assert.equal(loaded1.K.arrs.length, 10);
    assert.equal(loaded1.K.arrs[7][100], 7.5);

    // 2) 若合并 Range 被服务端拒绝（416），自动无缝回退逐块 Range 且数据 100% 完整
    rejectCoalesced = true;
    rangeCalls = 0;
    const loaded2 = await desktopSnap.read(sig);
    assert.equal(rangeCalls, 12, '1 次失败的合并尝试 + 11 次逐块 Range 回退');
    assert.equal(loaded2.K.arrs[9][999], 9.5);
});

test('MapDetail town-worker 热池复用、jobId 防串城隔离与移动端省内存退出', async () => {
    const mdSrc = read('site/engine/app/map-detail.js');
    function makeDetail(constrained) {
        const created = [];
        const dom = new Map();
        const mkEl = (id) => ({
            id, hidden: true, disabled: false, textContent: '', innerHTML: '',
            firstChild: { textContent: '' }, lastChild: { textContent: '' },
            setAttribute() {}, querySelector: () => ({ textContent: '' }),
            replaceChildren() {}, append() {}, contains: () => false
        });
        const G = {
            AtlasViewport: { android: constrained, constrained },
            DetailInspector: class {
                panel = { hidden: true };
                set() {}
                show() {}
                bounds() { return null; }
            },
            TownView: {
                createWorker() {
                    const w = {
                        id: created.length + 1,
                        terminated: false,
                        posted: [],
                        onmessage: null,
                        onerror: null,
                        onmessageerror: null,
                        postMessage(msg) { this.posted.push(msg); },
                        terminate() { this.terminated = true; }
                    };
                    created.push(w);
                    return w;
                }
            },
            MapIcons: { drawCity() {} },
            DataNaturals: { BY_ID: {} },
            ZoomSites: { list: () => [] },
            document: {
                hidden: false,
                getElementById: (id) => (dom.has(id) ? dom.get(id) : (dom.set(id, mkEl(id)), dom.get(id))),
                addEventListener() {}
            },
            setTimeout, clearTimeout, console, performance, Promise, Set, Map, Array, Math, Object, Number, Error, DOMException
        };
        G.window = G;
        G.self = G;
        vm.createContext(G);
        vm.runInContext(mdSrc, G, { filename: 'map-detail.js' });
        const map = {
            W: 1088, H: 544, vw: 1280, vh: 800, dpr: 1, kmPerGrid: 10,
            view: { x: 0, y: 0, s: 1 },
            d: {},
            app: { onHover() {}, toast() {}, names: {}, worldKey: () => 'w1' },
            cv: { focus() {} },
            terrain3d: { active: false, leaveCity() {} },
            stopMotion() {}, maxScale: () => 10, setScaleAt() {}, toGrid: () => [10, 10], draw() {}, drawDynamic() {}
        };
        return { detail: new G.MapDetail(map), created };
    }

    // 1. 桌面端：空闲退出后发送 cancel 并复用到下一次，不新建第二个 Worker
    const desk = makeDetail(false);
    const w1 = desk.detail.acquireWorker();
    assert.equal(desk.created.length, 1);
    desk.detail.worker = w1;
    desk.detail.region = { pending: false };
    desk.detail.waiting = false;
    desk.detail.release(false);
    assert.equal(w1.terminated, false, '桌面端正常空闲退出应保活热 Worker');
    assert.deepEqual({ ...w1.posted.at(-1) }, { type: 'cancel' });
    const w2 = desk.detail.acquireWorker();
    assert.equal(w2, w1, '二次进入应直接复用同一热 Worker');
    assert.equal(desk.created.length, 1);

    // 2. 中途忙碌退出（region 尚未到达）必须直接 terminate 打断旧计算，不阻塞下次进入
    desk.detail.worker = w2;
    desk.detail.region = null;
    desk.detail.release(false);
    assert.equal(w2.terminated, true, '忙碌中途退出应立即 terminate');

    // 3. 手机/受限端：退出直接销毁，不常驻闲置 Worker 省内存
    const mob = makeDetail(true);
    const mw1 = mob.detail.acquireWorker();
    mob.detail.worker = mw1;
    mob.detail.region = { pending: false };
    mob.detail.release(false);
    assert.equal(mw1.terminated, true, '受限移动端退出应立即销毁释放内存');
});

test('3D 地形、城景与球体能效核心优化契约存在且不破坏原有接口', () => {
    const tsSrc = read('site/engine/app/terrain-surface.js');
    assert.match(tsSrc, /wet\s*>=\s*\.999\s*&&\s*keep\s*<=\s*\.001/, '3D 地形片元着色器应具备纯开阔海面早退');
    assert.match(tsSrc, /hills\s*>\s*\.001\s*&&\s*pixel\s*<\s*1\.18/, '3D 地形平原与远景应跳过 hachures 循环');
    assert.match(tsSrc, /texSubImage2D/, '3D 地形纹理更新应支持同尺寸 texSubImage2D 复用');
    assert.match(tsSrc, /meshCache/, '3D 地形网格 IBO 应支持运动/静止切换缓存');

    const csSrc = read('site/engine/app/city-scene.js');
    assert.match(csSrc, /lastDrawKey/, '3D 城景应具备完全一致帧短路');
    assert.match(csSrc, /texSubImage2D/, '3D 城景地表与水罩上传应支持同尺寸 texSubImage2D');

    const tvSrc = read('site/engine/app/terrain-view.js');
    assert.match(tvSrc, /encodeElevation/, '3D 地形高程编码与峰值应合并为单遍扫描');
    assert.match(tvSrc, /lastRenderSig/, '3D 地形静止无变化应跳过冗余全帧重绘');

    const gcSrc = read('src/globe/globe-celestial.js');
    assert.match(gcSrc, /labelSizeCache/, '3D 球体天体标签应缓存像素尺寸消除 30fps 强制回流');
});
