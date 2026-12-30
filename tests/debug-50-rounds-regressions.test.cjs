'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { zipSync, strToU8 } = require('fflate');
const run = require('./helpers/geo-run.cjs');

const ENGINE_DIR = path.resolve(__dirname, '../site/engine');

function loadIntoVm(files, extra = {}) {
    const ctx = vm.createContext(Object.assign({
        console,
        Math,
        JSON,
        Date,
        Map,
        Set,
        Array,
        Object,
        Number,
        String,
        Boolean,
        RegExp,
        Error,
        TypeError,
        URL,
        Float32Array,
        Float64Array,
        Int8Array,
        Int16Array,
        Int32Array,
        Uint8Array,
        Uint16Array,
        Uint32Array,
        Uint8ClampedArray
    }, extra));
    ctx.window = ctx.self = ctx.globalThis = ctx;
    for (const rel of files) {
        const filename = path.join(ENGINE_DIR, rel);
        vm.runInContext(fs.readFileSync(filename, 'utf8'), ctx, { filename });
    }
    return ctx;
}

// ---------- 战区 A：归档/配置/宗教库容错 ----------

test('R3-05: WorldPackage 面对畸形 null / 非对象 photos 归档优雅报业务错而非裸 TypeError', async () => {
    const ctx = vm.createContext({
        Blob, DataView, DecompressionStream, TextDecoder, TextEncoder, Uint8Array, URL, queueMicrotask
    });
    vm.runInContext(fs.readFileSync(path.join(ENGINE_DIR, 'app/world-package.js'), 'utf8'), ctx, { filename: 'world-package.js' });
    const { WorldPackage } = ctx;

    const malformedPayloads = [
        'null',
        '[]',
        '{"engineVersion":"1.4.7","rulesVersion":"anchors-1.4.3-three-systems","state":null}',
        '{"engineVersion":"1.4.7","rulesVersion":"anchors-1.4.3-three-systems","state":{},"people":[{"id":"p1","photos":["not-an-object"]}]}'
    ];
    for (const jsonText of malformedPayloads) {
        const archive = new Blob([zipSync({ 'world.json': strToU8(jsonText) })]);
        await assert.rejects(
            WorldPackage.decode(archive, {
                engineVersion: '1.4.7',
                rulesVersion: 'anchors-1.4.3-three-systems',
                validateState() {},
                validatePeople() {},
                assets: { digest: async () => '0'.repeat(64), put: async () => {} }
            }),
            (err) => {
                assert.ok(err && typeof err.message === 'string' && err.message.length > 0, '应抛出带明确信息的错误');
                assert.notEqual(err.name, 'TypeError', '畸形档案不应泄漏裸 TypeError: ' + err.message);
                return true;
            }
        );
    }
});

test('R4-03: ReligionLib 面对损坏 localStorage 与配额溢出不崩溃且安全回退默认宗教', async () => {
    let throwOnSet = false;
    const store = new Map([['world-atlas-religions-v1', '{broken-json!!']]);
    const localStorage = {
        getItem(k) { return store.has(k) ? store.get(k) : null; },
        setItem(k, v) { if (throwOnSet) throw new Error('QuotaExceededError'); store.set(k, String(v)); },
        removeItem(k) { store.delete(k); }
    };
    const makeStubEl = () => ({
        onclick: null,
        oninput: null,
        onchange: null,
        hidden: false,
        textContent: '',
        innerHTML: '',
        value: '',
        dataset: {},
        classList: { toggle() {}, add() {}, remove() {}, contains: () => false },
        addEventListener() {},
        removeEventListener() {},
        querySelector: () => makeStubEl(),
        querySelectorAll: () => [],
        appendChild() {},
        replaceChildren() {}
    });
    const ctx = loadIntoVm(['core/human-rules.js', 'core/religions.js', 'app/religion-lib.js'], {
        localStorage,
        alert() {},
        document: {
            currentScript: { src: 'http://127.0.0.1/engine/app/religion-lib.js?v=test' },
            getElementById: () => makeStubEl(),
            querySelector: () => makeStubEl(),
            querySelectorAll: () => [],
            createElement: () => makeStubEl()
        }
    });
    const loaded = await ctx.RelLib.load();
    assert.ok(Array.isArray(loaded) && loaded.length >= 1, '损坏 JSON 应安全回退内置宗教列表');
    store.set('world-atlas-religions-v1', JSON.stringify({ notAnArray: true }));
    const snapObj = ctx.RelLib.snapshot();
    assert.ok(snapObj && Array.isArray(snapObj.custom) && snapObj.custom.length >= 1);
    store.set('world-atlas-religions-v1', JSON.stringify([null, 123, { bad: true }]));
    const snapDirty = ctx.RelLib.snapshot();
    assert.ok(snapDirty && Array.isArray(snapDirty.custom) && snapDirty.custom.length >= 1);
    throwOnSet = true;
    const snap = ctx.RelLib.snapshot();
    assert.ok(snap && Array.isArray(snap.custom) && snap.custom.length >= 1);
});

test('R8: Config.toCfg 遇到 magic:{enabled:false} 正确识别为非魔法世界', () => {
    ensureEngine();
    const cfgDisabled = Config.toCfg({ ...Config.defaults(), magic: { ...MagicSettings.defaults(), enabled: false, terrain: true } });
    assert.equal(cfgDisabled.magic, false, 'magic.enabled=false 绝不能泄露为 true');
    const cfgEnabled = Config.toCfg({ ...Config.defaults(), magic: { ...MagicSettings.defaults(), enabled: true, terrain: true } });
    assert.ok(cfgEnabled.magic, 'magic.enabled=true 应正常启用魔法配置');
});

// ---------- 战区 D/E：3D 着色器 Mod 注入与几何防呆 ----------

test('E-8: SceneMods.paint 对无 out vec4 color 的深度遮挡片元着色器不注入 color.rgb，对正常着色器注入调色', () => {
    const ctx = loadIntoVm(['app/scene-mods.js']);
    const SceneMods = vm.runInContext('SceneMods', ctx);
    const compiled = [];
    const gl = {
        VERTEX_SHADER: 0x8b31,
        FRAGMENT_SHADER: 0x8b30,
        COMPILE_STATUS: 0x8b81,
        LINK_STATUS: 0x8b82,
        createShader: (type) => ({ type, src: '' }),
        shaderSource: (sh, src) => { sh.src = src; },
        compileShader: () => {},
        getShaderParameter: () => true,
        createProgram: () => ({ shaders: [] }),
        attachShader: (p, sh) => { p.shaders.push(sh); },
        linkProgram: (p) => { compiled.push(p); },
        getProgramParameter: () => true,
        useProgram: () => {},
        getUniformLocation: () => ({}),
        uniform3f: () => {},
        uniform4f: () => {},
        uniform1f: () => {}
    };
    const mods = SceneMods.create({
        'scene.buildings': '#e8d8c0',
        'scene.sun': 108,
        'scene.shadow': 90
    });
    assert.ok(mods && typeof mods.paint === 'function', 'SceneMods.create 应返回有效的场景样式适配器');
    const baseCompile = (vs, fs) => {
        const p = gl.createProgram();
        const s1 = gl.createShader(gl.VERTEX_SHADER);
        gl.shaderSource(s1, vs);
        const s2 = gl.createShader(gl.FRAGMENT_SHADER);
        gl.shaderSource(s2, fs);
        gl.attachShader(p, s1);
        gl.attachShader(p, s2);
        gl.linkProgram(p);
        return p;
    };
    const wrapped = mods.paint(gl, baseCompile, 'buildings');

    const occluderFs = '#version 300 es\nprecision highp float;\nvoid main(){}\n';
    wrapped('#version 300 es\nvoid main(){}', occluderFs);
    const occSrc = compiled[0].shaders[1].src;
    assert.ok(!occSrc.includes('color.rgb'), '无 out vec4 color 的遮挡着色器不应注入未声明的 color.rgb: ' + occSrc);

    const normalFs = '#version 300 es\nprecision highp float;\nout vec4 color;\nvoid main(){ color = vec4(1.0); }\n';
    wrapped('#version 300 es\nvoid main(){}', normalFs);
    const normSrc = compiled[1].shaders[1].src;
    assert.ok(normSrc.includes('color.rgb'), '含 out vec4 color 的着色器应正常注入 scenePigment/sceneGain');
});

test('R12 & 真机 Bug 3: 源码静态守卫（零长度走廊、180度折返水体、已亡国本朝营建过滤、自定义制度保存）', () => {
    const cityWorksSrc = fs.readFileSync(path.join(ENGINE_DIR, 'app/city-works.js'), 'utf8');
    assert.match(cityWorksSrc, /if\s*\(!\(table\.total\s*>\s*0\)\)\s*return;/, 'corridor 缺少 table.total > 0 除零防呆');

    const cityWaterSrc = fs.readFileSync(path.join(ENGINE_DIR, 'app/city-water.js'), 'utf8');
    assert.match(cityWaterSrc, /Math\.hypot\(nx,\s*ny\)\s*<\s*1e-4/, 'city-water CPU 侧缺少 180° 折返边防 NaN 保护');
    assert.match(cityWaterSrc, /length\(width\)\s*>\s*1e-5/, 'city-water GLSL 缺少零长度法线保护');

    const timelineSrc = fs.readFileSync(path.join(ENGINE_DIR, 'app/timeline.js'), 'utf8');
    assert.match(timelineSrc, /inReign\(startYear\)/, 'timeline 缺少已亡政权奇观在位年代窗校验');
    assert.match(timelineSrc, /setSurfaceMaskEnabled\(false\)/, 'closeTl 缺少无条件恢复地表遮罩');

    const homeSrc = fs.readFileSync(path.join(ENGINE_DIR, 'app/home.js'), 'utf8');
    assert.match(homeSrc, /:scope\s*>\s*details\.pol-proposal/, 'home.js 文化库自定义政体表单缺少精确直系子项选择器');
});

// ---------- 战区 B + 第 46 轮：极端参数多随机种子模糊压测 ----------

let engineLoaded = false;
function ensureEngine() {
    if (!engineLoaded) {
        run.loadEngine();
        engineLoaded = true;
    }
}

function assertFiniteTypedArray(arr, label) {
    assert.ok(arr && arr.length > 0, `${label} 为空`);
    for (let i = 0; i < arr.length; i++) {
        assert.ok(Number.isFinite(arr[i]), `${label}[${i}] 出现非有限值: ${arr[i]}`);
    }
}

function assertWorldInvariants(world, label, opts = {}) {
    assert.ok(world && world.P && world.Cl && world.Hy && world.Cv && world.Hc, `${label}: 缺少核心世界结构`);
    assertFiniteTypedArray(world.P.elev, `${label}.P.elev`);
    assertFiniteTypedArray(world.Cl.Tann, `${label}.Cl.Tann`);
    assertFiniteTypedArray(world.Cl.Pann, `${label}.Cl.Pann`);
    assertFiniteTypedArray(world.Hy.q, `${label}.Hy.q`);

    if (opts.expectCivs) {
        assert.ok(Array.isArray(world.Cv.cultures) && world.Cv.cultures.length > 0, `${label}: 碎岛保底失效，生成了 0 个文明`);
    }

    const countries = world.Cv.countries || [];
    const nonProtVassals = new Int32Array(countries.length);
    for (let i = 0; i < countries.length; i++) {
        const c = countries[i];
        if (!c) continue;
        if (c.liege >= 0) {
            assert.ok(c.liege < countries.length && c.liege !== i, `${label}: 国家 ${i} 宗主越界或自指 (${c.liege})`);
            if (!c.protectorate && c.vassalKind !== 'protectorate') nonProtVassals[c.liege]++;
        }
        if (!opts.magic) {
            assert.notEqual(c.regime, 'mage', `${label}: 非魔法世界出现魔法政体 mage`);
            assert.notEqual(c.institution, 'mage', `${label}: 非魔法世界出现魔法制度 mage`);
        }
    }
    for (let i = 0; i < countries.length; i++) {
        const c = countries[i];
        if (!c) continue;
        if (c.confederation) {
            assert.ok(!(c.liege >= 0), `${label}: 邦联盟主 ${i} 不应同时为他人附庸`);
            assert.ok(nonProtVassals[i] >= 4, `${label}: 邦联盟主 ${i} 非都护府成员数不足 (${nonProtVassals[i]})`);
        }
        if (c.isElector) {
            assert.ok(c.liege >= 0 && countries[c.liege]?.confederation, `${label}: 选侯 ${i} 宗主不是邦联`);
            assert.ok(!c.protectorate && c.vassalKind !== 'protectorate', `${label}: 都护府 ${i} 不应为选侯`);
        }
    }

    if (world.history && Array.isArray(world.history.polities)) {
        for (const p of world.history.polities) {
            if (!p) continue;
            assert.ok(Number.isFinite(p.born), `${label}: 历史政权 born 非有限`);
            if (p.died !== null && p.died !== undefined) {
                assert.ok(Number.isFinite(p.died) && p.died >= p.born, `${label}: 历史政权 died(${p.died}) < born(${p.born})`);
            }
            if (Array.isArray(p.rulers)) {
                assert.ok(p.rulers.length <= 2005, `${label}: 君主表触发异常暴涨 (${p.rulers.length})`);
                for (let r = 0; r < p.rulers.length; r++) {
                    assert.ok(Number.isFinite(p.rulers[r][0]), `${label}: 君主年份出现 NaN`);
                }
            }
        }
    }
}

test('第46轮模糊压测：8组极端参数星球全管线（地理+社会+政体+历史）零崩溃零NaN零不变量违背', () => {
    ensureEngine();

    const cases = [
        { name: '全陆极端(land=0.99)', seed: 1011, overrides: { land: 0.99, countries: 10 }, magic: false, history: true },
        { name: '极碎岛群(land=0.14,continents=12)', seed: 2027, overrides: { land: 0.14, continents: 12, countries: 8 }, magic: false, history: true, expectCivs: true },
        { name: '极寒雪球星(temp=-18)', seed: 3037, overrides: { temp: -18, countries: 6 }, magic: false, history: true },
        { name: '极热荒漠星(temp=+16,rain=0.25)', seed: 4049, overrides: { temp: 16, rain: 0.25, countries: 8 }, magic: false, history: true },
        { name: '极短历史(endYear=50)', seed: 5051, overrides: { endYear: 50, era: 1, countries: 6 }, magic: false, history: true },
        { name: '高魔世界(magic=true)', seed: 6067, overrides: { countries: 12, endYear: 2200 }, magic: true, history: true },
        { name: '非魔法多国(countries=18)', seed: 7079, overrides: { countries: 18, endYear: 2600 }, magic: false, history: true },
        { name: '高倾角快转星(tilt=42,day=10)', seed: 8089, overrides: { tilt: 42, day: 10, countries: 12, endYear: 2400 }, magic: false, history: true }
    ];

    for (const tc of cases) {
        const w = run.generate(tc.seed, 1, tc.overrides, tc.magic, tc.history);
        assertWorldInvariants(w, tc.name, { magic: tc.magic, expectCivs: tc.expectCivs });
    }
});

test('B-12: 现世编辑 CreationCurrent.prepare 在附庸变动后自动清理零成员孤立邦联、降级1~3成员邦联并移除悬空选侯', () => {
    ensureEngine();
    const world = run.generate(9091, 1, { countries: 12, endYear: 2400 }, false, false);
    const Cv = world.Cv;
    assert.ok(Cv.countries.length >= 6, '测试世界至少需要 6 个国家');

    const W = world.P.W, H = world.P.H, N = W * H;
    const land = new Uint8Array(N);
    for (let i = 0; i < N; i++) {
        land[i] = (world.P.elev[i] > 0 && !(world.Hy && world.Hy.lake[i])) ? 1 : 0;
    }
    const upsample = (coarse, fine) => {
        if (fine && fine.length === N) return Int16Array.from(fine);
        const out = new Int16Array(N);
        for (let y = 0; y < H; y++) {
            for (let x = 0; x < W; x++) {
                out[y * W + x] = coarse[(y >> 1) * Cv.W + (x >> 1)];
            }
        }
        return out;
    };

    // 先在底稿世界 countries 上植入待清理的脏状态
    for (const bc of Cv.countries) {
        delete bc.liege;
        delete bc.confederation;
        delete bc.personalUnion;
        delete bc.isElector;
        delete bc.protectorate;
        delete bc.vassalKind;
    }
    Cv.countries[0].confederation = true;
    Cv.countries[1].liege = 0;
    Cv.countries[1].isElector = true;
    Cv.countries[2].liege = 0;
    Cv.countries[2].isElector = true;
    Cv.countries[3].confederation = true; // 0 附庸的孤立邦联
    Cv.countries[4].isElector = true;     // 无宗主的悬空选侯
    Cv.countries[4].protectorate = true;  // 无宗主的悬空都护府

    const input = {
        name: '测试现世',
        human: {
            W, H, land,
            layers: {
                country: upsample(Cv.country, Cv.countryF),
                province: upsample(Cv.province, Cv.provinceF),
                culture: upsample(Cv.culture, Cv.cultureF),
                language: upsample(Cv.language, Cv.languageF),
                religion: upsample(Cv.religion, Cv.religionF)
            }
        },
        countries: Cv.countries.map((c, i) => ({
            id: i, sourceIndex: i, name: c.name, color: c.color,
            currentLiege: c.liege ?? -1
        })),
        provinces: Cv.provinces.map((p, i) => ({ id: i, sourceIndex: i, name: p.name, country: p.country })),
        cultures: Cv.cultures.map((c, i) => ({ id: i, sourceIndex: i, name: c.name, species: c.species, libraryId: c.lib })),
        languages: Cv.languages.map((l, i) => ({ id: i, sourceIndex: i, name: l.name, culture: l.culture ?? null })),
        religions: Cv.religions.map((r, i) => ({ id: i, sourceIndex: i, name: r.name, lib: r.lib, type: r.type })),
        cities: Cv.cities
            .map((c, i) => ({ id: i, sourceIndex: i, name: c.name, x: c.x / 2, y: c.y / 2, size: c.tier }))
            .filter((c) => {
                const fx = ((Math.floor(c.x * 2) % W) + W) % W;
                const fy = Math.max(0, Math.min(H - 1, Math.floor(c.y * 2)));
                return !!land[fy * W + fx];
            }),
        roads: [],
        waterways: []
    };

    const rebuilt = CreationCurrent.prepare(world, input);
    const rc = rebuilt.countries || rebuilt.Cv?.countries;
    assert.ok(Array.isArray(rc) && rc.length >= 5, '现世重建应返回国家表');
    assert.ok(!rc[0].confederation, '仅 2 个附庸时应解除 0 号的共主邦联标记');
    assert.equal(rc[0].personalUnion, true, '2 个附庸的原邦联应自然降级为联统');
    assert.ok(!rc[1].isElector && !rc[2].isElector, '宗主已不再是邦联时应撤除 1/2 号选侯标记');
    assert.ok(!rc[3].confederation && !rc[3].personalUnion, '0 附庸的 3 号孤立邦联必须彻底清除');
    assert.ok(!rc[4].isElector && !rc[4].protectorate && !rc[4].vassalKind, '无宗主的 4 号悬空选侯/都护府必须彻底清除');
});
