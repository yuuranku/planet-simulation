"use strict";
// noise-core 内核行为锁定：种子序列与采样值快照（改算法必然红，先确认是否意图变更）。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function loadCore() {
    const sandbox = { console };
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../site/engine/core/noise-core.js"), "utf8"), sandbox);
    return sandbox.NoiseCore;
}

test("mulberry32 seed 42 sequence snapshot", () => {
    const core = loadCore();
    const r = core.mulberry32(42);
    assert.deepEqual([r(), r(), r()], [0.6011037519201636, 0.44829055899754167, 0.8524657934904099]);
});

test("simplex/fbm/ridged deterministic snapshots", () => {
    const core = loadCore();
    assert.equal(core.simplex2(7)(0.3, 0.8), -0.7525116995277032);
    assert.equal(core.simplex3(7)(0.3, 0.8, 1.5), -0.22482355529218082);
    assert.equal(core.fbm3(core.simplex3(3), 0.7, -1.2, 2.1, 4), 0.14431027535363544);
    assert.equal(core.ridged3(core.simplex3(3), 0.7, -1.2, 2.1, 4), 0.21899188956668142);
    // 同一种子重复构造结果一致（置换表无跨实例状态）
    assert.equal(core.simplex2(7)(0.3, 0.8), core.simplex2(7)(0.3, 0.8));
});

test("noise.js loads on top of noise-core and exposes coast sampling", () => {
    const sandbox = { console };
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../site/engine/core/noise-core.js"), "utf8"), sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../site/engine/core/noise.js"), "utf8"), sandbox);
    assert.equal(typeof sandbox.Noise.coastSurface, "function");
    assert.equal(typeof sandbox.Noise.createCoastContext, "function");
    assert.equal(sandbox.Noise.simplex2, sandbox.NoiseCore.simplex2);
});
