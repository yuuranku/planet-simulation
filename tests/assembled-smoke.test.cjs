"use strict";
// 冒烟测试：在轻量 stub 的 VM 中完整加载全部 13 个分段拼装产物及 town-lab.js，
// 拦截拼装期语法/词法错误、顶层 ReferenceError 与核心导出键缺失。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");

function makeStubElement(tag = "div") {
    const el = {
        tagName: String(tag).toUpperCase(),
        style: { setProperty() {}, removeProperty() {} },
        classList: { add() {}, remove() {}, toggle() { return false; }, contains() { return false; } },
        dataset: {},
        children: [],
        hidden: false,
        value: "",
        checked: false,
        textContent: "",
        innerHTML: "",
        width: 100,
        height: 100,
        addEventListener() {},
        removeEventListener() {},
        setAttribute() {},
        getAttribute() { return null; },
        removeAttribute() {},
        append() {},
        appendChild(c) { this.children.push(c); return c; },
        remove() {},
        focus() {},
        select() {},
        click() {},
        closest() { return null; },
        querySelector() { return makeStubElement(); },
        querySelectorAll() { return []; },
        getBoundingClientRect() { return { left: 0, top: 0, width: 800, height: 600, right: 800, bottom: 600 }; },
        getContext() {
            return {
                save() {}, restore() {}, setTransform() {}, translate() {}, scale() {}, rotate() {},
                clearRect() {}, fillRect() {}, strokeRect() {}, beginPath() {}, closePath() {},
                moveTo() {}, lineTo() {}, arc() {}, fill() {}, stroke() {}, clip() {},
                drawImage() {}, putImageData() {},
                createImageData(w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
                getImageData(x, y, w, h) { return { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }; },
                measureText(s) { return { width: String(s || "").length * 8 }; },
                fillText() {}, strokeText() {},
            };
        },
    };
    return el;
}

function makeBrowserContext() {
    const byId = new Map();
    const getEl = (id) => {
        if (!byId.has(id)) byId.set(id, makeStubElement());
        return byId.get(id);
    };
    const document = {
        body: makeStubElement("body"),
        documentElement: makeStubElement("html"),
        head: makeStubElement("head"),
        hidden: false,
        title: "",
        baseURI: "http://127.0.0.1:18971/engine/",
        getElementById: getEl,
        querySelector() { return makeStubElement(); },
        querySelectorAll() { return []; },
        createElement: (tag) => makeStubElement(tag),
        addEventListener() {},
        removeEventListener() {},
    };
    const sandbox = {
        console,
        setTimeout() { return 1; },
        clearTimeout() {},
        setInterval() { return 1; },
        clearInterval() {},
        queueMicrotask() {},
        DOMMatrix: class {},
        URL,
        URLSearchParams,
        TextEncoder,
        TextDecoder,
        Blob,
        performance,
        crypto,
        document,
        location: { origin: "http://127.0.0.1:18971", href: "http://127.0.0.1:18971/engine/", hash: "", search: "" },
        history: { replaceState() {}, pushState() {} },
        navigator: { clipboard: { writeText: async () => {} }, userAgent: "node" },
        localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
        requestAnimationFrame() { return 1; },
        cancelAnimationFrame() {},
        ResizeObserver: class { observe() {} disconnect() {} },
        addEventListener() {},
        removeEventListener() {},
        matchMedia() { return { matches: false, addEventListener() {} }; },
        devicePixelRatio: 1,
        innerWidth: 1280,
        innerHeight: 720,
        Path2D: class { moveTo() {} lineTo() {} closePath() {} rect() {} arc() {} addPath() {} },
        ImageData: class { constructor(a, b, c) { this.data = a instanceof Uint8ClampedArray ? a : new Uint8ClampedArray(a * b * 4); this.width = a instanceof Uint8ClampedArray ? b : a; this.height = a instanceof Uint8ClampedArray ? c : b; } },
        Worker: class { postMessage() {} terminate() {} addEventListener() {} },
        AtlasViewport: { pixelRatio: () => 1, isPhone: () => false },
    };
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    return sandbox;
}

function loadScript(ctx, rel) {
    const full = path.join(root, rel);
    vm.runInContext(fs.readFileSync(full, "utf8"), ctx, { filename: rel });
}

test("assembled sim & society parts: 全部 9 个模拟/历史拼装产物加载无错且核心导出齐全", () => {
    const ctx = makeBrowserContext();
    loadScript(ctx, "site/engine/core/noise-core.js");
    loadScript(ctx, "site/engine/core/noise.js");
    loadScript(ctx, "site/engine/core/planet.js");
    loadScript(ctx, "site/engine/core/climate-normals.js");
    loadScript(ctx, "site/engine/core/climate.js");
    loadScript(ctx, "site/engine/core/hydro.js");
    loadScript(ctx, "site/engine/core/creation.js");
    loadScript(ctx, "site/engine/core/render.js");
    loadScript(ctx, "site/engine/core/society.js");
    loadScript(ctx, "site/engine/core/history/polity.js");
    loadScript(ctx, "site/engine/core/worker.js");

    assert.equal(typeof ctx.Noise.coastElev, "function");
    assert.equal(typeof ctx.Planet.build, "function");
    assert.equal(typeof ctx.Climate.simulate, "function");
    assert.equal(typeof ctx.Hydro.floodToOutletsMasked, "function");
    assert.equal(typeof ctx.Creation.natureConfigKey, "function");
    assert.equal(typeof ctx.Render.create, "function");
    assert.equal(typeof ctx.Society.run, "function");
    assert.equal(typeof ctx.HistoryPolity.run, "function");
    assert.equal(typeof ctx.TerrainWorkerShim.handle, "function");
});

test("assembled ui parts: map / timeline / creation-studio 加载无错且导出齐全", () => {
    const ctx = makeBrowserContext();
    loadScript(ctx, "site/engine/core/render.js");
    loadScript(ctx, "site/engine/app/config.js");
    loadScript(ctx, "site/engine/app/icons.js");
    loadScript(ctx, "site/engine/app/map.js");
    loadScript(ctx, "site/engine/app/timeline.js");
    loadScript(ctx, "site/engine/app/creation-studio.js");

    assert.equal(typeof ctx.MapView, "function");
    assert.equal(typeof ctx.Timeline.open, "function");
    assert.equal(typeof ctx.Timeline.reset, "function");
    assert.equal(typeof ctx.Studio.init, "function");
});

test("assembled town-lab.js: 完整加载 lab 依赖链且核心城市生成与渲染入口齐全", () => {
    const ctx = makeBrowserContext();
    // 阻断 lab 页面末尾自动渲染 6 组完整城镇的异步流程，聚焦加载与导出冒烟
    ctx.location.search = "?real=noop";
    ctx.fetch = () => new Promise(() => {});
    const labDeps = [
        "site/engine/town/institution-placement.js",
        "site/engine/town/institution-grounds.js",
        "site/engine/town/institution-art.js",
        "site/engine/town/bridge-water.js",
        "site/engine/data/wonders.js",
        "site/engine/town/civic-prefabs.js",
        "site/engine/core/ancient-uplands.js",
        "site/engine/town/tree-ground.js",
        "site/engine/town/fort-courts.js",
        "site/engine/town/region-biomes.js",
        "site/engine/town/region-naturals.js",
        "site/engine/town/region-landscape.js",
        "site/engine/town/region-texture.js",
        "site/engine/town/town-lab.js",
    ];
    for (const rel of labDeps) loadScript(ctx, rel);
    assert.equal(typeof ctx.buildSkeleton, "function");
    assert.equal(typeof ctx.blockDetail, "function");
    assert.equal(typeof ctx.TownRenderer, "function");
});
