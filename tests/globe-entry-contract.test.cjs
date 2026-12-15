"use strict";
// globe 入口契约与运行时验证：
// 1) 源码与构建产物双钉：专题位图懒加载（loadAtlasTheme + loadEpoch）、魔力球面（mountGlobeMagic/visible/pick/wind偏移）、
//    云层下拉（#globe-clouds）、居中碰撞盒、初始化失败遮罩（WorldAtlasMapLoading.fail）、以及 #16 生命周期/零宽防 NaN/后台暂停。
// 2) 运行时契约：验证 globe-magic.js 的 loadAtlasTheme 真正请求主页面 globeTheme 并填充 bitmap、以及零宽保护/暂停机制无 NaN。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const entry = fs.readFileSync(path.join(root, "src/globe/entry.js"), "utf8");
const celestial = fs.readFileSync(path.join(root, "src/globe/globe-celestial.js"), "utf8");
const environment = fs.readFileSync(path.join(root, "src/globe/globe-environment.js"), "utf8");

test("globe entry: 专题位图懒加载（loadAtlasTheme + loadEpoch 防竞态）", () => {
    assert.ok(entry.includes("window.loadAtlasTheme(data, key)"), "entry 应调用 window.loadAtlasTheme 懒加载专题位图");
    assert.ok(entry.includes("loadEpoch"), "entry 应有 loadEpoch 防快速切换竞态");
    assert.ok(entry.includes("!data.themes[key].bitmap"), "entry 应在 bitmap 缺失时才触发懒加载");
});

test("globe entry: 魔力球面挂载与标签/点击接线", () => {
    assert.ok(entry.includes("window.mountGlobeMagic({"), "entry 应在 data.magic 时挂载魔力球面");
    assert.ok(entry.includes("globeMagic.visible(p, dist)"), "地名标签显隐应经 globeMagic.visible 过滤");
    assert.ok(entry.includes("globeMagic?.pick(lo, la)"), "点击探测应调用 globeMagic.pick");
    assert.ok(entry.includes("p.kind === 'wind' ? 17"), "wind/realm 标签应有 Y 轴偏移");
});

test("globe entry: 云层下拉、撞盒、失败遮罩与 #16 零宽/后台暂停/释放", () => {
    assert.ok(entry.includes("getElementById('globe-clouds')"), "entry 应监听 #globe-clouds");
    assert.ok(entry.includes("cloudControl.parentElement.hidden"), "非地表专题应隐藏云层控制行");
    assert.ok(entry.includes("x - bw / 2 < b[2]"), "碰撞检测应使用居中包围盒");
    assert.ok(entry.includes("WorldAtlasMapLoading.fail(status.textContent)"), "初始化失败应调用 Loading.fail 收尾");
    assert.ok(environment.includes("document.getElementById('globe-clouds').value"), "地表专题云量应读 #globe-clouds 下拉值");
    // #16 回归钉死
    assert.ok(entry.includes("b0.width > 0 && b0.height > 0"), "0 宽容器初始化不得算出 camera.aspect = 0");
    assert.ok(entry.includes("globe-visibility"), "应响应主页面 globe-visibility 暂停/恢复后台渲染");
    assert.ok(entry.includes("webglcontextlost"), "应监听 webglcontextlost");
    assert.ok(entry.includes("pagehide"), "应在 pagehide 释放 WebGL 资源与贴图");
    assert.ok(celestial.includes("setHostVisible"), "天体循环应支持 setHostVisible 暂停 30fps 空转");
});

test("globe bundle: 构建产物全量包含关键对外接线与 #16 保护", () => {
    const bundlePath = path.join(root, "site/engine/globe/globe-bundle.js");
    assert.ok(fs.existsSync(bundlePath), "globe-bundle.js 不存在：先跑 npm run build:all");
    const bundle = fs.readFileSync(bundlePath, "utf8");
    const markers = [
        "loadAtlasTheme",
        "mountGlobeMagic",
        "globe-clouds",
        "WorldAtlasMapLoading",
        "globe-visibility",
        "webglcontextlost",
        "webglcontextrestored",
        "pagehide",
    ];
    for (const marker of markers)
        assert.ok(bundle.includes(marker), `构建产物应包含 ${marker}（用 build:globe 从当前 src/globe 重新打包）`);
});

test("globe-magic.js 运行时契约: loadAtlasTheme 按需调用主页面 app.globeTheme 并写回 bitmap", async () => {
    let requestedKey = null;
    const fakeBitmap = { width: 2048, height: 1024, close() {} };
    const sandbox = {
        console,
        structuredClone,
        window: null,
        parent: {
            app: {
                async globeTheme(key) {
                    requestedKey = key;
                    return fakeBitmap;
                },
            },
        },
        document: {
            getElementById() { return null; },
            createElement() { return { style: {}, classList: { add() {}, toggle() {} }, appendChild() {}, addEventListener() {} }; },
        },
        addEventListener() {},
    };
    sandbox.window = sandbox;
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/globe/globe-magic.js"), "utf8"), sandbox);

    assert.equal(typeof sandbox.loadAtlasTheme, "function");
    assert.equal(typeof sandbox.mountGlobeMagic, "function");
    const worldData = { themes: { country: { label: "国家疆域" } } };
    await sandbox.loadAtlasTheme(worldData, "country");
    assert.equal(requestedKey, "country");
    assert.equal(worldData.themes.country.bitmap, fakeBitmap);
});
