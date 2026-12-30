  // 星球推演 · 城市生成器源码/src/city-landscape.js
  var covers = ["ice", "tundra", "taiga", "grassland", "deciduous", "temperateRainforest", "scrub", "desert", "desert", "savanna", "monsoon", "rainforest", "alpine"];
  var zoneForCover: Record<string, string> = { ice: "tundra", tundra: "tundra", alpine: "tundra", taiga: "boreal", grassland: "steppe", deciduous: "temperate", temperateRainforest: "temperate", scrub: "mediterranean", desert: "desert", savanna: "savanna", monsoon: "monsoon", rainforest: "rainforest" };
  interface TownClimate { koppen?: string; biome: number }
  interface TownLandscape {
    zone: string; cover: string; archipelago: boolean; oasis: boolean; wetland: boolean;
    realm?: string; realmShare?: number; ancient?: string; deep?: string; geo?: TownGeography;
  }
  function climateZone(climate: TownClimate): string {
    const k = climate.koppen;
    if (!k) return zoneForCover[covers[climate.biome]] || "temperate";
    if (k === "Af") return "rainforest";
    if (k === "Am") return "monsoon";
    if (k === "Aw") return "savanna";
    if (k.startsWith("BW")) return "desert";
    if (k.startsWith("BS")) return "steppe";
    if (k.startsWith("Cs")) return "mediterranean";
    if (k.startsWith("E")) return "tundra";
    if (k === "Dfc" || k === "Dfd" || k === "Cfc") return "boreal";
    return "temperate";
  }
  function cityLandscape(site: InstanceType<typeof Site>): TownLandscape {
    const { input } = site, climate = input.climate;
    const zone = climateZone(climate), cover = covers[climate.biome] || "deciduous";
    const archipelago = input.region?.archipelago === true;
    const oasis = !!input.spring || zone === "desert" && cover === "desert" && nearFreshGround(site);
    const wet = input.wetland;
    let wetLand = 0, valid = 0;
    if (wet?.length && wet.some((v: number) => v > 0.25)) {
      const reach = Math.min(site.half * 0.55, Math.max(400, Math.sqrt(input.city.population / 0.011 / Math.PI)));
      for (let k = 0; k < wet.length; k++) {
        if (site.land[k] <= 0 || Math.hypot(site.X(k % site.n), site.Y(Math.floor(k / site.n))) > reach) continue;
        valid++;
        if (wet[k] >= 0.25 && site.slope[k] < 0.1) wetLand++;
      }
    }
    if (input.city.refuge) return {zone:"tundra",cover:"ice",archipelago,oasis:false,wetland:false,realm:"霜魂冰原",realmShare:1};
    const profile: TownLandscape = { zone, cover, archipelago, oasis, wetland: valid > 0 && wetLand / valid >= 0.24 };
    if (input.geo) profile.geo = input.geo;
    if (site.fine?.realm) {
      profile.realm = magicGroundNames[site.fine.realm.dominant];
      profile.realmShare = site.fine.realm.share;
    }
    if(input.city.deep) profile.deep=input.city.deep.terrain;
    if(site.fine?.ancient) profile.ancient=site.input.city.treeCity ? "母树中的城镇" : site.fine.ancient.forest ? "世界树根带" : "环海岩台";
    return profile;
  }
  function nearFreshGround(site: InstanceType<typeof Site>): boolean {
    const radius = Math.min(site.half * 0.55, Math.max(300, Math.sqrt(site.input.city.population / 0.011 / Math.PI)));
    const center = site.idx(0, 0);
    if (site.land[center] > 0) return site.freshWaterDistance(0, 0) <= radius + 180;
    let nearest = -1, best = Infinity;
    for (let k = 0; k < site.land.length; k++) {
      if (site.land[k] <= 0 || site.kind[k] !== 0 || site.riverD[k] < 0) continue;
      const x = site.X(k % site.n), y = site.Y(Math.floor(k / site.n)), d = Math.hypot(x, y);
      if (d < best) {
        best = d;
        nearest = k;
      }
    }
    return nearest >= 0 && best <= radius && site.freshWaterDistance(site.X(nearest % site.n), site.Y(Math.floor(nearest / site.n))) <= radius + 180 - best;
  }
  function channelAreaFactor(climate: TownClimate): number {
    const zone = climateZone(climate);
    if (zone === "rainforest" || climate.biome === 5) return 0.68;
    if (zone === "monsoon") return 0.82;
    if (zone === "desert") return 1.85;
    if (zone === "steppe" || zone === "savanna") return 1.25;
    if (zone === "mediterranean") return 1.12;
    return 1;
  }
  // 此时街区、道路、河床和城墙均已定型。只给主页面传最终落位坐标。
  interface TownGeoPlot {
    kind: "salt" | "mana" | "spring";
    x: number;
    y: number;
    r: number;
    angle: number;
  }
  interface TownGeoGrounds {
    plots: TownGeoPlot[];
    levees: number[][];
    shafts: number[];
    orchard: number[];
  }
  function planGeoGrounds(site: InstanceType<typeof Site>, geo: TownGeography, center: number[], builtR: number,
    blocks: readonly { bbox: ArrayLike<number> }[], nearRoad: (poly: number[], pad: number) => boolean,
    waterClear: (x: number, y: number, r: number) => boolean): TownGeoGrounds {
    const plots: TownGeoPlot[] = [], levees: number[][] = [], shafts: number[] = [], orchard: number[] = [];
    const { half, input } = site;
    const spring: {x: number; y: number; r: number; heading: number} | undefined = input.spring;
    const free = (x: number, y: number, r: number) => {
      if (Math.max(Math.abs(x), Math.abs(y)) + r >= half || site.wet(x, y, r + 2) || !waterClear(x, y, r)) return false;
      if (site.fine?.cd && site.fbil(site.fine.cd, x, y) < r + 3) return false;
      if (plots.some(p => Math.hypot(p.x - x, p.y - y) < r + p.r + 10)) return false;
      if (nearRoad([x-r,y-r,x+r,y-r,x+r,y+r,x-r,y+r], 3)) return false;
      return !blocks.some(b => x+r >= b.bbox[0] && x-r <= b.bbox[2] && y+r >= b.bbox[1] && y-r <= b.bbox[3]);
    };
    const place = (kind: TownGeoPlot["kind"], radius: number, maxSlope: number) => {
      const start = Math.max(builtR + radius * 1.7, half * .31);
      for (let ring = 0; ring < 6; ring++) {
        const d = start + ring * half * .095;
        for (let j = 0; j < 36; j++) {
          const theta = j * 2.4 + ring * .37, x = center[0] + d * Math.cos(theta), y = center[1] + d * Math.sin(theta);
          const r = ring < 3 ? radius : radius * .72;
          if (site.slopeAt(x,y) > maxSlope || !free(x,y,r)) continue;
          const overlaps = (points: number[]) => {
            for (let i = 0; i < points.length; i += 2) {
              if (Math.hypot(points[i] - x, points[i + 1] - y) < r + 10) return true;
            }
            return false;
          };
          if (overlaps(shafts) || overlaps(orchard)) continue;
          const angle = Math.atan2(site.groundAt(x, y+30)-site.groundAt(x,y-30), site.groundAt(x+30,y)-site.groundAt(x-30,y));
          const plot = {kind,x,y,r,angle};
          plots.push(plot);
          return plot;
        }
      }
      return undefined;
    };
    if (geo.supply) {
      const pool = spring || place("spring", 63, .21);
      if (pool && geo.supply === "qanat") {
        // 沿上坡方向整串放样。井链在道路或河面前停止，不能越过山脊倒灌。
        let best = -Infinity;
        for (let j = 0; j < 32; j++) {
          const a = j * Math.PI / 16, chain: number[] = [];
          let last = -Infinity;
          for (let k = 0; k < 11; k++) {
            const d = pool.r + 22 + k * 28, x = pool.x + d * Math.cos(a), y = pool.y + d * Math.sin(a);
            const z = site.groundAt(x,y);
            if (!free(x,y,8) || z < last - 3) break;
            chain.push(x,y);
            last = z;
          }
          const score = chain.length + Math.min(8,(last - site.groundAt(pool.x,pool.y)) / 5);
          if (chain.length >= 8 && score > best) {
            best = score;
            shafts.splice(0,shafts.length,...chain);
          }
        }
      }
      if (spring) {
        for (let i=0;i<32;i++) for (const ring of [1,1.16]) {
          const a = i * Math.PI / 16;
          const u = ring * spring.r * Math.cos(a), v = ring * spring.r * 1.85 * Math.sin(a);
          const x = spring.x + u*Math.cos(spring.heading)-v*Math.sin(spring.heading);
          const y = spring.y + v*Math.cos(spring.heading)+u*Math.sin(spring.heading);
          if (free(x,y,6)) orchard.push(x,y);
        }
      }
    }
    if (input.city.population >= 500 && input.city.tier !== "site") {
      if (geo.minerals.includes("salt")) place("salt", 87, .105);
      if (geo.minerals.includes("mana")) place("mana", 54, .58);
    }
    if (geo.levee && site.fine) {
      // 取真实细河岸向陆侧退 10 米的等距线，切掉入海、入湖和离城过远的部分。
      const { rd, nf, cf } = site.fine;
      for (const line of marching(rd, nf, Math.max(10, cf * 1.4))) {
        let part: number[] = [];
        const flush = () => {
          if (part.length >= 8 && lfLength(part) > 64) levees.push(douglas(part, Math.min(2,cf*.45)));
          part = [];
        };
        for (let k=0;k<line.length;k+=2) {
          const x = line[k]*cf-half, y = line[k+1]*cf-half;
          if (site.wet(x,y,6) || Math.hypot(x-center[0],y-center[1]) > Math.max(560,builtR*1.8)) flush();
          else part.push(x,y);
        }
        flush();
      }
    }
    return { plots, levees, shafts, orchard };
  }

