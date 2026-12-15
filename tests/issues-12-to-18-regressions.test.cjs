"use strict";
// 集中回归测试：覆盖 #12 / #13 / #14 / #20 关键存量修复。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");

function makeCtx(extra = {}) {
    const sandbox = { console, crypto, Blob, DataView, Uint8Array, Uint16Array, Uint32Array, Int32Array, Float32Array, Float64Array, TextEncoder, TextDecoder, URLSearchParams, queueMicrotask, ...extra };
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    return sandbox;
}

test("#14 WorldPackage: 含城图/工程/要塞多冒号布局对象的世界导出后可无损重新导入，并拒绝原型污染", async () => {
    const ctx = makeCtx();
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/app/config.js"), "utf8"), ctx);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/app/world-package.js"), "utf8"), ctx);

    const state = { seed: 123456 };
    const record = {
        name: "测试世界",
        engineVersion: ctx.Config.VERSION,
        rulesVersion: "anchors-1.4.3-three-systems",
        state,
        people: [],
        markers: [],
        names: {
            world: "测试世界",
            "c:0": "王都",
            "town:c:0": { v: 1, axes: { plan: "auto" }, variant: 0, names: { "street|主街": "御街" }, at: 1700000000000 },
            "town:wk:12:s0": { v: 1, axes: { plan: "grid" }, variant: 2, names: {}, at: 1700000000001 },
            "town:f:3:3500": { v: 1, axes: {}, variant: 0, names: {}, at: 1700000000002 },
        },
        created: 1700000000000,
    };
    const assets = {
        async get() { throw new Error("unexpected asset"); },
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
    assert.deepEqual(JSON.parse(JSON.stringify(decoded.names["town:c:0"].names)), { "street|主街": "御街" });
    assert.equal(decoded.names["town:wk:12:s0"].variant, 2);
    assert.equal(decoded.names["town:f:3:3500"].v, 1);

    // 确认非法普通键与非对象值仍被拦截
    const badRecord = { ...record, names: { "bad:key:extra": "nope" } };
    const badBlob = await ctx.WorldPackage.encode(badRecord, assets);
    await assert.rejects(
        ctx.WorldPackage.decode(badBlob, {
            engineVersion: ctx.Config.VERSION,
            rulesVersion: record.rulesVersion,
            validateState: () => {},
            validatePeople: () => {},
            assets,
        }),
        /地图命名无效/,
    );
});

test("#20 Config: verCmp 正确比较四段版本号且 validateState 校验规则版本白名单", () => {
    const ctx = makeCtx();
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/libraries.js"), "utf8"), ctx);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/app/config.js"), "utf8"), ctx);
    const C = ctx.Config;
    assert.ok(C.verCmp("1.7.0.5", "1.7.0.4") > 0, "1.7.0.5 必须大于 1.7.0.4");
    assert.ok(C.verCmp("1.7.0.10", "1.7.0.5") > 0, "1.7.0.10 必须大于 1.7.0.5");
    assert.equal(C.verCmp("1.7.0", "1.7.0.0"), 0);

    const st = C.defaults();
    st.seed = 98765;
    st.tv = 2;
    st.sv = 1;
    st.cv = 8;
    st.hv = 4;
    st.libs = ctx.Libraries ? ctx.Libraries.map((x) => ({ ...x })) : [];
    // 非法气候/地形版本必须在 validateState 中被拦截（早于文化库检查）
    assert.throws(() => C.validateState({ ...st, cv: 99 }), /气候规则版本无效/);
    assert.throws(() => C.validateState({ ...st, tv: 99 }), /地形规则版本无效/);
    assert.throws(() => C.validateState({ ...st, sv: 99 }), /土壤规则版本无效/);
});

test("#13 landform: lfResample 遇到零长段且 carry===ds 不产生 NaN", () => {
    const ctx = makeCtx();
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/town/landform.js"), "utf8"), ctx);
    const pts = ctx.lfResample([0, 0, 10, 0, 10, 0, 20, 0], 5);
    assert.ok(pts.length >= 6);
    for (const v of pts) {
        assert.ok(Number.isFinite(v), `lfResample 输出不得含 NaN/Infinity，实际得到 ${v}`);
    }
});

test("#12 HistoryQuery.location: 有效省份 reason 为空字符串", () => {
    const ctx = makeCtx();
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/history/query.js"), "utf8"), ctx);
    const h = {
        E: 500,
        nR: 2,
        provinces: [{ id: 0, created: 100, abolished: null, names: [[100, "江南省"]] }],
        provLog: { off: [0, 0, 1, 1], year: [100], val: [0] },
        own: { off: [0, 0, 1, 1], year: [100], owner: [0] },
        relLog: { off: [0, 0, 1, 1], year: [100], val: [-1] },
        cultLog: { off: [0, 0, 1, 1], year: [100], val: [0] },
        cities: [],
        polities: [{ id: 0, born: 100, died: null, names: [[100, "大夏"]] }],
        cx: [0, 10, 20],
        cy: [0, 10, 20],
    };
    const loc = ctx.HistoryQuery.location(h, { kind: "province", id: 0 }, 200);
    assert.equal(loc.exists, true);
    assert.equal(loc.reason, "");
});

test("#12 HistoryChurch: 世俗领袖在宗教灭绝后按 F.extinct 截断，不延伸至灭绝后的君主", () => {
    const ctx = makeCtx();
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/core/history/church.js"), "utf8"), ctx);
    const P = [
        {
            id: 0, born: 0, died: null, cap: 1, caps: [[0, 1, 1]],
            names: [[0, "大明"]],
            rulers: [[0, "太祖"], [100, "二世"], [300, "三世"]],
        },
    ];
    const RELS = [
        {
            name: "古教", founded: 0, extinct: 180, origin: 1,
            doctrines: { head: "temporal" },
        },
    ];
    const res = ctx.HistoryChurch.build({
        nR: 1,
        E: 500,
        seed: 1,
        polities: P,
        religions: RELS,
        own: { off: [0, 0, 1], year: [0], owner: [0] },
        relLog: { off: [0, 0, 2], year: [0, 180], val: [0, -1] },
        cityName: () => "京城",
    });
    const heads = res.faiths[0].heads;
    assert.ok(heads.length >= 1);
    for (const head of heads) {
        assert.ok(head.to !== null && head.to <= 180, `宗教在 180 年灭绝后世俗领袖不应延伸到 ${head.to}`);
    }
});
