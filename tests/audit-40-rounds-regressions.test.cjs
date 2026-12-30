'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const SITE = path.resolve(__dirname, '../site/engine');

test('ImageHeightmap 非 2:1 极暗/极亮灰度图、透明外圈暗部图及 16 位 0/1 极微反差图均正确区分海陆且外部补海绝不反转为大陆', () => {
    const ctx = {
        console, Math, Number, String, Array, Object, Error,
        Uint8Array, Uint8ClampedArray, Uint16Array, Uint32Array, Int32Array, Float32Array, Float64Array,
        Infinity, NaN
    };
    ctx.self = ctx;
    ctx.globalThis = ctx;
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(SITE, 'core/image-heightmap.js'), 'utf8'), ctx, { filename: 'image-heightmap.js' });
    vm.runInContext(fs.readFileSync(path.join(SITE, 'core/terrain-import.js'), 'utf8'), ctx, { filename: 'terrain-import.js' });

    const grid = { W: 128, H: 64 };

    // 1. 非 2:1 方形极暗灰度图 (8位值 2..12，对应 16位 514..3084 < 4096 补海填充值)
    {
        const w = 64, h = 64, data = new Uint8Array(w * h * 4);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const v = Math.hypot(x - 32, y - 32) < 16 ? 12 : 2;
                const k = (y * w + x) * 4;
                data[k] = data[k + 1] = data[k + 2] = v; data[k + 3] = 255;
            }
        }
        const res = ctx.ImageHeightmap.convert({ width: w, height: h, bitDepth: 8, data }, grid, 'grayscale');
        assert.ok(res.landFraction > 0.06 && res.landFraction < 0.16, `方形极暗图陆地占比异常: ${res.landFraction}`);
        assert.ok(res.seaGray >= 1 && res.seaGray <= 65534);
    }

    // 2. 非 2:1 方形亮部灰度图 (8位值 200..245，全高于默认 32768)
    {
        const w = 64, h = 64, data = new Uint8Array(w * h * 4);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const v = Math.hypot(x - 32, y - 32) < 16 ? 245 : 200;
                const k = (y * w + x) * 4;
                data[k] = data[k + 1] = data[k + 2] = v; data[k + 3] = 255;
            }
        }
        const res = ctx.ImageHeightmap.convert({ width: w, height: h, bitDepth: 8, data }, grid, 'grayscale');
        assert.ok(res.landFraction > 0.06 && res.landFraction < 0.16, `方形亮部图陆地占比异常(疑似变50%平板): ${res.landFraction}`);
    }

    // 3. 透明外圈 + 极暗灰度中心 RGBA
    {
        const w = 64, h = 32, data = new Uint8Array(w * h * 4);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const k = (y * w + x) * 4;
                if (x < 8 || x >= 56 || y < 4 || y >= 28) continue;
                const v = Math.hypot(x - 32, y - 16) < 8 ? 12 : 4;
                data[k] = data[k + 1] = data[k + 2] = v; data[k + 3] = 255;
            }
        }
        const res = ctx.ImageHeightmap.convert({ width: w, height: h, bitDepth: 8, data }, grid, 'grayscale');
        assert.ok(res.landFraction > 0.04 && res.landFraction < 0.2, `透明外圈+暗部灰度图陆地占比异常: ${res.landFraction}`);
    }

    // 4. 16 位极暗 0/1 最小反差图（自动线性居中，seaGray 落在合法范围 [1, 65534]）
    {
        const w = 64, h = 32, data = new Uint16Array(w * h * 4);
        for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
                const v = x >= 16 && x <= 48 && y >= 8 && y <= 24 ? 1 : 0;
                const k = (y * w + x) * 4;
                data[k] = data[k + 1] = data[k + 2] = v; data[k + 3] = 65535;
            }
        }
        const res = ctx.ImageHeightmap.convert({ width: w, height: h, bitDepth: 16, data }, grid, 'grayscale');
        assert.equal(res.seaGray, 32768);
        assert.ok(res.landFraction > 0.2 && res.landFraction < 0.4, `16位 0/1 图陆地占比异常: ${res.landFraction}`);
    }
});

test('Creation.lasso 跨度超过 180° 经度的大多边形连续展开不折返撕裂', () => {
    const ctx = {
        console, Math, Number, String, Array, Object, Error,
        Int8Array, Uint8Array, Int16Array, Uint16Array, Int32Array, Uint32Array, Float32Array, Float64Array,
        Map, Set, Infinity, NaN,
        Render: { countryInk: () => [200, 100, 100] }
    };
    ctx.self = ctx;
    ctx.globalThis = ctx;
    ctx.window = ctx;
    vm.createContext(ctx);
    for (const rel of ['core/noise-core.js', 'core/noise.js', 'core/coast-noise.js', 'core/coast-field.js', 'core/creation.js', 'core/creation-human.js']) {
        vm.runInContext(fs.readFileSync(path.join(SITE, rel), 'utf8'), ctx, { filename: rel });
    }
    const C = ctx.Creation;
    const doc = C.newDoc({ W: 544, H: 272, seed: 1 });
    doc.terrain.fill(500);
    C.ensureHuman(doc, { W: doc.W * 2, H: doc.H * 2, land: new Uint8Array(doc.W * 2 * doc.H * 2).fill(1) });
    C.addEntity(doc, 'country', { name: '跨洋大帝国' });
    const cid = doc.countries[0].id;

    // 经度跨度 380 / 544 ≈ 251° > 180° 的大矩形
    const pts = [];
    for (let i = 0; i <= 16; i++) pts.push(40 + (380 * i) / 16, 80);
    for (let i = 1; i <= 4; i++) pts.push(420, 80 + (100 * i) / 4);
    for (let i = 1; i <= 16; i++) pts.push(420 - (380 * i) / 16, 180);
    for (let i = 1; i <= 4; i++) pts.push(40, 180 - (100 * i) / 4);
    C.lasso(doc, 'country', cid, pts, {});

    assert.equal(C.humanAt(doc, 'country', 230, 130), cid, '大套索中心必须被准确选中');
    assert.equal(C.humanAt(doc, 'country', 360, 130), cid, '大套索东半部(>180°)必须被准确选中');
    assert.notEqual(C.humanAt(doc, 'country', 10, 130), cid, '套索外部西侧不得因折返被误涂');
    assert.notEqual(C.humanAt(doc, 'country', 500, 130), cid, '套索外部东侧不得因折返被误涂');

    const h = C.humanView(doc);
    let cnt = 0;
    for (let i = 0; i < h.layers.country.length; i++) if (h.layers.country[i] === cid) cnt++;
    assert.ok(Math.abs(cnt - 380 * 2 * 100 * 2) <= 2000, `涂色格数应接近 152000，实际 ${cnt}`);
});

test('WorldRepository.detectNative 在首次瞬时超时/抖动时重试一次，明确 HTTP 404 立刻返回 false 不误等', async () => {
    const repoSrc = fs.readFileSync(path.join(SITE, 'app/world-repository.js'), 'utf8');

    // 场景 1: 首次 ping 抛出网络/超时异常，第二次返回 200 'ok' -> 应识别为原生服务 (true)
    {
        let calls = 0;
        const ctx = {
            console, Math, Number, String, Array, Object, Error, Promise, Set, Map, Uint8Array,
            AbortController, setTimeout, clearTimeout, encodeURIComponent, decodeURIComponent,
            fetch: async () => {
                calls++;
                if (calls === 1) throw new Error('simulated cold-start timeout');
                return { ok: true, status: 200, text: async () => 'ok' };
            }
        };
        ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
        vm.createContext(ctx);
        vm.runInContext(repoSrc, ctx, { filename: 'world-repository.js' });
        const detected = await ctx.WorldRepository.detectNative();
        assert.equal(detected, true, '首次冷启动抖动后重试成功应返回 true');
        assert.equal(calls, 2, '瞬时异常应重试恰好一次');
    }

    // 场景 2: 纯静态托管明确返回 HTTP 404 -> 立刻返回 false，不应浪费重试次数
    {
        let calls = 0;
        const ctx = {
            console, Math, Number, String, Array, Object, Error, Promise, Set, Map, Uint8Array,
            AbortController, setTimeout, clearTimeout, encodeURIComponent, decodeURIComponent,
            fetch: async () => {
                calls++;
                return { ok: false, status: 404, text: async () => 'Not Found' };
            }
        };
        ctx.window = ctx; ctx.self = ctx; ctx.globalThis = ctx;
        vm.createContext(ctx);
        vm.runInContext(repoSrc, ctx, { filename: 'world-repository.js' });
        const detected = await ctx.WorldRepository.detectNative();
        assert.equal(detected, false, '明确 404 应识别为非原生环境');
        assert.equal(calls, 1, '明确 HTTP 响应不应触发多余重试');
    }
});

test('3D 球体 globe-loaded 必须重置 globeSent 并递增 globeGen，防止隐藏态重载后二次进入永久卡死', () => {
    const mainSrc = fs.readFileSync(path.join(SITE, 'app/main.js'), 'utf8');
    const loadedIdx = mainSrc.indexOf("e.data.type === \"globe-loaded\"");
    const altIdx = loadedIdx >= 0 ? loadedIdx : mainSrc.indexOf("e.data.type === 'globe-loaded'");
    assert.ok(altIdx > 0, 'main.js 应存在 globe-loaded 处理分支');
    const slice = mainSrc.slice(altIdx, altIdx + 420);
    assert.match(slice, /globeGen\+\+/, 'globe-loaded 必须递增 globeGen 作废旧在途发送');
    assert.match(slice, /globeSent\s*=\s*false/, 'globe-loaded 必须重置 globeSent = false 避免隐藏态重载死锁');
    assert.match(slice, /globeHadWorld\s*=\s*false/, 'globe-loaded 必须重置 globeHadWorld = false');
    assert.match(mainSrc, /function invalidateGlobeMain\s*\(/, '改名与切前缀应走 invalidateGlobeMain 同步作废在途球体数据');
});

test('向导最终确认页 ensureGrid 失败时动态插入可读 alert 提示且 renderLegendMain 防御未知专题名', () => {
    const wizSrc = fs.readFileSync(path.join(SITE, 'app/wizard.js'), 'utf8');
    assert.match(wizSrc, /role.*alert/, 'wizard.js 最终页无 [data-map-message] 时应动态生成 role="alert" 错误提示');
    const mainSrc = fs.readFileSync(path.join(SITE, 'app/main.js'), 'utf8');
    assert.match(mainSrc, /topicItems\(d,\s*pk\)\s*\|\|\s*\[\]/, 'renderLegendMain 应对未知专题名回退空数组避免 TypeError');
});
