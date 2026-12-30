  // 星球推演 · 城市生成器源码/src/styles.js
  var labelsOf = (reg: Record<string, {label: string}>) => Object.fromEntries(Object.entries(reg).map(([k, v]) => [k, v.label]));
  var AXIS_LABEL = {
    culture: labelsOf(TRADITIONS),
    material: labelsOf(MATERIALS),
    terrain: { plain: "\u5E73\u539F", river: "\u6CB3\u5CB8", hill: "\u4E18\u9675", valley: "\u6CB3\u8C37", mountain: "\u5C71\u5730", pass: "\u5C71\u53E3", estuary: "\u6D77\u5CB8\u6CB3\u53E3" },
    kind: { town: "\u5E02\u9547", seat: "\u6CBB\u6240", capital: "\u90FD\u57CE", port: "\u6E2F\u57CE", fort: "\u5821\u5792", pass: "\u5173\u9698" },
    plan: { axial: "\u4E2D\u8F74\u65B9\u57CE", grid: "\u65B9\u683C", organic: "\u4F9D\u5730\u5F62", radial: "\u73AF\u5F62\u653E\u5C04", maze: "\u9662\u843D\u5DF7\u57CE" }
  };
  var CULTURE2: Record<string, any> = {
    east: {
      gridWeight: 1.05,
      radialWeight: 0.1,
      cardinal: 0.85,
      jitter: 0.22,
      blockLen: 118,
      blockDepth: 92,
      branchProb: 0.95,
      continueProb: 0.95,
      deadEndLanes: 0.15,
      lotFront: 17,
      lotDepth: 30,
      coverage: 0.5,
      plans: { row: 0.32, L: 0.08, court: 0.5, detached: 0.1 },
      roof: "hip",
      ridgeAcross: 0.08,
      fieldKind: "paddy",
      wStreet: 7,
      wLane: 3.6
    },
    west: {
      gridWeight: 0.35,
      radialWeight: 1,
      cardinal: 0,
      jitter: 0.32,
      blockLen: 92,
      blockDepth: 72,
      branchProb: 0.75,
      continueProb: 0.8,
      deadEndLanes: 0.05,
      lotFront: 8.5,
      lotDepth: 30,
      coverage: 0.55,
      plans: { row: 0.5, L: 0.3, court: 0.04, detached: 0.16 },
      roof: "gable",
      ridgeAcross: 0.45,
      fieldKind: "strip",
      wStreet: 6,
      wLane: 3.2
    },
    mideast: {
      gridWeight: 0.2,
      radialWeight: 0.45,
      cardinal: 0.1,
      jitter: 0.55,
      blockLen: 84,
      blockDepth: 76,
      branchProb: 0.6,
      continueProb: 0.7,
      deadEndLanes: 0.85,
      lotFront: 13,
      lotDepth: 15,
      coverage: 0.72,
      plans: { row: 0.14, L: 0.08, court: 0.73, detached: 0.05 },
      roof: "flat",
      ridgeAcross: 0,
      fieldKind: "orchard",
      wStreet: 4.8,
      wLane: 2.6
    }
  };
  var TERRAIN: Record<string, any> = {
    plain: { contourWeight: 0.1, shoreWeight: 0.1, arterialWeight: 0.6, maxSlope: 0.2, slopeCost: 1, waterAttract: 0, floodBand: 18, shoreBuffer: 10, densityFalloff: 1, terraces: false },
    valley: { contourWeight: 1.7, shoreWeight: 0.2, arterialWeight: 0.9, maxSlope: 0.17, slopeCost: 7, waterAttract: 0.1, floodBand: 14, shoreBuffer: 8, densityFalloff: 1.4, terraces: true },
    river: { contourWeight: 0.3, shoreWeight: 1.5, arterialWeight: 0.7, maxSlope: 0.2, slopeCost: 2, waterAttract: 0.55, floodBand: 26, shoreBuffer: 10, densityFalloff: 1.15, terraces: false },
    hill: { contourWeight: 1.1, shoreWeight: 0.6, arterialWeight: 0.8, maxSlope: 0.19, slopeCost: 4, waterAttract: 0.25, floodBand: 18, shoreBuffer: 9, densityFalloff: 1.2, terraces: true },
    mountain: { contourWeight: 1.9, shoreWeight: 0.2, arterialWeight: 0.9, maxSlope: 0.2, slopeCost: 8, waterAttract: 0.1, floodBand: 14, shoreBuffer: 8, densityFalloff: 1.4, terraces: true },
    pass: { contourWeight: 1.6, shoreWeight: 0.2, arterialWeight: 1.2, maxSlope: 0.2, slopeCost: 7, waterAttract: 0.05, floodBand: 14, shoreBuffer: 8, densityFalloff: 1.3, terraces: true },
    estuary: { contourWeight: 0.3, shoreWeight: 1.8, arterialWeight: 0.6, maxSlope: 0.2, slopeCost: 2, waterAttract: 0.7, floodBand: 22, shoreBuffer: 9, densityFalloff: 1.1, terraces: false }
  };
  function autoAxes(input: any, site: any, want: any = {}) {
    const manual = (k: any) => k && k !== "auto";
    const lib = input.city.lib;
    const worldCulture = chooseTradition(lib);
    if(input.city.deep)return {axes:{culture:worldCulture,material:"stone",terrain:input.city.deep.kind==="cave"?"valley":"plain"},
      why:{culture:lib.label,material:"就地采石并按岩层走向修筑台基",terrain:input.city.deep.terrain}};
    const W2 = TRADITIONS[worldCulture];
    const actualCulture = manual(want.culture) ? want.culture : worldCulture;
    const T = TRADITIONS[actualCulture];
    const material = chooseMaterial(input, T);
    const M = MATERIALS[material];
    const cultureWhy = manual(want.culture) ? `\u624B\u9009 ${T.label}\uFF08\u4E16\u754C\u5019\u9009\uFF1A\u6587\u5316\u5E93\u300C${lib.label || lib.id}\u300D(style ${lib.style}) \u2192 ${W2.label}\uFF09` : `\u6587\u5316\u5E93\u300C${lib.label || lib.id}\u300D(style ${lib.style}) \u2192 ${W2.label}`;
    const materialWhy = manual(want.material) ? `\u624B\u9009 ${MATERIALS[want.material]?.label || want.material}\uFF08\u81EA\u52A8\u5019\u9009 ${M.label}\uFF1A\u6309${T.label}\u7684\u53D6\u6750\u4E60\u60EF\u3001\u5F53\u5730\u6C14\u5019\u3001\u6D77\u62D4\u548C\u57CE\u5E02\u7B49\u7EA7\u63A8\u65AD\uFF09` : `${M.label}\uFF1A\u6309${T.label}\u7684\u53D6\u6750\u4E60\u60EF\u3001\u5F53\u5730\u6C14\u5019\u3001\u6D77\u62D4\u548C\u57CE\u5E02\u7B49\u7EA7\u63A8\u65AD`;
    let terrain: string, tw: string;
    if (site.waterNear < site.builtR + 500) {
      terrain = "estuary";
      tw = `\u6D77\u6E56\u5CB8\u8DDD\u57CE\u5FC3 ${Math.round(site.waterNear)} m`;
    } else if (site.riverNear < site.builtR + 350 && !(site.riverW < 20 && (site.slopeMean > 0.055 || site.relief > 70))) {
      terrain = "river";
      tw = `\u6CB3\u9053\u8DDD\u57CE\u5FC3 ${Math.round(site.riverNear)} m\uFF0C\u5BBD\u7EA6 ${Math.round(site.riverW)} m`;
    } else if (site.slopeMean > 0.055 || site.relief > 70) {
      terrain = "valley";
      tw = `\u5EFA\u6210\u533A\u5761\u5EA6\u5747\u503C ${(site.slopeMean * 100).toFixed(1)}%\uFF0C\u8D77\u4F0F ${Math.round(site.relief)} m`;
    } else {
      terrain = "plain";
      tw = `\u5761\u5EA6\u5747\u503C ${(site.slopeMean * 100).toFixed(1)}%\uFF0C\u65E0\u8FD1\u6C34`;
    }
    return { axes: { culture: worldCulture, material, terrain }, why: { culture: cultureWhy, material: materialWhy, terrain: tw } };
  }
  function resolveAxes(want: any, auto: any, input: any) {
    const manual = (k: any) => k && k !== "auto";
    const culture = manual(want.culture) ? want.culture : auto.culture;
    const material = manual(want.material) ? want.material : culture === auto.culture || !input ? auto.material : chooseMaterial(input, TRADITIONS[culture]);
    const terrain = manual(want.terrain) ? want.terrain : auto.terrain;
    return { culture, material, terrain };
  }
  var BASE: any = {
    axes: null,
    seed: 0,
    builtArea: 1e6,
    density: 11e3,
    wArterial: 10,
    wStreet: 6,
    wLane: 3.2,
    blockLen: 95,
    blockDepth: 75,
    jitter: 0.3,
    gridWeight: 0.5,
    radialWeight: 0.5,
    contourWeight: 0.2,
    shoreWeight: 0.2,
    arterialWeight: 0.6,
    cardinal: 0,
    branchProb: 0.8,
    continueProb: 0.8,
    deadEndLanes: 0.1,
    maxSlope: 0.2,
    slopeCost: 1,
    waterAttract: 0,
    floodBand: 18,
    shoreBuffer: 10,
    densityFalloff: 1,
    lotFront: 10,
    lotDepth: 28,
    coverage: 0.55,
    sideGap: 1,
    partyWall: false,
    span: 8,
    eave: 0.5,
    wall: 0.4,
    storeys: [1, 2],
    plans: { row: 0.4, L: 0.2, court: 0.2, detached: 0.2 },
    roof: "gable",
    ridgeAcross: 0.3,
    yardWall: "fence",
    bridgeKind: "wood",
    maxBridgeSpan: 70,
    quayKind: "pier",
    fieldKind: "strip",
    terraces: false
  };
  // 近一代留下的旧宅比几十年前的旧宅保存得多。只保留既有住房，不回填人口。
  function housingStock(city: { population: number; housingHistory?: { prior: number; recent: number } }): number {
    const { population, housingHistory: history } = city;
    if (!population || !history) return population;
    const prior = Math.max(population, history.prior);
    return population + .65 * (prior - population) + .3 * Math.max(0, history.recent - prior);
  }
  // 永久城镇门槛为 500 人。由小户独院逐渐过渡到一块宅地容纳多户的街坊。
  function cottageShare(residents: number): number {
    return clamp((500 - residents) / 340, 0, 1);
  }
  function resolveParams(axes: any, input: any, variant: number) {
    const T = TRADITIONS[axes.culture], M = MATERIALS[axes.material];
    const p = { ...BASE, ...CULTURE2[T.family], ...T.params, ...M.params, ...TERRAIN[axes.terrain] };
    p.plans = { ...p.plans };
    p.storeys = [...p.storeys];
    p.axes = { culture: T.family, material: M.family, terrain: axes.terrain };
    p.preferredPlan = CULTURE2[axes.culture] ? null : T.preferredPlan || null;
    p.newTradition = !CULTURE2[axes.culture];
    p.palette = T.palette ? T.palette.slice(0, 6) : M.palette ? M.palette.slice(0, 6) : null;
    p.fantasy = T.fantasy || null;
    p.tradition = axes.culture;
    [p.civicCulture, p.civicMaterial] = (self as any).TownCivicPrefabs.traditions[axes.culture];
    p.materialKey = axes.material;
    axes = p.axes;
    const k = input.key;
    // 各历史年份沿用同一现世城址的街网和城防选型。人口、辖区与技术变化仍参与形制计算。
    p.seed = hash32(TOWN_SEED_TAG, k.worldSeed, k.gridW, k.cityIndex, "present", variant);
    // 建筑轮廓不因切换历史年份、镜头或缓存键而重新抽签。
    p.architectureSeed = hash32(k.worldSeed, k.cityIndex, input.city.lib.id, variant);
    if (axes.material === "wood") {
      p.plans.detached += 0.1;
      p.plans.row *= 0.85;
      p.coverage *= 0.86;
      p.lotFront *= 1.08;
      if (axes.culture === "west") p.ridgeAcross = Math.min(0.85, p.ridgeAcross + 0.3);
    } else {
      p.plans.detached *= 0.5;
      p.plans.row *= 1.15;
      p.coverage = Math.min(0.85, p.coverage * 1.14);
      p.lotFront *= 0.94;
      p.maxSlope += 0.03;
      if (axes.culture === "west") p.ridgeAcross *= 0.5;
    }
    if (axes.terrain === "valley") {
      p.blockDepth *= 0.8;
      p.lotDepth *= 0.85;
      p.gridWeight *= 0.4;
      p.radialWeight *= 0.3;
    }
    if (axes.terrain === "river" || axes.terrain === "estuary") {
      p.radialWeight *= 0.6;
    }
    {
      const hc = hash32(p.seed, "character"), f = (k2: number) => (hc >>> k2 * 5 & 31) / 31;
      p.blockLen *= 0.8 + 0.45 * f(0);
      p.blockDepth *= 0.8 + 0.45 * f(1);
      p.jitter += 0.14 * f(2);
      p.lotFront *= 0.85 + 0.32 * f(3);
      p.coverage = Math.min(0.85, p.coverage * (0.88 + 0.24 * f(4)));
      p.branchProb *= 0.88 + 0.12 * f(5);
    }
    const ind = input.city.era === "industrial";
    p.density = ind ? 15e3 : 11e3;
    if (axes.culture === "mideast") p.density *= 1.25;
    if (axes.material === "stone") p.density *= 1.1;
    // 岩洞和穹室内住房集中，按人口调节小城公共用地所占的比例。
    if(input.city.deep) p.density=deepDensity(input.city);
    // 大城的街坊更紧凑。以人口等级连续过渡，避免城墙围住大面积没有住户的空宅地。
    else if (!input.city.fort && !input.city.treeCity && !input.city.wonderCity && !input.city.magicCity)
      p.density *= 1 + .38 * clamp((input.city.population - 10000) / 40000, 0, 1);
    const pop = input.city.population;
    const stock = housingStock(input.city);
    p.builtArea = Math.min(Math.PI * 2800 * 2800, stock / p.density * 1e6);
    // 取景范围保留过境道路与河岸，居住街坊只按本镇人口生长。
    // 与逐户安排住宅的小聚落采用同一人口界线。保留治所身份，按实际人口分配街坊。
    const c = input.city;
    p.smallSeat = !!c.seat && pop > 0 && pop < 500 && !c.capital && !c.heritage && !c.formerCapital &&
      !c.wonderCity && !c.magicCity && !c.fort && !c.deep && !c.ancientPort && !c.lib.plan?.custom;
    const reserve = c.wonderCity || c.formerCapital ? 12e4 :
      (c.seat && !p.smallSeat) || c.capital || c.magicCity ? 2e4 : 5200;
    p.builtArea = Math.max(p.builtArea, reserve);
    p.settlementScale = clamp(pop / 1400, 0, 1);
    // 宅地达到取景可承载的上限后，增加住宅楼层，仍保留原来的商铺与仓储层。
    p.extraStoreys = Math.min(8, Math.max(0, Math.round(pop * 1e6 / (p.density * p.builtArea) - 1)));
    const tierW = ({ site: 0.75, town: 0.9, city: 1, metropolis: 1.15 } as Record<string, number>)[input.city.tier] || 1;
    p.wArterial = (axes.culture === "east" ? 12 : axes.culture === "mideast" ? 8 : 10) * tierW * (ind ? 1.4 : 1);
    p.wStreet *= ind ? 1.3 : 1;
    p.wLane *= ind ? 1.2 : 1;
    if (ind) {
      p.storeys = [p.storeys[0] + 1, p.storeys[1] + 1];
    }
    // 1.6.6 奇观城原生材质、屋顶色板、楼层高度与城墙墨色深度嵌入
    const wc = input.city && input.city.wonderCity;
    if (wc) {
      if (wc.kind === "gleam") {
        const isGold = /金/.test(wc.name || "") || /金/.test(wc.nick || "");
        if (isGold) {
          p.palette = ["#dfb44c", "#cfa036", "#ebd07a", "#c29228", "#e4c264", "#b88720"];
          p.wonderWallInk = { base: "#d6ab48", edge: "#725216", crown: "#f2d478", rhythm: "ashlar", dash: [0.18, 0.18], wall: { stone: "#d2a642", dark: "#6b4b14", top: "#f0d072" } };
        } else {
          p.palette = ["#f4f1e8", "#ebe6da", "#fbf9f3", "#e2dcd0", "#f0ece1", "#ded7c8"];
          p.wonderWallInk = { base: "#f2eee3", edge: "#989080", crown: "#fbf9f3", rhythm: "ashlar", dash: [0.18, 0.18], wall: { stone: "#ede8dc", dark: "#7a7366", top: "#faf8f2" } };
        }
      } else if (wc.kind === "mudtower") {
        p.palette = ["#c99d6f", "#bc8d5e", "#d4ab7d", "#ad7e50", "#c29566", "#b58557"];
        p.storeys = [4, 7];
        p.coverage = Math.min(0.88, p.coverage * 1.18);
        p.wonderWallInk = { base: "#c49664", edge: "#6b4a26", crown: "#dec094", rhythm: "course", dash: [0.18, 0.18], wall: { stone: "#bf9160", dark: "#634422", top: "#dac096" } };
      } else if (wc.kind === "cliff") {
        p.terraces = true;
        p.maxSlope = Math.max(p.maxSlope, 0.50);
        p.slopeCost = Math.min(p.slopeCost, 2.4);
      }
    }
    return p;
  }
  var TOWN_SEED_TAG = "town-seed-v1";

