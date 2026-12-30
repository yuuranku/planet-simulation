"use strict";
const assert = require("node:assert/strict");
const { webcrypto } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");
const { createFakeIndexedDB } = require("./helpers/world-backends.cjs");

const source = fs.readFileSync(path.join(__dirname, "../site/engine/core/world-snapshot.js"), "utf8");

function setup(t, failUpload = false) {
    const writes = { pending: 0, peak: 0, count: 0, commits: [], compressed: 0, maxInFlight: 0 };
    const data = new Map();
    // 暂停第一块，让后面的分块先写完。验证清单和回退都等待最慢的一块。
    let release;
    const gate = new Promise(resolve => { release = resolve; });
    const timeout = setTimeout(release, 2000);
    t.after(() => clearTimeout(timeout));
    const { indexedDB } = createFakeIndexedDB({
        beforeWrite() { writes.commits.push(["idb", writes.pending]); }
    });
    async function fetch(url, init) {
        if (url.endsWith("/ping")) return new Response("ok");
        if (init.method !== "PUT") return data.has(url) ? new Response(data.get(url)) : new Response(null, { status: 404 });
        if (url.includes("/blob/")) {
            const id = ++writes.count;
            writes.peak = Math.max(writes.peak, ++writes.pending);
            if (id === 1) await gate;
            writes.pending--;
            if (id === 2 && failUpload) {
                setImmediate(release);
                return new Response(null, { status: 500 });
            }
            if (id === 13) setImmediate(release);
        } else {
            writes.commits.push(["native", writes.pending]);
        }
        data.set(url, init.body);
        return new Response("ok");
    }
    function recordCompression(format) {
        const inFlight = ++writes.compressed - (writes.count - writes.pending);
        writes.maxInFlight = Math.max(writes.maxInFlight, inFlight);
        return new CompressionStream(format);
    }
    const context = {
        indexedDB, fetch, crypto: webcrypto, Blob, Response, CompressionStream: recordCompression, DecompressionStream,
        Uint8Array, ArrayBuffer, Map, Set, AbortController, setTimeout, clearTimeout, btoa, atob
    };
    context.self = context;
    vm.runInNewContext(source, context);
    const world = {
        K: { layers: Array.from({ length: 9 }, (_, i) => new Uint8Array(32768 + i).fill(i)) },
        Hc: { Pol: { military: { campaigns: Array.from({ length: 1100 }, (_, id) => ({ id })), effects: [], armies: [] } } }
    };
    return { api: context.WorldSnapshot, world, writes, release };
}

for (const backend of ["native", "idb"]) {
    test("snapshot pipeline drains writes before " + backend + " commit and preserves chunk order", async t => {
        const { api, world, writes } = setup(t, backend === "idb");
        const progress = [];
        await api.save("test", world, (done, total) => progress.push([done, total]));
        assert.deepEqual(progress, Array.from({ length: 13 }, (_, i) => [i + 1, 13]));
        assert.deepEqual(writes.commits, [[backend, 0]]);
        assert.equal(writes.pending, 0);
        assert.ok(writes.peak > 1 && writes.peak <= 4);
        assert.equal(writes.compressed, 13); // 正文、9 个数组、3 段历史
        if (backend === "native") {
            assert.equal(writes.count, 13);
            assert.ok(writes.maxInFlight <= 4);
        } else {
            assert.ok(writes.count <= 4);
        }
        const restored = await api.read("test");
        assert.deepEqual(Array.from(restored.K.layers), world.K.layers);
        const military = restored.Hc.Pol.military;
        assert.equal(military.campaigns.length, 0);
        await api.history(military);
        assert.deepEqual(Array.from(military.campaigns, row => row.id), world.Hc.Pol.military.campaigns.map(row => row.id));
    });
}

test("snapshot pipeline waits for active uploads before rejecting a broken archive", async t => {
    const { api, world, writes, release } = setup(t);
    world.Hc.Pol.military.campaigns[0] = {
        toJSON() {
            setImmediate(release);
            throw new Error("archive failed");
        }
    };
    await assert.rejects(api.save("test", world), /archive failed/);
    assert.ok(writes.count > 0);
    assert.equal(writes.pending, 0);
    assert.deepEqual(writes.commits, []);
});
