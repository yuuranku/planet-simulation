'use strict';
// 1.7.10 发版前全仓源码审查修复集中回归测试：
// 覆盖 Config 自定义字段白名单与 on=false 校验、WorldAssets 空 MIME 归一化、
// TerrainAnalysis 运行期按实例熔断不误杀重绑实例、Hydro 异常季数组长度不误熔断、
// 无 Hc 世界单图重摇省份治所选定、圣战结算夺地迁都兜底与 Globe 云层 maxTextureSize 契约。
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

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
        ...extra
    };
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    return sandbox;
}

function loadScripts(ctx, relPaths) {
    for (const rel of relPaths) {
        vm.runInContext(fs.readFileSync(path.join(root, rel), 'utf8'), ctx, { filename: rel });
    }
    return ctx;
}

test('Config: decode 过滤未知/越界自定义子键，validateState 拒绝 on=false 下的未知 custom 顶层键', () => {
    const ctx = makeCtx();
    loadScripts(ctx, ['site/engine/core/human-rules.js', 'site/engine/core/military.js', 'site/engine/app/config.js']);

    const base = ctx.Config.defaults();
    const qp = new URLSearchParams(ctx.Config.encode(base));
    const rawU = encodeURIComponent('radius:radiusKm=7000,unknownSub=42,areaPercent=999;plates:plateCount=9999');
    qp.set('x', 'u' + rawU);
    const decoded = ctx.Config.decode(qp.toString());
    assert.ok(decoded, '带 u 段的编码应可解码');
    assert.equal(decoded.custom.radius.v.radiusKm, 7000, '合法范围内字段应保留');
    assert.equal(decoded.custom.radius.v.unknownSub, undefined, '非白名单子字段必须被过滤');
    assert.equal(decoded.custom.radius.v.areaPercent, undefined, '不属于 radius 的其他题目字段必须被过滤');
    assert.equal(decoded.custom.plates.v.plateCount, undefined, '超出 [min, max] 范围的数值必须被过滤');

    // validateState 拒绝未知 custom 顶层键（即使 on: false）
    const stBadOff = ctx.Config.defaults();
    stBadOff.libs = {
        ids: [],
        custom: [
            {
                id: 'c1',
                name: '测试',
                category: 'agrarian',
                mode: 'realistic',
                n: {
                    states: ['秦'],
                    provinces: ['关中'],
                    cities: ['咸阳'],
                    mountains: ['华'],
                    rivers: ['渭'],
                    lakes: ['泽'],
                    seas: ['海'],
                    regions: ['原'],
                    streets: ['坊']
                }
            }
        ]
    };
    stBadOff.rlibs = {
        ids: [],
        custom: [{ id: 'r1', name: '测试教', form: 'folk', names: { heads: ['祭司'], places: ['祠'] } }]
    };
    stBadOff.slibs = { libraries: [] };
    stBadOff.custom = { bogusQuestion: { on: false, v: {} } };
    assert.throws(() => ctx.Config.validateState(stBadOff), /未知自定义设置/);
});

test('WorldAssets.put: 空 MIME Blob 入库自动归一化为 image/png，读回 blob.type 与 meta.mime 一致', async () => {
    const storeMap = new Map();
    const fakeDb = {
        transaction(_name, _mode) {
            const tx = { oncomplete: null, onerror: null, onabort: null };
            const store = {
                put(val, key) {
                    storeMap.set(key, val);
                    const req = { result: key };
                    queueMicrotask(() => tx.oncomplete && tx.oncomplete());
                    return req;
                },
                get(key) {
                    const req = { result: storeMap.get(key) };
                    queueMicrotask(() => tx.oncomplete && tx.oncomplete());
                    return req;
                }
            };
            return Object.assign(tx, { objectStore: () => store });
        }
    };
    const ctx = makeCtx({
        WorldStore: { openDb: async () => fakeDb }
    });
    loadScripts(ctx, ['site/engine/app/world-assets.js']);

    const typeless = new Blob([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])]);
    assert.equal(typeless.type, '');
    const meta = await ctx.WorldAssets.put(typeless);
    assert.equal(meta.mime, 'image/png');
    const loaded = await ctx.WorldAssets.get(meta.hash);
    assert.equal(loaded.type, meta.mime, '读回 Blob.type 必须与 meta.mime 一致以通过 WorldPackage.encode 校验');
});

test('TerrainAnalysis: 运行期实例 A trap 仅通过共享陷阱表熔断同源内核，不误杀已重绑实例 B 的子内核', async () => {
    // 最小合法 WASM 模块，导出 memory + terrain_prepare/terrain_buffer/terrain_analyze（analyze 执行 unreachable trap）
    // 这里用 JS WebAssembly 替身模拟 loaded.instance，拦截 fetch / instantiate
    const exA = {
        memory: new WebAssembly.Memory({ initial: 1 }),
        terrain_prepare: () => 1,
        terrain_buffer: () => 0,
        terrain_analyze: () => {
            throw new WebAssembly.RuntimeError('unreachable');
        }
    };
    const exB = {
        memory: new WebAssembly.Memory({ initial: 1 }),
        flood_prepare: () => 1,
        flood_buffer: () => 0,
        flood_run: () => 0,
        flood_run_masked: () => 0,
        accum_prepare: () => 1,
        accum_buffer: () => 0,
        accum_run: () => 4
    };
    let hydroFloodSource = 'js';
    const server = http.createServer((req, res) => {
        res.writeHead(200, { 'Content-Type': 'application/octet-stream' });
        res.end(Buffer.from([0, 97, 115, 109, 1, 0, 0, 0]));
    });
    await new Promise((r) => server.listen(0, '127.0.0.1', r));
    try {
        class HTMLScriptElement {
            constructor(src) {
                this.src = src;
            }
        }
        const FakeWA = {
            Memory: WebAssembly.Memory,
            RuntimeError: WebAssembly.RuntimeError,
            async instantiate() {
                return { instance: { exports: exA } };
            }
        };
        const ctx = makeCtx({
            fetch,
            WebAssembly: FakeWA,
            HTMLScriptElement,
            document: {
                currentScript: new HTMLScriptElement(
                    `http://127.0.0.1:${server.address().port}/terrain-analysis.js?build=1710`
                )
            },
            Hydro: {
                bindPriorityFlood(inst) {
                    hydroFloodSource = inst.exports === exB ? 'wasmB' : 'wasmA';
                },
                bindPriorityFloodFallback() {
                    hydroFloodSource = 'js';
                }
            }
        });
        loadScripts(ctx, ['site/engine/app/terrain-analysis.js']);
        await ctx.TerrainAnalysis.ready();
        assert.equal(hydroFloodSource, 'wasmA');

        // 外部将 Hydro 重绑到健康实例 B
        ctx.Hydro.bindPriorityFlood({ exports: exB });
        assert.equal(hydroFloodSource, 'wasmB');

        // 触发 TerrainAnalysis 在实例 A 上的运行期 trap，应降级回 JS 返回正确结果，但不应无条件调用 bindPriorityFloodFallback 误杀实例 B
        const out = ctx.TerrainAnalysis.analyze({ W: 4, H: 2, terrain: new Float32Array([-1, 1, 2, -2, 3, -1, 0, 5]) });
        assert.equal(out.landN, 4);
        assert.equal(hydroFloodSource, 'wasmB', '已重绑到实例 B 的子内核不得被实例 A 的 trap 一刀切误降级');
    } finally {
        server.close();
    }
});

test('Hydro.accumulateRunoff: 异常季数组长度安全回退 JS 且不误熔断健康 WASM 实例', () => {
    const ctx = makeCtx({
        Noise: {
            mulberry32: () => () => 0.5,
            setCoastWarp() {},
            bindTerrain() {},
            coastSurface: () => 0,
            surface: () => 0
        },
        Climate: { waterYear: () => 0 }
    });
    loadScripts(ctx, ['site/engine/core/hydro.js']);

    let wasmCalls = 0;
    const mem = new WebAssembly.Memory({ initial: 1 });
    const fakeExports = {
        memory: mem,
        accum_prepare: () => {
            wasmCalls++;
            return 1;
        },
        accum_buffer: (slot) => slot * 64,
        accum_run: (nS) => {
            // 简单把 slot 3 (order) 填 0..3，slot 6 (basin) 填 0..3
            new Int32Array(mem.buffer, 3 * 64, 4).set([0, 1, 2, 3]);
            new Int32Array(mem.buffer, 6 * 64, 4).set([0, 1, 2, 3]);
            return 4;
        }
    };
    ctx.Hydro.bindRunoff({ exports: fakeExports });

    const down = new Int32Array([-1, 0, 1, -1]);
    const ocean = new Uint8Array([1, 0, 0, 1]);
    const cut = new Uint8Array(4);

    // 传入一个季节长度不等于 N=4 的异常数组（如 length=6），不应进入 WASM .set 抛 RangeError 熔断 fakeExports
    const badSeason = new Float32Array(6);
    assert.doesNotThrow(() => {
        ctx.Hydro.accumulateRunoff(down, ocean, cut, new Float32Array([1, 2, 3, 4]), [badSeason]);
    });
    assert.equal(wasmCalls, 0, '异常长度季数组应在进入 WASM 前被拦截回退');

    // 随后正常长度调用仍应命中健康 WASM 实例（未被误熔断）
    ctx.Hydro.accumulateRunoff(down, ocean, cut, new Float32Array([1, 2, 3, 4]), [new Float32Array([1, 1, 1, 1])]);
    assert.equal(wasmCalls, 1, '健康 WASM 实例应保持绑定未被误熔断');
});

test('源码契约: 无 Hc 单图重摇省治选定、圣战夺地迁都兜底与 Globe 云层 maxTextureSize 保护齐全', () => {
    const workerBody = fs.readFileSync(path.join(root, 'src/sim/parts/worker/03-body.ts'), 'utf8');
    assert.ok(
        workerBody.includes('pv.seat = bestIdx'),
        '无 Hc 单图重摇省份分支必须在 bindProvinceSeats 前选定 pv.seat'
    );

    const polityBody = fs.readFileSync(path.join(root, 'src/society/parts/polity/14-body.ts'), 'utf8');
    assert.ok(
        polityBody.includes('const prevO = owner[w.target]') && polityBody.includes("moveCapital(prevO, y, 'sack')"),
        'holyWars.settle 夺地后必须检查原属国迁都/灭国兜底'
    );

    const cloudsSrc = fs.readFileSync(path.join(root, 'src/globe/globe-clouds.js'), 'utf8');
    assert.ok(
        cloudsSrc.includes('maxTextureSize') && cloudsSrc.includes('finally{bitmap.close();}'),
        '云层贴图应支持 maxTextureSize 降采样并在 finally 关闭 bitmap'
    );
});
