"use strict";
// globe 入口契约：主页面发送的专题只有 label（无 bitmap），位图必须经
// globe-magic.js 的 loadAtlasTheme 懒加载；magic 数据必须挂 mountGlobeMagic；
// 云层下拉与初始化失败遮罩须接上。任一处丢失都会静默回归（黑球/魔力球失效），
// 故同时钉住源码与构建产物（构建产物需先跑 build:all，与其余测试同一前置）。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");

const root = path.join(__dirname, "..");
const entry = fs.readFileSync(path.join(root, "src/globe/entry.js"), "utf8");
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

test("globe entry: 云层下拉、撞盒与失败遮罩", () => {
    assert.ok(entry.includes("getElementById('globe-clouds')"), "entry 应监听 #globe-clouds");
    assert.ok(entry.includes("cloudControl.parentElement.hidden"), "非地表专题应隐藏云层控制行");
    assert.ok(entry.includes("x - bw / 2 < b[2]"), "碰撞检测应使用居中包围盒");
    assert.ok(entry.includes("WorldAtlasMapLoading.fail(status.textContent)"), "初始化失败应调用 Loading.fail 收尾");
    assert.ok(environment.includes("document.getElementById('globe-clouds').value"), "地表专题云量应读 #globe-clouds 下拉值");
});

test("globe bundle: 构建产物包含上述接线", () => {
    const bundlePath = path.join(root, "site/engine/globe/globe-bundle.js");
    assert.ok(fs.existsSync(bundlePath), "globe-bundle.js 不存在：先跑 npm run build:all");
    const bundle = fs.readFileSync(bundlePath, "utf8");
    // loadEpoch 是内部变量、压缩后被改名，只在源码层钉住；产物层钉住对外的全局接线名与方法名
    // （属性名在压缩后保留），覆盖失败收尾、点击探测与可见过滤三条链。
    for (const marker of ["loadAtlasTheme", "mountGlobeMagic", "globe-clouds", "WorldAtlasMapLoading", ".fail(", ".pick(", ".visible("])
        assert.ok(bundle.includes(marker), `构建产物应包含 ${marker}（用 build:globe 从当前 src/globe 重新打包）`);
});
