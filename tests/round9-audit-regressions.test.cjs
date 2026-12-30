"use strict";
// 第九轮全量深度巡检回归测试：
// 1. WorldPackage: 浮点年份关塞键 town:f:<id>:<floatYear>、兼容旧档 citylocal:<idx> 对象字典往返无损，畸形 evidence 拦截；
// 2. WorldStore: 同 key 不同 rulesVersion 共存不覆盖、删除首项不误将第 2 项提升压过另一窗口新建世界、一端删旧另一端编辑保存按 upsert 保住最新编辑；
// 3. Evidence: 离线 normDoc 剥离 XSS 载荷保留合法标签、未完成 init(无 panel)时 load 不抛错、双实例 saveTown 同步激活 board 不倒灌清零、addWorldPin 写入 world.doc.pins；
// 4. Config.decode: 畸形截断百分号编码安全返回 null 不抛 URIError；
// 5. Planet.downsample & AncientSea.locations: 边界尺寸与极点射线不产生越界或 NaN；
// 6. payload-info: isPayloadExcluded 自动排除 4 个分段编译中间碎片目录。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const { isPayloadExcluded } = require("../scripts/payload-info.cjs");

function makeCtx(extra = {}) {
    const sandbox = {
        console, crypto, Blob, DataView, Uint8Array, Uint16Array, Uint32Array, Int32Array,
        Float32Array, Float64Array, Uint8ClampedArray, TextEncoder, TextDecoder, URL, URLSearchParams,
        queueMicrotask, setTimeout, clearTimeout, structuredClone,
        ...extra,
    };
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    return sandbox;
}

test("WorldPackage: 支持时间轴浮点年份关塞键与兼容旧档 citylocal 字典，并拦截畸形 evidence", async () => {
    const ctx = makeCtx();
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/app/config.js"), "utf8"), ctx);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/app/world-package.js"), "utf8"), ctx);

    const record = {
        name: "九轮测试世界",
        engineVersion: ctx.Config.VERSION,
        rulesVersion: "anchors-1.4.3-three-systems",
        state: { seed: 9001 },
        people: [],
        markers: [],
        names: {
            world: "九轮测试世界",
            "citylocal:0": { "f-gate-1": "朝阳门", "f-street-2": "朱雀街" },
            "town:f:fort-site-0-1-2:1050.0833333333333": {
                v: 1, axes: { plan: "auto" }, variant: 0, names: { "wall|0": "寒鸦关" }, at: 1700000000000,
            },
        },
        evidence: {
            v: 1, seq: 2, items: [], pins: [{ id: "p1", style: "pin-01-red", x: 10, y: 20, on: null, label: "奇观" }],
            threads: [], marks: [], towns: { "c:0": { v: 1, seq: 1, items: [], pins: [], threads: [], marks: [] } },
        },
        created: 1700000000000,
    };
    const assets = {
        async get() { throw new Error("unexpected"); },
        async put() {},
        async digest() { return "0".repeat(64); },
    };
    const blob = await ctx.WorldPackage.encode(record, assets);
    const decoded = await ctx.WorldPackage.decode(blob, {
        engineVersion: ctx.Config.VERSION,
        rulesVersion: record.rulesVersion,
        validateState: () => {},
        validatePeople: () => {},
        assets,
    });
    assert.deepEqual(JSON.parse(JSON.stringify(decoded.names["citylocal:0"])), {
        "f-gate-1": "朝阳门", "f-street-2": "朱雀街",
    });
    assert.deepEqual(
        JSON.parse(JSON.stringify(decoded.names["town:f:fort-site-0-1-2:1050.0833333333333"].names)),
        { "wall|0": "寒鸦关" },
    );

    // 畸形 evidence（items 非数组）必须被拦截
    const badEvBlob = await ctx.WorldPackage.encode({ ...record, evidence: { v: 1, items: "not-an-array" } }, assets);
    await assert.rejects(
        ctx.WorldPackage.decode(badEvBlob, {
            engineVersion: ctx.Config.VERSION,
            rulesVersion: record.rulesVersion,
            validateState: () => {},
            validatePeople: () => {},
            assets,
        }),
        /地图标签数据无效/,
    );
});

test("WorldStore: 多 rulesVersion 共存、删首项不误抢置顶、一端删旧另一端编辑按 upsert 保住存档", async () => {
    const stores = new Map();
    const sharedIDB = {
        open(name) {
            if (!stores.has(name)) stores.set(name, new Map());
            const data = stores.get(name);
            const req = {};
            const db = {
                objectStoreNames: { contains: () => true },
                createObjectStore() {},
                close() {},
                transaction() {
                    const tx = {
                        oncomplete: null, onerror: null, onabort: null, _ops: 0,
                        abort() {
                            tx.oncomplete = null;
                            queueMicrotask(() => tx.onabort?.());
                        },
                        objectStore() {
                            return {
                                get(k) {
                                    const r = { result: undefined, onsuccess: null, onerror: null };
                                    tx._ops++;
                                    queueMicrotask(() => {
                                        r.result = data.has(k) ? structuredClone(data.get(k)) : undefined;
                                        r.onsuccess && r.onsuccess();
                                        tx._ops--;
                                        if (tx._ops === 0) tx.oncomplete && tx.oncomplete();
                                    });
                                    return r;
                                },
                                put(v, k) {
                                    data.set(k, structuredClone(v));
                                    queueMicrotask(() => { if (tx._ops === 0) tx.oncomplete && tx.oncomplete(); });
                                    return { result: k };
                                },
                                add(v, k) {
                                    if (!data.has(k)) data.set(k, structuredClone(v));
                                    queueMicrotask(() => { if (tx._ops === 0) tx.oncomplete && tx.oncomplete(); });
                                    return { result: k };
                                },
                            };
                        },
                    };
                    return tx;
                },
            };
            req.result = db;
            queueMicrotask(() => req.onsuccess && req.onsuccess());
            return req;
        },
    };
    const makeWin = () => {
        const ctx = makeCtx({
            indexedDB: sharedIDB,
            BuiltinEarth: {
                record: { key: "builtin-earth", name: "地球", builtin: true },
                matches: (k) => k === "builtin-earth",
                newSeed: () => 1,
                state: (s) => ({ seed: s }),
            },
        });
        vm.runInContext(fs.readFileSync(path.join(root, "site/engine/app/world-store.js"), "utf8"), ctx);
        return ctx.WorldStore;
    };

    const w1 = makeWin();
    await w1.init();
    // 1) 同 key + 同 engineVersion 但不同 rulesVersion 必须共存不覆盖
    const rOldRule = { key: "k1", engineVersion: "1.7.0.5", rulesVersion: "1.4.3", name: "旧规则世界" };
    const rNewRule = { key: "k1", engineVersion: "1.7.0.5", rulesVersion: "1.4.7", name: "新规则世界" };
    await w1.save([rOldRule]);
    await w1.save([rNewRule, rOldRule]);
    const list1 = w1.list().filter((x) => !x.builtin);
    assert.equal(list1.length, 2, "不同 rulesVersion 的同 key 记录应共存");

    // 2) 删首项不误把第 2 项提升压过另一窗口刚新建的世界
    const A = { key: "A", engineVersion: "1.7.0.5", rulesVersion: "1.4.7", name: "A" };
    const B = { key: "B", engineVersion: "1.7.0.5", rulesVersion: "1.4.7", name: "B" };
    await w1.save([A, B]);
    const w2 = makeWin();
    await w2.init();
    const D = { key: "D", engineVersion: "1.7.0.5", rulesVersion: "1.4.7", name: "D" };
    await w2.save([D, A, B]); // w2 新建 D 置顶 -> IDB 为 [D, A, B]
    await w1.save([B]);       // 未刷新的 w1 删掉第 0 项 A -> B 不应被误判 promoted 反超 D
    const order = w1.list().filter((x) => !x.builtin).map((x) => x.key).join(",");
    assert.equal(order, "D,B");

    // 3) w2 删除 B 后，正在游玩 B 的 w1 修改 B 并保存 -> B_edited 必须按 upsert 保住而不丢失
    await w2.save([D]); // IDB 仅剩 [D]
    const BEdited = { ...B, name: "B-已编辑" };
    await assert.rejects(w1.save([BEdited, D], { source: B }), /被替换或删除/);
    assert.equal(w2.list().some((w) => w.key === "B"), false);
    // 显式新建，不携带正在编辑的来源，仍可另存。用原来源继续写回须检测同键冲突。
    await w1.save([BEdited, D]);
    await assert.rejects(w1.save([B, D], { source: B }), /其他窗口已更改/);
    await w1.save([{ ...BEdited, updated: 19 }, D], { source: { ...BEdited, updated: 10 } });
    const afterUpsert = w1.list().filter((x) => !x.builtin);
    assert.ok(afterUpsert.some((x) => x.key === "B" && x.name === "B-已编辑"), "正在编辑并保存的世界不得因另一端删除而静默蒸发");
});

test("Evidence: 离线清洗存储型 XSS、init 未完成时 load 不抛错、双实例 saveTown 同步激活 board、addWorldPin 生效", () => {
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
    const ctx = makeCtx({
        document: docStub,
        location: { href: "http://127.0.0.1:18971/engine/", origin: "http://127.0.0.1:18971" },
        WorldStore: { openDb: async () => { throw new Error("no idb"); } },
        DetailLabels: class { constructor(_d, layer) { this.key = "c:5"; this.layer = layer; this.site = layer.site; this.name = "五号城"; } },
    });
    ctx.parent = ctx;
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/evidence/evidence.js"), "utf8"), ctx);

    // 1) 未调用 init()（panel 尚未构建）时调用 load() 与 addWorldPin() 绝不抛错，且 XSS 被剥离
    ctx.Evidence.load({
        v: 1, seq: 5,
        items: [{
            id: "i1", kind: "paper", asset: "p1", x: 1, y: 2, h: 10,
            blocks: [{
                type: "text", x: 0.1, y: 0.1, w: 0.8,
                font: 'Evil";background:url(x)',
                color: "javascript:alert(1)",
                html: '正常<br><s>划线</s><span class="ev-redact">涂黑</span><img src=x onerror="alert(1)"><script>evil()</script>',
            }],
        }],
        pins: "invalid-non-array",
        threads: null,
        marks: [{ id: 'm1" onclick="alert(1)', type: "box", color: "expression(1)", x1: 0, y1: 0, x2: 5, y2: 5 }],
        towns: {
            "c:5": {
                v: 1, seq: 1,
                items: [{ id: "ti1", kind: "paper", blocks: [{ type: "text", html: "<svg onload=alert(2)>城内笔记</svg>" }] }],
                pins: [], threads: [], marks: [],
            },
        },
    }, []);

    const snap1 = ctx.Evidence.snapshot();
    const cleanedBlock = snap1.items[0].blocks[0];
    assert.equal(cleanedBlock.html, '正常<br><s>划线</s><span class="ev-redact">涂黑</span>');
    assert.equal(cleanedBlock.font, "SpecialElite");
    assert.equal(cleanedBlock.color, "#1f1d1b");
    assert.equal(snap1.marks[0].color, "#b3191f");
    assert.equal(snap1.towns["c:5"].items[0].blocks[0].html, "城内笔记");

    // 2) addWorldPin 直接写入世界图钉并同步体现在 markers() 中
    ctx.Evidence.addWorldPin({ x: 33.456, y: 12.789, label: "大灯塔 · 奇观" });
    const mks = ctx.Evidence.markers();
    assert.equal(mks.length, 1);
    assert.equal(mks[0].n, "大灯塔 · 奇观");

    // 3) 模拟双实例：saveTown 更新当前数据后，townDoc 与 snapshot 立刻拿到最新内容且共享内存照片池
    ctx.Evidence.saveTown("c:5", {
        v: 1, seq: 3, items: [],
        pins: [{ id: "tp1", style: "pin-01-red", x: 1, y: 2, on: null, label: "城门钉" }],
        threads: [], marks: [],
    });
    const snap2 = ctx.Evidence.snapshot();
    assert.equal(snap2.towns["c:5"].pins.length, 1);
    assert.equal(snap2.towns["c:5"].pins[0].label, "城门钉");

    const subInstance = ctx.makeEvidence(ctx, { suffix: "Town", noWall: true });
    ctx.Evidence._S.photos.set("phshared1", "data:image/png;base64,AAAA");
    assert.equal(subInstance._S.photos.get("phshared1"), "data:image/png;base64,AAAA", "主副 Evidence 实例应共享内存照片池");
});

test("Config.decode: 截断百分号编码 URL Hash 安全返回 null，不抛 URIError", () => {
    const ctx = makeCtx();
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/libraries.js"), "utf8"), ctx);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/human-rules.js"), "utf8"), ctx);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/app/config.js"), "utf8"), ctx);
    const validHash = "#w=" + "0".repeat(ctx.Config.Q.length) + "&s=12345&h=0123456789abcdef";
    assert.ok(ctx.Config.decode(validHash) !== null, "正常编码应可解码");
    assert.equal(ctx.Config.decode(validHash + "&x=u%E4%B8%"), null);
});

test("Planet.downsample & AncientSea.locations: 非等比降采样与极点反余弦边界不产生 NaN/越界", () => {
    const ctx = makeCtx();
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/noise-core.js"), "utf8"), ctx);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/noise.js"), "utf8"), ctx);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/terrain-import.js"), "utf8"), ctx);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/planet.js"), "utf8"), ctx);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/ancient-sea.js"), "utf8"), ctx);

    const src = new Float32Array(16 * 8).fill(42);
    const down = ctx.Planet.downsample(src, 16, 8, 4, 4); // fx=4, fy=2 非等比
    assert.equal(down.length, 16);
    assert.ok(down.every((v) => v === 42), "非等比降采样不应越界产生 NaN");

    const P = { W: 32, H: 16, elev: new Float32Array(32 * 16).fill(300) };
    assert.doesNotThrow(() => {
        ctx.AncientSea.build(P, { radius: 6371, magic: { ancient: "basin" } }, 77, null, { x: 0, y: 15, radius: 6 });
    });
});

test("payload-info: isPayloadExcluded 准确过滤 4 个编译中间碎片目录与包级 manifest.json", () => {
    assert.equal(isPayloadExcluded("manifest.json"), true);
    assert.equal(isPayloadExcluded("engine/app/parts/main/01-body.js"), true);
    assert.equal(isPayloadExcluded("engine/core/parts/worker/01-body.js"), true);
    assert.equal(isPayloadExcluded("engine/core/history/parts/polity/01-body.js"), true);
    assert.equal(isPayloadExcluded("engine/town/lab/render.js"), true);
    assert.equal(isPayloadExcluded("engine/town/town-lab.js"), false);
    assert.equal(isPayloadExcluded("engine/town/lab.html"), false);
    assert.equal(isPayloadExcluded("engine/app/main.js"), false);
});
