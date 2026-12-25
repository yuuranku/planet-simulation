const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");

function makeStorage() {
    const map = new Map();
    return {
        getItem(k) { return map.has(k) ? map.get(k) : null; },
        setItem(k, v) { map.set(k, String(v)); },
        removeItem(k) { map.delete(k); },
        clear() { map.clear(); },
    };
}

function loadConfigAndMapLib() {
    const localStorage = makeStorage();
    const events = [];
    const ctx = vm.createContext({
        console,
        Math,
        Date,
        JSON,
        Set,
        Map,
        Array,
        Object,
        Number,
        String,
        Boolean,
        Error,
        TypeError,
        DOMException,
        alert: () => {},
        Uint8Array,
        Uint16Array,
        Int32Array,
        Float32Array,
        DataView,
        Blob,
        URL,
        URLSearchParams,
        TextEncoder,
        TextDecoder,
        structuredClone,
        queueMicrotask,
        crypto: globalThis.crypto,
        location: { href: "http://127.0.0.1/engine/index.html", origin: "http://127.0.0.1" },
        localStorage,
        document: { baseURI: "http://127.0.0.1/engine/index.html", getElementById: () => null, addEventListener: () => {} },
        CustomEvent: class CustomEvent {
            constructor(type, init) {
                this.type = type;
                this.detail = init?.detail;
            }
        },
        Event: class Event {
            constructor(type) { this.type = type; }
        },
        dispatchEvent(ev) { events.push(ev); },
    });
    ctx.window = ctx;
    ctx.self = ctx;
    ctx.globalThis = ctx;

    const load = rel => vm.runInContext(fs.readFileSync(path.join(ROOT, rel), "utf8"), ctx, { filename: rel });
    load("site/engine/data/naturals.js");
    load("site/engine/core/libraries.js");
    load("site/engine/core/religions.js");
    load("site/engine/core/human-rules.js");
    load("site/engine/core/military.js");
    load("site/engine/core/terrain-import.js");
    load("site/engine/app/assets/png-decoder-libs.js");
    load("site/engine/app/png-decoder.js");
    load("site/engine/app/magic-settings.js");
    load("site/engine/app/config.js");
    load("site/engine/app/builtin-earth.js");
    load("site/engine/app/world-package.js");
    load("site/engine/app/map-lib.js");
    function withLibs(st) {
        st.libs = { ids: [], custom: [structuredClone(ctx.CULTURE_LIBRARIES[0])] };
        st.rlibs = { ids: [], custom: [structuredClone(ctx.RELIGION_LIBRARIES[0])] };
        st.slibs = { libraries: [structuredClone(ctx.HumanRules.SPECIES[0])] };
        return st;
    }
    return { ctx, events, localStorage, withLibs };
}

test("Config builtin earth template locks geography, keeps human/newWorld editable, and stays distinct from personal earth", () => {
    const { ctx, withLibs } = loadConfigAndMapLib();
    const { Config } = ctx;

    const all = Config.allTemplates();
    assert.ok(all.some(t => t.id === "earth" && t.kind === "surveyed" && t.builtin === true));

    const st = withLibs(Config.defaults());
    st.seed = 424242;
    st.magic = ctx.MagicSettings.defaults();
    st.magic.terrain = true;
    st.magic.places = [{ kind: "fire", x: 10, y: 10 }];
    st.rolls = { t: 2, h: 1 };
    st.soloRolls = { plates: 1, culture: 2 };

    Config.applyTemplate(st, "earth");
    assert.equal(st.mapTemplate, "earth");
    assert.equal(st.res, 2176);
    assert.equal(st.earthReference, undefined);
    assert.equal(Config.usesTemplate(st), true);
    assert.equal(Config.usesSurveyed(st), true);
    assert.equal(Config.usesAmericas(st), true);
    assert.equal(Config.isFixedGeo(st), true);
    assert.equal(Config.isPersonalEarthSlot(st), false);
    assert.equal(st.magic.terrain, false);
    assert.equal(st.magic.places, undefined);
    assert.equal(st.rolls.t, undefined);
    assert.equal(st.rolls.h, 1);
    assert.equal(st.soloRolls.plates, undefined);
    assert.equal(st.soloRolls.culture, 2);

    // Editable human & newWorld options work
    st.a.newWorld = "no";
    st.a.countries = "high";
    Config.validateState(st);
    const cfg = Config.toCfg(st);
    assert.equal(cfg.earthReference, true);
    assert.equal(cfg.fixedTemplate, true);
    assert.equal(cfg.earthAmericas, true);
    assert.equal(cfg.newWorld, false);

    // Randomize keeps template geography pinned while changing human settings/seed
    const beforeGeo = Object.fromEntries(Config.GEO_KEYS.map(k => [k, st.a[k]]));
    Config.randomize(st);
    assert.equal(st.mapTemplate, "earth");
    assert.equal(st.res, 2176);
    for (const k of Config.GEO_KEYS) assert.equal(st.a[k], beforeGeo[k]);
    Config.validateState(st);

    // Key differs from personal earth and across seeds
    const st2 = structuredClone(st);
    st2.seed = st.seed + 1;
    assert.notEqual(Config.encode(st), Config.encode(st2));
    const personalEarth = Config.defaults();
    personalEarth.earthReference = true;
    personalEarth.seed = st.seed;
    assert.notEqual(Config.encode(st), Config.encode(personalEarth));
});

test("Config.validateState rejects tampered geography on fixed map template", () => {
    const { ctx, withLibs } = loadConfigAndMapLib();
    const { Config } = ctx;

    const st = withLibs(Config.defaults());
    Config.applyTemplate(st, "earth");
    st.a.radius = "8000";
    assert.throws(() => Config.validateState(st), /固定地图模板设置与地理参数冲突/);

    const st2 = withLibs(Config.defaults());
    Config.applyTemplate(st2, "earth");
    st2.res = 1632;
    assert.throws(() => Config.validateState(st2), /固定地图模板设置与地理参数冲突/);

    const st3 = withLibs(Config.defaults());
    Config.applyTemplate(st3, "earth");
    st3.magic = ctx.MagicSettings.defaults();
    st3.magic.terrain = true;
    assert.throws(() => Config.validateState(st3), /固定地图模板设置与地理参数冲突/);
});

test("MapLib custom procedural & heightmap templates persist, protect asset hashes, and survive deletion via mapTemplateMeta", () => {
    const { ctx, withLibs } = loadConfigAndMapLib();
    const { Config, MapLib } = ctx;

    const procTpl = MapLib.saveCustomTemplate({
        id: "custom-proc-1",
        name: "双洲古陆",
        desc: "自定义程序地形模板",
        kind: "procedural",
        res: 1632,
        terrainSeed: 778899,
        terrainRoll: 2,
        tv: Config.TERRAIN_V,
        sv: Config.SOIL_V,
        cv: Config.CLIMATE_V,
        fixed: Object.fromEntries(Config.GEO_KEYS.map(k => [k, Config.defaults().a[k]])),
    });

    assert.ok(MapLib.list().some(t => t.id === procTpl.id));
    assert.equal(MapLib.selectedCount(), 2);

    const st = withLibs(Config.defaults());
    st.seed = 1001;
    Config.applyTemplate(st, procTpl.id);
    assert.equal(st.mapTemplate, procTpl.id);
    assert.equal(st.res, 1632);
    assert.equal(st.mapTemplateMeta.terrainSeed, 778899);
    const cfg = Config.toCfg(st);
    assert.equal(cfg.fixedTemplate, true);
    assert.equal(Boolean(cfg.earthReference), false);
    assert.equal(cfg.terrainSeed, 778899);
    assert.equal(cfg.terrainRoll, 2);

    // Deleting the template from MapLib leaves existing saves valid via embedded mapTemplateMeta
    assert.equal(MapLib.removeCustomTemplate(procTpl.id), true);
    assert.equal(MapLib.get(procTpl.id), null);
    assert.equal(Config.templateOf(st).id, procTpl.id);
    Config.validateState(st);

    // Heightmap template protects its asset hashes in MapLib.assetHashes()
    const hashA = "a".repeat(64);
    const hashB = "b".repeat(64);
    const hmTpl = MapLib.saveCustomTemplate({
        id: "custom-hm-1",
        name: "群岛图纸",
        kind: "heightmap",
        res: 1632,
        fixed: Object.fromEntries(Config.GEO_KEYS.map(k => [k, Config.defaults().a[k]])),
        terrainInput: {
            version: 1,
            kind: "heightmap-png",
            bitDepth: 8,
            asset: { hash: hashA, name: "hm.png", mime: "image/png", byteLength: 64 },
            source: { asset: { hash: hashB, name: "src.png", mime: "image/png", byteLength: 128 }, width: 1632, height: 816 },
            processing: { method: "grayscale", sourceRect: { x0: 0, y0: 0, x1: 1, y1: 1 } },
            width: 1632,
            height: 816,
            projection: "equirectangular",
            seaGray: 128,
            minElevation: -6000,
            maxElevation: 6000,
            invert: false,
            intervention: 20,
            protectCoast: true,
            protectIslands: true,
            protectLakes: true,
            regions: [],
        },
    });
    const protectedHashes = new Set(MapLib.assetHashes());
    assert.ok(protectedHashes.has(hashA));
    assert.ok(protectedHashes.has(hashB));
    assert.ok(hmTpl.id);
});

test("WorldPackage rejects map-template zip on world import and validates surveyed templates with state", async () => {
    const { ctx, withLibs } = loadConfigAndMapLib();
    const { Config, WorldPackage } = ctx;
    const digest = async blob => crypto.createHash("sha256").update(Buffer.from(await blob.arrayBuffer())).digest("hex");

    // 1) Map template package rejected by WorldPackage.decode
    const tplZip = await WorldPackage.packRaw({
        "world.json": WorldPackage.strToU8(JSON.stringify({ schema: "planet-forge-map-template", version: 1, template: { id: "x" } })),
    });
    await assert.rejects(
        () => WorldPackage.decode(tplZip, { engineVersion: "1.7.11", rulesVersion: "anchors-1.4.3-three-systems" }),
        /固定地图模板包.*地图库/
    );

    // 2) World with custom surveyed template includes earthBase and passes state to validateEarth
    const fakeEarthZip = await WorldPackage.packRaw({
        "world.json": WorldPackage.strToU8(JSON.stringify({ schema: "planet-forge-earth", format: 1, width: 16, height: 8 })),
        ["assets/" + "c".repeat(64) + ".bin"]: new Uint8Array([1, 2, 3, 4]),
    });
    const earthHash = await digest(fakeEarthZip);
    const st = withLibs(Config.defaults());
    st.mapTemplate = "custom-surveyed-1";
    st.mapTemplateMeta = Config.validateTemplateMeta({
        id: "custom-surveyed-1",
        name: "实测火星",
        kind: "surveyed",
        res: 2176,
        fixed: Object.fromEntries(Config.GEO_KEYS.map(k => [k, st.a[k]])),
        surveyedAsset: { hash: earthHash, name: "mars.planet.zip", mime: "application/octet-stream", byteLength: fakeEarthZip.size },
    });
    Config.pinTemplateGeography(st);

    const record = {
        engineVersion: "1.7.11",
        rulesVersion: "anchors-1.4.3-three-systems",
        state: st,
        people: [],
        markers: [],
        names: {},
    };
    const encoded = await WorldPackage.encode(record, { get: async () => fakeEarthZip, digest }, fakeEarthZip);
    let sawState = null;
    const decoded = await WorldPackage.decode(encoded, {
        engineVersion: "1.7.11",
        rulesVersion: "anchors-1.4.3-three-systems",
        validateState: () => {},
        validatePeople: () => {},
        assets: { digest, put: async () => {} },
        decodeEarth: async () => ({ identity: "mars-id-1", width: 16, height: 8 }),
        validateEarth: async (earth, state) => {
            assert.equal(earth.identity, "mars-id-1");
            sawState = state;
        },
    });
    assert.equal(sawState?.mapTemplate, "custom-surveyed-1");
    assert.equal(decoded.earthData.identity, "mars-id-1");
    assert.ok(decoded.earthArchive instanceof Blob);
});

test("H1/M1/H2/H7/H8/M3/L1: Config validates template meta strictly, prioritizes snapshot over live edits, pins spin/res/earthReference, and hardens decode", () => {
    const { ctx, withLibs } = loadConfigAndMapLib();
    const { Config, MapLib } = ctx;
    const baseFixed = Object.fromEntries(Config.GEO_KEYS.map(k => [k, Config.defaults().a[k]]));

    // M1 & H1: incomplete fixed, invalid custom/versions, tampered heightmap terrainInput, or width > res are rejected
    assert.equal(Config.validateTemplateMeta({ id: "bad-1", name: "x", kind: "procedural", res: 1632, terrainSeed: 1, fixed: {} }), null);
    assert.equal(Config.validateTemplateMeta({ id: "bad-2", name: "x", kind: "procedural", res: 1632, terrainSeed: 1, tv: 99, fixed: baseFixed }), null);
    assert.equal(Config.validateTemplateMeta({
        id: "bad-3",
        name: "x",
        kind: "procedural",
        res: 1632,
        terrainSeed: 1,
        fixed: baseFixed,
        custom: { radius: { on: true, v: { radiusKm: 999999 } } },
    }), null);
    assert.equal(Config.validateTemplateMeta({
        id: "bad-hm-xss",
        name: "x",
        kind: "heightmap",
        res: 1632,
        fixed: baseFixed,
        terrainInput: {
            version: 1,
            kind: "heightmap-png",
            bitDepth: 8,
            asset: { hash: "a".repeat(64), name: "hm.png", mime: "image/png", byteLength: 64 },
            width: 1632,
            height: 816,
            projection: "equirectangular",
            seaGray: 128,
            minElevation: -6000,
            maxElevation: 6000,
            invert: false,
            intervention: "<img src=x onerror=alert(1)>",
            protectCoast: true,
            protectIslands: true,
            protectLakes: true,
            regions: [],
        },
    }), null);
    assert.equal(Config.validateTemplateMeta({
        id: "bad-hm-wide",
        name: "x",
        kind: "heightmap",
        res: 1088,
        fixed: baseFixed,
        terrainInput: {
            version: 1,
            kind: "heightmap-png",
            bitDepth: 8,
            asset: { hash: "a".repeat(64), name: "hm.png", mime: "image/png", byteLength: 64 },
            width: 2176,
            height: 1088,
            projection: "equirectangular",
            seaGray: 128,
            minElevation: -6000,
            maxElevation: 6000,
            invert: false,
            intervention: 10,
            protectCoast: true,
            protectIslands: true,
            protectLakes: true,
            regions: [],
        },
    }), null);

    // H2: editing a custom template in MapLib must NOT break or mutate already saved worlds carrying mapTemplateMeta
    const liveTpl = MapLib.saveCustomTemplate({
        id: "editable-tpl-1",
        name: "旧大陆",
        kind: "procedural",
        res: 1632,
        terrainSeed: 12345,
        tv: Config.TERRAIN_V,
        sv: Config.SOIL_V,
        cv: Config.CLIMATE_V,
        fixed: { ...baseFixed, climate: "A", spin: "random" },
    });
    const savedSt = withLibs(Config.defaults());
    savedSt.seed = 42;
    Config.applyTemplate(savedSt, liveTpl.id);
    assert.equal(savedSt.res, 1632);
    assert.equal(savedSt.a.climate, "A");

    // Edit same template id in MapLib to different res & climate
    MapLib.saveCustomTemplate({
        id: "editable-tpl-1",
        name: "新大陆",
        kind: "procedural",
        res: 2176,
        terrainSeed: 67890,
        tv: Config.TERRAIN_V,
        sv: Config.SOIL_V,
        cv: Config.CLIMATE_V,
        fixed: { ...baseFixed, climate: "C", spin: "pro" },
    });
    assert.equal(Config.templateOf(savedSt).res, 1632);
    assert.equal(Config.templateOf(savedSt).fixed.climate, "A");
    assert.equal(Config.templateOf(savedSt).terrainSeed, 12345);
    Config.validateState(savedSt);

    // M3: spin='random' uses terrainSeed rather than human seed so climate never flips across seeds
    const retroSet = new Set();
    for (let s = 1; s <= 30; s++) {
        const copy = structuredClone(savedSt);
        copy.seed = s * 9973;
        retroSet.add(Config.toCfg(copy).retro);
    }
    assert.equal(retroSet.size, 1);

    // H7: clearing template resets st.res to null and restores current rule versions
    const oldVerTpl = MapLib.saveCustomTemplate({
        id: "old-tv-tpl",
        name: "旧地形版本",
        kind: "procedural",
        res: 1632,
        terrainSeed: 55,
        tv: 1,
        sv: Config.SOIL_V,
        cv: 2,
        fixed: baseFixed,
    });
    const stClear = withLibs(Config.defaults());
    Config.applyTemplate(stClear, oldVerTpl.id);
    assert.equal(stClear.res, 1632);
    assert.equal(stClear.tv, 1);
    Config.applyTemplate(stClear, null);
    assert.equal(stClear.res, null);
    assert.equal(stClear.tv, Config.TERRAIN_V);
    assert.equal(stClear.cv, Config.CLIMATE_V);

    // H8: applying fixed template to a state coming from personal earth clears earthReference
    const fromEarth = withLibs(Config.defaults());
    fromEarth.earthReference = true;
    Config.applyTemplate(fromEarth, "earth");
    assert.equal(fromEarth.earthReference, undefined);
    Config.validateState(fromEarth);

    // M1: validateState rejects tampered heightmap terrainInput mismatch
    const hashH = "d".repeat(64);
    const hmInput = {
        version: 1,
        kind: "heightmap-png",
        bitDepth: 8,
        asset: { hash: hashH, name: "hm.png", mime: "image/png", byteLength: 64 },
        width: 1632,
        height: 816,
        projection: "equirectangular",
        seaGray: 128,
        minElevation: -6000,
        maxElevation: 6000,
        invert: false,
        intervention: 15,
        protectCoast: true,
        protectIslands: true,
        protectLakes: true,
        regions: [],
    };
    const hmTpl = MapLib.saveCustomTemplate({
        id: "hm-check-1",
        name: "图纸校准",
        kind: "heightmap",
        res: 1632,
        fixed: baseFixed,
        terrainInput: hmInput,
    });
    const stHm = withLibs(Config.defaults());
    Config.applyTemplate(stHm, hmTpl.id);
    Config.validateState(stHm);
    stHm.terrainInput.seaGray = 90;
    assert.throws(() => Config.validateState(stHm), /固定地图模板设置与地理参数冲突/);

    // L1: decode rejects duplicate tpl, 3-part tpl, tpl+earth coexistence, and restores procedural rivers
    const riverSample = [{ id: "r1", k: "draw", s: 2, p: [0.2, 0.3, 0.25, 0.35] }];
    const riverTpl = MapLib.saveCustomTemplate({
        id: "proc-rivers-1",
        name: "大河模板",
        kind: "procedural",
        res: 1632,
        terrainSeed: 777,
        tv: Config.TERRAIN_V,
        sv: Config.SOIL_V,
        cv: Config.CLIMATE_V,
        fixed: baseFixed,
        rivers: riverSample,
    });
    const stRiv = withLibs(Config.defaults());
    Config.applyTemplate(stRiv, riverTpl.id);
    const encoded = Config.encode(stRiv);
    const decoded = Config.decode("#" + encoded);
    assert.ok(decoded);
    assert.equal(decoded.mapTemplate, riverTpl.id);
    assert.deepEqual(decoded.rivers, riverSample);
    assert.equal(Config.decode("#" + encoded + "&tpl=" + riverTpl.id + "." + stRiv.templateId), null);
    assert.equal(Config.decode("#" + encoded.replace("tpl=" + riverTpl.id + "." + stRiv.templateId, "tpl=" + riverTpl.id + "." + stRiv.templateId + ".extra")), null);
    assert.equal(Config.decode("#" + encoded + "&code=v1." + "0".repeat(64) + "&earth=1"), null);
});

test("H3/H4/M2: MapLib hardens zip import (no orphan puts, prototype/extra-file/decode checks), handles quota safely, and keeps locked terrainSeed", async () => {
    const { ctx } = loadConfigAndMapLib();
    const { Config, MapLib, WorldPackage } = ctx;
    const baseFixed = Object.fromEntries(Config.GEO_KEYS.map(k => [k, Config.defaults().a[k]]));
    const digest = async blob => crypto.createHash("sha256").update(Buffer.from(await blob.arrayBuffer())).digest("hex");

    const puts = [];
    let writableCalls = 0;
    ctx.WorldAssets = {
        digest,
        put: async (file, expectedHash) => {
            const h = expectedHash || await digest(file);
            puts.push(h);
            return { hash: h, name: file.name || "asset", mime: file.type || "application/octet-stream", byteLength: file.size };
        },
        get: async () => { throw new Error("missing"); },
    };
    ctx.WorldRepository = {
        detectNative: async () => false,
        assertWritable: async () => { writableCalls++; },
        nativeGetKV: async () => null,
        nativePutKV: async () => false,
    };
    ctx.File = class File extends Blob {
        constructor(parts, name, opts) {
            super(parts, opts);
            this.name = name;
        }
    };

    // 1) Forged surveyed template with empty resources: rejected before any put
    const fakeHash = "e".repeat(64);
    const forgedZip = await WorldPackage.packRaw({
        "world.json": WorldPackage.strToU8(JSON.stringify({
            schema: "planet-forge-map-template",
            version: 1,
            template: {
                id: "forged-1",
                name: "伪造底图",
                kind: "surveyed",
                res: 2176,
                fixed: baseFixed,
                surveyedAsset: { hash: fakeHash, name: "x.planet.zip", mime: "application/octet-stream", byteLength: 100 },
            },
            resources: [],
        })),
    });
    await assert.rejects(() => MapLib.parseZipForTemplate(forgedZip), /资源清单与模板引用不一致/);
    assert.equal(puts.length, 0);

    // 2) Prototype path ('toString') & extra undeclared file: rejected before any put
    const protoZip = await WorldPackage.packRaw({
        "world.json": WorldPackage.strToU8(JSON.stringify({
            schema: "planet-forge-map-template",
            version: 1,
            template: {
                id: "proto-1",
                name: "原型注入",
                kind: "surveyed",
                res: 2176,
                fixed: baseFixed,
                surveyedAsset: { hash: fakeHash, name: "x.planet.zip", mime: "application/octet-stream", byteLength: 100 },
            },
            resources: [{ hash: fakeHash, name: "x", mime: "application/octet-stream", byteLength: 100, path: "toString" }],
        })),
    });
    await assert.rejects(() => MapLib.parseZipForTemplate(protoZip), /路径无效/);
    assert.equal(puts.length, 0);

    const extraBytes = new Uint8Array([1, 2, 3, 4]);
    const extraZip = await WorldPackage.packRaw({
        "world.json": WorldPackage.strToU8(JSON.stringify({
            schema: "planet-forge-map-template",
            version: 1,
            template: {
                id: "extra-1",
                name: "夹带多余文件",
                kind: "procedural",
                res: 1632,
                terrainSeed: 42,
                fixed: baseFixed,
            },
            resources: [],
        })),
        ["assets/" + "f".repeat(64) + ".bin"]: extraBytes,
    });
    await assert.rejects(() => MapLib.parseZipForTemplate(extraZip), /未声明的多余文件/);
    assert.equal(puts.length, 0);

    // 3) Corrupt PNG bytes in heightmap template: rejected by inspectPNG before any WorldAssets.put
    const badPngBytes = new Uint8Array(64).fill(9);
    const badPngHash = await digest(new Blob([badPngBytes], { type: "image/png" }));
    const badHmZip = await WorldPackage.packRaw({
        "world.json": WorldPackage.strToU8(JSON.stringify({
            schema: "planet-forge-map-template",
            version: 1,
            template: {
                id: "bad-png-1",
                name: "坏高度图",
                kind: "heightmap",
                res: 1632,
                fixed: baseFixed,
                terrainInput: {
                    version: 1,
                    kind: "heightmap-png",
                    bitDepth: 8,
                    asset: { hash: badPngHash, name: "hm.png", mime: "image/png", byteLength: badPngBytes.byteLength },
                    width: 1632,
                    height: 816,
                    projection: "equirectangular",
                    seaGray: 128,
                    minElevation: -6000,
                    maxElevation: 6000,
                    invert: false,
                    intervention: 0,
                    protectCoast: true,
                    protectIslands: true,
                    protectLakes: true,
                    regions: [],
                },
            },
            resources: [{ hash: badPngHash, name: "hm.png", mime: "image/png", byteLength: badPngBytes.byteLength, path: `assets/${badPngHash}.png` }],
        })),
        [`assets/${badPngHash}.png`]: badPngBytes,
    });
    await assert.rejects(() => MapLib.parseZipForTemplate(badHmZip), /PNG/);
    assert.equal(puts.length, 0);
    assert.equal(writableCalls, 0);

    // 4) H4: thumb path traversal & oversized base64 stripped cleanly; valid procedural template re-IDs collisions
    const validProcZip = await WorldPackage.packRaw({
        "world.json": WorldPackage.strToU8(JSON.stringify({
            schema: "planet-forge-map-template",
            version: 1,
            template: {
                id: "earth",
                name: "碰撞模板",
                kind: "procedural",
                res: 1632,
                terrainSeed: 1234,
                fixed: baseFixed,
                thumb: "data/earth/../../evil.png",
            },
            resources: [],
        })),
    });
    const parsedValid = await MapLib.parseZipForTemplate(validProcZip);
    assert.equal(parsedValid.direct, true);
    assert.notEqual(parsedValid.template.id, "earth");
    assert.equal(parsedValid.template.thumb, "");

    const hugeThumb = MapLib.saveCustomTemplate({
        id: "huge-thumb-1",
        name: "超大缩略图",
        kind: "procedural",
        res: 1632,
        terrainSeed: 11,
        fixed: baseFixed,
        thumb: "data:image/png;base64," + "A".repeat(60000),
    });
    assert.equal(hugeThumb.thumb, "");

    // 5) M2: extracting procedural template from a fixed-template world keeps locked terrainSeed/terrainRoll, not human seed
    const origTpl = MapLib.saveCustomTemplate({
        id: "locked-seed-orig",
        name: "原种子模板",
        kind: "procedural",
        res: 1632,
        terrainSeed: 55555,
        terrainRoll: 3,
        tv: Config.TERRAIN_V,
        sv: Config.SOIL_V,
        cv: Config.CLIMATE_V,
        fixed: baseFixed,
    });
    const worldSt = Config.defaults();
    worldSt.seed = 99999;
    Config.applyTemplate(worldSt, origTpl.id);
    const savedWorldZip = await WorldPackage.packRaw({
        "world.json": WorldPackage.strToU8(JSON.stringify({
            schema: "planet-forge-world",
            name: "二次提取测试",
            state: worldSt,
        })),
    });
    const extracted = await MapLib.parseZipForTemplate(savedWorldZip);
    assert.equal(extracted.template.terrainSeed, 55555);
    assert.equal(extracted.template.terrainRoll, 3);

    // 6) H4: localStorage QuotaExceededError never crashes selection()/enabledList(), throws clean error on save
    const origSetItem = ctx.localStorage.setItem;
    ctx.localStorage.setItem = () => {
        const err = new Error("Quota exceeded");
        err.name = "QuotaExceededError";
        throw err;
    };
    try {
        assert.ok(Array.isArray(MapLib.enabledList()));
        assert.ok(MapLib.selectedCount() >= 1);
        assert.throws(() => MapLib.saveCustomTemplate({
            id: "quota-fail-1",
            name: "超限",
            kind: "procedural",
            res: 1632,
            terrainSeed: 9,
            fixed: baseFixed,
        }), /存储空间不足/);
    } finally {
        ctx.localStorage.setItem = origSetItem;
    }
});

test("H5: Native KV sync migrates map templates, isolates from localStorage, and protects template blobs in orphan/deletion paths", async () => {
    const { ctx } = loadConfigAndMapLib();
    const { Config, MapLib } = ctx;
    const baseFixed = Object.fromEntries(Config.GEO_KEYS.map(k => [k, Config.defaults().a[k]]));
    const tplBlobHash = "9".repeat(64);
    const orphanHash = "8".repeat(64);

    // Seed one custom template in browser localStorage before native migration
    MapLib.saveCustomTemplate({
        id: "browser-hm-1",
        name: "浏览器迁移模板",
        kind: "heightmap",
        res: 1632,
        fixed: baseFixed,
        terrainInput: {
            version: 1,
            kind: "heightmap-png",
            bitDepth: 8,
            asset: { hash: tplBlobHash, name: "hm.png", mime: "image/png", byteLength: 64 },
            width: 1632,
            height: 816,
            projection: "equirectangular",
            seaGray: 128,
            minElevation: -6000,
            maxElevation: 6000,
            invert: false,
            intervention: 0,
            protectCoast: true,
            protectIslands: true,
            protectLakes: true,
            regions: [],
        },
    });

    // Mock native HTTP store
    const kv = new Map();
    const blobs = new Map([[tplBlobHash, new Uint8Array(64)], [orphanHash, new Uint8Array(32)]]);
    ctx.Response = Response;
    ctx.AbortController = AbortController;
    ctx.addEventListener = () => {};
    ctx.removeEventListener = () => {};
    ctx.setTimeout = setTimeout;
    ctx.clearTimeout = clearTimeout;
    ctx.fetch = async (url, init = {}) => {
        const method = (init.method || "GET").toUpperCase();
        if (url === "/__planet_data__/ping") return new Response("ok", { status: 200 });
        if (url === "/__planet_data__/location") return Response.json({ currentDir: "/mock-native-dir" });
        if (url === "/__planet_data__/blob") return Response.json([...blobs.keys()]);
        if (url.startsWith("/__planet_data__/blob/")) {
            const h = url.slice("/__planet_data__/blob/".length);
            if (method === "DELETE") { blobs.delete(h); return new Response(null, { status: 204 }); }
            if (method === "PUT") { blobs.set(h, new Uint8Array(await new Blob([init.body]).arrayBuffer())); return new Response(null, { status: 201 }); }
            return blobs.has(h) ? new Response(blobs.get(h), { status: 200 }) : new Response(null, { status: 404 });
        }
        if (url.startsWith("/__planet_data__/kv/")) {
            const rawPath = url.slice("/__planet_data__/kv/".length);
            const qIdx = rawPath.indexOf("?");
            const pathOnly = qIdx >= 0 ? rawPath.slice(0, qIdx) : rawPath;
            const slash = pathOnly.indexOf("/");
            if (slash < 0) {
                const store = pathOnly;
                const items = [];
                for (const [k, v] of kv.entries()) {
                    if (k.startsWith(store + "/")) {
                        const key = k.slice(store.length + 1);
                        const sha256 = crypto.createHash("sha256").update(v).digest("hex");
                        items.push({ key, value: v, sha256 });
                    }
                }
                if (rawPath.includes("values=1")) return Response.json(items);
                return Response.json(items.map(x => x.key));
            }
            const store = pathOnly.slice(0, slash);
            const key = decodeURIComponent(pathOnly.slice(slash + 1));
            const fullKey = store + "/" + key;
            if (method === "PUT") {
                kv.set(fullKey, String(init.body ?? ""));
                return new Response(null, { status: 201 });
            }
            if (method === "DELETE") {
                kv.delete(fullKey);
                return new Response(null, { status: 204 });
            }
            return kv.has(fullKey) ? new Response(kv.get(fullKey), { status: 200 }) : new Response(null, { status: 404 });
        }
        return new Response(null, { status: 404 });
    };

    // Load world-repository.js into VM
    const repoSrc = fs.readFileSync(path.join(ROOT, "site/engine/app/world-repository.js"), "utf8");
    vm.runInContext(repoSrc, ctx, { filename: "site/engine/app/world-repository.js" });

    // 1) ensureNativePrimary migrates localStorage map templates to native KV world-store/map-templates
    const mig = await ctx.WorldRepository.ensureNativePrimary({ worlds: [] });
    assert.equal(mig.active, true);
    assert.equal(mig.verified, true);
    assert.ok(kv.has("world-store/map-templates"));
    const migratedArr = JSON.parse(kv.get("world-store/map-templates"));
    assert.ok(migratedArr.some(t => t.id === "browser-hm-1"));

    // 2) Clear browser localStorage to simulate moving native dir to a fresh device, then hydrate MapLib from native KV
    ctx.localStorage.clear();
    await MapLib.init();
    assert.ok(MapLib.get("browser-hm-1"));
    assert.ok(MapLib.assetHashes().includes(tplBlobHash));

    // 3) Saving a new template in native mode writes to native KV, not global localStorage
    await MapLib.saveCustomTemplateAsync({
        id: "native-only-1",
        name: "原生模板",
        kind: "procedural",
        res: 1632,
        terrainSeed: 88,
        fixed: baseFixed,
    });
    assert.equal(ctx.localStorage.getItem("planet-map-templates-custom-v1"), null);
    assert.ok(JSON.parse(kv.get("world-store/map-templates")).some(t => t.id === "native-only-1"));

    // 4) collectOrphans & resumeDeletions protect tplBlobHash even if MapLib were absent
    const orphans = await ctx.WorldRepository.collectOrphans([], {});
    assert.deepEqual([...orphans.contents], [orphanHash]);

    kv.set("deletions/w-del", JSON.stringify({
        plan: {
            worldId: "w-del",
            legacyIdentities: [],
            assetHashes: [tplBlobHash, orphanHash],
            sharedAssetHashes: [],
            photoIds: [],
            sharedPhotoIds: [],
            draftIds: [],
            cityKeys: [],
            fileHandleKeys: [],
            snapshotKeys: [],
        },
        at: Date.now(),
        phase: "started",
    }));
    const resumed = await ctx.WorldRepository.resumeDeletions([], {});
    assert.equal(resumed, 1);
    assert.equal(blobs.has(tplBlobHash), true);
    assert.equal(blobs.has(orphanHash), false);
});

test("H1/L3/L5/M6: Wizard escapes template names in trends/summary, clears disabled template on open, and re-pins after mod selection", async () => {
    const { ctx, withLibs } = loadConfigAndMapLib();
    const { Config, MapLib } = ctx;
    const baseFixed = Object.fromEntries(Config.GEO_KEYS.map(k => [k, Config.defaults().a[k]]));

    // Register a template with XSS payload in name/label
    const xssName = '<img src=x onerror="alert(1)"> & <b>恶名</b>';
    const xssTpl = MapLib.saveCustomTemplate({
        id: "xss-tpl-1",
        name: xssName,
        label: xssName,
        kind: "procedural",
        res: 1632,
        terrainSeed: 321,
        tv: Config.TERRAIN_V,
        sv: Config.SOIL_V,
        cv: Config.CLIMATE_V,
        fixed: baseFixed,
    });

    // Build minimal DOM stub for Wizard
    const els = new Map();
    const mkEl = id => {
        const el = {
            id,
            hidden: true,
            disabled: false,
            inert: false,
            textContent: "",
            innerHTML: "",
            scrollTop: 0,
            dataset: {},
            classList: { toggle() {}, add() {}, remove() {} },
            listeners: new Map(),
            addEventListener(type, fn) {
                if (!this.listeners.has(type)) this.listeners.set(type, []);
                this.listeners.get(type).push(fn);
            },
            querySelector() { return null; },
        };
        els.set(id, el);
        return el;
    };
    for (const id of ["wizard", "wizBody", "wizSteps", "wizDots", "wizRandom", "wizPrev", "wizNext", "wizClose", "wizTitle", "wizSub", "wizSaved"]) mkEl(id);
    const domReady = [];
    ctx.document.getElementById = id => els.get(id) || null;
    ctx.document.addEventListener = (type, fn) => { if (type === "DOMContentLoaded") domReady.push(fn); };
    ctx.Element = class Element {};
    ctx.MapImport = { cancel() {}, validateForGenerate: () => true, ensureGrid: async () => {}, html: () => "", bind() {} };
    ctx.Home = { selectedCount: () => 1, show() {}, showLibrary() {} };
    ctx.RelLib = { selectedCount: () => 1, show() {} };
    ctx.SpeciesLib = { selectedCount: () => 1, snapshot: () => ({ libraries: [] }), show() {} };
    ctx.Studio = { startDialog() {}, blank() {}, isOpen: false };
    ctx.MilitarySettings = {
        first: 22, count: 3, html: () => "", click: () => false, change: () => false,
        randomize() {}, summary: () => [], trend: () => "",
    };

    const wizSrc = fs.readFileSync(path.join(ROOT, "site/engine/app/wizard.js"), "utf8");
    vm.runInContext(wizSrc, ctx, { filename: "site/engine/app/wizard.js" });
    for (const fn of domReady) fn();

    // 1) H1 & L3: open on final summary via wizRandom with XSS template name -> must be HTML-escaped, never raw <img
    const st = withLibs(Config.defaults());
    Config.applyTemplate(st, xssTpl.id);
    ctx.Wizard.open(st, () => {}, true, true);
    for (const fn of els.get("wizRandom").listeners.get("click") || []) fn();
    const html = els.get("wizBody").innerHTML;
    assert.ok(!html.includes("<img src=x"), "raw <img> tag must not appear in wizard trends/summary HTML");
    assert.ok(html.includes("&lt;img src=x onerror=&quot;alert(1)&quot;&gt;"));

    // 2) M6: declarative mod preset mutating locked geo field (day='20') is re-pinned back to template's '24'
    const origMount = MapLib.mountManager;
    MapLib.mountManager = (_el, opts) => {
        const picked = Config.getTemplate(opts.selectedId) || Config.enabledTemplates()[0] || null;
        opts.onSelect?.(picked);
        return () => {};
    };
    const fireWizClick = (dataset, matchSel) => {
        const fakeBtn = Object.assign(new ctx.Element(), {
            dataset,
            closest(sel) { return sel === matchSel ? this : null; },
        });
        for (const fn of els.get("wizBody").listeners.get("click") || []) fn({ target: fakeBtn });
    };
    const stMod = withLibs(Config.defaults());
    Config.applyTemplate(stMod, xssTpl.id);
    ctx.Wizard.open(stMod, () => {}, true, false, candidate => {
        candidate.a.day = "20";
        candidate.a.radius = "8000";
    });
    fireWizClick({ worldSource: "upload" }, "[data-world-source]");
    fireWizClick({ uploadTab: "templates" }, "[data-upload-tab]");
    for (const fn of els.get("wizNext").listeners.get("click") || []) await fn();
    const step1Html = els.get("wizBody").innerHTML;
    assert.ok(step1Html.includes("24 小时"), "template locked day=24 must remain pinned after mod preset");
    assert.ok(!step1Html.includes("20 小时"));

    // 3) L5: disabling custom template in MapLib clears mapTemplate on Wizard.open instead of ghost-locking
    assert.equal(MapLib.desk.setEnabled(xssTpl.id, false), "");
    const stDisabled = withLibs(Config.defaults());
    Config.applyTemplate(stDisabled, xssTpl.id);
    ctx.Wizard.open(stDisabled, () => {}, true, true);
    assert.ok(!els.get("wizBody").innerHTML.includes("已按「"));

    // 4) Low #1: re-selecting custom template via change-tpl -> template library refreshes stale mapTemplateMeta to latest live edit
    assert.equal(MapLib.desk.setEnabled(xssTpl.id, true), "");
    const stStale = withLibs(Config.defaults());
    Config.applyTemplate(stStale, xssTpl.id);
    assert.equal(stStale.res, 1632);
    MapLib.saveCustomTemplate({
        id: xssTpl.id,
        name: "刷新后的模板",
        label: "刷新后的模板",
        kind: "procedural",
        res: 2176,
        terrainSeed: 654,
        tv: Config.TERRAIN_V,
        sv: Config.SOIL_V,
        cv: Config.CLIMATE_V,
        fixed: baseFixed,
    });
    ctx.Wizard.open(stStale, () => {}, true, true);
    assert.ok(els.get("wizBody").innerHTML.includes("1632 × 816"), "resumed world starts with frozen snapshot res");
    fireWizClick({ act: "change-tpl" }, '[data-act="change-tpl"]');
    for (const fn of els.get("wizNext").listeners.get("click") || []) await fn();
    assert.ok(els.get("wizBody").innerHTML.includes("2176 × 1088"), "re-selecting template from library refreshes stale snapshot to live res");
    MapLib.mountManager = origMount;
});

test("Round2 High #2 & Medium #5: MapLib verifies PNG pixels via PngDecoder.rgba (rejecting corrupt IDAT & RGB) and honors isAlive before put", async () => {
    const { ctx } = loadConfigAndMapLib();
    const { Config, MapLib, WorldPackage, PngDecoder, PngLibs } = ctx;
    const baseFixed = Object.fromEntries(Config.GEO_KEYS.map(k => [k, Config.defaults().a[k]]));
    const digest = async blob => crypto.createHash("sha256").update(Buffer.from(await blob.arrayBuffer())).digest("hex");

    const puts = [];
    ctx.WorldAssets = {
        digest,
        put: async (file, expectedHash) => {
            const h = expectedHash || await digest(file);
            puts.push(h);
            return { hash: h, name: file.name || "asset", mime: file.type || "image/png", byteLength: file.size };
        },
        get: async () => { throw new Error("missing"); },
    };
    ctx.WorldRepository = {
        detectNative: async () => false,
        assertWritable: async () => {},
        nativeGetKV: async () => null,
        nativePutKV: async () => false,
    };
    ctx.File = class File extends Blob {
        constructor(parts, name, opts) { super(parts, opts); this.name = name; }
    };

    const makeHmZip = async (pngBytes, bitDepth) => {
        const hash = await digest(new Blob([pngBytes], { type: "image/png" }));
        return WorldPackage.packRaw({
            "world.json": WorldPackage.strToU8(JSON.stringify({
                schema: "planet-forge-map-template",
                version: 1,
                template: {
                    id: "hm-png-check",
                    name: "PNG真解码校验",
                    kind: "heightmap",
                    res: 1088,
                    fixed: baseFixed,
                    terrainInput: {
                        version: 1,
                        kind: "heightmap-png",
                        bitDepth,
                        asset: { hash, name: "hm.png", mime: "image/png", byteLength: pngBytes.byteLength },
                        width: 8,
                        height: 4,
                        projection: "equirectangular",
                        seaGray: bitDepth === 16 ? 32768 : 128,
                        minElevation: -6000,
                        maxElevation: 6000,
                        invert: false,
                        intervention: 0,
                        protectCoast: true,
                        protectIslands: true,
                        protectLakes: true,
                        regions: [],
                    },
                },
                resources: [{ hash, name: "hm.png", mime: "image/png", byteLength: pngBytes.byteLength, path: `assets/${hash}.png` }],
            })),
            [`assets/${hash}.png`]: pngBytes,
        });
    };

    // 1) Valid 16-bit grayscale heightmap PNG passes full inspectPNG + PngDecoder.rgba + decodePixels
    const gray = new Uint16Array(8 * 4);
    for (let i = 0; i < gray.length; i++) gray[i] = i < 16 ? 10000 : 50000;
    const validPng = new Uint8Array(PngDecoder.encodeHeightmap(8, 4, gray));
    const validZip = await makeHmZip(validPng, 16);

    // Medium #5: cancelled before put throws AbortError and writes ZERO blobs
    await assert.rejects(
        () => MapLib.parseZipForTemplate(validZip, { isAlive: () => false }),
        err => err && err.name === "AbortError"
    );
    assert.equal(puts.length, 0);

    // Valid live import succeeds and writes the blob
    const okParsed = await MapLib.parseZipForTemplate(validZip, { isAlive: () => true });
    assert.equal(okParsed.direct, true);
    assert.equal(puts.length, 1);

    // 2) Valid IHDR + corrupt IDAT bytes (CRC/zlib corruption) rejected by PngDecoder.rgba before put
    puts.length = 0;
    const corruptPng = validPng.slice();
    // Flip a byte inside IDAT chunk (after 8-byte sig + 25-byte IHDR = offset 33, header 8 bytes -> offset 43)
    corruptPng[43] ^= 0xff;
    const corruptZip = await makeHmZip(corruptPng, 16);
    await assert.rejects(() => MapLib.parseZipForTemplate(corruptZip));
    assert.equal(puts.length, 0);

    // 3) Valid 8-bit non-grayscale RGB PNG rejected by decodePixels before put
    const rgb = new Uint8Array(8 * 4 * 3);
    rgb[0] = 255; rgb[1] = 0; rgb[2] = 0;
    const rgbPng = new Uint8Array(PngLibs.encodePng({ width: 8, height: 4, depth: 8, channels: 3, data: rgb }));
    const rgbZip = await makeHmZip(rgbPng, 8);
    await assert.rejects(() => MapLib.parseZipForTemplate(rgbZip), /不是灰度/);
    assert.equal(puts.length, 0);
});

test("Round2 Medium #3, Medium #4 & Low #2: Native KV corrupt-guard, serialized concurrent writes, write-failure rollback, selection merge, and surveyed random spin", async () => {
    const { ctx } = loadConfigAndMapLib();
    const { Config, MapLib } = ctx;
    const baseFixed = Object.fromEntries(Config.GEO_KEYS.map(k => [k, Config.defaults().a[k]]));

    // Low #2: custom surveyed template with spin='random' (no terrainSeed) has deterministic retro across human seeds
    const survTpl = {
        id: "custom-surveyed-spin",
        name: "自定义实测星球",
        kind: "surveyed",
        res: 2176,
        fixed: { ...baseFixed, spin: "random" },
        surveyedAsset: { hash: "c".repeat(64), name: "mars.planet.zip", mime: "application/octet-stream", byteLength: 512 },
    };
    const retroVals = new Set();
    for (let i = 1; i <= 30; i++) {
        const st = Config.defaults();
        st.seed = i * 7919;
        st.mapTemplate = survTpl.id;
        st.mapTemplateMeta = survTpl;
        Config.pinTemplateGeography(st);
        retroVals.add(Config.toCfg(st).retro);
    }
    assert.equal(retroVals.size, 1);

    // Set up native KV mock for Medium #3 and Medium #4
    const kv = new Map();
    let writableFail = false;
    ctx.Response = Response;
    ctx.AbortController = AbortController;
    ctx.addEventListener = () => {};
    ctx.removeEventListener = () => {};
    ctx.setTimeout = setTimeout;
    ctx.clearTimeout = clearTimeout;
    ctx.fetch = async (url, init = {}) => {
        const method = (init.method || "GET").toUpperCase();
        if (url === "/__planet_data__/ping") return new Response("ok", { status: 200 });
        if (url === "/__planet_data__/location") {
            if (writableFail) return new Response(null, { status: 500 });
            return Response.json({ currentDir: "/mock-native-dir" });
        }
        if (url === "/__planet_data__/blob") return Response.json([]);
        if (url.startsWith("/__planet_data__/kv/")) {
            const rawPath = url.slice("/__planet_data__/kv/".length);
            const qIdx = rawPath.indexOf("?");
            const pathOnly = qIdx >= 0 ? rawPath.slice(0, qIdx) : rawPath;
            const slash = pathOnly.indexOf("/");
            if (slash < 0) {
                const store = pathOnly;
                const items = [];
                for (const [k, v] of kv.entries()) {
                    if (k.startsWith(store + "/")) {
                        const key = k.slice(store.length + 1);
                        const sha256 = crypto.createHash("sha256").update(v).digest("hex");
                        items.push({ key, value: v, sha256 });
                    }
                }
                if (rawPath.includes("values=1")) return Response.json(items);
                return Response.json(items.map(x => x.key));
            }
            const store = pathOnly.slice(0, slash);
            const key = decodeURIComponent(pathOnly.slice(slash + 1));
            const fullKey = store + "/" + key;
            if (method === "PUT") {
                if (writableFail) return new Response(null, { status: 500 });
                kv.set(fullKey, String(init.body ?? ""));
                return new Response(null, { status: 201 });
            }
            if (method === "DELETE") {
                kv.delete(fullKey);
                return new Response(null, { status: 204 });
            }
            return kv.has(fullKey) ? new Response(kv.get(fullKey), { status: 200 }) : new Response(null, { status: 404 });
        }
        return new Response(null, { status: 404 });
    };
    const repoSrc = fs.readFileSync(path.join(ROOT, "site/engine/app/world-repository.js"), "utf8");
    vm.runInContext(repoSrc, ctx, { filename: "site/engine/app/world-repository.js" });

    // Medium #4: ensureNativePrimary preserves native custom template IDs when existingNativeMapSel === null
    kv.set("world-store/map-templates", JSON.stringify([{
        id: "native-existing-1",
        name: "原生已有模板",
        kind: "procedural",
        res: 1632,
        terrainSeed: 10,
        fixed: baseFixed,
    }]));
    ctx.localStorage.setItem("planet-map-templates-selection-v1", JSON.stringify(["earth"]));
    const mig = await ctx.WorldRepository.ensureNativePrimary({ worlds: [] });
    assert.equal(mig.active, true);
    const mergedSel = JSON.parse(kv.get("world-store/map-templates-selection"));
    assert.ok(mergedSel.includes("native-existing-1"), "existing native template must stay enabled");
    assert.ok(mergedSel.includes("earth"));

    // Medium #3a: corrupt native manifest rejects init and refuses overwrite
    const savedValid = kv.get("world-store/map-templates");
    kv.set("world-store/map-templates", "{not-valid-json");
    await assert.rejects(() => MapLib.init(), /损坏/);
    await assert.rejects(() => MapLib.saveCustomTemplateAsync({
        id: "should-not-overwrite",
        name: "禁止覆写",
        kind: "procedural",
        res: 1632,
        terrainSeed: 1,
        fixed: baseFixed,
    }), /禁止覆写/);
    assert.equal(kv.get("world-store/map-templates"), "{not-valid-json");

    // Medium #3b: restore valid manifest -> concurrent saveCustomTemplateAsync serializes cleanly without losing updates
    kv.set("world-store/map-templates", savedValid);
    await MapLib.init();
    await Promise.all([
        MapLib.saveCustomTemplateAsync({ id: "conc-a", name: "并发甲", kind: "procedural", res: 1632, terrainSeed: 101, fixed: baseFixed }),
        MapLib.saveCustomTemplateAsync({ id: "conc-b", name: "并发乙", kind: "procedural", res: 1632, terrainSeed: 102, fixed: baseFixed }),
    ]);
    const persistedIds = JSON.parse(kv.get("world-store/map-templates")).map(t => t.id);
    assert.ok(persistedIds.includes("native-existing-1"));
    assert.ok(persistedIds.includes("conc-a"));
    assert.ok(persistedIds.includes("conc-b"));

    // Medium #3c: failed native write rolls back optimistic cache back to committed disk truth
    writableFail = true;
    await ctx.WorldRepository.captureDirectory().catch(() => {});
    MapLib.saveCustomTemplate({ id: "rollback-tpl", name: "失败回滚", kind: "procedural", res: 1632, terrainSeed: 999, fixed: baseFixed });
    await new Promise(r => setTimeout(r, 40));
    assert.equal(MapLib.get("rollback-tpl"), null, "failed sync save must roll back cache to committed state");
    writableFail = false;
});

test("Round2 High #1 & Round3 Entry Simplification: Studio.startDialog stays clean without template UI while Studio.blank preserves fixed template & null-safe busy", async () => {
    const { ctx } = loadConfigAndMapLib();

    // Minimal DOM stub for creation-studio.js buildStudio() + startDialog() + blank()
    const byId = new Map();
    const mkNode = (tag, id = "") => {
        const node = {
            tagName: String(tag).toUpperCase(),
            id,
            className: "",
            hidden: false,
            disabled: false,
            inert: false,
            value: "",
            textContent: "",
            style: {},
            dataset: {},
            children: [],
            listeners: new Map(),
            classList: { toggle() {}, add() {}, remove() {} },
            appendChild(c) { this.children.push(c); if (c.id) byId.set(c.id, c); return c; },
            addEventListener(type, fn) {
                if (!this.listeners.has(type)) this.listeners.set(type, []);
                this.listeners.get(type).push(fn);
            },
            querySelector(sel) {
                if (sel === "span" || sel === "b" || sel === "small") {
                    if (!this._sub) this._sub = {};
                    if (!this._sub[sel]) this._sub[sel] = mkNode(sel);
                    return this._sub[sel];
                }
                return null;
            },
            querySelectorAll() { return []; },
            closest() { return null; },
            getContext() { return { clearRect() {}, save() {}, restore() {}, drawImage() {}, putImageData() {}, createImageData: () => ({ data: new Uint8ClampedArray(16) }) }; },
            getBoundingClientRect() { return { width: 800, height: 400, left: 0, top: 0 }; },
            set innerHTML(v) { this._html = v; },
            get innerHTML() { return this._html || ""; },
        };
        if (id) byId.set(id, node);
        return node;
    };

    const stage = mkNode("div", "stage");
    const toastEl = mkNode("div", "toast");
    const stName = mkNode("input", "stName");
    const stRadius = mkNode("select", "stRadius"); stRadius.value = "6400";
    const stRes = mkNode("select", "stRes"); stRes.value = "";
    const stSeed = mkNode("input", "stSeed"); stSeed.value = "12345";

    ctx.document = {
        baseURI: "http://127.0.0.1/engine/index.html",
        body: mkNode("body"),
        createElement: tag => mkNode(tag),
        getElementById: id => byId.get(id) || null,
        addEventListener() {},
        querySelector: () => null,
        querySelectorAll: () => [],
    };
    ctx.addEventListener = () => {};
    ctx.removeEventListener = () => {};
    ctx.setTimeout = setTimeout;
    ctx.clearTimeout = clearTimeout;
    ctx.setInterval = () => 0;
    ctx.clearInterval = () => {};
    ctx.ResizeObserver = class { observe() {} disconnect() {} };
    ctx.requestAnimationFrame = () => 0;
    ctx.Home = { hide() {}, show() {} };
    ctx.AtlasViewport = { pixelRatio: () => 1, oncePerFrame: fn => fn };
    ctx.Render = { contourLevels: () => [] };
    ctx.Creation = {
        newDoc: o => ({ id: "doc-1", ...o, modes: {}, layers: {}, human: {}, countries: [], roads: [] }),
        newId: () => "doc-2",
    };
    ctx.TerrainAnalysis = { ready: async () => { throw new Error("STOP_AFTER_NEWWORLD_SETUP"); } };

    let capturedSettings = null;
    ctx.NativeMods = {
        ready: Promise.resolve(),
        binding: () => ({ id: "demo-mod" }),
        selection: () => st => { st.a.day = "20"; capturedSettings = st; },
        assertWorld: async () => {},
    };

    const studioSrc = fs.readFileSync(path.join(ROOT, "site/engine/app/creation-studio.js"), "utf8");
    vm.runInContext(studioSrc, ctx, { filename: "site/engine/app/creation-studio.js" });

    const toasts = [];
    const app = { leaveGlobe() {}, studioClosed() {}, toast: m => toasts.push(m), data: null, state: null };
    ctx.Studio.init(app);
    ctx.Studio.startDialog(false);

    const modal = byId.get("stModal");
    assert.equal(modal.hidden, false);
    assert.equal(modal.innerHTML.includes("data-st-tpl-mode"), false, "Studio startDialog must not render A/B template selector");
    assert.equal(modal.innerHTML.includes("stOpenMapLib"), false, "Studio startDialog must not render template library jump button");
    assert.equal(modal.innerHTML.includes("stTplDrawer"), false, "Studio startDialog must not render template drawer");

    // Entering blank world with a fixed template from Upload -> Template Library still pins geography cleanly with S === null
    const settings = ctx.Config.defaults();
    ctx.Config.applyTemplate(settings, "earth");
    await ctx.Studio.blank(settings, "地球空世界", { templateEarth: { width: 2176, height: 1088 } });
    assert.equal(capturedSettings?.a?.day, "24", "locked template geography must be re-pinned after NativeMods.selection");
    assert.equal(capturedSettings?.mapTemplate, "earth");
    assert.ok(stage && toastEl && stName && stRadius && stRes && stSeed && Array.isArray(toasts));
});

test("12. Entry simplification & Round3 fixes: templates live solely under Upload World Map, no overlay, async save race guarded, clean unmount & blank cleanup", async () => {
    // 1) Structural guard: outer standalone entries, A/B selectors in procedural/blank/studio, and #mapLibOverlay are completely removed
    const siteHtml = fs.readFileSync(path.join(ROOT, "site/index.html"), "utf8");
    const engineHtml = fs.readFileSync(path.join(ROOT, "site/engine/index.html"), "utf8");
    const libDeskSrc = fs.readFileSync(path.join(ROOT, "src/ui/library-desk.ts"), "utf8");
    const homeSrc = fs.readFileSync(path.join(ROOT, "src/ui/home.ts"), "utf8");
    const wizardSrc = fs.readFileSync(path.join(ROOT, "src/ui/wizard.ts"), "utf8");
    const studio06Src = fs.readFileSync(path.join(ROOT, "src/ui/parts/creation-studio/06-body.ts"), "utf8");
    const mapLibTsSrc = fs.readFileSync(path.join(ROOT, "src/ui/map-lib.ts"), "utf8");
    const mainBodySrc = fs.readFileSync(path.join(ROOT, "src/ui/parts/main/03-body.ts"), "utf8");
    const bridgeSrc = fs.readFileSync(path.join(ROOT, "site/app/engine-bridge.js"), "utf8");
    const styleCss = fs.readFileSync(path.join(ROOT, "site/engine/style.css"), "utf8");
    const themeCss = fs.readFileSync(path.join(ROOT, "site/app/engine-theme.css"), "utf8");

    assert.equal(siteHtml.includes('data-sheet="maps"'), false, "shell bottom bar must not expose standalone maps sheet");
    assert.equal(engineHtml.includes('id="homeMaps"'), false, "engine home header must not expose standalone homeMaps button");
    assert.equal(engineHtml.includes('data-act="maps"'), false, "engine top menu must not expose standalone maps item");
    assert.equal(libDeskSrc.includes("L4"), false, "LibraryDesk must not expose L4 map library tab");
    assert.equal(homeSrc.includes("homeMaps"), false, "home.ts must not bind removed homeMaps controls");
    assert.equal(mainBodySrc.includes("act === 'maps'"), false, "main menu must not handle removed maps action");
    assert.equal(bridgeSrc.includes("target === 'maps'"), false, "engine-bridge must not expose standalone maps sheet");
    assert.equal(bridgeSrc.includes("mapLibOverlay"), false, "engine-bridge must not reference removed mapLibOverlay");
    assert.equal(mapLibTsSrc.includes("mapLibOverlay"), false, "map-lib.ts must not create standalone #mapLibOverlay");
    assert.equal(styleCss.includes(".ml-mgr-overlay"), false, "style.css must not keep dead overlay rules");
    assert.equal(themeCss.includes(".ml-mgr-overlay"), false, "engine-theme.css must not keep dead overlay rules");
    assert.equal(wizardSrc.includes("data-tpl-mode"), false, "wizard must not render A/B template mode selector in procedural or blank steps");
    assert.equal(wizardSrc.includes("＋ 导入 / 管理地图模板"), false, "wizard must not render standalone template manager jump button");
    assert.equal(wizardSrc.includes("选用固定地图模板"), false, "non-template summary & procedural card must not advertise fixed template selection");
    assert.equal(wizardSrc.includes("支持固定地图模板"), false, "procedural and blank source cards must not mention fixed map templates");
    assert.equal(studio06Src.includes("data-st-tpl-mode"), false, "studio startDialog must not render A/B template selector");
    assert.equal(studio06Src.includes("stOpenMapLib"), false, "studio startDialog must not render template library jump button");
    assert.ok(wizardSrc.includes('data-upload-tab="templates"'), "upload world map step must integrate fixed map template library tab");
    assert.ok(wizardSrc.includes('data-act="change-tpl"'), "locked template steps must jump directly back to Upload -> Template Library tab");
    assert.equal(/<div class="wz-libs">[\s\S]*?data-act="maplib"[\s\S]*?<\/div>/.test(wizardSrc), false, "wizard summary .wz-libs must only contain human libraries");

    // 2) Functional tests: async save race guard (Medium #2), unmount/closeModal cleanup (Low #1),
    //    blank upload cleanup (Low #2), max GRID_WIDTHS fallback (Low #3), and Wizard upload-only flow
    const { ctx } = loadConfigAndMapLib();
    const { Config } = ctx;
    const byId = new Map();
    const winListeners = new Map();
    const mkEl = (tag, id) => {
        const listeners = new Map();
        const children = [];
        const node = {
            tagName: tag.toUpperCase(),
            id: id || "",
            hidden: false,
            disabled: false,
            inert: false,
            value: "",
            textContent: "",
            isConnected: true,
            dataset: {},
            style: {},
            children,
            classList: {
                _set: new Set(),
                toggle(c, f) { if (f === undefined) { this._set.has(c) ? this._set.delete(c) : this._set.add(c); } else if (f) this._set.add(c); else this._set.delete(c); },
                contains(c) { return this._set.has(c); },
            },
            setAttribute(k, v) { this[k] = v; },
            focus() {},
            appendChild(c) { children.push(c); return c; },
            addEventListener(t, fn) { if (!listeners.has(t)) listeners.set(t, []); listeners.get(t).push(fn); },
            removeEventListener(t, fn) { if (listeners.has(t)) listeners.set(t, listeners.get(t).filter(x => x !== fn)); },
            dispatchEvent(ev) { for (const fn of (listeners.get(ev.type) || []).slice()) fn(ev); },
            getContext() {
                return {
                    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
                    putImageData() {},
                };
            },
            toDataURL: () => "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
            querySelector(sel) {
                if (sel.startsWith("#")) return byId.get(sel.slice(1)) || null;
                if (sel === ".ml-drop") return this._drop || null;
                if (sel === "b") return this._b || null;
                if (sel === "[data-ml-mgr]") return this._mgr || null;
                if (sel === "[data-ml-count]") return this._count || null;
                if (sel === "[data-ml-op=\"all\"]") return this._allBtn || null;
                if (sel === "[data-ml-filters]") return this._filters || null;
                if (sel === "[data-ml-search]") return this._search || null;
                if (sel === "[data-ml-list]") return this._list || null;
                if (sel === "[data-ml-detail]") return this._detail || null;
                if (sel === "[data-act=\"save-upload-tpl\"]") return byId.get("saveUploadTpl") || null;
                return null;
            },
            querySelectorAll() { return []; },
            set innerHTML(v) {
                this._html = v;
                if (v.includes('id="mlSave"')) {
                    const saveBtn = mkEl("button", "mlSave");
                    const mSave = v.match(/id="mlSave"([^>]*)>/);
                    saveBtn.disabled = !!(mSave && /\bdisabled\b/.test(mSave[1]));
                    const nameIn = mkEl("input", "mlName");
                    const mName = v.match(/id="mlName"[^>]*value="([^"]*)"/);
                    nameIn.value = mName ? mName[1] : "";
                    const descIn = mkEl("textarea", "mlDesc");
                    const imgMsg = mkEl("p", "mlImgMsg");
                    const mMsg = v.match(/id="mlImgMsg"[^>]*>([^<]*)</);
                    imgMsg.textContent = mMsg ? mMsg[1] : "";
                    const resSel = mkEl("select", "mlRes");
                    const mRes = v.match(/<option value="(\d+)" selected/);
                    resSel.value = mRes ? mRes[1] : "";
                    const prev1 = mkEl("canvas", "mlPrevTerrain"); prev1.width = 4; prev1.height = 2;
                    const prev2 = mkEl("canvas", "mlPrevGray"); prev2.width = 4; prev2.height = 2;
                    mkEl("p", "mlPrevCov");
                    mkEl("button", "mlCancel");
                    this._drop = mkEl("label");
                    this._drop._b = mkEl("b");
                    children.push(saveBtn, nameIn, descIn, imgMsg, resSel);
                }
                if (v.includes("data-ml-mgr")) {
                    const mgr = mkEl("div");
                    mgr._count = mkEl("span");
                    mgr._allBtn = mkEl("button");
                    mgr._filters = mkEl("div");
                    mgr._search = mkEl("input");
                    mgr._list = mkEl("div");
                    mgr._detail = mkEl("div");
                    this._mgr = mgr;
                }
                if (v.includes('id="wizMapMgr"')) {
                    mkEl("div", "wizMapMgr");
                }
            },
            get innerHTML() { return this._html || ""; },
        };
        if (id) byId.set(id, node);
        return node;
    };

    const body = mkEl("body");
    const libModal = mkEl("div", "libModal"); libModal.hidden = true;
    const libModalBody = mkEl("div", "libModalBody");
    const toastEl = mkEl("div", "toast"); toastEl.hidden = true;
    const wizardEl = mkEl("div", "wizard"); wizardEl.hidden = true;
    for (const id of ["wizSteps", "wizDots", "wizRandom", "wizPrev", "wizNext", "wizTitle", "wizSub", "wizBody", "wizClose", "wizSaved"]) mkEl("div", id);

    ctx.document = {
        readyState: "complete",
        body,
        activeElement: null,
        createElement: tag => mkEl(tag),
        getElementById: id => byId.get(id) || null,
        addEventListener(type, fn) { if (type === "DOMContentLoaded") fn(); },
        querySelector: () => null,
        querySelectorAll: () => [],
    };
    ctx.Element = class {};
    ctx.HTMLElement = class extends ctx.Element {};
    ctx.addEventListener = (type, fn, opts) => {
        if (!winListeners.has(type)) winListeners.set(type, []);
        winListeners.get(type).push({ fn, once: !!(opts && typeof opts === "object" && opts.once) });
    };
    ctx.removeEventListener = (type, fn) => {
        const list = winListeners.get(type);
        if (list) winListeners.set(type, list.filter(x => x.fn !== fn));
    };
    ctx.dispatchEvent = ev => {
        const list = (winListeners.get(ev.type) || []).slice();
        for (const item of list) {
            if (item.once) ctx.removeEventListener(ev.type, item.fn);
            item.fn(ev);
        }
    };

    const mapLibSrc = fs.readFileSync(path.join(ROOT, "site/engine/app/map-lib.js"), "utf8");
    vm.runInContext(mapLibSrc, ctx, { filename: "site/engine/app/map-lib.js" });
    const LiveMapLib = ctx.MapLib;

    assert.equal(LiveMapLib.show, undefined, "standalone MapLib.show overlay API must be removed");
    assert.equal(LiveMapLib.isOpen, undefined, "standalone MapLib.isOpen overlay API must be removed");
    assert.equal(typeof LiveMapLib.closeModal, "function", "MapLib.closeModal cleanup helper must be exposed");

    // Controllable deferred MapImport.prepare to test Medium #2 race condition deterministically
    let resolvePrep = null;
    let rejectPrep = null;
    let cancelCalls = 0;
    ctx.MapImport = {
        html: () => '<div data-map-import></div>',
        bind() {},
        cancel() { cancelCalls++; },
        validateForGenerate: () => true,
        ensureGrid: async () => {},
        prepare: () => new Promise((res, rej) => { resolvePrep = res; rejectPrep = rej; }),
    };

    // Medium #2 & Low #3: openSaveFromImport with oversized 4096x2048 heightmap falls back to max GRID_WIDTHS (2720)
    // and disables #mlSave until async prepare finishes (or keeps disabled on failure)
    const bigHm = ctx.TerrainImport.validateInput({
        version: 1, kind: "heightmap-png", bitDepth: 16,
        asset: { hash: "a".repeat(64), name: "huge.png", mime: "image/png", byteLength: 128 },
        width: 4096, height: 2048, projection: "equirectangular", seaGray: 32768,
        minElevation: -4000, maxElevation: 5000, invert: false, intervention: 15,
        protectCoast: true, protectIslands: true, protectLakes: true, regions: [],
    });
    LiveMapLib.openSaveFromImport(bigHm, "超大世界", "6400");
    assert.equal(libModal.hidden, false);
    assert.equal(byId.get("mlRes").value, String(Config.GRID_WIDTHS[Config.GRID_WIDTHS.length - 1]), "Low #3: oversized map must fall back to max GRID_WIDTHS (2720)");
    assert.equal(byId.get("mlSave").disabled, true, "Medium #2: #mlSave must stay disabled while prepare() is pending");
    // Premature click while disabled must not save anything
    const customCountBefore = LiveMapLib.customList().length;
    await byId.get("mlSave").onclick();
    assert.equal(LiveMapLib.customList().length, customCountBefore, "premature save click during pending prepare must be ignored");

    // If prepare fails, #mlSave remains disabled and error message is shown
    rejectPrep(new Error("解码损坏"));
    await new Promise(r => setTimeout(r, 0));
    assert.equal(byId.get("mlSave").disabled, true, "Medium #2: #mlSave must remain disabled when prepare() fails");
    assert.ok(byId.get("mlImgMsg").textContent.includes("解码损坏"), "prepare error must surface in #mlImgMsg");

    // Re-open with valid 4x2 heightmap: once prepare resolves, #mlSave enables cleanly
    const smallHm = ctx.TerrainImport.validateInput({
        version: 1, kind: "heightmap-png", bitDepth: 16,
        asset: { hash: "b".repeat(64), name: "small.png", mime: "image/png", byteLength: 64 },
        width: 4, height: 2, projection: "equirectangular", seaGray: 32768,
        minElevation: -4000, maxElevation: 5000, invert: false, intervention: 10,
        protectCoast: true, protectIslands: true, protectLakes: true, regions: [],
    });
    LiveMapLib.openSaveFromImport(smallHm, "幻想大陆", "6400");
    assert.equal(byId.get("mlSave").disabled, true);
    resolvePrep({ width: 4, height: 2, gray: new Uint16Array([10000, 10000, 50000, 50000, 10000, 50000, 50000, 10000]) });
    await new Promise(r => setTimeout(r, 0));
    assert.equal(byId.get("mlSave").disabled, false, "Medium #2: #mlSave must enable once prepare() succeeds");

    // Low #1: mountManager unmount cleanup closes owned #libModal & cancels session
    const mgrHost = mkEl("div", "tmpMgrHost");
    const unmountTmp = LiveMapLib.mountManager(mgrHost, { mode: "upload" });
    assert.equal(libModal.hidden, false);
    unmountTmp();
    assert.equal(libModal.hidden, true, "Low #1: mountManager cleanup must close owned #libModal");

    // 3) Test Wizard pure paths + Upload -> Template Library -> Procedural / Blank / Change Template / Close cleanup
    ctx.NameGen = { libraries: () => [] };
    ctx.CULTURE_LIBRARIES = [];
    ctx.MagicSettings = { html: () => "", summary: () => [], click: () => false };
    ctx.Home = { selectedCount: () => 1, show() {}, showLibrary() {} };
    ctx.RelLib = { selectedCount: () => 1, show() {} };
    ctx.SpeciesLib = { selectedCount: () => 1, snapshot: () => ({ libraries: [] }), show() {} };
    ctx.Studio = { isOpen: false, blank() {}, startDialog() {} };

    const wizSrc = fs.readFileSync(path.join(ROOT, "site/engine/app/wizard.js"), "utf8");
    vm.runInContext(wizSrc, ctx, { filename: "site/engine/app/wizard.js" });

    const wizState = Config.defaults();
    ctx.Wizard.open(wizState, () => {}, true, false);
    const wizBody = byId.get("wizBody");
    const wizTitle = byId.get("wizTitle");
    const wizNext = byId.get("wizNext");

    const clickWiz = (dataset) => {
        const el = new ctx.Element();
        el.dataset = dataset;
        el.closest = sel => {
            if (sel.includes("data-world-source") && "worldSource" in dataset) return el;
            if (sel.includes("data-upload-tab") && "uploadTab" in dataset) return el;
            if (sel.includes('data-act="change-tpl"') && dataset.act === "change-tpl") return el;
            return null;
        };
        wizBody.dispatchEvent({ type: "click", target: el });
    };

    // Pure procedural path has no template selector
    clickWiz({ worldSource: "procedural" });
    assert.equal(wizBody.innerHTML.includes("data-tpl-mode"), false, "procedural step 1 must not show A/B template selector");
    assert.equal(wizBody.innerHTML.includes("tpl-ro-head"), false, "pure procedural step 1 must not show locked template banner");

    // Back to source selection -> Blank world path has no template selector and keeps radius + grid controls
    byId.get("wizPrev").dispatchEvent(new ctx.Event("click"));
    clickWiz({ worldSource: "blank" });
    assert.equal(wizTitle.textContent, "选择世界大小");
    assert.equal(wizBody.innerHTML.includes("data-tpl-mode"), false, "blank page must not show A/B template selector");
    assert.ok(wizBody.innerHTML.includes('id="blankGrid"'), "pure blank page must show grid selector");

    // Back to source selection -> Upload World Map -> Single upload with lingering terrainInput
    byId.get("wizPrev").dispatchEvent(new ctx.Event("click"));
    clickWiz({ worldSource: "upload" });
    assert.equal(wizTitle.textContent, "上传世界地图");
    assert.ok(wizBody.innerHTML.includes('data-upload-tab="single"'));
    assert.ok(wizBody.innerHTML.includes('data-upload-tab="templates"'));

    // Switch to Templates tab -> mounts MapLib manager
    clickWiz({ uploadTab: "templates" });
    assert.ok(wizBody.innerHTML.includes('id="wizMapMgr"'));
    assert.equal(wizNext.disabled, false);
    assert.ok(wizNext.textContent.includes("地球"));

    // Low #1 via Wizard.close(): open #libModal then close wizard -> closes #libModal cleanly
    LiveMapLib.openSaveFromImport(smallHm, "待取消模板", "6400");
    assert.equal(libModal.hidden, false);
    ctx.Wizard.close();
    assert.equal(libModal.hidden, true, "Low #1: Wizard.close() must close owned #libModal and cancel pending session");

    // Re-open with pre-populated single-upload terrainInput, then choose Earth -> Blank World (Low #2)
    const stateWithUpload = Config.defaults();
    stateWithUpload.terrainInput = smallHm;
    ctx.Wizard.open(stateWithUpload, () => {}, true, false);
    clickWiz({ worldSource: "upload" });
    clickWiz({ uploadTab: "templates" });
    cancelCalls = 0;
    // Click "用此模板进入空世界" via the mounted manager's detail panel -> triggers useUploadTemplate(earth, 'blank')
    const mgrRoot = byId.get("wizMapMgr")._mgr;
    const useBlankEl = new ctx.Element();
    useBlankEl.dataset = { mlOp: "use-blank" };
    useBlankEl.closest = sel => sel.includes("data-ml-op") ? useBlankEl : null;
    mgrRoot.dispatchEvent({ type: "click", target: useBlankEl });
    assert.ok(cancelCalls >= 1, "Low #2: useUploadTemplate('blank') must cancel MapImport");
    assert.ok(wizTitle.textContent.includes("地球模板"), "useUploadTemplate('blank') must enter locked blank template step");
    assert.ok(wizBody.innerHTML.includes('data-act="change-tpl"'), "locked blank step must offer change-tpl back to template library");
    assert.equal(wizBody.innerHTML.includes('id="blankGrid"'), false, "locked blank step must hide manual grid selector");

    // Clicking change-tpl jumps directly back to Upload -> Template Library tab
    clickWiz({ act: "change-tpl" });
    assert.equal(wizTitle.textContent, "上传世界地图");
    assert.ok(wizBody.innerHTML.includes('id="wizMapMgr"'), "change-tpl must return directly to embedded template library tab");

    // Clicking #wizNext continues into procedural generation with Earth template locked + read-only banner
    wizNext.dispatchEvent(new ctx.Event("click"));
    assert.ok(wizTitle.textContent.includes("地球模板"), "continuing from template tab must apply template into procedural wizard");
    assert.ok(wizBody.innerHTML.includes('data-act="change-tpl"'), "locked procedural step 1 must offer change-tpl back to template library");
    assert.equal(wizBody.innerHTML.includes("data-tpl-mode"), false, "locked procedural step 1 must not show A/B mode buttons");
});
