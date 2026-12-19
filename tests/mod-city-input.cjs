"use strict";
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

module.exports = makeInputs;
