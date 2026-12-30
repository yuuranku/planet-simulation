'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

function loadEngineScripts(files, extra = {}) {
    const ctx = vm.createContext(Object.assign({
        structuredClone,
        console,
        Math,
        Float32Array,
        Float64Array,
        Int8Array,
        Int16Array,
        Int32Array,
        Uint8Array,
        Uint16Array,
        Uint32Array,
        cityProjectionGLSL: '',
        cityShadowGLSL: '',
        cityLightGLSL: '',
        cityGroundGLSL: ''
    }, extra));
    ctx.window = ctx.self = ctx.globalThis = ctx;
    for (const rel of files) {
        const filename = path.join(__dirname, '../site/engine', rel);
        vm.runInContext(fs.readFileSync(filename, 'utf8'), ctx, { filename });
    }
    return ctx;
}

function rgbToHue(rgb) {
    const r = rgb[0] / 255, g = rgb[1] / 255, b = rgb[2] / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
    if (!d) return 0;
    const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
}

function hueDiff(a, b) {
    const d = Math.abs(a - b) % 360;
    return d > 180 ? 360 - d : d;
}

test('长方形穹顶自动拆分为矩形基座与居中正圆穹顶，且穹顶剖面不超过地块边界', () => {
    const ctx = loadEngineScripts([
        'town/contract.js',
        'app/terrain-architecture.js',
        'app/city-regional.js',
        'app/terrain-settlements.js',
        'app/city-buildings.js'
    ]);
    const { BLOCK_KIND, ROOF } = ctx;
    const CityBuildings = vm.runInContext('CityBuildings', ctx);

    const uploads = [];
    let currentBuf = null;
    const gl = {
        ARRAY_BUFFER: 1,
        ELEMENT_ARRAY_BUFFER: 2,
        createBuffer: () => ({}),
        bindBuffer(target, value) {
            currentBuf = value;
            if (value) value.target = target;
        },
        bufferData(_, data) {
            if (currentBuf) currentBuf.data = data;
        },
        vertexAttribPointer(index, size, type, normalized, stride) {
            uploads.push({ index, size, stride, data: currentBuf?.data });
        },
        createVertexArray: () => ({}),
        bindVertexArray() {},
        enableVertexAttribArray() {},
        vertexAttribDivisor() {},
        getUniformLocation() {}
    };

    // 26m x 10m 细长矩形穹顶地块（ratio = 2.6），应拆成矩形底座 + 正方形正圆穹顶
    new CityBuildings(gl, () => ({}), {
        params: { axes: { culture: 'mideast', material: 'stone' }, tradition: 'iranian' },
        landscape: { zone: 'temperate', cover: 'temperate' },
        blocks: [{ kind: BLOCK_KIND.civic, role: 'jami' }],
        cityDetails: [{
            parts: Float32Array.of(0, 0, 26, 0, 26, 10, 0, 10),
            partRoof: Uint8Array.of(ROOF.dome),
            partAxis: Uint8Array.of(0),
            partH: Uint8Array.of(3),
            partTone: Uint8Array.of(0),
            stalls: new Float32Array()
        }]
    });

    const instanceBuffers = uploads.filter(u => u.index === 3 && u.data && u.data.length > 0);
    assert.ok(instanceBuffers.length >= 2, '长方形穹顶应生成底座与穹顶两套实例批次');

    // Read the GPU stride. The first eight floats hold the four corners.
    let foundSquareDome = false;
    let foundRectBase = false;
    for (const batch of instanceBuffers) {
        const d = batch.data;
        const stride = batch.stride / d.BYTES_PER_ELEMENT;
        assert.ok(Number.isInteger(stride) && stride >= 8 && d.length % stride === 0);
        for (let i = 0; i < d.length; i += stride) {
            const w = Math.hypot(d[i + 2] - d[i], d[i + 3] - d[i + 1]);
            const h = Math.hypot(d[i + 6] - d[i], d[i + 7] - d[i + 1]);
            assert.ok(Number.isFinite(w) && Number.isFinite(h));
            if (Math.abs(w - h) < 1e-3 && w <= 10.01 && w >= 6) foundSquareDome = true;
            if (Math.max(w, h) > 20 && Math.min(w, h) <= 10.5) foundRectBase = true;
        }
    }
    assert.ok(foundRectBase, '应保留矩形大殿底座');
    assert.ok(foundSquareDome, '应生成居中内切严格正方形的正圆穹顶');

    // 验证所有上传的网格顶点水平坐标落在 [0, 1] 地块范围内（无穹顶外溢穿模）
    const profileBuffers = uploads.filter(u => u.index === 0 && u.size === 4 && u.data);
    assert.ok(profileBuffers.length > 0);
    for (const p of profileBuffers) {
        for (let i = 0; i < p.data.length; i += 4) {
            const x = p.data[i], y = p.data[i + 1];
            assert.ok(x >= -0.02 && x <= 1.02 && y >= -0.02 && y <= 1.02, `网格顶点超出地块边界: (${x}, ${y})`);
        }
    }
});

test('cityHinterland 外圈消除高频边界锯齿挤出条纹且保持核心与接缝连续', () => {
    const ctx = loadEngineScripts(['town/contract.js', 'town/worker-entry.js']);
    const { cityMeshHeights, cityHinterland } = ctx;
    const nf = 65;
    const f = {
        nf,
        kind: new Uint8Array(nf * nf),
        dem: new Float32Array(nf * nf),
        depth: new Float32Array(nf * nf).fill(-100)
    };
    // 在核心区东边缘制造剧烈高频锯齿（交替 20m / 140m）以模拟峭壁/山脊边缘
    for (let y = 0; y < nf; y++) {
        for (let x = 0; x < nf; x++) {
            const ridge = (y % 4 < 2 ? 120 : 0) * Math.pow(x / (nf - 1), 2);
            f.dem[y * nf + x] = 20 + ridge;
        }
    }
    const mesh = cityMeshHeights(f, 2000, true);
    const original = mesh.heights.slice();
    const { half, reach, rim } = mesh;
    const n = Math.sqrt(original.length), last = n - 1 - rim;

    const side = 17;
    const regionZ = new Float32Array(side * side).fill(40);
    const open = new Uint8Array(side * side);
    const joined = cityHinterland(mesh, regionZ, open, half + reach);
    assert.ok(joined.every(Number.isFinite));

    // 核心区纹丝不动
    for (let y = rim; y <= last; y++) {
        assert.deepEqual(
            joined.subarray(y * n + rim, y * n + last + 1),
            original.subarray(y * n + rim, y * n + last + 1)
        );
    }

    // 计算东侧外圈距边缘第 1 格与倒数第 2 格沿纵轴的相邻差分均值，外侧应显著衰减（无平行条纹挤出）
    const roughAtCol = (col) => {
        let sum = 0, cnt = 0;
        for (let y = rim + 1; y <= last; y++) {
            sum += Math.abs(joined[y * n + col] - joined[(y - 1) * n + col]);
            cnt++;
        }
        return sum / cnt;
    };
    const innerRough = roughAtCol(last);
    const nearRough = roughAtCol(last + 2);
    const midRough = roughAtCol(last + Math.floor(rim * 0.5));
    const outerRough = roughAtCol(n - 2);
    assert.ok(innerRough > 15, `核心边缘应有显著高频起伏: ${innerRough}`);
    assert.ok(nearRough < innerRough * 0.6, `紧邻边缘横向平滑应立刻压低高频锯齿: near=${nearRough}, inner=${innerRough}`);
    assert.ok(midRough <= nearRough && midRough < innerRough * 0.25, `中圈起伏应大幅衰减以消除平行条纹: mid=${midRough}, inner=${innerRough}`);
    assert.ok(outerRough <= midRough && outerRough < innerRough * 0.1, `外圈应趋近平滑: outer=${outerRough}, mid=${midRough}`);
});

test('CityShadows 为阴影 FBO 挂载深度缓冲、执行地形深度预渲染并对称销毁资源', () => {
    const ctx = loadEngineScripts(['app/city-shadows.js']);
    const CityShadows = vm.runInContext('CityShadows', ctx);

    const calls = [];
    const gl = {
        TEXTURE7: 33991,
        TEXTURE_2D: 3553,
        TEXTURE_MIN_FILTER: 10241,
        TEXTURE_MAG_FILTER: 10240,
        TEXTURE_WRAP_S: 10242,
        TEXTURE_WRAP_T: 10243,
        LINEAR: 9729,
        CLAMP_TO_EDGE: 33071,
        FRAMEBUFFER: 36160,
        COLOR_ATTACHMENT0: 36064,
        DEPTH_ATTACHMENT: 36096,
        RENDERBUFFER: 36161,
        DEPTH_COMPONENT24: 33190,
        R8: 33321,
        RED: 6403,
        UNSIGNED_BYTE: 5121,
        COLOR_BUFFER_BIT: 16384,
        DEPTH_BUFFER_BIT: 256,
        COLOR: 6144,
        DEPTH_TEST: 2929,
        LESS: 513,
        LEQUAL: 515,
        MAX: 32776,
        FUNC_ADD: 32774,
        ZERO: 0,
        ONE: 1,
        POLYGON_OFFSET_FILL: 32823,
        TRIANGLE_STRIP: 5,
        TRIANGLES: 4,
        BLEND: 3042,
        SRC_ALPHA: 770,
        ONE_MINUS_SRC_ALPHA: 771,
        drawingBufferWidth: 1000,
        drawingBufferHeight: 600,
        createTexture: () => ({ id: 'tex' }),
        createRenderbuffer: () => ({ id: 'rb' }),
        createFramebuffer: () => ({ id: 'fb' }),
        activeTexture() {},
        bindTexture() {},
        texParameteri() {},
        texImage2D() {},
        bindRenderbuffer() {},
        renderbufferStorage(...a) { calls.push(['renderbufferStorage', ...a]); },
        bindFramebuffer() {},
        framebufferTexture2D() {},
        framebufferRenderbuffer(...a) { calls.push(['framebufferRenderbuffer', ...a]); },
        useProgram(p) { calls.push(['useProgram', p]); },
        getUniformLocation: () => 1,
        uniform1i() {},
        viewport() {},
        clearBufferfv(...a) { calls.push(['clearBufferfv', ...a]); },
        clear(...a) { calls.push(['clear', ...a]); },
        enable(k) { calls.push(['enable', k]); },
        disable(k) { calls.push(['disable', k]); },
        depthFunc() {},
        depthMask(v) { calls.push(['depthMask', v]); },
        colorMask(...a) { calls.push(['colorMask', ...a]); },
        polygonOffset(...a) { calls.push(['polygonOffset', ...a]); },
        blendEquation() {},
        blendFuncSeparate() {},
        bindVertexArray() {},
        drawArrays(...a) { calls.push(['drawArrays', ...a]); },
        deleteFramebuffer: (x) => calls.push(['deleteFramebuffer', x]),
        deleteTexture: (x) => calls.push(['deleteTexture', x]),
        deleteRenderbuffer: (x) => calls.push(['deleteRenderbuffer', x]),
        deleteProgram: (x) => calls.push(['deleteProgram', x])
    };
    let progId = 0;
    const program = () => ({ id: ++progId });
    const shadows = new CityShadows(gl, program);
    let casterShadowCalls = 0;
    shadows.casters.push({
        draw(_frame, shadow) {
            if (shadow) casterShadowCalls++;
        }
    });

    shadows.draw({
        terrainVertices: 120,
        bind(p) { calls.push(['bindProgram', p]); }
    });

    assert.ok(calls.some(c => c[0] === 'framebufferRenderbuffer' && c[2] === gl.DEPTH_ATTACHMENT), '应挂载 DEPTH_ATTACHMENT');
    assert.ok(calls.some(c => c[0] === 'renderbufferStorage' && c[2] === gl.DEPTH_COMPONENT24), '应分配 DEPTH_COMPONENT24 深度缓冲');
    assert.ok(calls.some(c => c[0] === 'enable' && c[1] === gl.DEPTH_TEST), '阴影 pass 应启用 DEPTH_TEST 剔除山体背面阴影');
    assert.ok(calls.some(c => c[0] === 'polygonOffset'), '地形深度预渲染应设置 polygonOffset');
    assert.equal(casterShadowCalls, 1);

    shadows.dispose();
    assert.ok(calls.some(c => c[0] === 'deleteRenderbuffer'), 'dispose 应销毁深度 Renderbuffer');
    assert.equal(calls.filter(c => c[0] === 'deleteProgram').length, 2, 'dispose 应销毁 shader 与 occluder 两套着色器');
});

test('G.Render.vassalColor 与 countryPalette 为附庸国派生宗主同色系且不改写独立原色', () => {
    const ctx = loadEngineScripts(['core/render.js']);
    const Render = ctx.self.Render;
    assert.equal(typeof Render.vassalColor, 'function');
    assert.equal(typeof Render.countryPalette, 'function');

    const lordRgb = [212, 108, 92]; // 珊瑚红宗主
    const v1 = Render.vassalColor(lordRgb, 1, 0);
    const v2 = Render.vassalColor(lordRgb, 2, 1);
    const v3 = Render.vassalColor(lordRgb, 3, 2);

    const lordHue = rgbToHue(lordRgb);
    for (const v of [v1, v2, v3]) {
        assert.ok(hueDiff(rgbToHue(v), lordHue) <= 18, `附庸色相偏离宗主过大: ${v} vs ${lordRgb}`);
        const dist = Math.hypot(v[0] - lordRgb[0], v[1] - lordRgb[1], v[2] - lordRgb[2]);
        assert.ok(dist >= 8, `附庸颜色应与宗主有清晰层次区别: dist=${dist}`);
    }
    assert.notDeepEqual(v1, v2, '相邻同宗附庸不同槽位应错开明暗层次');

    const originalVassalColor = [62, 178, 134]; // 原本迥异的青绿色
    const Cv = {
        W: 4,
        H: 2,
        country: Int16Array.of(0, 1, 2, -1, 0, 1, 2, -1),
        countries: [
            { name: '宗主国', color: lordRgb.slice() },
            { name: '附庸甲', color: originalVassalColor.slice(), liege: 0 },
            { name: '附庸乙', color: [190, 180, 60], liege: 0 }
        ]
    };
    const { country } = Render.countryPalette(Cv);
    const r0 = [country[0], country[1], country[2]];
    const r1 = [country[3], country[4], country[5]];
    const r2 = [country[6], country[7], country[8]];
    assert.deepEqual(r0, lordRgb);
    assert.ok(hueDiff(rgbToHue(r1), lordHue) <= 18, '调色板中附庸甲应随宗主同色系');
    assert.ok(hueDiff(rgbToHue(r2), lordHue) <= 18, '调色板中附庸乙应随宗主同色系');
    assert.notDeepEqual(r1, r2, '相邻的同宗附庸甲与乙在调色板中应错开色阶');
    assert.deepEqual(Cv.countries[1].color, originalVassalColor, '不得覆盖附庸国自身独立原色字段');
});

test('AdminSys.currentPolities 在现世删除历史宗主后显式写入 liege = -1', () => {
    const ctx = loadEngineScripts(['core/admin.js']);
    const AdminSys = ctx.self.AdminSys;
    const archive = [
        { id: 0, name: '旧宗主', gov: [[100, '王国', 'king', 'feudal']], vas: [] },
        { id: 1, name: '旧附庸', gov: [[100, '附庸', 'vassal', 'feudal']], vas: [120, 0] }
    ];
    // 现世仅保留旧附庸（历史宗主已被删除，且未手工设置 liegeOverride）
    const countries = [
        { fromHistory: 1, name: '旧附庸', govKey: 'vassal', gov: '附庸', govStyle: 'feudal' }
    ];
    const rows = AdminSys.currentPolities(archive, countries, 500);
    assert.equal(rows[1].creationCurrent?.liege, -1);
    assert.equal(AdminSys.liegeAt(rows[1], 500), -1);
    assert.equal(AdminSys.liegeAt(rows[1], 300), 0, '不改写历史早年的宗藩关系');
});

test('SpeciesLib 遭遇损坏的 localStorage JSON 时安全回退默认库而不崩溃', () => {
    let readHits = 0, warned = false;
    const ctx = loadEngineScripts(['core/libraries.js', 'core/culture-ext.js', 'core/human-rules.js', 'app/species-lib.js'], {
        console: { ...console, warn: () => { warned = true; } },
        localStorage: {
            getItem: () => {
                readHits++;
                return '{bad-json';
            },
            setItem() {},
            removeItem() {}
        },
        document: {
            readyState: 'complete',
            getElementById: () => null,
            querySelectorAll: () => [],
            addEventListener() {}
        }
    });
    const SpeciesLib = ctx.SpeciesLib;
    assert.ok(readHits > 0, '应实际读取了损坏的 localStorage 项');
    assert.ok(warned, '损坏数据回退时应记录告警');
    assert.ok(SpeciesLib, 'SpeciesLib 应成功初始化');
    assert.ok(SpeciesLib.desk.list().length > 0, '损坏本地存储时应回退到默认内置种族库');
    assert.ok(SpeciesLib.selectedCount() > 0, '损坏本地存储时应保持有效默认已选种族');
});

test('CityWonders.siteTerrain 与 CityWorks.grade 对越界世界坐标钳位且不产生 NaN', () => {
    const ctx = loadEngineScripts(['town/contract.js', 'app/terrain-settlements.js', 'app/city-wonders.js', 'app/city-works.js']);
    const CityWonders = vm.runInContext('CityWonders', ctx);
    const CityWorks = vm.runInContext('CityWorks', ctx);

    const n = 17, rim = 2, half = 1000, reach = 500;
    const mesh = { heights: new Float32Array(n * n).fill(50), half, reach, rim };
    // 故意传入远超 [-half, half] 的越界奇观坐标
    CityWonders.siteTerrain(mesh, {
        wonders: [{ id: 'w1', x: 99999, y: -99999, r: 120, kind: 'monument' }]
    });
    assert.ok(mesh.heights.every(Number.isFinite), 'CityWonders.siteTerrain 越界坐标不应产生 NaN');

    CityWorks.grade(mesh, {
        works: [{
            id: 'wk1',
            kind: 'terrace',
            x: 99999,
            y: 99999,
            r: 200,
            pts: Float32Array.of(99999, 99999, 100100, 99999, 100100, 100100)
        }]
    });
    assert.ok(mesh.heights.every(Number.isFinite), 'CityWorks.grade 越界坐标不应产生 NaN');
});
