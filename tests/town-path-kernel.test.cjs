"use strict";
// town astar/dijkstra：JS 原实现 vs Rust 内核，路径与距离场逐值一致。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");

function loadTownPaths() {
    const selfObj = {
        location: { href: "http://127.0.0.1/engine/town/town-worker.js" },
        postMessage() {},
    };
    const sandbox = {
        console, URL, performance, WebAssembly,
        self: selfObj,
        setTimeout, clearTimeout, queueMicrotask,
    };
    const townDir = path.join(root, "site/engine/town");
    sandbox.importScripts = (...urls) => {
        for (const u of urls) {
            const file = path.join(townDir, u.split("?")[0]);
            vm.runInContext(fs.readFileSync(file, "utf8"), sandbox);
        }
    };
    selfObj.importScripts = sandbox.importScripts;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/town/town-worker.js"), "utf8"), sandbox);
    assert.ok(selfObj.TownPathKernel, "TownPathKernel 未挂上自检钩子");
    return selfObj.TownPathKernel;
}

function mulberry(seed) {
    let a = seed >>> 0;
    return () => {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function costField(n, seed, barrierEvery) {
    const rand = mulberry(seed);
    const cost = new Float32Array(n * n);
    for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
            const k = j * n + i;
            cost[k] = barrierEvery && i === barrierEvery && j % 5 !== 2 ? Infinity : 0.25 + rand() * 3;
        }
    return cost;
}

test("town astar/dijkstra: wasm matches JS exactly", async () => {
    const paths = loadTownPaths();
    const wasm = (await WebAssembly.instantiate(fs.readFileSync(path.join(root, "site/engine/app/terrain-analysis.wasm")), {})).instance;

    for (const setup of [
        () => ({ n: 31, cost: costField(31, 11, 0), start: 0, goal: 30 * 31 + 30 }),
        () => ({ n: 31, cost: costField(31, 22, 15), start: 5, goal: 25 * 31 + 25 }),
        () => { // 目标被无限代价围死
            const cost = costField(17, 33, 0);
            for (let j = 7; j <= 9; j++) for (let i = 7; i <= 9; i++) if (!(i === 8 && j === 8)) cost[j * 17 + i] = Infinity;
            return { n: 17, cost, start: 0, goal: 8 * 17 + 8 };
        },
    ]) {
        const { n, cost, start, goal } = setup();
        for (const hScale of [1, 0.32]) {
            paths.bindTownPathsFallback();
            const jsPath = paths.astar(n, cost, start, goal, hScale);
            paths.bindTownPaths(wasm);
            const wasmPath = paths.astar(n, cost, start, goal, hScale);
            assert.deepEqual(wasmPath, jsPath);
        }
        // 带回调时两边都走 JS（绑定只对无回调调用生效）
        paths.bindTownPaths(wasm);
        const withCb = paths.astar(n, cost, start, goal, 1, 4e5, (a, b) => b % n !== 3);
        paths.bindTownPathsFallback();
        assert.deepEqual(withCb, paths.astar(n, cost, start, goal, 1, 4e5, (a, b) => b % n !== 3));
        // start===goal、起点无限、展开上限
        paths.bindTownPaths(wasm);
        assert.deepEqual(Array.from(paths.astar(n, cost, start, start, 1)), [start]);
        paths.bindTownPathsFallback();
        assert.deepEqual(Array.from(paths.astar(n, cost, start, start, 1)), [start]);
        const blocked = Float32Array.from(cost); blocked[start] = Infinity;
        paths.bindTownPaths(wasm);
        assert.equal(paths.astar(n, blocked, start, goal, 1), null);
        paths.bindTownPathsFallback();
        assert.equal(paths.astar(n, blocked, start, goal, 1), null);
        paths.bindTownPaths(wasm);
        const limitedWasm = paths.astar(n, cost, start, goal, 1, 1);
        paths.bindTownPathsFallback();
        assert.deepEqual(limitedWasm, paths.astar(n, cost, start, goal, 1, 1));

        for (const sources of [[start], [0, n * n - 1], [], [start, start, 999999]]) {
            paths.bindTownPaths(wasm);
            const wasmDist = paths.dijkstra(n, cost, sources);
            paths.bindTownPathsFallback();
            const jsDist = paths.dijkstra(n, cost, sources);
            assert.deepEqual(Array.from(wasmDist), Array.from(jsDist));
        }
    }
});
