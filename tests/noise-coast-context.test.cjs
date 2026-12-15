"use strict";
// CoastContext：旧 setter 时序行为不变 + 双 context 隔离 + 嵌套恢复。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

function loadNoise() {
    const sandbox = { console };
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../site/engine/core/noise-core.js"), "utf8"), sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname, "../site/engine/core/noise.js"), "utf8"), sandbox);
    return sandbox.Noise;
}

function terrain() {
    const W = 48, H = 24, A = new Float32Array(W * H);
    for (let i = 0; i < A.length; i++) {
        const x = i % W, y = (i / W) | 0;
        A[i] = Math.sin(x * 0.3) * 40 + Math.cos(y * 0.5) * 30 + ((i * 37) % 13) - 25;
    }
    return A;
}

test("legacy setter sequence is deterministic across fresh loads", () => {
    const run = () => {
        const Noise = loadNoise();
        const A = terrain();
        Noise.setCoastVersion(2);
        Noise.setCoastScale(30);
        Noise.setCoastWarp(A, 0.7, 0.4);
        const pts = [[3.2, 4.8], [12.5, 7.25], [24, 12]];
        return pts.map(([x, y]) => [
            Noise.surface(A, 48, 24, x, y),
            Noise.coastSurface(A, 48, 24, x, y, true),
            Noise.coastSurface(A, 48, 24, x, y, false),
            Noise.coastElev(50, 50, A, 48, 24, x, y),
        ]);
    };
    assert.deepEqual(run(), run());
});

test("contexts are isolated and withCoastContext restores the previous one", () => {
    const Noise = loadNoise();
    const A = terrain();
    Noise.setCoastVersion(2);
    const before = Noise.coastSurface(A, 48, 24, 10.3, 7.7, true);
    const ctx = Noise.createCoastContext();
    const inside = Noise.withCoastContext(ctx, () => {
        Noise.setCoastVersion(1);
        Noise.setCoastScale(99);
        return Noise.coastSurface(A, 48, 24, 10.3, 7.7, true);
    });
    assert.equal(Noise.coastSurface(A, 48, 24, 10.3, 7.7, true), before);
    assert.equal(ctx.coastVersion, 1);
    assert.equal(ctx.coastKm, 99);
    assert.notEqual(inside, before);
    // 嵌套：内层退出后外层 context 仍然生效
    Noise.withCoastContext(ctx, () => {
        Noise.withCoastContext(Noise.createCoastContext(), () => Noise.setCoastVersion(2));
        assert.equal(ctx.coastVersion, 1);
    });
    assert.equal(Noise.coastSurface(A, 48, 24, 10.3, 7.7, true), before);
});

test("setCoastScale in a private ctx also reaches the default ctx", () => {
    // 渲染器在私有上下文里设每格公里数时，默认上下文（worker 推演段的 coastElev/coastKeeps 读它）
    // 必须同步，否则默认上下文永远停在初始 24，与渲染地图的岸坡包络不一致（上游单例语义）。
    const Noise = loadNoise();
    const A = terrain();
    const at = () => Noise.coastElev(50, 50, A, 48, 24, 3.2, 4.8);
    const ctx = Noise.createCoastContext();
    Noise.withCoastContext(ctx, () => Noise.setCoastScale(7));
    const viaPrivateSet = at();
    Noise.setCoastScale(7);
    assert.equal(viaPrivateSet, at());
    Noise.setCoastScale(24);
    assert.notEqual(at(), viaPrivateSet);
});
