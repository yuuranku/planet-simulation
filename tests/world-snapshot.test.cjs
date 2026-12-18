"use strict";
// 世界数据包 v2（分块快照）端到端测试：在 VM 里加载 codec/export/import，
// 构造含大 TypedArray、巨型数组、循环引用与 Set/Map 的世界，导出后用 fflate 解包核对
// 分块结构、清单、精度无损、跨块重组与二进制还原。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { unzipSync, strFromU8 } = require("fflate");

const root = path.join(__dirname, "..");
const R = (f) => fs.readFileSync(path.join(root, f), "utf8");
const sourceCodec = R("site/engine/core/world-codec.js");
const sourceExport = R("site/engine/core/world-export.js");
const sourceImport = R("site/engine/core/world-import.js");

function load(source, extra) {
    const scope = Object.assign({
        self: undefined, TextEncoder, TextDecoder, Blob, Response, CompressionStream, DecompressionStream,
        Date, Uint8Array, Uint32Array, Float32Array, Int32Array, Uint8ClampedArray, ArrayBuffer, DataView,
        Set, Map, WeakMap, WeakSet, Math, String, Number, JSON, Error, Object
    }, extra || {});
    scope.globalThis = scope;
    vm.createContext(scope);
    vm.runInContext(source, scope);
    return scope;
}
function modules() {
    const codec = load(sourceCodec);
    const exp = load(sourceExport, { WorldCodec: codec.WorldCodec });
    const imp = load(sourceImport);
    return { codec: codec.WorldCodec, exp: exp.WorldExport, imp: imp.WorldImport };
}

async function roundTrip(world, meta) {
    const m = modules();
    const blob = await m.exp.build(world, meta);
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    const manifest = JSON.parse(strFromU8(files["manifest.json"]));
    const res = await m.imp.decode(await blob.arrayBuffer());
    return { blob, files, manifest, world: res.world, manifestOut: res.manifest };
}

test("世界数据包 v2：分块结构、清单与二进制精度无损", async () => {
    const { exp } = modules();
    assert.equal(exp.SCHEMA, "planet-world-full");
    assert.equal(exp.VERSION, 2);
    const big = new Float32Array(30000);
    for (let i = 0; i < big.length; i++) big[i] = i * 0.5 + 0.125;
    const world = {
        state: { seed: 12345, hv: 5 },
        P: { W: 128, elev: big },
        Hc: { R: { nR: 10 } },
        history: { events: [{ year: 2400, kind: "found" }] }
    };
    const meta = {
        engineVersion: "1.7.0.5", rulesVersion: "5", name: "测试世界", sourceState: world.state,
        people: [{ id: "p1", name: "阿尔文" }], names: { world: "测试世界", "country:3": "玄典" },
        markers: [{ x: 12.5, y: -30.1, n: "Obsidian" }], customLabels: ["custom:1"],
        evidence: { items: [{ text: "笔记" }] }, evidencePhotos: { phabc: "data:image/webp;base64,AAAA" }
    };
    const blob = await exp.build(world, meta);
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    assert.ok(files["manifest.json"] && files["README.md"], "缺少清单或说明");
    const readme = strFromU8(files["README.md"]);
    assert.ok(readme.includes("world") || readme.includes("世界"), "README 应说明数据包结构");
    assert.ok(readme.includes("__binary"), "README 应说明二进制还原");
    assert.ok(Object.keys(files).some(n => n.startsWith("parts/") && n.endsWith(".json.gz")), "缺少分块文件");
    assert.ok(Object.keys(files).some(n => n.startsWith("arrays/")), "缺少二进制块");
    assert.ok(!files["world.json"], "v2 不再输出单个大 world.json");
    const manifest = JSON.parse(strFromU8(files["manifest.json"]));
    assert.equal(manifest.format, 2);
    assert.equal(manifest.chunked, true);
    assert.ok(manifest.tree, "缺少分块引用树");
    assert.equal(manifest.sourceState.seed, 12345);
    assert.ok(manifest.binaries.some(x => x.type === "Float32Array" && x.length === 30000));
    // 附件（人物/标记/改名/嵌字证据与照片）一并写入清单，供导入端原样还原
    assert.equal(manifest.people[0].name, "阿尔文");
    assert.equal(manifest.names["country:3"], "玄典");
    assert.equal(manifest.markers[0].n, "Obsidian");
    assert.deepEqual(manifest.customLabels, ["custom:1"]);
    assert.equal(manifest.evidence.items[0].text, "笔记");
    assert.equal(manifest.evidencePhotos.phabc, "data:image/webp;base64,AAAA");

    const { world: restored, manifestOut } = await roundTrip(world, meta);
    assert.equal(manifestOut.people[0].id, "p1", "导入端应能从 decode 结果读到人物附件");
    assert.equal(manifestOut.evidencePhotos.phabc, "data:image/webp;base64,AAAA");
    assert.equal(restored.state.seed, 12345);
    assert.equal(restored.P.W, 128);
    assert.equal(restored.Hc.R.nR, 10);
    assert.equal(restored.history.events[0].kind, "found");
    assert.equal(restored.P.elev.constructor.name, "Float32Array");
    assert.equal(restored.P.elev.length, 30000);
    for (let i = 0; i < restored.P.elev.length; i++) assert.equal(restored.P.elev[i], big[i], "第 " + i + " 个浮点应无损");
});

test("世界数据包 v2：超大数组跨块重组完整", async () => {
    const world = {
        state: { seed: 7 },
        Hc: { Pol: { military: { campaigns: Array.from({ length: 200000 }, (_, i) => ({ year: i, text: "战役".repeat(30) + i })) } } }
    };
    const { manifest, world: restored } = await roundTrip(world, { sourceState: world.state, name: "大世界" });
    const n = restored.Hc.Pol.military.campaigns.length;
    assert.equal(n, 200000, "跨块战役应全部还原");
    assert.equal(restored.Hc.Pol.military.campaigns[0].year, 0);
    assert.equal(restored.Hc.Pol.military.campaigns[n - 1].year, 199999);
    assert.ok(manifest.tree, "大数组应产生引用树");
});

test("世界数据包 v2：Set/Map 与小数组按 JSON.stringify 语义处理", async () => {
    const world = { Hy: { lake: new Uint8Array([9, 8, 7]) }, tags: new Set([1, 2]), meta: new Map([["k", "v"]]) };
    const { world: restored } = await roundTrip(world, { sourceState: { seed: 1 } });
    assert.deepEqual(restored.Hy.lake, { 0: 9, 1: 8, 2: 7 });
    assert.deepEqual(restored.tags, {});
    assert.deepEqual(restored.meta, {});
});
