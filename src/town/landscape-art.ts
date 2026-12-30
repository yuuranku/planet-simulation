  // 星球推演 · 城市生成器源码/src/landscape-art.js
  var colors = {
    // Valley floor, lower slopes, uplands, woodland, cultivated greens, canopy ink.
    rainforest: ["9cb89a", "7d9b73", "818968", "3d765b", "769f70", "365f49"],
    monsoon: ["bac999", "95ac76", "a0906b", "577f55", "91b376", "466c48"],
    savanna: ["cbb77f", "b49b65", "a18e69", "797e4b", "a3a363", "636f40"],
    desert: ["e3c997", "d7af80", "b29980", "799361", "91ae71", "556f48"],
    steppe: ["c5bf86", "b8a877", "a49a7e", "87935d", "a6ad75", "68794e"],
    mediterranean: ["cec08b", "baa878", "aa967a", "8a9b66", "a5b176", "65794f"],
    temperateRainforest: ["9bad89", "819773", "8d8b69", "547c62", "91ad77", "47674e"],
    grassland: ["c9c28a", "b9ad79", "a09579", "859365", "a5b277", "687c51"],
    alpine: ["b0b68b", "a9a68a", "aaa29a", "6f8b70", "9ba77e", "58745e"],
    ice: ["e5e9e8", "d0d8d8", "b1bcbd", "a6b1a6", "b2bba9", "858f83"],
    temperate: ["aaba70", "96a462", "968c70", "688048", "a9b76a", "58733a"],
    boreal: ["a8b5a1", "91a597", "8a9184", "5f8078", "96ab89", "45665d"],
    tundra: ["bcbbaa", "aca995", "999991", "97a38a", "a7ad94", "788475"]
  };
  var rgb = (hex: string): number[] => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  var palettes = Object.fromEntries(Object.entries(colors).map(([zone, swatches]) => {
    const [low, mid, high, forest, garden4, canopy] = swatches;
    return [zone, {
      low: rgb(low),
      mid: rgb(mid),
      high: rgb(high),
      forest: rgb(forest),
      garden: rgb(garden4),
      dry: rgb("c5a77b"),
      wood: "#" + canopy,
      leaf: "#" + garden4,
      park: "#" + garden4
    }];
  }));
  // 院落裸地、树冠和幸存耕地沿用同一地方材料，保持与城外地表的过渡。
  const realmPaint: Record<string, string[]> = {
    "永燃火原": ["946844", "a59058", "69523b", "b78c6e"],
    "霜魂冰原": ["618582", "b4c7b5", "819d96", "d0dce0"],
    "结晶荒原": ["676375", "aaa78e", "90839c", "b6adbc"],
    "古灵森林": ["255847", "8eb481", "609060", "b0b395"],
    "虚空裂隙": ["51435b", "aaa18e", "88728c", "b6a7ad"],
    "魔瘴沼泽": ["4d5c44", "97a778", "747e60", "aaa389"],
    "禁魔区": ["676956", "b9b08e", "94937c", "c2baa8"],
    "雾海山脉": ["376654", "8cb18c", "719776", "a4b1a1"],
    "吞雨沙海": ["83643b", "b7a463", "a0955d", "cfab7a"],
    "长春谷地": ["3c723f", "9cc469", "79a55b", "b9b28a"],
    "雷鸣高原": ["475f50", "97aa71", "7b8b5f", "a9a38f"]
  };
  function landscapeArt({ zone, cover, realm, realmShare }: TownLandscape) {
    const art = palettes[cover] || palettes[zone], ink = realm && realmPaint[realm];
    if (!ink || realmShare === undefined || realmShare < 0.2) return art;
    const [wood, leaf, park, bare] = ink;
    return { ...art, wood: "#" + wood, leaf: "#" + leaf, park: "#" + park, bare: "#" + bare, garden: rgb(leaf) };
  }
  function irrigationReach(site: any, x: number, y: number, slope: number, variation: number) {
    return (1 - site.freshWaterDistance(x, y) / (320 + 95 * variation)) * (1 - Math.min(1, slope / 0.22));
  }
  // 小河与水濠的水面上不长树：树冠离开画出来的水面和岸线
  function channelClearance(creeks: any[], moats: any[]) {
    const segs: number[][] = [], C = 48, grid = /* @__PURE__ */ new Map<string, number[]>();
    const add = (ax: number, ay: number, bx: number, by: number, r: number) => {
      const id = segs.length;
      segs.push([ax, ay, bx, by, r]);
      const e = r + 7, i0 = Math.floor((Math.min(ax, bx) - e) / C), i1 = Math.floor((Math.max(ax, bx) + e) / C), j0 = Math.floor((Math.min(ay, by) - e) / C), j1 = Math.floor((Math.max(ay, by) + e) / C);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = i + "," + j;
        let a = grid.get(k);
        if (!a) grid.set(k, a = []);
        a.push(id);
      }
    };
    for (const cr of creeks) for (let i = 3; i < cr.length; i += 3) {
      const w = cr[i + 2] < 2.4 ? 1.6 : cr[i + 2] < 4.6 ? 3.2 : 6;
      add(cr[i - 3], cr[i - 2], cr[i], cr[i + 1], w / 2 + 1.2);
    }
    for (const m of moats) {
      if (!m.water) continue;
      const q = m.pts, n = q.length, closed = m.closed !== false;
      for (let i = 2; i < n + (closed ? 2 : 0); i += 2) add(q[(i - 2) % n], q[(i - 1) % n], q[i % n], q[(i + 1) % n], m.w / 2 + 2);
    }
    if (!segs.length) return () => true;
    return (x: number, y: number, r: number) => {
      const ids = grid.get(Math.floor(x / C) + "," + Math.floor(y / C));
      if (!ids) return true;
      for (const id of ids) {
        const [ax, ay, bx, by, hw] = segs[id], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
        if (Math.hypot(x - ax - t * dx, y - ay - t * dy) < hw + r * 0.8) return false;
      }
      return true;
    };
  }
  function supportsTrees(site: any, x: number, y: number) {
    const { zone, cover } = site.landscape;
    if(site.fine?.deep) return false;
    if (site.fine?.realm) {
      const soil = magicCover(site,x,y);
      if (soil === COVER['rock'] || soil === COVER['barren'] || soil === COVER['marsh']) return false;
      if (soil === COVER['forest']) return !site.snowAt(x,y);
    }
    if (cover === "ice" || cover === "tundra") return false;
    if (site.fine?.ancient) {
      const a=site.fine.ancient;
      if(site.fbil(a.ridge,x,y)>83) return false;
      if(a.forest && site.fbil(a.forest,x,y)>150) return !site.snowAt(x,y);
    }
    if (site.groundAt(x, y) >= site.input.climate.snowLineM - 700) return false;
    return zone !== "desert" || site.freshWaterDistance(x, y) < 385;
  }
  function canopyForm({ zone, cover }: { zone?: string; cover?: string }, tempC: number) {
    if (cover === "alpine") return "needle";
    if (cover === "temperateRainforest") return tempC < 14 ? "needle" : "broad";
    if (cover === "scrub" || zone === "mediterranean") return "scrub";
    if (cover === "savanna" || zone === "savanna") return "umbrella";
    if (zone === "rainforest" || zone === "monsoon" || cover === "rainforest" || cover === "monsoon") return "broad";
    if (zone === "boreal" || cover === "taiga") return "needle";
    if (zone === "desert" && tempC >= 16) return "palm";
    return "round";
  }

