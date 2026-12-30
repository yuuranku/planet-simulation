const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const context = vm.createContext({
    Blob, DataView, DecompressionStream, TextDecoder, TextEncoder, Uint8Array, URL, queueMicrotask,
});
vm.runInContext(fs.readFileSync(path.join(__dirname, "../site/engine/app/world-package.js"), "utf8"), context);
const { WorldPackage } = context;

const run = require('./helpers/geo-run.cjs');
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

test("地球大图层异步解压与混合压缩条目逐字节一致", async () => {
    const { zipSync, strToU8 } = require("fflate");
    const data = crypto.randomBytes(700000);
    const name = "assets/" + "a".repeat(64) + ".bin";
    const other = "assets/" + "b".repeat(64) + ".bin";
    const archive = new Blob([zipSync({
        [name]: [data, { level: 1 }],
        [other]: [Uint8Array.of(3, 4, 5), { level: 0 }],
        "world.json": strToU8(JSON.stringify({ schema: "planet-forge-earth" }))
    })]);
    const restored = await WorldPackage.decode(archive, {
        decodeEarth: async (_manifest, files) => {
            assert.equal(Buffer.compare(data, files[name]), 0);
            assert.deepEqual([...files[other]], [3, 4, 5]);
            return "ok";
        }
    });
    assert.equal(restored.earthReference, "ok");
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

test('旧世界包和缺少 e 的分享链接按 gv=1 重演，地理与国家制度各自锁定固定时钟快照', async () => {
    run.loadEngine();
    const state = { ...Config.defaults(), seed: 602423356, cv: 8,
        libs: { ids: [], custom: CULTURE_LIBRARIES.slice(0, 1) }, rlibs: { ids: [], custom: RELIGION_LIBRARIES.slice(0, 1) },
        slibs: { libraries: HumanRules.species({}) } };
    delete state.gv;
    const opts = { engineVersion, rulesVersion, validatePeople() {}, validateState: Config.validateState, assets: { digest } };
    const file = await WorldPackage.encode({ engineVersion: '1.4.6', rulesVersion, state, people: [], markers: [], names: {} }, opts.assets);
    const legacy = (await WorldPackage.decode(file, opts)).state;
    assert.equal(Config.toCfg(legacy).geoV, 1);
    const shared = Config.decode(Config.encode(legacy));
    assert.equal(shared.gv, 1);
    assert.equal(shared.cv, 8);
    const world = run.generate(shared.seed, shared.gv, { climateV: Config.toCfg(shared).climateV }, false, true);
    assert.equal(world.Geo.dynamic, null);
    assert.ok(world.history && world.Hc.Pol.human.ledger);
    // 将地理与社会推演分别固定，改制不应改动地形、温雨与水文。
    assert.equal(run.digest({ P: { elev: world.P.elev }, Cl: world.Cl, Hy: world.Hy }), '508fce1182604827c786584db5f866afde458b4557f5e493c6cc05aa3cbce06e');
    assert.ok(world.Hc.Pol.end.countries.every(c => c.constitution.clauses.length === 7));
    // 完整推演另含城镇灾疫、实际通路和终年民用粮账。旧地理版本沿用同一套社会推演规则。
    assert.deepEqual(world.Hc.C.plagues.map((event) => event.year), [780, 1580]);
    assert.equal(world.Hc.Pol.human.snapshots.at(-1).localFood.sampleYear, world.Hc.D.E);
    // 同时锁定地理、编年和全量输出，避免仅凭单一摘要掩盖某一层的变动。
    assert.equal(world.Hc.Pol.end.countries.length, 4);
    assert.equal(world.Cv.cities.length, 409);
    assert.equal(world.history.version, 29);
    assert.ok(world.history.eraAt[Math.floor(world.Hc.D.E / world.history.eraStep)] > 0);
    assert.ok(world.history.polities.every(q => q.vas.length === 2 * (q.subjectTerms?.length ?? 0)));
    // 定居和部落共用旧大陆名额。终局朝贡关系须与同月历史一致，不占选侯席位。
    const tributaries = world.Cv.countries.filter(c => c.vassalKind === 'tributary');
    assert.equal(tributaries.length, 1);
    const [subject] = tributaries;
    const polity = world.history.polities[subject.fromHistory];
    assert.equal(AdminSys.liegeAt(polity, world.Hc.D.E), world.Cv.countries[subject.liege].fromHistory);
    assert.equal(AdminSys.subjectAt(polity, world.Hc.D.E).kind, 'tributary');
    assert.ok(!subject.isElector);
    assert.equal(run.digest({ Hc: world.Hc }), 'a88a201608d7a7e4e5d55e0c8668def659c0d0320f303d490f65491a2e8e587f');
    assert.equal(run.digest(world), 'a4c5edeadd1c98d2b233feea2df8b67b9a5ae508f6118b7986c5bc23d70f7574');
});

test('gv=2 手绘岩性、同格多矿、禁生、泉眼与时令河经 gzip 底稿及 ZIP 重演逐项一致', async () => {
    if (!global.Creation) run.loadEngine();
    // 与引擎页面相同，WorldPackage 和 Creation 共用同一个全局作用域。
    context.Creation = global.Creation;
    const seed = 602423356;
    const natural = run.generate(seed, 2);
    const doc = Creation.newDoc({ W: 64, H: 32, seed });
    const ore = natural.Geo.deposits;
    const cell = 2880;
    assert.ok(natural.P.elev[cell] > 0 && !natural.Hy.lake[cell]);
    const kind = ore.resource[0], excluded = ore.headCell[0];
    Creation.editGeo(doc, { tool: 'rock', cells: [cell], value: 6 });
    Creation.editGeo(doc, { tool: 'ore', cells: [cell], kind: 3, value: 230 });
    Creation.editGeo(doc, { tool: 'ore', cells: [cell], kind: 1, value: 210 });
    Creation.editGeo(doc, { tool: 'ore', cells: [excluded], kind, value: 255 });
    Creation.editGeo(doc, { tool: 'spring', cells: [cell], value: 56000 });
    Creation.editGeo(doc, { tool: 'wadi', river: natural.Hy.rivers, reach: 0, value: 1 });
    const blob = new Blob([require('node:zlib').gzipSync(Creation.pack(doc))], { type: 'application/octet-stream' });
    const hash = await digest(blob);
    const state = { seed, gv: 2, creation: { pack: { hash, byteLength: blob.size, mime: blob.type }, rev: 6 } };
    const stored = new Map();
    const assets = { digest, get: async () => blob, put: async (b, h) => stored.set(h, b) };
    const file = await WorldPackage.encode({ engineVersion, rulesVersion, state, people: [], markers: [], names: {} }, assets);
    const restored = await WorldPackage.decode(file, {
        engineVersion, rulesVersion, assets, validatePeople() {}, validateState(s) { assert.equal(s.gv, 2); }
    });
    assert.equal(restored.format, 5);
    const data = await Creation.unpackAsset(stored.get(restored.state.creation.pack.hash));
    const replay = (d) => {
        const w = run.generate(restored.state.seed, restored.state.gv, {}, false, true, { creation: Creation.engineInput(d) });
        const { deposits, surface, springs, rivers } = w.Geo;
        assert.equal(w.Geo.rev, 6);
        assert.equal(surface.rockDisplay[cell] & 15, 6);
        const matches = (target, id) => deposits.headCell.findIndex((i, j) => i === target && deposits.resource[j] === id);
        assert.equal(matches(excluded, kind), -1);
        for (const [id, grade] of [[1, 210], [3, 230]]) {
            const k = matches(cell, id);
            assert.equal(deposits.origin[k], 3);
            assert.equal(deposits.grade[k], grade);
        }
        assert.equal(springs.flow[springs.cell.indexOf(cell)], Math.ceil(56000 / 257));
        assert.equal(rivers.regime[0], 5);
        assert.ok(rivers.auxMask[0] & 8);
        assert.ok(rivers.wetMonthMask[0] > 0 && rivers.wetMonthMask[0] < 4095);
        assert.deepEqual(w.Hy.q, natural.Hy.q);
        return [run.digest(w), w.Geo];
    };
    assert.deepEqual(Creation.engineInput(data), Creation.engineInput(doc));
    assert.deepEqual(replay(data), replay(doc));
});
