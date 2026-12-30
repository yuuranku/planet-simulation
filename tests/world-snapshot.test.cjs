"use strict";
// 回归：通用世界快照存取往返——大数组分块、循环引用同一性、历史日志懒加载、签名未命中回退 null。
// 用内存版最小 IndexedDB 桩载入构建产物 world-snapshot.js；CompressionStream 缺失时模块走未压缩路径同样成立。
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const root = path.join(__dirname, "..");
const src = fs.readFileSync(path.join(root, "site/engine/core/world-snapshot.js"), "utf8");

function fakeIndexedDB() {
    const stores = new Map(); // name -> Map
    function makeStore(name) {
        if (!stores.has(name)) stores.set(name, new Map());
        const data = stores.get(name);
        return {
            _pending: 0, _tx: null,
            put(value, key) { this._run(() => { data.set(key, value); return undefined; }); },
            get(key) {
                const req = { result: undefined, onsuccess: null, onerror: null };
                this._run(() => { req.result = structuredClone(data.get(key)); if (req.onsuccess) req.onsuccess(); });
                return req;
            },
            delete(key) { this._run(() => { data.delete(key); }); },
            _run(fn) {
                const tx = this._tx;
                tx._pending++;
                setTimeout(() => {
                    fn();
                    tx._pending--;
                    if (tx._pending === 0 && tx.oncomplete) tx.oncomplete();
                }, 0);
            }
        };
    }
    function makeDb() {
        return {
            objectStoreNames: { contains: (n) => stores.has(n) },
            createObjectStore: (n) => { makeStore(n); },
            transaction: (name) => {
                const tx = { _pending: 0, oncomplete: null, onerror: null, onabort: null, error: null };
                const store = makeStore(name);
                store._tx = tx;
                tx.objectStore = () => store;
                return tx;
            },
            close() {}
        };
    }
    return {
        open() {
            const req = { result: null, onupgradeneeded: null, onsuccess: null, onerror: null, onblocked: null, error: null };
            const db = makeDb();
            req.result = db;
            setTimeout(() => {
                if (req.onupgradeneeded) req.onupgradeneeded();
                if (req.onsuccess) req.onsuccess();
            }, 0);
            return req;
        }
    };
}

function loadSnapshot(extra = {}, script = src) {
    const sandbox = {
        indexedDB: fakeIndexedDB(),
        CompressionStream: globalThis.CompressionStream,
        DecompressionStream: globalThis.DecompressionStream,
        Response: globalThis.Response,
        Blob: globalThis.Blob,
        AbortController: globalThis.AbortController,
        crypto: globalThis.crypto,
        btoa: globalThis.btoa,
        atob: globalThis.atob,
        Float32Array, Uint8Array, console, setTimeout, clearTimeout, queueMicrotask, WeakMap, WeakSet, Map, Set, ArrayBuffer, Object, JSON, Promise, Error,
        ...extra
    };
    sandbox.self = sandbox;
    sandbox.window = sandbox;
    vm.createContext(sandbox);
    vm.runInContext(script, sandbox, { filename: "world-snapshot.js" });
    return sandbox.WorldSnapshot;
}

const plain = (v) => JSON.parse(JSON.stringify(v));

function sampleWorld() {
    const shared = { name: "shared", big: new Float32Array(20000) };
    shared.big[123] = 4.5;
    return {
        K: shared,
        Hy: shared, // 同一引用：还原后必须还是同一对象
        Cl: { temp: [1, 2, 3] },
        Cv: { hist: { W: 4 } },
        Hc: { Pol: { military: { campaigns: [{ id: "c1" }], effects: [{ id: "e1" }], armies: [{ id: "a1" }] } } },
        generationMs: 42
    };
}

test("快照往返：大数组还原、引用同一性保持、历史日志经 history() 懒加载", async () => {
    const snap = loadSnapshot();
    const world = sampleWorld();
    await snap.save("sig-1", world);
    const back = await snap.read("sig-1");
    assert.ok(back, "应命中快照");
    assert.equal(back.K, back.Hy, "同一引用还原后必须仍是同一对象");
    assert.ok(back.K.big instanceof Float32Array);
    assert.equal(back.K.big.length, 20000);
    assert.equal(back.K.big[123], 4.5);
    assert.equal(back.generationMs, 42);
    assert.deepEqual(plain(back.Hc.Pol.military.campaigns), [], "日志先存空数组占位");
    await snap.history(back.Hc.Pol.military);
    assert.deepEqual(plain(back.Hc.Pol.military.campaigns), [{ id: "c1" }]);
    assert.deepEqual(plain(back.Hc.Pol.military.effects), [{ id: "e1" }]);
    assert.deepEqual(plain(back.Hc.Pol.military.armies), [{ id: "a1" }]);
});

test("两次读取独立克隆，数组、循环与 Map/Set 中的分块引用保持顺序与身份", async () => {
    const snap = loadSnapshot();
    const world = sampleWorld(), { big } = world.K;
    const layers = Array.from({ length: 9 }, (_, i) => new Uint32Array(10000 + i).fill(i));
    world.K.layers = layers;
    world.K.members = new Set([world.K, big, layers[7]]);
    world.K.links = new Map([[big, world.K], [world.K, big]]);
    await snap.save("shared", world);
    const a = await snap.read("shared");
    a.K.big[123] = -1;
    a.K.layers[7][0] = 5;
    a.K.members.clear();
    const b = await snap.read("shared");
    assert.equal(b.K.big[123], 4.5);
    assert.equal(b.K.links.get(b.K.big), b.K);
    assert.equal(b.K.links.get(b.K), b.K.big);
    assert.deepEqual([...b.K.members], [b.K, b.K.big, b.K.layers[7]]);
    for (const [i, layer] of b.K.layers.entries()) {
        assert.equal(layer.length, 10000 + i);
        assert.equal(layer[0], i);
    }
});

test("签名未命中返回 null；remove 后再读为 null", async () => {
    const snap = loadSnapshot();
    await snap.save("sig-a", sampleWorld());
    assert.equal(await snap.read("sig-b"), null);
    await snap.remove("sig-a");
    assert.equal(await snap.read("sig-a"), null);
});

test("原生接口可用时快照分块落原生 blob、清单落原生 kv，重启后空浏览器库仍可完整还原", async () => {
    const blobs = new Map();
    const kvs = new Map();
    const nativeFetch = async (url, init = {}) => {
        const method = (init.method || "GET").toUpperCase();
        if (url === "/__planet_data__/ping") {
            return new Response("ok", { status: 200 });
        }
        if (url.startsWith("/__planet_data__/blob/")) {
            const hash = url.slice("/__planet_data__/blob/".length);
            if (method === "PUT") {
                const buf = Buffer.from(await init.body.arrayBuffer());
                blobs.set(hash, buf);
                return new Response(null, { status: 201 });
            }
            if (method === "GET") {
                const hit = blobs.get(hash);
                return hit ? new Response(hit, { status: 200 }) : new Response(null, { status: 404 });
            }
            if (method === "DELETE") {
                blobs.delete(hash);
                return new Response(null, { status: 200 });
            }
        }
        if (url.startsWith("/__planet_data__/kv/snapshots/")) {
            const key = decodeURIComponent(url.slice("/__planet_data__/kv/snapshots/".length));
            if (method === "PUT") {
                kvs.set(key, String(init.body));
                return new Response(null, { status: 201 });
            }
            if (method === "GET") {
                const hit = kvs.get(key);
                return hit !== undefined ? new Response(hit, { status: 200 }) : new Response(null, { status: 404 });
            }
            if (method === "DELETE") {
                kvs.delete(key);
                return new Response(null, { status: 200 });
            }
        }
        return new Response(null, { status: 404 });
    };

    // 第一个实例：写入快照（只落原生）
    const snap1 = loadSnapshot({ fetch: nativeFetch });
    const world = sampleWorld();
    world.K.selfRef = world.K; // 循环引用验证
    world.K.links = new Map([[world.K.big, world.K], [world.K, world.K.big]]);
    await snap1.save("sig-native-1", world);
    assert.ok(blobs.size >= 4, "正文、大数组与历史分块应落原生 blob");
    assert.equal(kvs.has("sig-native-1"), true, "快照清单应落原生 kv");

    // 第二个实例：全新的空 IndexedDB（模拟换端口重启），应直接从原生完整还原
    const snap2 = loadSnapshot({ fetch: nativeFetch });
    const back = await snap2.read("sig-native-1");
    assert.ok(back, "新实例应从原生命中快照");
    assert.equal(back.K, back.Hy, "原生还原后共享对象引用仍应一致");
    assert.equal(back.K.selfRef, back.K, "原生还原后循环引用应保持");
    assert.equal(back.K.links.get(back.K.big), back.K);
    assert.equal(back.K.links.get(back.K), back.K.big);
    assert.ok(back.K.big instanceof Float32Array);
    assert.equal(back.K.big[123], 4.5);
    assert.deepEqual(plain(back.Hc.Pol.military.campaigns), []);
    await snap2.history(back.Hc.Pol.military);
    assert.deepEqual(plain(back.Hc.Pol.military.campaigns), [{ id: "c1" }]);
    assert.deepEqual(plain(back.Hc.Pol.military.effects), [{ id: "e1" }]);
    assert.deepEqual(plain(back.Hc.Pol.military.armies), [{ id: "a1" }]);

    await snap2.remove("sig-native-1");
    assert.equal(kvs.has("sig-native-1"), false);
    assert.equal(await snap2.read("sig-native-1"), null);
});

test("快照往返完整保留 Date、RegExp、BigInt 与 DataView（原生模式）", async () => {
    const blobs = new Map();
    const kvs = new Map();
    const nativeFetch = async (url, init = {}) => {
        const method = (init.method || "GET").toUpperCase();
        if (url === "/__planet_data__/ping") return new Response("ok", { status: 200 });
        if (url.startsWith("/__planet_data__/blob/")) {
            const hash = url.slice("/__planet_data__/blob/".length);
            if (method === "PUT") {
                blobs.set(hash, Buffer.from(await init.body.arrayBuffer()));
                return new Response(null, { status: 201 });
            }
            if (method === "GET") {
                const hit = blobs.get(hash);
                return hit ? new Response(hit, { status: 200 }) : new Response(null, { status: 404 });
            }
        }
        if (url.startsWith("/__planet_data__/kv/snapshots/")) {
            const key = decodeURIComponent(url.slice("/__planet_data__/kv/snapshots/".length));
            if (method === "PUT") { kvs.set(key, String(init.body)); return new Response(null, { status: 201 }); }
            if (method === "GET") {
                const hit = kvs.get(key);
                return hit !== undefined ? new Response(hit, { status: 200 }) : new Response(null, { status: 404 });
            }
        }
        return new Response(null, { status: 404 });
    };
    const snap = loadSnapshot({ fetch: nativeFetch });
    const dvBuf = new ArrayBuffer(8);
    new DataView(dvBuf).setUint32(0, 0x12345678, false);
    const createdAt = new Date("2026-12-19T00:00:00.000Z");
    await snap.save("sig-special-types", {
        K: { createdAt, pattern: /^abc\d+$/i, count: 9007199254740993n, view: new DataView(dvBuf) },
        generationMs: 1
    });
    const back = await snap.read("sig-special-types");
    assert.equal(Object.prototype.toString.call(back.K.createdAt), "[object Date]");
    assert.equal(back.K.createdAt.toISOString(), "2026-12-19T00:00:00.000Z");
    assert.equal(Object.prototype.toString.call(back.K.pattern), "[object RegExp]");
    assert.equal(back.K.pattern.source, "^abc\\d+$");
    assert.equal(back.K.pattern.flags, "i");
    assert.equal(back.K.count, 9007199254740993n);
    assert.equal(Object.prototype.toString.call(back.K.view), "[object DataView]");
    assert.equal(back.K.view.getUint32(0, false), 0x12345678);
});

test("并行压缩快照保留数组顺序与共享引用，失败时可就地压缩并读回", async () => {
    const LocalWorker = require("./helpers/core-worker.cjs");
    for (const fail of [false, true]) {
        let opened = 0, stopped = 0;
        const snap = loadSnapshot({
            importScripts() {},
            location: { search: "?build=test" },
            navigator: { hardwareConcurrency: 8 },
            Worker: class extends LocalWorker {
                constructor(url, options) {
                    assert.equal(url, "world-snapshot.js?build=test");
                    super(url, options);
                    opened++;
                }
                postMessage(data) {
                    if (fail) queueMicrotask(() => this.onmessageerror());
                    else super.postMessage(data);
                }
                terminate() { stopped++; return super.terminate(); }
            }
        });
        const world = sampleWorld();
        world.K.values = Array.from({ length: 11 }, (_, i) => new Uint8Array(65536 + i).fill(i + 1));
        await snap.save("chunks", world);
        assert.equal(opened, 4);
        assert.equal(stopped, opened);
        const loaded = await snap.read("chunks");
        assert.equal(loaded.K, loaded.Hy);
        assert.equal(loaded.K.big[123], 4.5);
        assert.equal(loaded.K.values.length, world.K.values.length);
        for (const [i, value] of world.K.values.entries()) {
            assert.equal(value.byteLength, 65536 + i);
            assert.deepEqual(loaded.K.values[i], value);
        }
    }
});

test("IndexedDB 还原稀疏数组的附加属性，并保留有同名 worldArray 字段的普通对象", async () => {
    const snap = loadSnapshot();
    const items = new Array(8);
    items[2] = { id: 15 };
    items.raster = new Uint8Array(33000).fill(9);
    items.parent = items;
    await snap.save("metadata", { K: { items, grid: items.raster, label: { worldArray: 0, name: "地形" } } });
    const { K } = await snap.read("metadata");
    assert.equal(K.items.length, 8);
    assert.equal(1 in K.items, false);
    assert.equal(K.items.parent, K.items);
    assert.ok(K.items.raster === K.grid);
    assert.equal(K.items.raster[200], 9);
    assert.deepEqual(K.label, { worldArray: 0, name: "地形" });
});

test("V2 缺少或损坏快照时不回读旧清单或同名的浏览器快照，清理也只作用于本目录", async () => {
    const indexedDB = fakeIndexedDB();
    const web = loadSnapshot({ indexedDB });
    const signature = "demo\0engine\0rules|gs=4";
    await web.save(signature, sampleWorld());
    assert.ok(await web.read(signature));
    const offline = loadSnapshot({ indexedDB, fetch: async () => { throw Error("连接中断"); } });
    offline.setDirectory("D:\\test-worlds");
    assert.equal(await offline.read(signature), null);
    await assert.rejects(offline.save(signature, sampleWorld()), /快照/);
    await offline.remove(signature);
    assert.ok(await web.read(signature));

    const requests = [];
    let status = 204;
    const fetch = async (url, init = {}) => {
        if (url.endsWith("/ping")) return new Response("ok", { headers: { "X-Planet-Storage-Layout": "v2" } });
        requests.push([init.method || "GET", url]);
        if (url.endsWith("/snapshot/manifest")) return new Response(status === 200 ? "{}" : null, { status });
        if (init.method === "DELETE") return new Response(null, { status: 204 });
        return new Response(null, { status: 500 });
    };
    const snap = loadSnapshot({ indexedDB, fetch });
    snap.setDirectory("D:\\test-worlds");
    for (status of [204, 200, 500]) assert.ok((await snap.read(signature)) === null);
    await snap.remove(signature);
    assert.ok(await web.read(signature));
    assert.deepEqual(requests.map(([method]) => method), ["GET", "GET", "GET", "DELETE"]);
    assert.ok(requests.every(([, url]) => url.includes("/worlds/") && url.includes("/snapshot/manifest")));
    await assert.rejects(snap.save(signature, sampleWorld()), /快照/);
    assert.ok(!requests.some(([, url]) => url.includes("/kv/")));
    const count = requests.length;
    assert.equal(await snap.read("1703r9:old"), null);
    assert.equal(requests.length, count);
});

test("V2 正文逐字节解码跨块中文，按解压总字节限额并在解压前核对哈希", async () => {
    const { gzipSync } = require("node:zlib");
    const { sha256Hex } = require("./helpers/world-backends.cjs");
    const signature = "earth-personal|utf8";
    const world = { K: { name: "暮冰星 · 𠀀海🌋" } };
    const { bodyEncoded } = await loadSnapshot().serialize(world);
    const raw = Buffer.from(JSON.stringify(bodyEncoded));
    const pack = gzipSync(raw), hash = sha256Hex(pack);
    const manifest = {
        version: 2, worldId: "earth-personal", signature, bundleSize: pack.length, bundleHash: hash,
        body: { offset: 0, length: pack.length, hash }, packed: [], archives: {}
    };
    let expanded = 0, decoded = 0, flushed = 0;
    const context = {
        fetch: async url => url.endsWith("/snapshot/manifest") ? Response.json(manifest) : new Response(pack, { status: 206 }),
        DecompressionStream: class {
            constructor(format) {
                expanded++;
                const stream = new DecompressionStream(format);
                this.writable = stream.writable;
                this.readable = stream.readable.pipeThrough(new TransformStream({
                    transform(chunk, controller) {
                        for (const b of chunk) controller.enqueue(Uint8Array.of(b));
                    }
                }));
            }
        },
        TextDecoder: class extends TextDecoder {
            decode(chunk, options) {
                if (options?.stream) decoded += chunk.byteLength;
                else flushed++;
                return super.decode(chunk, options);
            }
        }
    };
    const read = limit => {
        const script = src.replace(/const MAX_ARRAY_EXPAND_BYTES = [^;]+;/, "const MAX_ARRAY_EXPAND_BYTES = " + limit + ";");
        const api = loadSnapshot(context, script);
        api.setDirectory("test-worlds", true);
        return api.read(signature);
    };
    assert.deepEqual(plain(await read(raw.length)), world);
    assert.equal(decoded, raw.length);
    assert.equal(flushed, 1);
    decoded = 0;
    assert.equal(await read(raw.length - 1), null);
    assert.equal(decoded, raw.length - 1, "超限字节不得进入解码器");
    assert.equal(flushed, 1, "超限时不发布部分正文");
    pack[pack.length - 1] ^= 1; // 保留 gzip 文件头，确保是哈希校验先拦截。
    assert.equal(await read(raw.length), null);
    assert.equal(expanded, 2, "校验失败时不得启动解压");
});

test("V2 懒加载按日志种类合并 Range，完整校验后按原顺序发布，损坏后可重试", async () => {
    let pack, manifest;
    const ranges = [];
    const fetch = async (url, init = {}) => {
        if (url.endsWith("/ping")) return new Response("ok", { headers: { "X-Planet-Storage-Layout": "v2" } });
        if (url.endsWith("/snapshot/manifest")) {
            if (init.method === "PUT") {
                manifest = JSON.parse(init.body);
                return new Response(null, { status: 201 });
            }
            return Response.json(manifest);
        }
        if (url.endsWith("/snapshot/pack")) {
            if (init.method === "PUT") {
                pack = Buffer.from(await init.body.arrayBuffer());
                const sha256 = require("./helpers/world-backends.cjs").sha256Hex(pack);
                return Response.json({ size: pack.length, sha256 });
            }
            const [start, end] = init.headers.Range.slice(6).split("-").map(Number);
            ranges.push([start, end]);
            return new Response(pack.subarray(start, end + 1), { status: 206 });
        }
        return new Response(null, { status: 404 });
    };
    const snap = loadSnapshot({ fetch });
    snap.setDirectory("D:\\test-worlds");
    const world = sampleWorld();
    world.Hc.Pol.military.campaigns = Array.from({ length: 4200 }, (_, n) => ({ id: n }));
    const signature = "earth-personal|test";
    await snap.save(signature, world);
    const loaded = await snap.read(signature);
    const military = loaded.Hc.Pol.military;
    const { campaigns, armies } = manifest.archives;
    assert.equal(campaigns.length, 5);
    assert.deepEqual(ranges.splice(0), [[0, armies[0].offset - 1]]);
    assert.equal(military.campaigns.length, 0);

    // 未打开历史就导出时也必须完整保留分块，且不触发当前世界的懒加载。
    const serialized = await snap.serialize(loaded);
    assert.equal(serialized.archives.campaigns.length, 5);
    assert.equal(ranges.splice(0).length, 3);
    assert.equal(military.campaigns.length, 0);

    const badOffset = manifest.archives.effects[0].offset;
    pack[badOffset] ^= 1;
    const reading = snap.history(military);
    assert.equal(snap.history(military), reading);
    await assert.rejects(reading, /校验失败/);
    assert.equal(military.campaigns.length, 0, "后续分块损坏时不能先发布部分军史");
    assert.equal(snap.archiveStats(military).campaignChunks, 5);
    pack[badOffset] ^= 1;
    ranges.length = 0;
    await snap.history(military);
    assert.deepEqual(plain(military), world.Hc.Pol.military);
    assert.equal(ranges.length, 3);
    assert.deepEqual(ranges[0], [campaigns[0].offset, badOffset - 1]);
    assert.equal(snap.history(military), null);

    manifest.bundleSize = pack.length - 1;
    ranges.length = 0;
    assert.equal(await snap.read(signature), null);
    assert.equal(ranges.length, 0, "越界清单应在读取正文前被拒绝");
});

test("IndexedDB 应用修改时仅在规则相同的两版世界间原子转存历史", async () => {
    const snap = loadSnapshot();
    const before = "old\0engine\0rules|gv=2&gs=4", after = "new\0engine\0rules|gv=2&gs=4|pre-edit=1";
    const world = sampleWorld();
    await snap.save(before, world);
    for (const key of [before, after.replace("rules", "other"), after.replace("gs=4", "gs=3"),
        after.replace("|pre-edit=1", ""), after.replace("new", "old"), "earth-personal|pre-edit=1"]) {
        assert.equal(await snap.copyHistory(before, key), false);
    }
    snap.setReadOnly(true);
    await assert.rejects(snap.copyHistory(before, after), /停止写入/);
    snap.setReadOnly(false);
    assert.equal(await snap.copyHistory(before, after), true);
    assert.equal(await snap.read(before), null);
    assert.equal(await snap.copyHistory(before, after), false);
    const loaded = await snap.read(after);
    assert.equal(loaded.K, loaded.Hy);
    await snap.history(loaded.Hc.Pol.military);
    assert.deepEqual(plain(loaded.Hc.Pol.military), world.Hc.Pol.military);
});

test("单项重摇只复用同一底稿的历史，保留有人物的快照，拒绝关联、阶段、编辑与模组变化", async () => {
    const snap = loadSnapshot({ URLSearchParams });
    const base = "w=123&s=99&r=1088&x=g1-2-0-0%7Ew1-1-1-1&h=1234567890abcdef";
    const stages = "\0engine\0rules|2|1|9|4|{}|gv=2&gs=4";
    const rolled = base.replace("%7Ew", "%7Empoi%3A1%7Ew");
    const another = rolled.replace("mpoi", "mkoppen%3A1%2Cpoi");
    const keep = { keepSource: true };
    for (const marker of ["", "|pre-edit=1"]) {
        const from = base + stages + marker, to = rolled + stages + marker;
        await snap.save(from, sampleWorld());
        for (const invalid of [to.replace("s=99", "s=9"), to.replace("g1", "g2"), to.replace("w1-", "w2-"),
            to.replace("abcdef", "abcdee"), to.replace("engine", "other"), to.replace("rules", "other"),
            to.replace("gs=4", "gs=5"), to.replace("mpoi%3A1", "mpoi%3A10000"),
            rolled + stages + (marker ? "" : "|pre-edit=1")]) {
            assert.equal(await snap.copyHistory(from, invalid, undefined, keep), false, invalid);
        }
        assert.equal(await snap.copyHistory(from, to, undefined, keep), true);
        assert.ok(await snap.read(from), "有人物的原世界需要自己的历史");
        const next = another + stages + marker;
        assert.equal(await snap.copyHistory(to, next, undefined, { keepSource: false }), true);
        assert.equal(await snap.read(to), null);
        const loaded = await snap.read(next);
        await snap.history(loaded.Hc.Pol.military);
        assert.deepEqual(plain(loaded.Hc.Pol.military), sampleWorld().Hc.Pol.military);
    }
});

test("V2 编辑历史随已保存的世界转存，删原版后当前窗口仍可导出和展开军史", async () => {
    const worlds = new Map();
    const fromSignature = "old\0engine\0rules|gv=2&gs=4", signature = "new\0engine\0rules|gv=2&gs=4|pre-edit=1";
    let root, posts = 0;
    const fetch = async (url, init = {}) => {
        if (url.endsWith("/ping")) return new Response("ok", { headers: { "X-Planet-Storage-Layout": "v2" } });
        const worldId = url.split("/")[3];
        if (init.method === "POST") {
            assert.equal(init.headers["X-Planet-Directory"], "dir");
            assert.deepEqual(JSON.parse(init.body), { fromSignature, signature });
            assert.notEqual(worldId, root);
            const source = worlds.get(root);
            worlds.set(worldId, { pack: source.pack, manifest: { ...source.manifest, worldId, signature } });
            posts++;
            return new Response(null, { status: 204 });
        }
        if (init.method === "PUT" && url.endsWith("/pack")) {
            const pack = Buffer.from(await init.body.arrayBuffer());
            root = worldId;
            worlds.set(worldId, { pack });
            return Response.json({ size: pack.length, sha256: require("./helpers/world-backends.cjs").sha256Hex(pack) });
        }
        const row = worlds.get(worldId);
        if (!row) return new Response(null, { status: 404 });
        if (init.method === "PUT") {
            row.manifest = JSON.parse(init.body);
            return new Response(null, { status: 201 });
        }
        if (url.endsWith("/manifest")) return Response.json(row.manifest);
        const [start, end] = init.headers.Range.slice(6).split("-").map(Number);
        return new Response(row.pack.subarray(start, end + 1), { status: 206 });
    };
    // 将两条上限同步缩小 1024 倍，覆盖桌面大历史正文、低内存保护及写入前拦截。
    const scaled = src.replace(/((?:160|256) \* 1024) \* 1024/g, "$1");
    const snap = loadSnapshot({ fetch }, scaled);
    snap.setDirectory("dir");
    const world = sampleWorld();
    world.Cl.names = "a".repeat(170 * 1024);
    await snap.save(fromSignature, world);
    const loaded = await snap.read(fromSignature);
    assert.equal(loaded.Cl.names.length, world.Cl.names.length);
    const mobile = loadSnapshot({ fetch, navigator: { deviceMemory: 4 } }, scaled);
    mobile.setDirectory("dir");
    assert.equal(await mobile.read(fromSignature), null);
    await assert.rejects(mobile.save(fromSignature, world), /正文过大/);
    await assert.rejects(snap.save(fromSignature, { ...world, Cl: { names: "b".repeat(260 * 1024) } }), /正文过大/);
    const military = loaded.Hc.Pol.military;
    assert.equal(await snap.copyHistory(fromSignature, signature, military), true);
    assert.equal(posts, 1);
    worlds.delete(root);
    assert.equal((await snap.serialize(loaded)).archives.campaigns.length, 1);
    await snap.history(military);
    assert.deepEqual(plain(military), world.Hc.Pol.military);
    const reopened = await snap.read(signature);
    await snap.history(reopened.Hc.Pol.military);
    assert.deepEqual(plain(reopened.Hc.Pol.military), world.Hc.Pol.military);
});

test("导入完成立即应用编辑时 IndexedDB 先写完原图再把历史转入新键", async () => {
    const snap = loadSnapshot();
    const before = "source\0engine\0rules|gv=2&gs=4", after = "edited\0engine\0rules|gv=2&gs=4|pre-edit=1";
    const saving = snap.save(before, sampleWorld(), undefined, { includeTerrain: true });
    const copied = snap.copyHistory(before, after);
    await saving;
    assert.equal(await copied, true);
    assert.equal(await snap.read(before), null);
    const restored = await snap.read(after);
    assert.equal(restored.K.big[123], 4.5);
    await snap.history(restored.Hc.Pol.military);
    assert.equal(restored.Hc.Pol.military.campaigns[0].id, "c1");
});

test("已核对的桌面目录无需在导入后重复探活，读取仍绑定正确目录", async () => {
    const calls = [];
    const snap = loadSnapshot({ fetch: async (path, opts) => {
        calls.push([path, opts.headers?.["X-Planet-Directory"]]);
        if (path.endsWith("/ping")) throw new Error("worker busy");
        return new Response(null, { status: 204 });
    } });
    snap.setDirectory("目录 A", true);
    await snap.read("world\0engine\0rules|gs=4");
    assert.equal(calls.length, 1);
    assert.match(calls[0][0], /\/worlds\/w-.*\/snapshot\/manifest$/);
    assert.equal(calls[0][1], encodeURIComponent("目录 A"));
});

test("主属条款缺失或宗主错配时，忽略本地快照并拒绝把不完整的编年作为完整包读入", async () => {
    const snap = loadSnapshot();
    const world = sampleWorld();
    const vas = [901, 0, 920, -1];
    const valid = [{ kind: "protectorate", protectorate: { lord: 0 } }, null];
    world.Hc.Pol.polities = [{ vas: [] }, { vas, subjectTerms: valid }];
    const result = await snap.deserialize(await snap.serialize(world));
    assert.deepEqual(plain(result.Hc.Pol.polities[1].subjectTerms), valid);
    for (const subjectTerms of [undefined, [valid[0]], [null, null], [valid[0], valid[0]],
        [{ kind: "protectorate", protectorate: { lord: 1 } }, null]]) {
        world.Hc.Pol.polities[1].subjectTerms = subjectTerms;
        await snap.save("incomplete", world);
        assert.equal(await snap.read("incomplete"), null);
        await assert.rejects(snap.deserialize(await snap.serialize(world)), /主属记录/);
    }
});
