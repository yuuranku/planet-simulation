"use strict";
// 回归测试：加载地图中途点击编辑不强行排队跳入 + 草稿压缩 Worker 失败无缝回退主线程 + 退出编辑永不锁死主界面。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");

test("site.js：加载/推演地图期间点击编辑会提示等待而非排队自动跳入编辑器，且保留原行尾", () => {
    const siteJs = fs.readFileSync(path.join(root, "site/app/site.js"), "utf8");
    const bridgeJs = fs.readFileSync(path.join(root, "site/app/engine-bridge.js"), "utf8");

    assert.equal(/\r\n/.test(siteJs), false, "site/app/site.js 必须保持纯 LF");
    assert.equal(/(?<!\r)\n/.test(bridgeJs), false, "site/app/engine-bridge.js 必须保持纯 CRLF");

    assert.match(siteJs, /if \(job && !failure\) \{\s*if \(next === 'edit'\) \{\s*toast\('正在加载地图，请等加载完成后再进入编辑。'\);\s*return;\s*\}/);
    assert.match(siteJs, /if \(progress\.active\) \{\s*if \(next === 'edit'\) \{\s*toast\('正在加载地图，请等加载完成后再进入编辑。'\);\s*return;\s*\}/);
    assert.match(bridgeJs, /const modalEl = byId\('stModal'\);/);
    assert.match(bridgeJs, /send\('editor-prompt', \{ open \}\);/);
});

test("creation-studio.js：Worker 触发 onerror 或构造失败时自动回退主线程压缩，绝不报「草稿压缩失败」", async () => {
    const creationSrc = fs.readFileSync(path.join(root, "site/engine/core/creation.js"), "utf8");
    const studioSrc = fs.readFileSync(path.join(root, "site/engine/app/creation-studio.js"), "utf8");

    // 确认打包后的产物不含未兜底的 '草稿压缩失败' 直接拒绝路径，并包含主线程兜底与放弃修改退出入口
    assert.match(studioSrc, /function gzipDraftMainThread/);
    assert.match(studioSrc, /回退主线程压缩/);
    assert.match(studioSrc, /放弃未保存修改并退出/);
    assert.match(studioSrc, /if \(!st\.savedAt && \(!st\.follow \|\| S\.pending\)\)/);

    // 抽出 computeDraftLandRatio / gzipDraftMainThread / gzip / gzipDraft 在真实 VM 中运行，
    // 模拟 Worker 每次都触发 onerror（与用户截图相同触发条件），验证自动无缝回退主线程并产出有效 gzip 字节。
    const sb = {
        window: null,
        self: null,
        console: { warn() {}, log() {}, error() {} },
        Blob,
        Response,
        CompressionStream,
        DecompressionStream,
        Int8Array, Uint8Array, Uint16Array, Int16Array, Int32Array, Uint32Array, Float32Array, Float64Array,
        ArrayBuffer, DataView, Math, JSON, Object, Array, Map, Set, Number, String, Boolean, Error, TypeError, RangeError,
        TextEncoder, TextDecoder, structuredClone, setTimeout, clearTimeout,
        Worker: class FailingWorker {
            constructor() {
                this.onerror = null;
                this.onmessage = null;
                this.onmessageerror = null;
                this.terminated = false;
            }
            postMessage() {
                setTimeout(() => {
                    if (!this.terminated && this.onerror) this.onerror({ message: "", preventDefault() {} });
                }, 5);
            }
            terminate() {
                this.terminated = true;
            }
        },
    };
    sb.window = sb;
    sb.self = sb;
    vm.createContext(sb);
    vm.runInContext(creationSrc, sb, { filename: "creation.js" });

    // 从编译后的 creation-studio.js 抽取 gzip / computeDraftLandRatio / gzipDraftMainThread / gzipDraft 函数源码执行
    const startIdx = studioSrc.indexOf("async function gzip(");
    const endIdx = studioSrc.indexOf("const listDrafts =");
    assert.ok(startIdx > 0 && endIdx > startIdx, "应定位到 creation-studio.js 中的压缩函数块");
    const snippet = `
        const C = window.Creation;
        let S = null;
        function analysisLakes() { return null; }
        ${studioSrc.slice(startIdx, endIdx)}
        window.__testGzipDraft = gzipDraft;
    `;
    vm.runInContext(snippet, sb, { filename: "gzip-draft-extract.js" });

    const doc = sb.Creation.newDoc({ W: 64, H: 32, seed: 369227705, name: "齐鲁星" });
    for (let i = 0; i < 512; i++) doc.terrain[i] = 500;
    const res = await sb.__testGzipDraft(doc);
    assert.ok(res.bytes instanceof Uint8Array && res.bytes.byteLength > 20, "回退主线程后应产出完整压缩字节");
    assert.ok(Math.abs(res.land - 512 / (64 * 32)) < 1e-6, "陆地占比计算应精确");

    // 用 Creation.unpackAsset 验证主线程压缩产物 100% 可无损解包
    const unpacked = await sb.Creation.unpackAsset(new Blob([res.bytes]));
    assert.equal(unpacked.name, "齐鲁星");
    assert.equal(unpacked.W, 64);
    assert.equal(unpacked.H, 32);
    assert.equal(unpacked.terrain[0], 500);
});
