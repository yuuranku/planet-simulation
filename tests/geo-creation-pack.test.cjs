'use strict';
const assert = require('node:assert/strict');
const test = require('node:test');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

global.self = global.window = global;
const engine = path.resolve(__dirname, '../site/engine');
for (const file of ['core/creation.js', 'app/world-package.js']) {
    vm.runInThisContext(fs.readFileSync(path.join(engine, file), 'utf8'), { filename: file });
}

const W = 64,
    H = 32,
    end = W * H * 4;
const columns = {
    geoRockIdx: Int32Array,
    geoRockVal: Uint8Array,
    geoOreIdx: Int32Array,
    geoOreKind: Uint8Array,
    geoOreGrade: Uint8Array,
    geoSpringIdx: Int32Array,
    geoSpringFlow: Uint16Array,
    geoWadiAnchors: Float32Array,
    geoWadiMode: Uint8Array
};

function sample() {
    const doc = Creation.newDoc({ W, H, seed: 81 });
    doc.geoEditMeta.rev = 5;
    return Object.assign(doc, {
        geoRockIdx: Int32Array.of(0, 4, end - 1),
        geoRockVal: Uint8Array.of(0, 3, 255),
        geoOreIdx: Int32Array.of(6, 6, 6, 19),
        geoOreKind: Uint8Array.of(0, 2, 4, 1),
        geoOreGrade: Uint8Array.of(0, 129, 255, 254),
        geoSpringIdx: Int32Array.of(1, 41),
        geoSpringFlow: Uint16Array.of(257, 65535),
        geoWadiAnchors: Float32Array.of(0, 0.25, 0.5, 0.625, 1, 1),
        geoWadiMode: Uint8Array.of(0, 1, 2)
    });
}

function split(bytes) {
    const length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(4);
    const head = JSON.parse(new TextDecoder().decode(bytes.subarray(8, 8 + length)));
    return { head, payload: bytes.subarray((length + 15) & ~7) };
}

// 单独改写布局表以模拟导入损坏的文件，绕开导出端的正常校验。
function rewrite(bytes, change) {
    const { head, payload } = split(bytes);
    change(head, (name) => head.arrays.find((a) => a.name === name));
    const json = new TextEncoder().encode(JSON.stringify(head));
    const offset = (json.length + 15) & ~7;
    const altered = new Uint8Array(offset + payload.length);
    altered.set(bytes.subarray(0, 4));
    new DataView(altered.buffer).setUint32(4, json.length);
    altered.set(json, 8);
    altered.set(payload, offset);
    return altered;
}

test('空地理块绑定两倍物理网格，旧底稿没有地理字段仍能加载和推演', () => {
    const doc = Creation.newDoc({ W, H, seed: 81 });
    const fresh = Creation.unpack(Creation.pack(doc));
    assert.deepEqual(fresh.geoEditMeta, { version: 1, W: W * 2, H: H * 2, rev: 0 });
    for (const [key, Ctor] of Object.entries(columns)) {
        assert.ok(fresh[key] instanceof Ctor);
        assert.equal(fresh[key].byteLength, 0);
        delete doc[key];
    }
    delete doc.geoEditMeta;
    doc.terrain[9] = 1024;
    const old = Creation.pack(doc);
    assert.ok(split(old).head.arrays.every((a) => !a.name.startsWith('geo')));
    const restored = Creation.validate(Creation.unpack(old));
    assert.equal(restored.terrain[9], 1024);
    assert.equal(Creation.engineInput(restored).seed, 81);
    assert.equal(Creation.natureConfigKey({}), Creation.natureConfigKey({ geoV: 1, geoEditRev: 0 }));
    assert.notEqual(Creation.natureConfigKey({}), Creation.natureConfigKey({ geoV: 2 }));
    assert.notEqual(Creation.natureConfigKey({ geoV: 2 }), Creation.natureConfigKey({ geoV: 2, geoEditRev: 1 }));
});

test('同格多矿种、擦除和禁生、泉流与归一化河段锚点逐字节往返，推演入口独立复制', () => {
    const doc = sample();
    const pack = Creation.pack(doc);
    const { head } = split(pack);
    const restored = Creation.validate(Creation.unpack(pack));
    const first = Creation.engineInput(restored);
    const second = Creation.engineInput(restored, { current: true });
    assert.deepEqual(first.geoEditMeta, doc.geoEditMeta);
    first.geoEditMeta.rev++;
    assert.equal(restored.geoEditMeta.rev, 5);
    assert.equal(second.geoEditMeta.rev, 5);
    for (const [key, Ctor] of Object.entries(columns)) {
        assert.equal(Object.hasOwn(head.meta, key), false, '二进制列不能重复写入 JSON');
        assert.equal(head.arrays.filter((a) => a.name === key && a.type === Ctor.name).length, 1);
        assert.ok(restored[key] instanceof Ctor);
        assert.deepEqual(new Uint8Array(restored[key].buffer), new Uint8Array(doc[key].buffer));
        assert.deepEqual(first[key], doc[key]);
        first[key][0]++;
        assert.deepEqual(restored[key], doc[key]);
        assert.deepEqual(second[key], doc[key]);
    }
    assert.deepEqual([...restored.geoOreGrade], [0, 129, 255, 254]);
    assert.deepEqual(Creation.pack(restored), pack);
});

test('底稿校验、导出与编辑态推演拒绝缺版本的残留列、重复、乱序、越界、列长不符与无效锚点', () => {
    for (const change of [
        (d) => delete d.geoEditMeta,
        (d) => delete d.geoOreGrade,
        (d) => d.geoEditMeta.W--,
        (d) => d.geoEditMeta.version++,
        (d) => (d.geoEditMeta.rev = -1),
        (d) => (d.geoRockIdx[1] = 0),
        (d) => (d.geoRockVal[1] = 9),
        (d) => (d.geoOreIdx[3] = 5),
        (d) => (d.geoOreIdx[0] = -1),
        (d) => (d.geoOreKind[2] = d.geoOreKind[1]),
        (d) => (d.geoOreKind[1] = 5),
        (d) => (d.geoOreGrade = Uint8Array.of(5)),
        (d) => (d.geoSpringIdx[1] = end),
        (d) => (d.geoSpringFlow = Uint8Array.of(10, 22)),
        (d) => (d.geoWadiAnchors[1] = NaN),
        (d) => (d.geoWadiAnchors[0] = -1),
        (d) => (d.geoWadiMode[0] = 3)
    ]) {
        const doc = sample();
        change(doc);
        assert.throws(() => Creation.validate(doc), /地理底稿/, String(change));
        assert.throws(() => Creation.pack(doc), /地理底稿/, String(change));
        assert.throws(() => Creation.engineInput(doc), /地理底稿/, String(change));
    }
});

test('导入时拦截损坏布局、越界索引和重复矿种，不让导出前校验替代读取校验', () => {
    const good = Creation.pack(sample());
    for (const change of [
        (h) => delete h.meta.geoEditMeta,
        (h) => (h.meta.geoEditMeta.rev = -1),
        (h, col) => (col('geoOreKind').name = 'geoOreIdx'),
        (h, col) => (col('geoOreKind').off = col('geoOreIdx').off),
        (h, col) => (col('geoOreKind').type = 'Int8Array'),
        (h, col) => (col('geoSpringFlow').len = 0x7fffffff),
        (h, col) => col('geoWadiAnchors').off++,
        (h, col) => (col('geoWadiMode').len = 2)
    ])
        assert.throws(() => Creation.unpack(rewrite(good, change)), /底稿/, String(change));
    for (const [key, index, value] of [
        ['geoSpringIdx', 1, end],
        ['geoOreKind', 1, 0],
        ['geoWadiAnchors', 0, Infinity]
    ]) {
        const corrupt = good.slice();
        const { head, payload } = split(corrupt);
        const entry = head.arrays.find((a) => a.name === key);
        new columns[key](payload.buffer, payload.byteOffset + entry.off, entry.len)[index] = value;
        assert.throws(() => Creation.unpack(corrupt), /地理底稿/);
    }
    assert.throws(() => Creation.unpack(good.slice(0, -8)), /底稿/);
});

test('世界 ZIP 连同创作地理块与合法矿带改名导入，非法改名在写入资源前拒绝', async () => {
    const bytes = Creation.pack(sample());
    const blob = new Blob([bytes], { type: 'application/octet-stream' });
    const digest = async (value) =>
        crypto
            .createHash('sha256')
            .update(new Uint8Array(await value.arrayBuffer()))
            .digest('hex');
    const hash = await digest(blob);
    const version = { engineVersion: '1.7.1', rulesVersion: 'geo-test' };
    const state = { seed: 81, gv: 2, creation: { pack: { hash, mime: blob.type, byteLength: blob.size }, rev: 5 } };
    const stored = new Map();
    const assets = { digest, get: async () => blob, put: async (value, key) => stored.set(key, value) };
    const options = {
        ...version,
        assets,
        validateState: (s) => assert.equal(s.creation.pack.hash, hash),
        validatePeople: (people) => assert.equal(people.length, 0)
    };
    const roundtrip = async (names) => {
        const zip = await WorldPackage.encode({ ...version, state, markers: [], people: [], names }, assets);
        return WorldPackage.decode(zip, options);
    };
    const names = { 'mineral:m_01a7z4': '白云铁岭' };
    const decoded = await roundtrip(names);
    assert.deepEqual(decoded.names, names);
    const restored = new Uint8Array(await stored.get(hash).arrayBuffer());
    assert.deepEqual(restored, bytes);
    assert.deepEqual(Creation.unpack(restored).geoOreGrade, sample().geoOreGrade);
    stored.clear();
    for (const bad of [
        { 'mineral:bad': '错名' },
        { 'mineral:m_01a7z4': { name: '非法' } },
        { 'mineral:m_01a7z4': '甲'.repeat(1001) }
    ]) {
        await assert.rejects(roundtrip(bad), /地图命名/);
        assert.equal(stored.size, 0);
    }
});

test('抬笔只入栈一次，撤销重做单调递增修订号，重采样保留同格多矿与泉眼', () => {
    const doc = Creation.newDoc({ W, H, seed: 12 });
    const edit = (tool, value, cells, kind) => Creation.editGeo(doc, { tool, cells, value, kind });
    edit('ore', 150, [40, 8, 40], 3);
    edit('ore', 180, [40], 1);
    edit('spring', 39000, [40]);
    edit('rock', 4, [41, 40]);
    const before = Creation.geoInput(doc);
    const rec = edit('ore', 255, [40], 1);
    assert.equal(doc.geoEditMeta.rev, 5);
    assert.deepEqual([...doc.geoOreGrade], [150, 255, 150]);
    Creation.applyRecord(doc, rec, -1);
    assert.equal(doc.geoEditMeta.rev, 6);
    assert.ok(Creation.sameGeo(before, doc));
    Creation.applyRecord(doc, rec, 1);
    assert.equal(doc.geoEditMeta.rev, 7);
    assert.deepEqual([...doc.geoOreGrade], [150, 255, 150]);
    const resized = Creation.resampleGeo(doc, W * 4, H * 4);
    assert.deepEqual([...resized.geoOreKind], [3, 1, 3]);
    assert.equal(resized.geoOreIdx[1], resized.geoOreIdx[2]);
    assert.equal(resized.geoSpringIdx[0], resized.geoOreIdx[1]);
    assert.equal(resized.geoRockIdx.length, 8);
    const restored = Creation.resampleGeo({ W: W * 2, H: H * 2, ...resized }, W * 2, H * 2);
    assert.ok(Creation.sameGeo(doc, restored));
    edit('ore', 0, [40], 1);
    assert.deepEqual([...doc.geoOreKind], [3, 3]);
    assert.equal(edit('ore', 0, [40], 1), null);
    assert.throws(() => edit('rock', 99, [0]), /地理底稿/);
    assert.throws(() => edit('spring', 123, [end]), /地理画笔/);
    assert.equal(doc.geoEditMeta.rev, 8);
});

test('重排河段和河道改道后按折线重吸附，穿越经线不在地图中部产生伪河段', () => {
    const doc = Creation.newDoc({ W, H, seed: 12 });
    const segment = (a, b, y) => [a, y, 20, 20, 20, 20, 20, b, y, 20, 20, 20, 20, 20];
    const river = (...segments) => ({
        pts: Float32Array.from(segments.flat()),
        offs: Int32Array.from({ length: segments.length + 1 }, (_, i) => 2 * i)
    });
    const prior = river(segment(125, 3, 15));
    const changed = river(segment(60, 70, 15), segment(124, 6, 17));
    const mark = (field, reach, value) => Creation.editGeo(doc, { tool: 'wadi', river: field, reach, value });
    mark(prior, 0, 1);
    assert.equal(doc.geoWadiAnchors[0], 0);
    assert.deepEqual([...Creation.snapWadi(doc, changed)], [1]);
    assert.deepEqual([...Creation.snapWadi(doc, river(segment(60, 70, 15)))], [-1]);
    mark(changed, 1, 2);
    assert.deepEqual([...doc.geoWadiMode], [2]);
    assert.deepEqual([...Creation.snapWadi(doc, prior)], [0]);
    mark(prior, 0, 0);
    assert.equal(doc.geoWadiMode.length, 0);
    assert.equal(doc.geoWadiAnchors.length, 0);
});

test('世界包写库前拦截带正确摘要的损坏原始与 gzip 创作底稿，两类引用共用校验', async () => {
    const good = Creation.pack(sample());
    const corrupt = good.slice();
    const { head, payload } = split(corrupt);
    const column = head.arrays.find((a) => a.name === 'geoRockIdx');
    new Int32Array(payload.buffer, payload.byteOffset + column.off, column.len)[1] = end;
    const damaged = [
        rewrite(good, (_, col) => (col('geoSpringIdx').off = col('geoOreIdx').off)),
        rewrite(good, (_, col) => (col('geoRockIdx').len = 0x7fffffff)),
        rewrite(good, (_, col) => (col('geoOreGrade').type = 'Uint32Array')),
        rewrite(good, (h) => (h.meta.W = 0x7fffffff)),
        corrupt
    ];
    const version = { engineVersion: '1.4.11', rulesVersion: 'geo-test' };
    const digest = async (blob) =>
        crypto
            .createHash('sha256')
            .update(new Uint8Array(await blob.arrayBuffer()))
            .digest('hex');
    let writes = 0;
    for (const key of ['creation', 'humanEdit']) {
        for (const bytes of damaged) {
            const blob = new Blob([key === 'creation' ? bytes : require('node:zlib').gzipSync(bytes)], {
                type: 'application/octet-stream'
            });
            const state = {
                gv: 2,
                [key]: { pack: { hash: await digest(blob), mime: blob.type, byteLength: blob.size } }
            };
            const assets = { digest, get: async () => blob, put: async () => writes++ };
            const zip = await WorldPackage.encode({ ...version, state, people: [] }, assets);
            await assert.rejects(
                WorldPackage.decode(zip, { ...version, assets, validateState() {}, validatePeople() {} }),
                /底稿/
            );
        }
    }
    assert.equal(writes, 0);
});

test('独立保存 Worker 输出 gzip 后可完整恢复地理列并回传当前修订', async () => {
    let reply, transfer;
    const ctx = vm.createContext({
        importScripts() {},
        self: {
            Creation,
            postMessage: (msg, buffers) => {
                reply = msg;
                transfer = buffers;
            }
        },
        CompressionStream,
        Blob,
        Response,
        Uint8Array,
        Float32Array
    });
    vm.runInContext(fs.readFileSync(path.join(engine, 'app/creation-save-worker.js'), 'utf8'), ctx);
    const doc = sample();
    await ctx.self.onmessage({ data: doc });
    assert.equal(reply.error, undefined);
    assert.equal(reply.geoEditRev, 5);
    assert.equal(transfer[0], reply.bytes);
    assert.ok(Creation.sameGeo(await Creation.unpackAsset(new Blob([reply.bytes])), doc));
    delete doc.geoOreGrade;
    await ctx.self.onmessage({ data: doc });
    assert.match(reply.error, /地理底稿/);
});

test('创作台点选矿种和 Ctrl+Z/Y 通过真实事件回调提交并回滚当前世界', async () => {
    const run = require('./helpers/geo-run.cjs');
    run.loadEngine();
    const seed = 602423356,
        natural = run.generate(seed, 2);
    assert.deepEqual(Object.keys(GeoAtlas.resources), [...Geology.resources]);
    const call = (type, data = {}) => {
        let reply, error;
        TerrainWorkerShim.handle({ type, id: 7, ...data }, (m) => {
            if (m.type === 'error') error = new Error(m.stack || m.message);
            if (m.type === type) reply = m;
        });
        if (error) throw error;
        return reply;
    };
    const source = call('creationExport').data;
    const d = Creation.newDoc({ W, H, seed });
    d.terrain.set(source.elev);
    d.modes.terrain = 'auto';
    const ctx = vm.createContext({
        Creation,
        Config,
        GeoAtlas,
        Hydro,
        Render,
        structuredClone,
        console,
        Float32Array,
        Int32Array,
        Uint8Array,
        Uint16Array,
        requestAnimationFrame: () => 1,
        setTimeout: () => 1,
        clearTimeout() {},
        matchMedia: () => ({ matches: false }),
        AtlasViewport: { android: false, compactLandscape: { matches: false } }
    });
    ctx.window = ctx.self = ctx;
    const script = fs.readFileSync(path.join(engine, 'app/creation-studio.js'), 'utf8');
    // 替代浏览器画布与页面排版，保留按钮、参数、落笔、历史栈与快捷键的真实回调。
    vm.runInContext(
        script.replace(
            'G.Studio =',
            `
        G.startGeo = (d, source) => {
            on = true;
            S = freshState(d);
            S.step = 'water';
            S.view.scale = 1;
            S.full = {full: source.full, fullW: source.fullW, fullH: source.fullH};
            app = {};
            ui = {cv: {setPointerCapture(){}}, hint: {}, bar: {querySelector: () => null}, panel: {querySelector: () => null}, tab: {}, modal: {hidden: true, querySelector: () => null}};
            renderTools = renderPanel = renderLegend = renderSteps = saveBadge = renderAll = () => {};
            toast = (t) => {throw new Error(t)};
            importHuman(d, source, 'auto');
            C.bindCityAffiliations(d, source);
            return {S, onDown, onUp, onKey, onClick, onChange, geoPanelStudio, setMagic};
        };
        G.Studio =`
        ),
        ctx
    );
    const h = ctx.startGeo(d, source);
    const choose = (tool) => h.onClick({ target: { closest: () => ({ dataset: { tool }, closest: () => null }) } });
    const key = (key) => h.onKey({ target: { matches: () => false }, key, ctrlKey: true, preventDefault() {} });
    // 开启魔法后选中魔晶，未落笔就撤销魔法，列表和实际落笔都应回到首个可用矿种。
    d.baseState = Config.defaults();
    await h.setMagic(d, { ...MagicSettings.defaults(), enabled: true });
    await choose('geoOre');
    h.onChange({ target: { dataset: { geo: 'kind' }, value: '11' } });
    assert.match(h.geoPanelStudio(d), /<option value="11" selected>/);
    key('z');
    const panel = h.geoPanelStudio(d);
    assert.doesNotMatch(panel, /<option value="11"/);
    assert.match(panel, /点化/);
    h.onChange({ target: { dataset: { geo: 'ore' }, value: '210' } });
    const e = { pointerId: 1, pointerType: 'mouse', offsetX: 32.25, offsetY: 11.25, button: 0 };
    h.onDown(e);
    await h.onUp({ ...e, type: 'pointerup' });
    assert.equal(d.geoEditMeta.rev, 1);
    assert.equal(d.geoOreIdx[0], 2880);
    assert.equal(d.geoOreKind[0], 0);
    assert.match(panel, /<option value="0" selected>食盐/);
    key('z');
    assert.equal(d.geoEditMeta.rev, 2);
    assert.equal(d.geoOreGrade.length, 0);
    key('y');
    assert.equal(d.geoEditMeta.rev, 3);
    assert.equal(d.geoOreGrade[0], 210);
    for (const tool of ['geoRock', 'geoSpring']) {
        await choose(tool);
        h.onDown(e);
        await h.onUp({ ...e, type: 'pointerup' });
    }
    assert.ok(d.geoRockIdx.includes(2880));
    assert.equal(d.geoSpringIdx[0], 2880);
    await choose('geoWadi');
    const rivers = natural.Hy.riversView;
    h.S.nat = { rivers };
    const point = rivers.offs[rivers.tiers.indexOf(0)] * 7;
    const r = { ...e, offsetX: rivers.pts[point] / 2, offsetY: rivers.pts[point + 1] / 2 };
    h.onDown(r);
    await h.onUp({ ...r, type: 'pointerup' });
    assert.equal(d.geoWadiMode[0], 1);
    assert.equal(d.geoEditMeta.rev, 6);
    call('creationPrepareCurrent', { input: Creation.engineInput(d, { current: true }) });
    const commit = call('creationCommitCurrent', { hasGeography: true });
    const w = TerrainWorkerShim._world();
    assert.equal(w.Geo.rev, 6);
    const deposits = w.Geo.deposits;
    const salt = deposits.headCell.findIndex((cell, i) => cell === 2880 && deposits.resource[i] === 0);
    assert.equal(deposits.origin[salt], 3);
    assert.equal(deposits.grade[salt], 210);
    assert.strictEqual(w.P, natural.P);
    assert.strictEqual(w.Hy.q, natural.Hy.q);
    assert.notStrictEqual(w.Geo, natural.Geo);
    assert.equal(commit.geo.rev, 6);
    assert.throws(() => call('soloReroll', { topic: 'geology', cfg: w.cfg, count: 1 }), /锁定/);
    call('creationRollbackCurrent');
    assert.strictEqual(TerrainWorkerShim._world(), natural);
});
