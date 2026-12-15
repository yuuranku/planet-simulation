  // 星球推演 · 城市生成器源码/src/fixtures.js
interface FixtureRoad {
    cls: string;
    pts: Float32Array;
}
interface FixtureRiver {
    pts: Float32Array;
    mouth: boolean;
}
  var FIXTURE_TERRAINS = ["plain", "valley", "river", "estuary", "hill", "mountain"];
  var LIB = { id: "fixture", label: "\u6837\u672C", cat: "agrarian", style: 1 };
  function fixture(kind: string, seed: number = 7): any {
    const half = kind === "estuary" ? 2600 : kind === "mountain" ? 2e3 : 2300, n = 161, cell = 2 * half / (n - 1), N = n * n;
    const elevation = new Float32Array(N), land = new Float32Array(N).fill(100), waterKind = new Uint8Array(N);
    const nz = noise2(seed * 31 + kind.length);
    const rivers: FixtureRiver[] = [], roads: FixtureRoad[] = [];
    const X = (i: number) => -half + i * cell, Y = (j: number) => -half + j * cell;
    const line2 = (pts: number[]) => Float32Array.from(pts);
    const fill = (f: (x: number, y: number) => number) => {
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) elevation[j * n + i] = f(X(i), Y(j));
    };
    let pop = 16e3, sigma = 14, type = "market", tier = "city";
    if (kind === "plain") {
      fill((x, y) => 120 + 6 * fbm(nz, x / 6e3, y / 6e3, 2) + x * 1e-3);
      roads.push({ cls: "trunk", pts: line2([-4e3, 300, -1200, 120, 0, 0, 1500, -200, 4e3, -500]) });
      roads.push({ cls: "regional", pts: line2([200, -4e3, 80, -1500, 0, 0, -300, 1600, -600, 4e3]) });
      roads.push({ cls: "local", pts: line2([0, 0, 1800, 1500, 3600, 3400]) });
    } else if (kind === "valley") {
      pop = 9e3;
      sigma = 520;
      fill((x, y) => 560 + x * 0.012 + y * 4e-3);
      rivers.push({ pts: line2([4600, -3200, 14, 0, 300, 18, -4600, 2900, 22]), mouth: false });
      roads.push({ cls: "trunk", pts: line2([-4400, 2600, 0, 0, 4400, -3e3]) });
      roads.push({ cls: "local", pts: line2([0, 0, -900, -1500, -1500, -4e3]) });
    } else if (kind === "river") {
      pop = 22e3;
      sigma = 22;
      fill((x, y) => 60 + 3e-3 * x + 4 * fbm(nz, x / 5e3, y / 5e3, 2));
      rivers.push({ pts: line2([-4200, -2800, 46, -900, 52, 52, 400, 250, 56, 2200, 1500, 60, 4200, 2600, 62]), mouth: false });
      roads.push({ cls: "trunk", pts: line2([-4e3, 900, -1600, 420, 0, 0, 1600, -500, 4e3, -900]) });
      roads.push({ cls: "regional", pts: line2([600, 4e3, 300, 1700, 0, 0, -200, -1700, -500, -4e3]) });
      roads.push({ cls: "local", pts: line2([0, 0, 2300, 2600, 3200, 4e3]) });
    } else if (kind === "estuary") {
      pop = 3e4;
      sigma = 28;
      type = "port";
      const coast = (x: number) => 900 + 380 * Math.sin(x / 1100) + 0.25 * x;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = X(i), y = Y(j), d = coast(x) - y;
        land[j * n + i] = Math.max(-100, Math.min(100, d / 3));
        waterKind[j * n + i] = d <= 0 ? 1 : 0;
        elevation[j * n + i] = d > 0 ? 3 + d * 0.012 : -5 - Math.min(40, -d * 0.05);
      }
      rivers.push({ pts: line2([-1800, -4200, 60, -900, -2100, 66, 300, -600, 72, 700, coast(700) + 30, 80]), mouth: true });
      roads.push({ cls: "trunk", pts: line2([-4200, 300, -1800, 250, 0, 0, 1700, -300, 4200, 400]) });
      roads.push({ cls: "regional", pts: line2([200, -4200, 100, -1800, 0, 0]) });
    } else if (kind === "hill") {
      pop = 12e3;
      sigma = 190;
      fill((x, y) => 320 - y * 0.01);
      rivers.push({ pts: line2([-4200, 1800, 24, 0, 900, 28, 4200, 1300, 30]), mouth: false });
      roads.push({ cls: "trunk", pts: line2([-4e3, -600, 0, 0, 4e3, 500]) });
      roads.push({ cls: "regional", pts: line2([0, 0, 300, -4e3]) });
    } else {
      pop = 1800;
      sigma = 680;
      tier = "town";
      type = "pass";
      fill((x, y) => 1250 + 1e-3 * y);
      roads.push({ cls: "trunk", pts: line2([-300, -4e3, 0, 0, 300, 4e3]) });
    }
    return {
      schema: "town-input-v1",
      key: { worldSeed: seed, gridW: 0, gridH: 0, worldKey: "fixture-" + kind, cityIndex: FIXTURE_TERRAINS.indexOf(kind), year: "fixture" },
      city: { name: { plain: "\u5E73\u539F\u6837\u672C", valley: "\u6CB3\u8C37\u6837\u672C", river: "\u6CB3\u6E7E\u6837\u672C", estuary: "\u6CB3\u53E3\u6837\u672C", hill: "\u4E18\u9675\u6837\u672C", mountain: "\u5C71\u53E3\u6837\u672C" }[kind as "plain" | "valley" | "river" | "estuary" | "hill" | "mountain"], population: pop, tier, type, ...kind === "mountain" ? { fort: { siteType: "mountain-pass", guards: pop, capacity: pop } } : {}, capital: false, seat: false, era: "preindustrial", lib: LIB, culture: "", religion: "", country: "" },
      frame: { half, n, cell, latitude: 40, gx: 0, gy: 0, cellKm: 18 },
      region: { sigma },
      elevation,
      land,
      waterKind,
      rivers,
      roads,
      climate: { biome: 4, tempC: 12, precipMm: 760, agri: 0.7, veg: 0.6, snow: 0, snowLineM: 3300 },
      names: { rivers: rivers.length ? [{ name: kind === "estuary" ? "\u6F9C\u6C5F" : kind === "river" ? "\u6E05\u6CB3" : "\u6EAA\u6C34", x: 0, y: 0 }] : [] },
      derived: ["\u5408\u6210\u6837\u672C\uFF1A\u7528\u4E8E\u56DE\u5F52\u4E0E\u4E09\u8F74\u5BF9\u7167\uFF0C\u4E0D\u6765\u81EA\u4E16\u754C\u3002"]
    };
  }

