"use strict";
// city-site 解包验收（生成级）：第三方库段（city-site-libs.js，原样切出）+
// 自有段转 TS 输出（city-site.js）与解包前打包文件的 generate 输出逐字节一致，
// 这里钉死新侧的输出哈希与 generatorId，任何后续改动改变生成结果都会变红。
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const vm = require("node:vm");

const ROOT = path.join(__dirname, "..");
const PINNED_HASH = "7241acee6f3905515bb39463854fd4a244a92bdd31c56fc7d6697d48f3fb3ff6";
const PINNED_GENERATOR_ID = "7e73804e46a9881ee241bc87ea02dc5e21da984b09c22746670d7fd766a5f020";
const RIVER_PINNED_HASH = "61bb577ddfee3b1e4fd3fd2b6c658720faeb2d4658572a0c27e13f156f7c08c3";

function makeInputs() {
    const rows = 17, columns = 17;
    const elevationMetres = [], water = [], shorelineClearanceNativeCells = [];
    for (let r = 0; r < rows; r++)
        for (let c = 0; c < columns; c++) {
            elevationMetres.push(30 + 10 * Math.sin(r / 3.1) + 8 * Math.cos(c / 2.7) + (r * columns + c) % 7);
            water.push(0);
            shorelineClearanceNativeCells.push(5);
        }
    const recipe = {
        id: "harness-city",
        name: "Harness",
        location: { row: 8, column: 8 },
        seed: 42,
        era: "contemporary",
        siteType: "market-town",
        tier: "city",
        population: { estimate: 8000, minimum: 6000, maximum: 10000 },
        urban: {
            radiusKm: 1.2,
            radiusRows: 2.4,
            radiusColumns: 2.4,
            bounds: { north: 5.6, west: 5.6, south: 10.4, east: 10.4 },
            gridCellKilometres: { row: 0.5, column: 0.5 },
            streetWidthsMetres: { arterial: 8, collector: 5, local: 3 },
            coreZones: [],
        },
        morphology: { kind: "organic", streetPattern: "organic", orientationDegrees: 0 },
        water: { kind: "inland" },
        terrain: {
            slopeClass: "flat", slope: 0.01, elevation: 30,
            buildable: {
                coordinateSpace: "world-grid-cells", precision: "native-grid-cell",
                bounds: { north: 0, west: 0, south: 16, east: 16 },
                allowedCells: Array.from({ length: 17 }, (_, r) => Array.from({ length: 17 }, (_, c) => [r, c])).flat(),
                blockedCells: [],
            },
        },
        culture: {
            civilizationId: 7,
            cityLayout: {
                prototype: "planned_ward_capital",
                architecture: "courtyard",
                monumentTradition: "east-asian",
                materials: { wall: "brick", roof: "tile" },
            },
        },
        landmarks: [],
        transport: { corridors: [], interfaces: [] },
        citySettings: { streetPattern: "grid" },
        namePool: {
            states: ["云国"], provinces: ["岚省"], cities: ["汀城"],
            regions: ["云汀"], rivers: ["云河"], lakes: ["岚湖"], mountains: ["汀山"], seas: ["云海"],
        },
        naming: {
            composition: { roots: ["云", "岚", "汀"], prefixes: ["新"], suffixes: ["安"] },
            libraryId: "harness",
        },
    };
    const context = {
        schema: "city-site-context-v2",
        rows, columns,
        bounds: { west: 0, east: 16, south: 16, north: 0 },
        elevationMetres, water, shorelineClearanceNativeCells,
        waterBodies: [],
        gridCellKilometres: { row: 0.5, column: 0.5 },
        radiusKm: 4,
        source: { kind: "groundwater", referenceWidthMetres: 10, location: { row: 8, column: 8 } },
        namedFeatures: [],
    };
    return { recipe, context };
}

// 河流场景合成输入：河谷地形（河床在第 8 行）+ 河流型水源（source.kind=river，
// 参考宽度 30m）让 generate 走合成河道支路（riverMode 穿城、河道、跨河桥），
// 东南角放一个湖面多边形（waterBodies，GeoJSON Polygon 形状与真实输入一致）。
function makeRiverInputs() {
    const rows = 17, columns = 17;
    const elevationMetres = [], water = [], shorelineClearanceNativeCells = [];
    for (let r = 0; r < rows; r++)
        for (let c = 0; c < columns; c++) {
            const d = Math.abs(r - 8);
            elevationMetres.push(95 - 55 * Math.exp(-(d * d) / 5) + 6 * Math.sin(c / 2.7) + 4 * Math.cos(r / 3.1) + (r * columns + c) % 5);
            water.push(r >= 13 && c >= 13 ? 1 : 0);
            shorelineClearanceNativeCells.push(5);
        }
    const allowedCells = [];
    for (let r = 0; r < 17; r++)
        for (let c = 0; c < 17; c++)
            if (!(r >= 13 && c >= 13)) allowedCells.push([r, c]);
    const { recipe, context } = makeInputs();
    recipe.id = "harness-river-city";
    recipe.name = "HarnessRiver";
    recipe.siteType = "river-city";
    recipe.water = { kind: "river" };
    recipe.terrain.slopeClass = "valley";
    recipe.terrain.slope = 0.05;
    recipe.terrain.elevation = 60;
    recipe.terrain.buildable.allowedCells = allowedCells;
    context.elevationMetres = elevationMetres;
    context.water = water;
    context.shorelineClearanceNativeCells = shorelineClearanceNativeCells;
    context.waterBodies = [{
        kind: "lake",
        geometry: {
            type: "Polygon",
            coordinates: [[[12.5, 12.5], [16, 12.5], [16, 16], [12.5, 16], [12.5, 12.5]]],
        },
    }];
    context.source = { kind: "river", referenceWidthMetres: 30, location: { row: 8, column: 14 } };
    return { recipe, context };
}

function loadSite() {
    const sandbox = {};
    sandbox.window = sandbox;
    sandbox.globalThis = sandbox;
    sandbox.console = console;
    vm.createContext(sandbox);
    const load = p => vm.runInContext(fs.readFileSync(p, "utf8"), sandbox, { filename: p });
    const assets = path.join(ROOT, "site/engine/citygen/assets");
    load(path.join(assets, "city-character.js"));
    load(path.join(assets, "city-detail.js"));
    load(path.join(assets, "city-site-libs.js"));
    load(path.join(assets, "city-site.js"));
    return sandbox.window.WorldAtlasCitySite;
}

test("city-site generate: 解包后输出哈希钉死", { timeout: 120000 }, () => {
    const site = loadSite();
    assert.ok(site, "WorldAtlasCitySite 未注册");
    assert.equal(site.generatorId, PINNED_GENERATOR_ID);
    const { recipe, context } = makeInputs();
    const out = site.generate(recipe, context, { seed: 42 });
    const json = JSON.stringify(out);
    assert.ok(json.length > 100000, "generate 输出过小: " + json.length);
    const hash = crypto.createHash("sha256").update(json).digest("hex");
    assert.equal(hash, PINNED_HASH);
});

test("city-site generate(河流): 穿城河道与桥的输出哈希钉死", { timeout: 120000 }, () => {
    const site = loadSite();
    assert.ok(site, "WorldAtlasCitySite 未注册");
    assert.equal(site.generatorId, PINNED_GENERATOR_ID);
    const { recipe, context } = makeRiverInputs();
    const out = site.generate(recipe, context, { seed: 42 });
    const json = JSON.stringify(out);
    assert.ok(json.length > 1000000, "河流场景 generate 输出过小: " + json.length);
    const hash = crypto.createHash("sha256").update(json).digest("hex");
    assert.equal(hash, RIVER_PINNED_HASH);
    // 针对性断言：这次输入必须真走到穿城河流支路（river-city + river 水源），
    // 防止输入退化回地下水场景后哈希变化被误当成预期更新。
    assert.equal(out.localSite.riverMode, "through");
    assert.ok(out.localSite.channels.length >= 1, "应合成至少一条河道");
    assert.ok(out.localSite.channels[0].points.length > 10, "河道点列应足够长");
    assert.ok(out.localSite.bridges.length >= 1, "应生成跨河桥");
});
