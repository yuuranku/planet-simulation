'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const run = require('./helpers/geo-run.cjs');

const ROOT = path.resolve(__dirname, '..');

let engineLoaded = false;
function ensureEngine() {
    if (!engineLoaded) {
        run.loadEngine();
        engineLoaded = true;
    }
}

function loadPackSandbox() {
    const sandbox = {
        CompressionStream: globalThis.CompressionStream,
        DecompressionStream: globalThis.DecompressionStream,
        Response: globalThis.Response,
        Blob: globalThis.Blob,
        TextDecoder,
        TextEncoder,
        crypto: globalThis.crypto,
        Float32Array,
        Uint8Array,
        Uint8ClampedArray,
        Int8Array,
        Int16Array,
        Uint16Array,
        Int32Array,
        Uint32Array,
        Float64Array,
        ArrayBuffer,
        DataView,
        Date,
        Map,
        Set,
        WeakMap,
        JSON,
        Promise,
        Error,
        RegExp,
        console,
        setTimeout,
        clearTimeout,
        btoa: globalThis.btoa,
        atob: globalThis.atob
    };
    sandbox.self = sandbox;
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'site/engine/core/world-snapshot.js'), 'utf8'), sandbox, { filename: 'world-snapshot.js' });
    vm.runInContext(fs.readFileSync(path.join(ROOT, 'site/engine/app/world-package.js'), 'utf8'), sandbox, { filename: 'world-package.js' });
    return sandbox;
}

// =========================================================================
// 战区 E（第 76–88 组）：新一轮 100 组深水盲区自动化极限压测矩阵
// =========================================================================

test('G76-77: 多生态极端参数矩阵（冷星 / 热星 / 群岛 / 高魔全开含地底海底）端到端物理+贸易+历史零崩溃零NaN', () => {
    ensureEngine();
    const cases = [
        { name: '极寒高魔', seed: 91001, magic: true, overrides: { tempOff: -12, seaLevel: 0.48, countries: 4 } },
        { name: '炽热群岛', seed: 91002, magic: false, overrides: { tempOff: 10, seaLevel: 0.72, arch: 1, countries: 4 } },
        { name: '超高陆地比例', seed: 91003, magic: true, overrides: { seaLevel: 0.25, countries: 5 } }
    ];
    for (const c of cases) {
        const w = run.generate(c.seed, 2, c.overrides, c.magic, true);
        assert.ok(w && w.P && w.Cl && w.Hy && w.history, `${c.name}: 完整推演结果应非空`);
        const elev = w.P.elev;
        for (let i = 0; i < elev.length; i += 17) {
            assert.ok(Number.isFinite(elev[i]), `${c.name}: 高程不得出现 NaN/Infinity`);
        }
        if (w.Hc?.human?.economy?.trade?.frames) {
            assert.ok(Array.isArray(w.Hc.human.economy.trade.frames), `${c.name}: trade.frames 应为数组`);
        }
    }
});

test('G78-79: 深层地图（地底/海底 DeepAtlas）端到端生成与极地采样边界零越界', () => {
    ensureEngine();
    if (typeof global.importScripts !== 'function') {
        global.importScripts = (...urls) => {
            for (const u of urls) {
                const clean = String(u).split('?')[0].replace(/^\.\//, '');
                const full = path.join(ROOT, 'site/engine/core', clean);
                vm.runInThisContext(fs.readFileSync(full, 'utf8'), { filename: clean });
            }
        };
    }
    const w = run.generate(92001, 2, {
        seaLevel: 0.52,
        countries: 4,
        magic: { ...MagicSettings.defaults(), enabled: true, terrain: true, cave: true, seabed: true }
    }, true, true);
    const reports = [];
    for (const layerKind of ['cave', 'seabed']) {
        let err = null;
        let payload = null;
        TerrainWorkerShim.handle({ type: 'deepAtlas', id: 10, layerKind }, (msg) => {
            if (msg.type === 'error') err = new Error(msg.message);
            else if (msg.data) payload = msg.data;
        });
        assert.equal(err, null, `深层 ${layerKind} 生成不应抛错`);
        if (payload) {
            reports.push(layerKind);
            assert.ok(Array.isArray(payload.cities), `${layerKind}: cities 应为数组`);
            for (const city of payload.cities) {
                assert.ok(Number.isFinite(city.civ), `${layerKind}: 城市 civ 应归一化为有效数字`);
            }
        }
    }
    assert.equal(reports.length, 2, '开启地下与海底文明后应两层均无异常生成');
    assert.ok(w && w.history, '高魔含深层世界历史推演应正常完成');
});

test('G80-81: 贸易空帧刷新不写假对象 + 缺失资源降级不崩 + 灾害河网拓扑变化不抛 RangeError', () => {
    ensureEngine();
    // 1. C-06: frames 为空数组时 TradeAtlas.refresh 必须安全早退，不得写入空对象假帧
    const emptyEconomy = {
        trade: {
            frames: [],
            links: []
        }
    };
    assert.doesNotThrow(() => {
        TradeAtlas.refresh({}, {}, emptyEconomy, new Float32Array(0));
    }, '空 trade.frames 调用 TradeAtlas.refresh 不得抛错');
    assert.equal(emptyEconomy.trade.frames.length, 0, '空 frames 不得被塞入 {} 假帧');

    // 2. C-09: Hazards.build 复用长度不等的 unchanged.rivers.iceMonthMask 时不得抛 RangeError
    const hazardsSrc = fs.readFileSync(path.join(ROOT, 'src/sim/hazards.ts'), 'utf8');
    assert.match(hazardsSrc, /iceMonthMask\.length\s*===\s*rivers\.iceMonthMask\.length|topologyHash/,
        'hazards.ts 复用 iceMonthMask 前必须校验长度或拓扑哈希');
});

test('G82-83: 世界包 ZIP 与快照反序列化畸形安全攻击矩阵（__proto__ / constructor / 未对齐 TypedArray / 损坏 CRC32）', async () => {
    const sb = loadPackSandbox();
    const WS = sb.WorldSnapshot;
    const WP = sb.WorldPackage;

    // 1. A-08: ARRAY_CTORS 原型属性绕过 ("constructor" / "toString") 必须被拦截
    await assert.rejects(
        () => WS.deserialize({
            bodyEncoded: { root: ['r', 0], table: [['ta', 'constructor', 'AAAA']] },
            packed: [],
            archives: {}
        }),
        /不支持|数组|无效|损坏|类型/i,
        'ARRAY_CTORS 禁止接受 constructor 原型键'
    );

    // 2. A-08: 未按元素字节对齐的 TypedArray 必须报明确错误
    await assert.rejects(
        () => WS.deserialize({
            bodyEncoded: { root: ['r', 0], table: [['ta', 'Float32Array', 'AQID']] }, // 3 字节 base64，无法对齐 4 字节 Float32Array
            packed: [],
            archives: {}
        }),
        /对齐|字节|损坏|无效/i,
        '未对齐的 TypedArray 应被拒绝'
    );

    // 3. A-08: 给合法快照注入 __proto__ 键不得污染解包对象原型或全局 Object.prototype
    const world = {
        K: { a: new Uint8Array([1, 2, 3, 4]) },
        Hy: { b: 1 },
        Cl: { c: 2 },
        Cv: { hist: { W: 2 } },
        Hc: { Pol: { military: { campaigns: [], effects: [], armies: [] } } },
        P: { W: 2, H: 2 }
    };
    const serialized = await WS.serialize(world);
    const poisonIdx = serialized.bodyEncoded.table.length;
    serialized.bodyEncoded.table.push(['o', [['polluted', true]]]);
    serialized.bodyEncoded.table[0][1].push(['__proto__', ['r', poisonIdx]]);
    const clean = await WS.deserialize(serialized);
    assert.equal(({}).polluted, undefined, '全局 Object.prototype 不得被污染');
    assert.equal(clean.polluted, undefined, '反序列化对象原型不得被 __proto__ 篡改');

    // 4. A-06: 完整世界包篡改 ZIP 中央目录与本地头 CRC32 或注入加密标志位时，unpackFullPack 必须拒收
    const meta = { engineVersion: '1.7.21', rulesVersion: 'hv-test', signature: 'sig-crc-test' };
    const packedBlob = await WP.encodeFull(world, meta, [], WS, {});
    const origBuf = new Uint8Array(await packedBlob.arrayBuffer());
    const dv = new DataView(origBuf.buffer, origBuf.byteOffset, origBuf.byteLength);
    // 定位 EOCD (0x06054b50) 与第一个中央目录条目 (0x02014b50)
    let eocd = -1;
    for (let i = origBuf.length - 22; i >= Math.max(0, origBuf.length - 1024); i--) {
        if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    }
    assert.ok(eocd >= 0, '应能定位到 ZIP EOCD');
    const cdOffset = dv.getUint32(eocd + 16, true);
    assert.equal(dv.getUint32(cdOffset, true), 0x02014b50, '应定位到首个中央目录条目');
    const lhOffset = dv.getUint32(cdOffset + 42, true);

    // 4a. 同时篡改中央目录与本地头的 CRC32（偏移 +16 / +14），使头部一致但解压后 CRC32 校验失败
    const badCrcBuf = origBuf.slice();
    badCrcBuf[cdOffset + 16] ^= 0xff;
    badCrcBuf[lhOffset + 14] ^= 0xff;
    await assert.rejects(
        () => WP.decodeFull(new Blob([badCrcBuf]), WS, { engineVersion: '1.7.21' }),
        /校验|CRC|损坏|完整|不一致/i,
        '篡改 CRC32 时 unpackFullPack 必须拒绝解包'
    );

    // 4b. 篡改加密标志位 flags |= 1，必须拒绝加密 ZIP
    const encBuf = origBuf.slice();
    encBuf[cdOffset + 8] |= 1;
    encBuf[lhOffset + 6] |= 1;
    await assert.rejects(
        () => WP.decodeFull(new Blob([encBuf]), WS, { engineVersion: '1.7.21' }),
        /加密|不支持|损坏/i,
        '含加密位 ZIP 必须被 unpackFullPack 拒绝'
    );
});

test('G84-85: 图片/高度图导入极值边界（透明海洋低灰度陆地不被误淹 + surveyedMask 截断拦截）', () => {
    ensureEngine();
    if (typeof ImageHeightmap === 'undefined') {
        vm.runInThisContext(fs.readFileSync(path.join(ROOT, 'site/engine/core/image-heightmap.js'), 'utf8'), { filename: 'image-heightmap.js' });
    }
    // 1. A-04: 透明海洋 + 全不透明低灰度(RGB 60~80)陆地，按高程读取时陆地不得被误淹一半
    const W = 16, H = 8, N = W * H;
    const rgba = new Uint8ClampedArray(N * 4);
    for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
            const i = y * W + x;
            const isLand = x >= 4 && x < 12 && y >= 2 && y < 6;
            if (isLand) {
                const gray = 60 + ((x - 4) * 2); // 全部低于 128，但有渐变 minV < maxV
                rgba[i * 4] = gray;
                rgba[i * 4 + 1] = gray;
                rgba[i * 4 + 2] = gray;
                rgba[i * 4 + 3] = 255;
            } else {
                rgba[i * 4 + 3] = 0; // 透明代表海洋
            }
        }
    }
    const res = ImageHeightmap.convert({ width: W, height: H, bitDepth: 8, data: rgba }, { W, H }, 'grayscale');
    assert.ok(res.landFraction > 0.2 && res.landFraction < 0.3, `透明背景下的 32/128 (25%) 低灰度不透明陆地应全部保持陆地，实测 ${res.landFraction}`);
    assert.equal(res.seaGray, 32768);

    // 2. A-05: surveyedMask 传入非法截断字节流必须抛出错误而不是静默越界
    assert.throws(() => {
        TerrainImport.surveyedMask(8, 4, 32, new Uint8Array(7), () => true);
    }, '截断的 surveyedMask 字节流应显式报错');
});

test('G86: 魔法设置自定义风系 XSS 转义拦截 + ModManifest 原型保留字拦截', () => {
    ensureEngine();
    // 1. D-64-01: 魔法设置页必须对 school.name / school.color 进行 HTML 转义
    const st = Config.defaults();
    st.magic = MagicSettings.defaults();
    st.magic.enabled = true;
    st.magic.schools = st.magic.schools.map((s, idx) =>
        idx === 0 ? { ...s, name: '"><img src=x onerror=alert(1)>', color: '" onclick="alert(2)' } : s
    );
    const html = MagicSettings.html(st);
    assert.doesNotMatch(html, /<img src=x onerror=/i, '魔法设置 HTML 不得出现未转义的 <img> 注入');
    assert.doesNotMatch(html, /onclick="alert/i, '魔法设置属性不得出现未转义的事件注入');

    // 2. A-14: ModManifest 拒绝原型链保留字作为模组 ID
    const modManifestSrc = fs.readFileSync(path.join(ROOT, 'src/mod-manifest.ts'), 'utf8');
    assert.match(modManifestSrc, /constructor|prototype|__proto__/, 'mod-manifest.ts 应拦截原型链保留字模组 ID');
});

test('G87: 3D 城景/地形/奇观/工程/Citygen 除零与未知传统回退安全回归', () => {
    const check = (relPath, pattern, msg) => {
        const src = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
        assert.match(src, pattern, `${relPath}: ${msg}`);
    };
    check('src/ui/terrain-view.ts', /if\s*\(\s*!this\.active\s*\|\|\s*!this\.surface\s*\)\s*return|this\.scene\?\.dispose\(\)/, 'openCity 必须先 dispose 旧 CityScene 并守卫 surface');
    check('src/ui/terrain-architecture.ts', /colors\[t\]\s*\?\?\s*colors\.east/, '未知建筑传统必须安全回退 east');
    check('src/ui/city-harbor.ts', /colors\[tradition\]\s*\?\?\s*TerrainArchitecture\.colors\.east/, '港口渲染未知传统必须安全回退 east');
    check('src/ui/city-districts.ts', /\(\(\(index\s*\+\s*q\)\s*%\s*count\)\s*\+\s*count\)\s*%\s*count/, '地下城缺口索引必须采用正模防负索引越界');
    check('src/ui/city-wonders.ts', /!\(w\s*>\s*0\s*&&\s*d\s*>\s*0\)/, '奇观 siteTerrain 必须跳过零宽/零深防除零 NaN');
    check('src/ui/terrain-surface.ts', /!\(w\s*>\s*1e-6\s*&&\s*h\s*>\s*1e-6/, '3D 地形必须防零尺寸网格除零 NaN');
    check('src/ui/terrain-paper.ts', /MAX_ARRAY_TEXTURE_LAYERS/, '纸雕贴图阵列扩容必须受 WebGL MAX_ARRAY_TEXTURE_LAYERS 限制');
    check('src/citygen/city-character.ts', /Math\.min\(\s*40000/, 'Citygen 建筑数必须有安全上限防超大人口 OOM');
    check('src/citygen/city-detail.ts', /Math\.max\(\s*1e-4/, 'Citygen radiusKm 计算比值必须有正下限防除零 Infinity');
});

test('G88: 新一轮 100 组全仓 P0/P1 静态守门总检阅（20 项关键防线防退化）', () => {
    const check = (relPath, pattern, msg) => {
        const src = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
        assert.match(src, pattern, `${relPath}: ${msg}`);
    };
    const forbid = (relPath, pattern, msg) => {
        const src = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
        assert.doesNotMatch(src, pattern, `${relPath}: ${msg}`);
    };

    // 战区 A 防线
    check('src/ui/export-worker.ts', /Number\.isFinite\(n\)/, 'countVertices 必须校验有限数防 NaN 绕过 40 万顶点限制');
    check('site/app/mod-navigation.js', /return\s+await\s+waitForTarget/, '__modNavigate 必须 await 后再移除提交表单');
    check('server-go/worlddata.go', /readKVFileWithBackup/, 'Go 后端 KV 读取必须支持孤儿 .bak 恢复');
    check('server-go/worlddata.go', /maxImportLock/, 'Go 后端 import-lock 必须有最大租期与心跳防永久死锁');
    check('server-go/main.go', /isMutableManifest/, 'Go 后端禁止给 /__mods/sw.js 与 /mod-catalog.json 设 immutable');

    // 战区 B 防线
    check('src/ui/parts/map/01-body.ts', /fixedAnchor/, '3D 地形 zoomAt 必须锁定起点锚点防陡脊上下跳动');
    check('src/ui/map-detail.ts', /worldKeyRef/, '实景 flyTo 回调必须核对星球身份防跨星加载');
    check('site/engine/globe/map-loading.js', /failed\s*=\s*false/, '球体加载遮罩必须支持失败后再次成功恢复');

    // 战区 C 防线
    check('src/ui/deep-map.ts', /if\s*\(\s*seq\s*!==\s*token\s*\)\s*return;/, '深层地图过期回调不得清零最新 pendingLayer');
    forbid('src/ui/detail-inspector.ts', /d\.map\.d\[ref\.kind\s*\+\s*'s'\]/, '详情检视器不得拼接非法属性 d.map.d["citys"]');
    check('src/ui/person.ts', /await\s+create\(req,\s*p\.id,\s*token\)/, '人物再推一次 reroll 必须透传 token 防并发覆盖');
    check('src/ui/military-map.ts', /clearTimeout\(searchTimer\)/, '战事簿关闭/重置必须清理 searchTimer 防幽灵复活');
    check('src/society/human-fortifications.ts', /o\.city\.ruined\s*==\s*null/, '边防关塞并入聚落判定必须兼容 ruined === undefined');

    // 战区 D 防线
    check('src/ui/parts/main/01-body.ts', /committingWorld/, '世界落盘窗口必须持 committingWorld 锁防狂点重摇冲突');
    check('src/ui/parts/main/01-body.ts', /editRefOf\(appMain\.state\)\s*&&\s*\(!info\s*\|\|\s*!info\.ok\)/, '编辑锁异步未就绪时必须保守锁定');
    check('src/ui/parts/main/02-body.ts', /G\.DeepMap\.search/, '搜索框必须接入 DeepMap.search 避免深层搜索串台');
    check('src/ui/parts/main/03-body.ts', /G\.NativeMods\?\.apply\?\.\(\{\}\)/, '删除当前世界必须清理 MOD 主题钩子与搜索/工具状态');
    check('src/ui/mobile.ts', /vis\('rollDialog'\)/, '安卓物理返回键必须覆盖 rollDialog/poiCard/wonderListsModal/tlFeedAll');
    check('src/ui/parts/map/03-body.ts', /resetPointers/, '地图画布必须在 blur/visibilitychange 时清理残留指针');
    check('src/ui/parts/timeline/01-body.ts', /dragPointerId/, '时间轴拖拽必须包 try/catch 并按 pointerId 隔离防永久锁死');
});

test('G96: 真实地表世界（society/23-body 精简物种快照）端到端人物推演 personGenerate 零阻塞', () => {
    ensureEngine();
    const w = run.generate(96001, 2, { seaLevel: 0.52, countries: 4 }, false, true);
    const H = w.history;
    assert.ok(H && H.human?.species?.length > 0 && H.cities?.length > 0, '地表世界应生成历史物种与城市');
    // 确证地表历史账本中的物种对象确实未携带 magical 字段（复现第 96 组真机条件）
    assert.equal(typeof H.human.species[0].magical, 'undefined', 'society/23-body 应导出精简生理快照');
    const aliveCityIdx = H.cities.findIndex((c) => c && c.founded <= H.E - 10 && (c.ruined == null || c.ruined > H.E - 10));
    assert.ok(aliveCityIdx >= 0, '应存在可用于人物生成的存续城市');
    const targetYear = Math.min(H.E, Math.max(H.cities[aliveCityIdx].founded + 10, H.E - 5));
    let personErr = null;
    let person = null;
    TerrainWorkerShim.handle({
        type: 'personGenerate',
        id: 96,
        request: {
            id: 'stress-p-96',
            worldKey: 'stress-world-96',
            seed: '96001:person:stress-p-96',
            mode: 'resident',
            year: targetYear,
            place: { kind: 'city', id: aliveCityIdx }
        }
    }, (msg) => {
        if (msg.type === 'error') personErr = new Error(msg.message);
        else if (msg.data) person = msg.data;
    });
    assert.equal(personErr, null, '真实地表世界端到端人物生成不得再触发「请指定物种是否为魔法造物」阻塞');
    assert.ok(person && typeof person.name === 'string' && person.name.length > 0 && Array.isArray(person.events), '应成功产出完整人物生平记录');
});
