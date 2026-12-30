  // 星球推演 · 城市生成器源码/src/building-materials.js
interface BuildingMaterialDef {
    label: string;
    family: string;
    structure: string;
    roof: string;
    params: { span: number; eave: number; wall: number; sideGap: number; partyWall: boolean; storeys: number[]; yardWall: string; bridgeKind: string; maxBridgeSpan: number; quayKind: string };
    palette: string[] | null;
}

  var MATERIALS: Record<string, BuildingMaterialDef> = {
    wood: {
      label: "\u6728\u6784",
      family: "wood",
      structure: "\u6728\u6784\u67B6",
      roof: "\u539F\u5C4B\u9762",
      params: { span: 7.2, eave: 0.85, wall: 0.25, sideGap: 1.4, partyWall: false, storeys: [1, 2], yardWall: "fence", bridgeKind: "wood", maxBridgeSpan: 70, quayKind: "pier" },
      palette: null
    },
    stone: {
      label: "\u77F3\u6784",
      family: "stone",
      structure: "\u77F3\u780C\u627F\u91CD\u5899",
      roof: "\u539F\u5C4B\u9762",
      params: { span: 10.5, eave: 0.25, wall: 0.75, sideGap: 0.15, partyWall: true, storeys: [2, 3], yardWall: "wall", bridgeKind: "stone", maxBridgeSpan: 160, quayKind: "quay" },
      palette: null
    },
    brickTimber: {
      label: "\u7816\u6728\uFF08\u9752\u74E6\uFF09",
      family: "wood",
      structure: "\u6728\u6881\u67B6\u627F\u91CD\u3001\u7816\u780C\u56F4\u62A4\u5899",
      roof: "\u9752\u7070\u677F\u74E6",
      params: { span: 8.4, eave: 0.7, wall: 0.4, sideGap: 0.6, partyWall: false, storeys: [1, 2], yardWall: "wall", bridgeKind: "stone", maxBridgeSpan: 110, quayKind: "quay" },
      palette: ["#4f5458", "#5d6266", "#6b6f71", "#777a7a", "#565b5c", "#838581"]
    },
    earth: {
      label: "\u592F\u571F/\u571F\u576F",
      family: "stone",
      structure: "\u592F\u571F\u6216\u571F\u576F\u539A\u5899",
      roof: "\u8349\u6CE5\u5E73\u9876\u6216\u7070\u74E6",
      params: { span: 8, eave: 0.15, wall: 0.9, sideGap: 0.3, partyWall: true, storeys: [1, 1], yardWall: "wall", bridgeKind: "wood", maxBridgeSpan: 60, quayKind: "pier" },
      palette: ["#a8875f", "#b59468", "#9a7b55", "#c2a274", "#8f7250", "#b08a5c"]
    },
    brick: {
      label: "\u7816\u780C",
      family: "stone",
      structure: "\u70E7\u7816\u627F\u91CD\u5899",
      roof: "\u7EA2\u9676\u74E6",
      params: { span: 9, eave: 0.35, wall: 0.55, sideGap: 0, partyWall: true, storeys: [2, 4], yardWall: "wall", bridgeKind: "stone", maxBridgeSpan: 130, quayKind: "quay" },
      palette: ["#8e4a36", "#9c5640", "#7f4232", "#a8624a", "#864d3b", "#94604c"]
    },
    rubble: {
      label: "\u6BDB\u77F3/\u77F3\u7070\u77F3",
      family: "stone",
      structure: "\u6BDB\u77F3\u6216\u77F3\u7070\u77F3\u780C\u5899",
      roof: "\u77F3\u677F\u6216\u7070\u74E6",
      params: { span: 9.6, eave: 0.3, wall: 0.85, sideGap: 0.8, partyWall: false, storeys: [1, 2], yardWall: "wall", bridgeKind: "stone", maxBridgeSpan: 120, quayKind: "quay" },
      palette: ["#6b6a66", "#7a7872", "#5e5d5a", "#8a877f", "#706c63", "#55565a"]
    },
    log: {
      label: "\u539F\u6728",
      family: "wood",
      structure: "\u4E95\u5E72\u5F0F\u539F\u6728\u5899",
      roof: "\u8349\u76AE\u6216\u6728\u74E6",
      params: { span: 6.4, eave: 0.6, wall: 0.35, sideGap: 2.2, partyWall: false, storeys: [1, 2], yardWall: "fence", bridgeKind: "wood", maxBridgeSpan: 55, quayKind: "pier" },
      palette: ["#5e6a45", "#6e7550", "#6b5a42", "#7a6a4e", "#55603f", "#5a4c3a"]
    },
    bambooThatch: {
      label: "\u7AF9\u6728\u8305\u8986",
      family: "wood",
      structure: "\u7AF9\u6728\u5E72\u680F\u8F7B\u67B6",
      roof: "\u8305\u8349/\u68D5\u6988\u53F6",
      params: { span: 6, eave: 1.1, wall: 0.12, sideGap: 2.6, partyWall: false, storeys: [1, 1], yardWall: "fence", bridgeKind: "wood", maxBridgeSpan: 40, quayKind: "pier" },
      palette: ["#a89058", "#b49a60", "#9a844f", "#c0a66b", "#8e7a4a", "#a28b5e"]
    },
    halfTimber: {
      label: "\u534A\u6728\u6784",
      family: "wood",
      structure: "\u6728\u9AA8\u67B6\u586B\u5145\u62B9\u7070",
      roof: "\u9676\u74E6\u6216\u8305\u8349",
      params: { span: 7.8, eave: 0.55, wall: 0.3, sideGap: 0.2, partyWall: true, storeys: [2, 3], yardWall: "fence", bridgeKind: "stone", maxBridgeSpan: 90, quayKind: "quay" },
      palette: ["#8a5a42", "#7a5038", "#94684c", "#a07a52", "#6f4a36", "#8f7a5a"]
    }
  };
  var CULTURE: Record<string, Array<[string, number]>> = {
    east: [["brickTimber", 5], ["wood", 2], ["earth", 2], ["brick", 1]],
    jiangnan: [["brickTimber", 4], ["wood", 3], ["brick", 2], ["bambooThatch", 1]],
    shancheng: [["rubble", 4], ["brickTimber", 3], ["earth", 2], ["wood", 1]],
    japanese: [["wood", 6], ["brickTimber", 1], ["bambooThatch", 1]],
    korean: [["brickTimber", 4], ["wood", 3], ["earth", 1], ["rubble", 1]],
    west: [["halfTimber", 5], ["brick", 2], ["stone", 1], ["wood", 1]],
    mediterranean: [["stone", 4], ["rubble", 3], ["brick", 2]],
    slavic: [["log", 5], ["wood", 2], ["brick", 1]],
    celtic: [["rubble", 5], ["stone", 1], ["wood", 1], ["earth", 1]],
    boreal: [["log", 6], ["wood", 2], ["rubble", 1]],
    fjord: [["wood", 4], ["log", 3], ["rubble", 2]],
    // 北极：以草皮/土、毛石和浮木为主；原木只在有森林时才会明显出现。
    arctic: [["earth", 4], ["rubble", 4], ["wood", 2], ["log", 1]],
    steppe: [["earth", 4], ["wood", 2], ["brickTimber", 1], ["rubble", 1]],
    iranian: [["earth", 5], ["brick", 3], ["rubble", 1]],
    mideast: [["earth", 5], ["stone", 2], ["brick", 1]],
    southasian: [["brick", 4], ["earth", 3], ["stone", 1], ["bambooThatch", 1]],
    swahili: [["rubble", 4], ["earth", 2], ["bambooThatch", 3]],
    archipelago: [["bambooThatch", 6], ["wood", 3]],
    sylvan: [["wood", 5], ["log", 2], ["bambooThatch", 1]],
    astral: [["stone", 5], ["brick", 1]],
    dwarven: [["stone", 4], ["rubble", 3]]
  };
  var FALLBACK: Record<string, Array<[string, number]>> = {
    stone: [["stone", 4], ["rubble", 2], ["brick", 1], ["wood", 1]],
    wood: [["wood", 4], ["halfTimber", 1], ["log", 1], ["brickTimber", 1]]
  };
  var TIER_RANK: Record<string, number> = { site: 0, town: 1, city: 2, metropolis: 3 };
  var MASONRY = /* @__PURE__ */ new Set(["stone", "brick", "brickTimber", "rubble"]);
  var RAW = /* @__PURE__ */ new Set(["log", "bambooThatch", "earth"]);
  interface MaterialInput {
    city?: { tier?: string; capital?: boolean };
    climate?: { koppen?: string; tempC: number; precipMm: number; veg: number; snow?: number };
    key?: { worldSeed?: number; cityIndex?: number; gridW?: number };
    elevation?: ArrayLike<number>;
    geo?: TownGeography;
  }
  // 同一类建筑保留文化库的明暗层次，只让当地石材与黏土改变底色。
  function townRockPalette(geo: TownGeography, material: string, colors: string[]): string[] {
    const tint = geo.loess ? "#c29863" : geo.rock === 6 ? "#dfdfd3" : geo.rock === 4 ? "#59636b" :
      geo.rock === 3 ? "#a49690" : geo.rock === 5 ? material === "brick" ? "#ab6145" : "#71797d" :
      geo.rock === 7 ? "#c3ab9d" : "#9a8a7b";
    const ratio = material === "stone" || material === "rubble" ? .64 :
      material === "earth" || material === "brick" || material === "brickTimber" ? .48 :
      material === "wood" || material === "halfTimber" ? .25 : .14;
    return colors.map((color, i) => {
      let hex = "#";
      for (const start of [1, 3, 5]) {
        const base = parseInt(color.slice(start, start + 2), 16);
        const rock = parseInt(tint.slice(start, start + 2), 16) + (i - 2) * 6;
        hex += Math.round(base + ratio * (rock - base)).toString(16).padStart(2, "0");
      }
      return hex;
    });
  }
  function traditionKey(tradition: Partial<BuildingTradition>, actualKey?: string): string | null {
    if (actualKey && CULTURE[actualKey]) return actualKey;
    for (const k in TRADITIONS) if (TRADITIONS[k] === tradition) return k;
    return null;
  }
  function centerElevation(elev: ArrayLike<number> | null | undefined, gridW: number): number {
    if (!elev || !elev.length) return 0;
    const n = gridW && gridW * gridW === elev.length ? gridW : Math.round(Math.sqrt(elev.length));
    const v = elev[(n >> 1) * n + (n >> 1)];
    return Number.isFinite(v) ? v : 0;
  }
  function seedOf(key: NonNullable<MaterialInput['key']>, tKey: string | null): number {
    let h = 2654435769;
    const parts = [key.worldSeed, key.cityIndex, key.gridW];
    for (const v of parts) h = hash32((h ^ (Number(v) | 0)) >>> 0);
    if (tKey) for (let i = 0; i < tKey.length; i++) h = hash32((h ^ tKey.charCodeAt(i)) >>> 0);
    return h >>> 0;
  }
  function chooseMaterial(input: MaterialInput = {}, tradition: Partial<BuildingTradition> = {}, actualKey?: string): string {
    const tKey = traditionKey(tradition, actualKey);
    const pool = CULTURE[tKey as string] || FALLBACK[tradition?.family === "stone" ? "stone" : "wood"];
    const city = input.city || {};
    const c = input.climate || { tempC: 12, precipMm: 700, veg: 0.5 };
    const kop = String(c.koppen || "");
    const t = Number.isFinite(c.tempC) ? c.tempC : 12;
    const p = Number.isFinite(c.precipMm) ? c.precipMm : 700;
    const veg = Number.isFinite(c.veg) ? c.veg : 0.5;
    const key = input.key || {};
    const elev = centerElevation(input.elevation, key.gridW ?? 0);
    const rank = (TIER_RANK[city.tier ?? "town"] ?? 1) + (city.capital ? 1 : 0);
    const arid = kop[0] === "B" || p < 350;
    const cold = kop[0] === "E" || kop[0] === "D" || t < 4 || !!c.snow;
    const tropical = kop[0] === "A" || t > 22 && p > 1200;
    const treeless = kop[0] === "E" || veg < 0.2;
    const highland = Math.max(0, Math.min(1, (elev - 600) / 1e3));
    const w = pool.map(([m, base]): [string, number] => {
      const fam = MATERIALS[m]?.family;
      let f = 1;
      if (m === "bambooThatch") {
        if (arid || cold || t < 14) f *= 0.1;
        else if (tropical) f *= 1.6;
      }
      if (m === "log") {
        if (treeless) f *= 0.15;
        else if (cold && veg > 0.5) f *= 1.5;
        if (arid) f *= 0.3;
      }
      if (m === "earth") {
        if (arid) f *= 2;
        if (tropical) f *= 0.6;
      }
      if (fam === "wood") {
        if (veg > 0.6) f *= 1.3;
        else if (veg < 0.25) f *= 0.6;
      }
      if (m === "rubble" || m === "stone") f *= 1 + highland * (veg < 0.35 ? 1.2 : 0.7);
      if (fam === "wood" && highland > 0.5 && veg < 0.35) f *= 0.7;
      if (MASONRY.has(m)) f *= 1 + rank * 0.12;
      if (RAW.has(m)) f *= 1 - rank * 0.08;
      f = Math.max(0.1, Math.min(2.2, f));
      return [m, Math.max(base * f, 0.01)];
    });
    // 当地石料可进入原本只用木材的文化候选池，不改写全局文化权重。
    const geo = input.geo;
    if (geo) {
      if (geo.loess) w.push(["earth", 13], ["brickTimber", 6]);
      else if (geo.rock === 6) w.push(["rubble", 18], ["stone", 3]);
      else if (geo.rock === 3 || geo.rock === 4) w.push(["stone", 17], ["rubble", 4]);
      else if (geo.rock === 5) w.push(["brickTimber", 9], ["brick", 9]);
      if (geo.stone) w.push([geo.stone === "白灰石" ? "rubble" : "stone", 7]);
    }
    const total = w.reduce((s, [, x]) => s + x, 0);
    let r = seedOf(key, tKey) / 4294967296 * total;
    for (const [m, x] of w) {
      r -= x;
      if (r <= 0) return m;
    }
    return w[w.length - 1][0];
  }

