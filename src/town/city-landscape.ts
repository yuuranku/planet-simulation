  // 星球推演 · 城市生成器源码/src/city-landscape.js
  var covers = ["ice", "tundra", "taiga", "grassland", "deciduous", "temperateRainforest", "scrub", "desert", "desert", "savanna", "monsoon", "rainforest", "alpine"];
  var zoneForCover: Record<string, string> = { ice: "tundra", tundra: "tundra", alpine: "tundra", taiga: "boreal", grassland: "steppe", deciduous: "temperate", temperateRainforest: "temperate", scrub: "mediterranean", desert: "desert", savanna: "savanna", monsoon: "monsoon", rainforest: "rainforest" };
  function climateZone(climate: any) {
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
  function cityLandscape(site: any) {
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
    const profile: any = { zone, cover, archipelago, oasis, wetland: valid > 0 && wetLand / valid >= 0.24 };
    if (site.fine?.realm) {
      profile.realm = magicGroundNames[site.fine.realm.dominant];
      profile.realmShare = site.fine.realm.share;
    }
    if(input.city.deep) profile.deep=input.city.deep.terrain;
    if(site.fine?.ancient) profile.ancient=site.input.city.treeCity ? "母树中的城镇" : site.fine.ancient.forest ? "世界树根带" : "环海岩台";
    return profile;
  }
  function nearFreshGround(site: any) {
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
  function channelAreaFactor(climate: any) {
    const zone = climateZone(climate);
    if (zone === "rainforest" || climate.biome === 5) return 0.68;
    if (zone === "monsoon") return 0.82;
    if (zone === "desert") return 1.85;
    if (zone === "steppe" || zone === "savanna") return 1.25;
    if (zone === "mediterranean") return 1.12;
    return 1;
  }

