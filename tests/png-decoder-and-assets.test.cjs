"use strict";
// 回归测试：png-decoder-libs + png-decoder 拆分往返与 IIFE 作用域隔离，及 world-assets.js 哈希校验。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");

test("png-decoder: 16-bit 高度图编解码逐像素往返无损，且不泄露全局私有符号", () => {
    const sandbox = { console, TextEncoder, TextDecoder, Uint8Array, Uint16Array, Uint32Array, Int32Array, DataView, ArrayBuffer };
    sandbox.self = sandbox;
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/app/assets/png-decoder-libs.js"), "utf8"), sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/app/png-decoder.js"), "utf8"), sandbox);

    assert.equal(typeof sandbox.PngDecoder.encodeHeightmap, "function");
    assert.equal(typeof sandbox.PngDecoder.rgba, "function");
    // IIFE 封装校验：不应向全局泄漏内部辅助函数/常量
    assert.equal(sandbox.rgba, undefined, "rgba 不应泄漏到全局");
    assert.equal(sandbox.encodeHeightmap, undefined, "encodeHeightmap 不应泄漏到全局");
    assert.equal(sandbox.decodePng, undefined, "decodePng 不应泄漏到全局");

    const w = 5, h = 4;
    const gray = new Uint16Array(w * h);
    for (let i = 0; i < gray.length; i++) gray[i] = (i * 3317) & 0xffff;
    const encoded = sandbox.PngDecoder.encodeHeightmap(w, h, gray);
    assert.ok(encoded.byteLength > 20);

    const decoded = sandbox.PngDecoder.rgba(encoded);
    assert.equal(decoded.width, w);
    assert.equal(decoded.height, h);
    assert.equal(decoded.bitDepth, 16);
    assert.equal(decoded.data.length, w * h * 4);
    for (let i = 0; i < gray.length; i++) {
        assert.equal(decoded.data[i * 4], gray[i]);
        assert.equal(decoded.data[i * 4 + 1], gray[i]);
        assert.equal(decoded.data[i * 4 + 2], gray[i]);
        assert.equal(decoded.data[i * 4 + 3], 65535);
    }

    assert.throws(() => sandbox.PngDecoder.encodeHeightmap(0, 4, gray), /高程图片数据无效/);
    assert.throws(() => sandbox.PngDecoder.encodeHeightmap(w, h, new Uint16Array(3)), /高程图片数据无效/);
});

test("world-assets.js: 走 WorldStore.openDb 存储、SHA-256 校验与损坏拒绝", async () => {
    const kv = new Map();
    const fakeDb = {
        transaction(_store, _mode) {
            const tx = {
                oncomplete: null, onerror: null, onabort: null,
                objectStore() {
                    return {
                        put(val, key) {
                            const req = { result: key };
                            queueMicrotask(() => { kv.set(key, val); tx.oncomplete && tx.oncomplete(); });
                            return req;
                        },
                        get(key) {
                            const req = { result: undefined };
                            queueMicrotask(() => { req.result = kv.get(key); tx.oncomplete && tx.oncomplete(); });
                            return req;
                        },
                    };
                },
            };
            return tx;
        },
    };
    const G = {
        WorldStore: {
            async openDb() { return fakeDb; },
        },
    };
    const sandbox = { console, window: G, crypto, Blob, Uint8Array };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(root, "site/engine/app/world-assets.js"), "utf8"), sandbox);

    const assets = G.WorldAssets;
    const blob = new Blob([new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])], { type: "image/png" });
    const hash = await assets.digest(blob);
    assert.match(hash, /^[a-f0-9]{64}$/);
    const stored = await assets.put(blob, hash);
    assert.equal(stored.hash, hash);
    assert.equal(stored.byteLength, 8);

    const got = await assets.get(hash);
    assert.equal(got.size, 8);

    // 篡改存储内容，get() 必须因 SHA-256 校验失败拒绝
    kv.set(hash, new Blob([new Uint8Array([9, 9, 9])], { type: "image/png" }));
    await assert.rejects(assets.get(hash), /校验|损坏|不一致|匹配/);
});
