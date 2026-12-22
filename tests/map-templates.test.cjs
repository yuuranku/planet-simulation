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
