  // 星球推演 · 城市生成器源码/src/climate-settlement.js
interface ClimateSettlementSite {
    landscape: {
        zone: string;
        cover: string;
        oasis: boolean;
        archipelago: boolean;
        [key: string]: any;
    };
    n: number;
    cell: number;
    elev: ArrayLike<number>;
    land: ArrayLike<number>;
    shoreD: ArrayLike<number>;
    riverD: ArrayLike<number>;
    slope: ArrayLike<number>;
    kind: ArrayLike<number>;
    X(i: number): number;
    Y(j: number): number;
    freshWaterDistance(x: number, y: number): number;
    snowAt(x: number, y: number): boolean;
    wet(x: number, y: number, arg: number): boolean;
    waterKindAt(x: number, y: number): number;
    input: {
        wetland?: ArrayLike<number>;
        frame: { latitude?: number; [key: string]: any };
        climate: { snowLineM: number; [key: string]: any };
        [key: string]: any;
    };
}
  var unit2 = (value: number): number => Math.max(0, Math.min(1, value));
  function settlementCosts(site: ClimateSettlementSite, builtRadius: number): Float32Array | null {
    const { zone, cover, oasis } = site.landscape;
    const humid = zone === "rainforest" || zone === "monsoon";
    const seasonal = zone === "steppe" || zone === "savanna" || zone === "mediterranean";
    const cold = zone === "tundra" || zone === "boreal" || cover === "alpine" || cover === "ice";
    if (!oasis && !humid && !seasonal && !cold) return null;
    const { n, cell, elev } = site;
    const cost = new Float32Array(n * n);
    const radius = Math.max(1, Math.round(140 / cell));
    const waterReach = Math.max(310, Math.min(720, builtRadius * 0.5));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (site.land[k] <= 0) continue;
      if (oasis) {
        const fresh = site.freshWaterDistance(site.X(i), site.Y(j));
        cost[k] = -0.34 + 1.4 * unit2((fresh - 85) / waterReach) + 0.18 * unit2((65 - fresh) / 65);
        continue;
      }
      const west = elev[j * n + Math.max(0, i - radius)], east = elev[j * n + Math.min(n - 1, i + radius)];
      const north = elev[Math.max(0, j - radius) * n + i], south = elev[Math.min(n - 1, j + radius) * n + i];
      const relief = elev[k] - Math.min(north, south, west, east);
      const bowl = unit2(((west + east + north + south) * 0.25 - elev[k]) / 3);
      const wetland = site.input.wetland?.[k] || 0;
      const shore = Math.min(site.shoreD[k], site.riverD[k]);
      const drainage = 1 - unit2(relief / 4);
      const flood = drainage * Math.max(wetland, unit2(1 - shore / 160));
      if (cold) {
        const latitude = site.input.frame.latitude || 0;
        const sunnySlope = (north - south) / (cell * radius * 2) * Math.sign(latitude);
        const winterSun = Math.max(-1, Math.min(1, sunnySlope / 0.15));
        const crest = unit2((elev[k] - (west + east + north + south) * 0.25 - 2) / 9);
        const snow = unit2(1 - (site.input.climate.snowLineM - elev[k]) / 180);
        cost[k] = 0.58 * flood + 0.32 * bowl + 0.45 * crest + 0.62 * snow - 0.2 * winterSun;
      } else if (seasonal) {
        const fresh = Math.max(0, site.freshWaterDistance(site.X(i), site.Y(j)));
        const access = unit2(1 - fresh / (waterReach * 1.8));
        const foothill = unit2((site.slope[k] - 0.07) / 0.12);
        const drySeason = zone === "steppe" ? 0.56 : zone === "savanna" ? 0.46 : 0.38;
        cost[k] = -drySeason * access + 0.42 * flood + 0.38 * bowl + 0.28 * foothill;
      } else {
        cost[k] = -0.1 + (zone === "rainforest" ? 1 : 0.85) * (0.86 * flood + 0.5 * bowl);
      }
    }
    return cost;
  }
  function settlementIsland(site: ClimateSettlementSite, maxSlope: number): { mask: Uint8Array; anchor: number } | null {
    if (!site.landscape.archipelago) return null;
    const { n } = site;
    let anchor = -1, nearest = Infinity;
    for (let k = 0; k < n * n; k++) {
      const x = site.X(k % n), y = site.Y(Math.floor(k / n)), distance4 = Math.hypot(x, y);
      if (distance4 >= nearest || site.land[k] <= 0 || site.slope[k] > maxSlope || site.snowAt(x, y) || site.wet(x, y, 8)) continue;
      nearest = distance4;
      anchor = k;
    }
    if (anchor < 0) return null;
    const mask = new Uint8Array(n * n), queue2 = [anchor];
    mask[anchor] = 1;
    for (let q = 0; q < queue2.length; q++) {
      const k = queue2[q], i = k % n, j = Math.floor(k / n);
      for (const next of [i > 0 ? k - 1 : -1, i + 1 < n ? k + 1 : -1, j > 0 ? k - n : -1, j + 1 < n ? k + n : -1]) {
        if (next < 0 || mask[next] || site.kind[next] === 1) continue;
        const mx = (site.X(i) + site.X(next % n)) * 0.5, my = (site.Y(j) + site.Y(Math.floor(next / n))) * 0.5;
        if (site.waterKindAt(mx, my) === 1) continue;
        mask[next] = 1;
        queue2.push(next);
      }
    }
    return { mask, anchor };
  }

