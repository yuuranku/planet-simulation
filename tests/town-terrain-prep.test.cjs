"use strict";
// terrainPrep（采样+盒模糊）：JS 兜底 vs Rust 内核，四个输出数组逐值一致。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");

function loadTown() {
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
        for (const u of urls) vm.runInContext(fs.readFileSync(path.join(townDir, u.split("?")[0]), "utf8"), sandbox);
    };
    selfObj.importScripts = sandbox.importScripts;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/town/town-worker.js"), "utf8"), sandbox);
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

function fakeSite(nf, seed) {
    const rand = mulberry(seed);
    const dem = new Float32Array(nf * nf);
    const depth = new Float32Array(nf * nf);
    for (let i = 0; i < dem.length; i++) {
        dem[i] = rand() * 2600 - 100;
        depth[i] = rand() < 0.3 ? rand() * 20 : -(rand() * 5);
    }
    const site = {
        half: 400,
        fine: { nf, cf: 20, dem, depth },
        fbil(F, x, y) {
            const nf2 = this.fine.nf, c = this.fine.cf, h = this.half;
            let fx = (x + h) / c, fy = (y + h) / c;
            fx = fx < 0 ? 0 : fx > nf2 - 1.0001 ? nf2 - 1.0001 : fx;
            fy = fy < 0 ? 0 : fy > nf2 - 1.0001 ? nf2 - 1.0001 : fy;
            const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, k = j * nf2 + i;
            return (F[k] * (1 - tx) + F[k + 1] * tx) * (1 - ty) + (F[k + nf2] * (1 - tx) + F[k + nf2 + 1] * tx) * ty;
        },
    };
    return site;
}

test("town terrainPrep: wasm matches JS exactly", async () => {
    const town = loadTown();
    const wasm = (await WebAssembly.instantiate(fs.readFileSync(path.join(root, "site/engine/app/terrain-analysis.wasm")), {})).instance;
    for (const [nf, seed, input] of [
        [40, 123, {}],
        [37, 456, { _siteStyle: { proto: "nat-mesa" } }],
    ]) {
        const site = fakeSite(nf, seed);
        const W2 = Math.min(nf, 1150), H = W2, s = 2 * site.half / W2;
        town.bindTerrainPrepFallback();
        const js = town.terrainPrep(site, input, nf, W2, H, site.half, s);
        town.bindTerrainPrep(wasm);
        const wa = town.terrainPrep(site, input, nf, W2, H, site.half, s);
        for (const key of ["Es", "Ds", "demS", "depthS"])
            assert.deepEqual(Array.from(wa[key]), Array.from(js[key]), key);
    }
});
