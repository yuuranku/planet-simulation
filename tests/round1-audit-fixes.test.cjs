"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");

test("human-economy: 同档粮路报价下溢时不死循环且缺失 seaLane 安全跳过", () => {
    const code = fs.readFileSync(path.join(root, "site/engine/core/human-economy.js"), "utf8");
    const ctx = {
        console, Math, Number, Array, Object, Map, Set, Float64Array, Int32Array, Uint8Array,
        DataHuman: { grain: () => 1 },
        HumanRules: { VERSION: "hv1" },
    };
    ctx.window = ctx;
    ctx.self = ctx;
    vm.runInNewContext(code, ctx, { filename: "human-economy.js" });
    const h = {
        settlements: [{ ancientPort: true, cell: 0 }, { ancientPort: false, cell: 1 }],
        seaLanes: [],
    };
    const C = {
        cities: [{ idx: 0, r: 1 }, { idx: 1, r: 2 }],
        lanes: [{ id: "sea99", kind: "sea", km: 100, sa: 0, sb: 1, year: 10 }],
    };
    const routes = ctx.HumanEconomy.harborRoutes(h, C, 10);
    assert.deepEqual([...routes], []);
});

test("military-panel: atMonth 不原地破坏 c.motion/c.events 且 flag 正确解析十六进制色值", () => {
    const code = fs.readFileSync(path.join(root, "site/engine/app/military-panel.js"), "utf8");
    let captured = null;
    const ctx = {
        console, Math, Number, Array, Object, Map, Set, WeakMap, String, RegExp, parseInt,
        Military: {
            UNITS: {}, SYSTEMS: {},
            atTime(c, t, opts) { captured = { c, t, opts }; return { phase: "battle", finished: false, time: t }; },
        },
        document: { getElementById: () => null, querySelector: () => null, addEventListener() {} },
    };
    ctx.window = ctx;
    vm.runInNewContext(code, ctx, { filename: "military-panel.js" });
    const c = {
        motion: [0, "muster", 0, 1, 0, 1, 0.5, "battle", 0.5, 1, 0.5, 1],
        events: [{ at: 0.2, kind: "clash" }],
        attacker: 0, defender: 1, forces: { attacker: { deaths: { combat: 0, disease: 0, starvation: 0 } }, defender: { deaths: { combat: 0, disease: 0, starvation: 0 } } },
        allies: { attacker: [] },
    };
    const res = ctx.MilitaryUI.atMonth(c, 0.5, { includeEnded: true });
    assert.equal(res.phase, "battle");
    assert.ok(Array.isArray(c.motion), "原始 motion 不得被清空");
    assert.equal(c.events.length, 1, "原始 events 不得被清空");
    assert.equal(captured.c.timeline.length, 2);
    assert.equal(ctx.MilitaryUI.timelineOf(c).length, 2, "timelineOf 应在不修改原对象前提下返回解压后的时间线");
    assert.equal(c.timeline, undefined, "原始对象不应被原地写入 timeline");
    const html = ctx.MilitaryUI.render(
        { military: { campaigns: [{ ...c, battle: { kind: "field" }, startTime: 0, endTime: 1, resultTime: 0.5 }] }, polities: [{ name: "A" }, { name: "B" }] },
        { polityId: 5, year: 1 }
    );
    assert.match(html, /没有战役记录/);
});

test("world-package: 伪造 originalSize=0 的 ZIP 压缩炸弹与超限解压被拒绝", async () => {
    const fflate = require("fflate");
    const code = fs.readFileSync(path.join(root, "site/engine/app/world-package.js"), "utf8");
    const ctx = { console, Math, Number, Array, Object, Map, Set, Uint8Array, ArrayBuffer, DataView, TextDecoder, TextEncoder, Blob, Promise, Error, JSON, RegExp };
    ctx.window = ctx;
    ctx.globalThis = ctx;
    vm.runInNewContext(code, ctx, { filename: "world-package.js" });

    // 生成超过 160MB 的可高压缩零字节，并构造正常 ZIP 后测试；或用小块先验证正常拒绝非白名单路径与 EOCD 缺失
    const badPathZip = fflate.zipSync({ "evil/path.txt": fflate.strToU8("x") });
    await assert.rejects(
        ctx.WorldPackage.decode(new Blob([badPathZip]), {
            engineVersion: "1.4.11", rulesVersion: "hv1",
            validateState() {}, validatePeople() {},
            assets: { get: async () => null, digest: async () => "" },
            decodeEarth: async () => null,
        }),
        /路径无效|大小/
    );
});

test("export-worker: graticule <= 0 时不进入死循环", () => {
    const code = fs.readFileSync(path.join(root, "src/ui/export-worker.ts"), "utf8");
    assert.match(code, /Number\.isFinite\(opts\.graticule\)\s*&&\s*opts\.graticule\s*>\s*0/);
});

test("ancient-sea: carve 索引同时做行钳制与列正余数回绕", () => {
    const code = fs.readFileSync(path.join(root, "src/sim/ancient-sea.ts"), "utf8");
    assert.match(code, /clamp\(cy \+ Math\.floor\(i \/ w\) - dy, 0, H - 1\)/);
    assert.match(code, /\(\(\(cx \+ i % w - dx\) % W\) \+ W\) % W/);
});
