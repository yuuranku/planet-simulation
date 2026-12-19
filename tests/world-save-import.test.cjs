const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const context = vm.createContext({
    Blob, DataView, TextDecoder, TextEncoder, Uint8Array, URL, queueMicrotask,
});
vm.runInContext(fs.readFileSync(path.join(__dirname, "../site/engine/app/world-package.js"), "utf8"), context);
const { WorldPackage } = context;

const engineVersion = "1.4.7";
const rulesVersion = "anchors-1.4.3-three-systems";
const digest = async blob => crypto.createHash("sha256").update(Buffer.from(await blob.arrayBuffer())).digest("hex");

async function fixture(sourceEngine, sourceRules = rulesVersion) {
    const bitmap = new Blob([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], { type: "image/png" });
    const hash = await digest(bitmap);
    const asset = { hash, mime: bitmap.type, byteLength: bitmap.size };
    const state = { seed: 81, terrainInput: { asset } };
    if (sourceEngine === "1.4.3") state.engine = sourceEngine;
    const record = {
        engineVersion: sourceEngine, rulesVersion: sourceRules, state,
        people: [{ id: "p1", worldKey: "old-world" }],
        markers: [{ x: 3, y: 4, n: "旧城" }],
        names: { "city:42": "旧城" },
    };
    const file = await WorldPackage.encode(record, { get: async () => bitmap, digest });
    return { file, hash, record };
}

function importOptions() {
    const stored = new Map();
    const versions = [];
    return {
        stored, versions, engineVersion, rulesVersion,
        validateState(state) { assert.equal(state.seed, 81); },
        validatePeople(people, state, upgradedFrom) {
            assert.equal(people[0].id, "p1");
            assert.equal(state.seed, 81);
            versions.push(upgradedFrom);
        },
        assets: { digest, put: async (blob, hash) => stored.set(hash, blob) },
    };
}

for (const sourceEngine of ["1.4.3", "1.4.6", engineVersion]) {
    test("opening a world archive saved with rules " + sourceEngine, async () => {
        const { file, hash, record } = await fixture(sourceEngine);
        const opts = importOptions();
        const restored = await WorldPackage.decode(file, opts);
        const previous = sourceEngine === engineVersion ? null : sourceEngine;
        assert.equal(restored.engineVersion, engineVersion);
        assert.equal(restored.upgradedFrom, previous);
        assert.equal(restored.state.engine, undefined);
        assert.equal(restored.state.terrainInput.asset.hash, hash);
        assert.deepEqual(JSON.parse(JSON.stringify(restored.markers)), record.markers);
        assert.equal(restored.names["city:42"], record.names["city:42"]);
        assert.deepEqual(opts.versions, [previous]);
        assert.equal(await digest(opts.stored.get(hash)), hash);
        if (sourceEngine === "1.4.3") assert.equal(record.state.engine, sourceEngine);
    });
}

test("unknown engines and rules remain rejected before saving resources", async () => {
    for (const [engine, rules] of [["1.4.8", rulesVersion], ["1.4.6", "unknown"]]) {
        const { file } = await fixture(engine, rules);
        const opts = importOptions();
        await assert.rejects(WorldPackage.decode(file, opts), /其他规则版本/);
        assert.equal(opts.stored.size, 0);
    }
});

test("truncated ZIP and early JSON files report their own import errors", async () => {
    const { file } = await fixture("1.4.6");
    const opts = importOptions();
    await assert.rejects(WorldPackage.decode(file.slice(0, file.size - 22), opts), /ZIP.*不完整或已损坏/);
    const json = new Blob([JSON.stringify({ schema: "planet-forge-world-v1", format: 2 })]);
    await assert.rejects(WorldPackage.decode(json, opts), /早期 \.planet\.json/);
    assert.equal(opts.stored.size, 0);
});

test("decode rejects non-object state and non-numeric customLabel coordinates", async () => {
    const fflate = require("fflate");
    const makeZip = (manifest) => new Blob([fflate.zipSync({ "world.json": fflate.strToU8(JSON.stringify(manifest)) })]);
    const opts = importOptions();
    await assert.rejects(WorldPackage.decode(makeZip({
        schema: "planet-forge-world", format: 5, engineVersion: "1.4.6", rulesVersion,
        state: 42, people: [], resources: [], markers: [], names: {}
    }), opts), /世界设置无效/);
    await assert.rejects(WorldPackage.decode(makeZip({
        schema: "planet-forge-world", format: 5, engineVersion, rulesVersion,
        state: { seed: 81 }, people: [{ id: "p1", worldKey: "old-world" }], resources: [], markers: [], names: {},
        customLabels: [{ text: "测试", pts: [[null, ""]] }]
    }), opts), /地图嵌字无效/);
});
