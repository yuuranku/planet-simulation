"use strict";
// town-worker 生成级验收：合成内陆城输入真实跑 skeleton + audit，
// layoutHash 钉死（road/block/detail 数值表哈希）。JS 兜底与 WASM 路径必须同 hash，
// 任何改动导致生成输出变化都会在这里变红——改码者确认是预期变化后更新钉值。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const PINNED_HASH = "b988a059afd0040d";

function loadWorker(onPost) {
    const sandbox = { console, URL, performance, WebAssembly, setTimeout, clearTimeout, queueMicrotask };
    sandbox.self = sandbox;
    sandbox.location = { href: "http://127.0.0.1/engine/town/town-worker.js" };
    sandbox.postMessage = m => onPost(m);
    const townDir = path.join(ROOT, "site/engine/town");
    sandbox.importScripts = (...urls) => {
        for (const u of urls) {
            const clean = u.split("?")[0];
            const file = clean.startsWith("../") ? path.normalize(path.join(townDir, clean)) : path.join(townDir, clean);
            vm.runInContext(fs.readFileSync(file, "utf8"), sandbox);
        }
    };
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(townDir, "town-worker.js"), "utf8"), sandbox);
    return sandbox;
}

function mulberry(a) {
    return function () {
        a |= 0; a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function syntheticInput(seed) {
    const rnd = mulberry(seed);
    const n = 81, half = 1000, cell = 2 * half / (n - 1);
    const elevation = new Float32Array(n * n);
    const land = new Float32Array(n * n);
    const wetland = new Float32Array(n * n);
    const waterKind = new Uint8Array(n * n);
    const freshLake = new Uint8Array(n * n);
    for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
            const x = -half + i * cell, y = -half + j * cell, k = j * n + i;
            let e = 160 + 60 * Math.sin(x / 420) * Math.cos(y / 380) + 30 * Math.sin((x + y) / 260) + rnd() * 3;
            e -= 45 * Math.exp(-Math.pow((y - 0.3 * x - 100) / 130, 2));
            elevation[k] = e;
            land[k] = 1;
        }
    return {
        schema: "town-input-v1",
        key: { worldSeed: 12345, gridW: 180, gridH: 90, worldKey: "harness", cityIndex: 0, year: "present" },
        city: {
            name: "测试城", population: 9000, tier: "town", type: "", capital: false, seat: false,
            era: "preindustrial",
            lib: { id: "harness-lib", label: "", cat: "", style: 0, plan: null },
            naming: null, culture: null, religion: null, country: "测试国",
            realm: { form: "", formLabel: "", government: "", imperial: false, pop: 9000, area: 100, cities: 1, strength: 0.5 },
            wonders: [], wonderCity: null, microWorks: [], station: null,
            formerCapital: null, oasis: null, wonderSig: "v3:|||||",
        },
        frame: { half, n, cell, originX: 10, originY: 10, metresX: 18000, metresY: 18000, latitude: 20, gx: 10, gy: 10, cellKm: 18 },
        region: { sigma: 40, relief: 120, mean: 160, gx: 0.001, gy: 0.0005, archipelago: false },
        elevation, land, waterKind, wetland, freshLake,
        rivers: [], roads: [],
        climate: { koppen: "Cfa", koppenName: "", biome: 4, tempC: 15, precipMm: 900, snowLineM: 3000, snow: 0, veg: 0.5, agri: 0.6 },
        names: { rivers: [] },
        derived: [],
        ancientGround: null,
    };
}

async function generate(withWasm) {
    const msgs = [];
    const worker = loadWorker(m => msgs.push(m));
    if (withWasm) {
        assert.ok(worker.TownPathKernel, "TownPathKernel 未挂载");
        await worker.TownPathKernel.ensureTownPathKernel();
        const wasm = (await WebAssembly.instantiate(fs.readFileSync(path.join(ROOT, "site/engine/app/terrain-analysis.wasm")), {})).instance;
        worker.TownPathKernel.bindTownPaths(wasm);
        worker.TownPathKernel.bindCostKernel(wasm);
        worker.TownPathKernel.bindTerrainPrep(wasm);
    }
    const axes = { culture: "auto", material: "auto", terrain: "auto", kind: "auto", plan: "auto" };
    await worker.onmessage({ data: { type: "skeleton", job: 1, input: syntheticInput(7), axes, variant: 0 } });
    const err1 = msgs.find(m => m.type === "error");
    assert.ok(!err1, "skeleton 报错: " + (err1 && err1.message));
    const sk = msgs.find(m => m.type === "skeleton");
    assert.ok(sk && sk.skeleton.blocks.length > 0, "skeleton 未返回街区");
    msgs.length = 0;
    await worker.onmessage({ data: { type: "audit", job: 1 } });
    const err2 = msgs.find(m => m.type === "error");
    assert.ok(!err2, "audit 报错: " + (err2 && err2.message));
    return msgs.find(m => m.type === "audit").report;
}

test("town 生成: JS 兜底路径 layoutHash 钉死", { timeout: 180000 }, async () => {
    const rep = await generate(false);
    assert.equal(rep.ok, true);
    assert.equal(rep.hash, PINNED_HASH);
});

test("town 生成: WASM 路径 layoutHash 与 JS 一致", { timeout: 180000 }, async () => {
    const rep = await generate(true);
    assert.equal(rep.ok, true);
    assert.equal(rep.hash, PINNED_HASH);
});
