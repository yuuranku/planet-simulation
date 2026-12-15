"use strict";
// 回归：笔记照片写入失败后不得静默进内存缓存；导出/导入必须核对引用完整性。
// 直接载入打包文件里同一段源码（切片 photoDb/photosFor/importPhotos）用内存照片库运行，
// 避免整页 DOM 桩；readPhoto 的写入检查用源码标记断言（Canvas/FileReader 环境过重）。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const evidenceSrc = fs.readFileSync(path.join(root, "site/engine/evidence/evidence.js"), "utf8");

function sliceBetween(startMark, endMark) {
    const a = evidenceSrc.indexOf(startMark);
    assert.ok(a >= 0, `找不到 ${startMark}`);
    const b = evidenceSrc.indexOf(endMark, a);
    assert.ok(b > a, `找不到 ${endMark}`);
    return evidenceSrc.slice(a, b);
}

function loadPhotoFns(photoStore) {
    const G0 = {
        WorldStore: {
            openDb: async () => ({
                transaction: () => {
                    const tx = { oncomplete: null, onerror: null, onabort: null, error: null };
                    tx.objectStore = () => ({
                        get: (k) => {
                            const req = { result: photoStore.get(k) };
                            queueMicrotask(() => {
                                req.onsuccess && req.onsuccess();
                                queueMicrotask(() => tx.oncomplete && tx.oncomplete());
                            });
                            return req;
                        },
                        put: (v, k) => {
                            const req = { result: k };
                            queueMicrotask(() => {
                                if (photoStore.fail) {
                                    tx.error = new Error("quota");
                                    tx.onerror && tx.onerror();
                                    return;
                                }
                                photoStore.set(k, v);
                                req.onsuccess && req.onsuccess();
                                queueMicrotask(() => tx.oncomplete && tx.oncomplete());
                            });
                            return req;
                        },
                    });
                    return tx;
                },
            }),
        },
    };
    const S = { photos: new Map() };
    const sandbox = {
        console, G0, S,
        crypto: { randomUUID: () => "12345678-1234-1234-1234-123456789abc" },
    };
    sandbox.globalThis = sandbox;
    vm.createContext(sandbox);
    const photoDbSrc = sliceBetween("const photoDb = (() => {", "\n    function photoUrl");
    const photosForSrc = sliceBetween("async function photosFor(doc)", "\n    async function importPhotos");
    const importPhotosSrc = sliceBetween("async function importPhotos(map, doc)", "\n    async function init");
    vm.runInContext(`${photoDbSrc}\n${photosForSrc}\n${importPhotosSrc}\nthis.__fns = { photoDb, photosFor, importPhotos };`, sandbox);
    return sandbox.__fns;
}

const docWith = (id) => ({
    items: [{ photo: { id, filter: "none" }, blocks: [{ type: "photo", photo: id }] }],
});

test("readPhoto 写入失败时抛错且不进内存缓存（源码标记）", () => {
    assert.match(evidenceSrc, /if \(await photoDb\.put\(id, data\) !== id\)\s*\n\s*throw new Error\('照片保存失败/);
});

test("photosFor：引用缺图时抛错，不再静默跳过", async () => {
    const store = new Map();
    const { photosFor } = loadPhotoFns(store);
    await assert.rejects(photosFor(docWith("phmissing")), /缺失/);
    store.set("phmissing", "data:image/webp;base64,AAA");
    const out = await photosFor(docWith("phmissing"));
    assert.equal(out["phmissing"], "data:image/webp;base64,AAA");
});

test("importPhotos：文件缺引用照片时抛错；齐全时正常导入", async () => {
    const store = new Map();
    const { importPhotos } = loadPhotoFns(store);
    const good = "data:image/webp;base64,AAA";
    await assert.rejects(importPhotos({ phother: good }, docWith("phmissing")), /缺失/);
    await importPhotos({ phmissing: good }, docWith("phmissing"));
    assert.equal(store.get("phmissing"), good);
});
