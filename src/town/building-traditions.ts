  // 星球推演 · 城市生成器源码/src/building-traditions.js
interface TraditionPlans {
    row: number;
    L: number;
    court: number;
    detached: number;
}
interface TraditionParams {
    gridWeight?: number;
    radialWeight?: number;
    cardinal?: number;
    jitter?: number;
    blockLen?: number;
    blockDepth?: number;
    branchProb?: number;
    continueProb?: number;
    deadEndLanes?: number;
    lotFront?: number;
    lotDepth?: number;
    coverage?: number;
    plans?: TraditionPlans;
    roof?: string;
    ridgeAcross?: number;
    fieldKind?: string;
    wStreet?: number;
    wLane?: number;
    storeys?: number[];
    terraces?: boolean;
}
interface BuildingTradition {
    label: string;
    family: string;
    preferredPlan: string;
    fantasy?: string;
    palette?: string[];
    params: TraditionParams;
}
interface TraditionLibrary {
    plan?: { tradition?: string } | null;
    id?: unknown;
    style?: unknown;
    cat?: unknown;
}

  var P = (row: number, L: number, court2: number, detached: number): TraditionPlans => ({ row, L, court: court2, detached });
  var TRADITIONS: Record<string, BuildingTradition> = {
    // —— 三个基础键：自身也对应真实世界库 ——
    east: {
      label: "\u534E\u5317\u5408\u9662\u574A\u5E02",
      family: "east",
      preferredPlan: "axial",
      params: {}
    },
    west: {
      label: "\u897F\u6B27\u65E5\u8033\u66FC\u8857\u9547",
      family: "west",
      preferredPlan: "radial",
      params: {}
    },
    mideast: {
      label: "\u963F\u62C9\u4F2F\u7EFF\u6D32\u8857\u5DF7",
      family: "mideast",
      preferredPlan: "maze",
      params: {}
    },
    // —— 东亚 ——
    jiangnan: {
      label: "\u6C5F\u5357\u6C34\u4E61\u8857\u6CB3",
      family: "east",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.55,
        radialWeight: 0.15,
        cardinal: 0.35,
        jitter: 0.34,
        blockLen: 132,
        blockDepth: 58,
        branchProb: 0.8,
        continueProb: 0.92,
        deadEndLanes: 0.3,
        lotFront: 9,
        lotDepth: 34,
        coverage: 0.62,
        plans: P(0.55, 0.12, 0.28, 0.05),
        roof: "gable",
        ridgeAcross: 0.7,
        fieldKind: "paddy",
        wStreet: 5,
        wLane: 2.6
      }
    },
    shancheng: {
      label: "\u897F\u5357\u5C71\u57CE\u68AF\u8857",
      family: "east",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.25,
        radialWeight: 0.2,
        cardinal: 0.15,
        jitter: 0.5,
        blockLen: 86,
        blockDepth: 54,
        branchProb: 0.7,
        continueProb: 0.75,
        deadEndLanes: 0.4,
        lotFront: 11,
        lotDepth: 18,
        coverage: 0.58,
        plans: P(0.3, 0.3, 0.25, 0.15),
        roof: "hip",
        ridgeAcross: 0.3,
        fieldKind: "paddy",
        wStreet: 4.6,
        wLane: 2.6
      }
    },
    japanese: {
      label: "\u65E5\u672C\u753A\u5C4B\u57CE\u4E0B\u753A",
      family: "east",
      preferredPlan: "grid",
      params: {
        gridWeight: 0.95,
        radialWeight: 0.05,
        cardinal: 0.55,
        jitter: 0.2,
        blockLen: 120,
        blockDepth: 60,
        branchProb: 0.85,
        continueProb: 0.88,
        deadEndLanes: 0.25,
        lotFront: 7,
        lotDepth: 28,
        coverage: 0.6,
        plans: P(0.62, 0.18, 0.05, 0.15),
        roof: "gable",
        ridgeAcross: 0.15,
        fieldKind: "paddy",
        wStreet: 5.5,
        wLane: 2.8
      }
    },
    korean: {
      label: "\u671D\u9C9C\u97E9\u5C4B\u6751\u843D",
      family: "east",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.3,
        radialWeight: 0.15,
        cardinal: 0.3,
        jitter: 0.42,
        blockLen: 98,
        blockDepth: 78,
        branchProb: 0.75,
        continueProb: 0.78,
        deadEndLanes: 0.35,
        lotFront: 18,
        lotDepth: 24,
        coverage: 0.42,
        plans: P(0.08, 0.45, 0.32, 0.15),
        roof: "hip",
        ridgeAcross: 0.1,
        fieldKind: "paddy",
        wStreet: 5,
        wLane: 3
      }
    },
    steppe: {
      label: "\u8349\u539F\u8425\u9547",
      family: "east",
      preferredPlan: "radial",
      params: {
        gridWeight: 0.3,
        radialWeight: 0.6,
        cardinal: 0.4,
        jitter: 0.45,
        blockLen: 140,
        blockDepth: 110,
        branchProb: 0.5,
        continueProb: 0.7,
        deadEndLanes: 0.1,
        lotFront: 22,
        lotDepth: 22,
        coverage: 0.22,
        plans: P(0.05, 0.05, 0.15, 0.75),
        roof: "hip",
        ridgeAcross: 0,
        fieldKind: "strip",
        wStreet: 9,
        wLane: 5
      }
    },
    // —— 欧洲 ——
    mediterranean: {
      label: "\u5730\u4E2D\u6D77\u7F57\u66FC\u57CE\u9547",
      family: "west",
      preferredPlan: "grid",
      params: {
        gridWeight: 0.8,
        radialWeight: 0.35,
        cardinal: 0.3,
        jitter: 0.3,
        blockLen: 78,
        blockDepth: 62,
        branchProb: 0.8,
        continueProb: 0.82,
        deadEndLanes: 0.2,
        lotFront: 10,
        lotDepth: 20,
        coverage: 0.7,
        plans: P(0.48, 0.12, 0.34, 0.06),
        roof: "hip",
        ridgeAcross: 0.5,
        fieldKind: "orchard",
        wStreet: 5,
        wLane: 2.8
      }
    },
    slavic: {
      label: "\u65AF\u62C9\u592B\u8857\u6751\u4E0E\u6728\u57CE",
      family: "west",
      preferredPlan: "radial",
      params: {
        gridWeight: 0.3,
        radialWeight: 0.8,
        cardinal: 0.05,
        jitter: 0.3,
        blockLen: 120,
        blockDepth: 88,
        branchProb: 0.6,
        continueProb: 0.88,
        deadEndLanes: 0.05,
        lotFront: 16,
        lotDepth: 42,
        coverage: 0.34,
        plans: P(0.12, 0.38, 0.1, 0.4),
        roof: "gable",
        ridgeAcross: 0.85,
        fieldKind: "strip",
        wStreet: 8,
        wLane: 3.6
      }
    },
    celtic: {
      label: "\u51EF\u5C14\u7279\u6563\u5C45\u4E0E\u56F4\u573A",
      family: "west",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.1,
        radialWeight: 0.5,
        cardinal: 0,
        jitter: 0.5,
        blockLen: 110,
        blockDepth: 90,
        branchProb: 0.5,
        continueProb: 0.68,
        deadEndLanes: 0.2,
        lotFront: 18,
        lotDepth: 30,
        coverage: 0.28,
        plans: P(0.2, 0.15, 0.1, 0.55),
        roof: "gable",
        ridgeAcross: 0.2,
        fieldKind: "strip",
        wStreet: 5,
        wLane: 3
      }
    },
    boreal: {
      label: "\u5317\u65B9\u6797\u5730\u519C\u5E84",
      family: "west",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.15,
        radialWeight: 0.3,
        cardinal: 0,
        jitter: 0.45,
        blockLen: 130,
        blockDepth: 100,
        branchProb: 0.5,
        continueProb: 0.75,
        deadEndLanes: 0.25,
        lotFront: 24,
        lotDepth: 30,
        coverage: 0.3,
        plans: P(0.05, 0.25, 0.4, 0.3),
        roof: "gable",
        ridgeAcross: 0.4,
        fieldKind: "strip",
        wStreet: 6,
        wLane: 3.4
      }
    },
    fjord: {
      label: "\u5317\u5883\u5CE1\u6E7E\u6E14\u6E2F",
      family: "west",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.2,
        radialWeight: 0.25,
        cardinal: 0,
        jitter: 0.36,
        blockLen: 125,
        blockDepth: 48,
        branchProb: 0.55,
        continueProb: 0.9,
        deadEndLanes: 0.3,
        lotFront: 9,
        lotDepth: 22,
        coverage: 0.5,
        plans: P(0.5, 0.1, 0.05, 0.35),
        roof: "gable",
        ridgeAcross: 0.8,
        fieldKind: "strip",
        wStreet: 5.5,
        wLane: 3
      }
    },
    arctic: {
      label: "\u5317\u6781\u6D77\u5CB8\u51AC\u5C45",
      family: "west",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.15,
        radialWeight: 0.2,
        cardinal: 0,
        jitter: 0.5,
        blockLen: 100,
        blockDepth: 70,
        branchProb: 0.45,
        continueProb: 0.7,
        deadEndLanes: 0.1,
        lotFront: 14,
        lotDepth: 14,
        coverage: 0.25,
        plans: P(0.1, 0.05, 0, 0.85),
        roof: "flat",
        ridgeAcross: 0,
        fieldKind: "strip",
        wStreet: 6,
        wLane: 4
      }
    },
    // —— 西亚、南亚、印度洋 ——
    iranian: {
      label: "\u4F0A\u6717\u9AD8\u539F\u9662\u5B85",
      family: "mideast",
      preferredPlan: "maze",
      params: {
        gridWeight: 0.25,
        radialWeight: 0.35,
        cardinal: 0.25,
        jitter: 0.48,
        blockLen: 96,
        blockDepth: 86,
        branchProb: 0.65,
        continueProb: 0.72,
        deadEndLanes: 0.75,
        lotFront: 16,
        lotDepth: 20,
        coverage: 0.66,
        plans: P(0.06, 0.1, 0.8, 0.04),
        roof: "flat",
        ridgeAcross: 0,
        fieldKind: "orchard",
        wStreet: 5.4,
        wLane: 2.8
      }
    },
    southasian: {
      label: "\u5357\u4E9A\u8857\u533A\u4E0E\u54C8\u7EF4\u5229",
      family: "mideast",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.45,
        radialWeight: 0.3,
        cardinal: 0.4,
        jitter: 0.38,
        blockLen: 100,
        blockDepth: 70,
        branchProb: 0.75,
        continueProb: 0.75,
        deadEndLanes: 0.55,
        lotFront: 10,
        lotDepth: 22,
        coverage: 0.68,
        plans: P(0.42, 0.1, 0.43, 0.05),
        roof: "flat",
        ridgeAcross: 0,
        fieldKind: "paddy",
        wStreet: 5.6,
        wLane: 2.6
      }
    },
    swahili: {
      label: "\u4E1C\u975E\u6D77\u5CB8\u77F3\u57CE",
      family: "mideast",
      preferredPlan: "maze",
      params: {
        gridWeight: 0.2,
        radialWeight: 0.3,
        cardinal: 0.1,
        jitter: 0.5,
        blockLen: 70,
        blockDepth: 60,
        branchProb: 0.7,
        continueProb: 0.72,
        deadEndLanes: 0.6,
        lotFront: 11,
        lotDepth: 16,
        coverage: 0.74,
        plans: P(0.3, 0.1, 0.5, 0.1),
        roof: "flat",
        ridgeAcross: 0,
        fieldKind: "orchard",
        wStreet: 4,
        wLane: 2.2
      }
    },
    archipelago: {
      label: "\u7FA4\u5C9B\u6EE8\u6C34\u6751\u9547",
      family: "east",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.15,
        radialWeight: 0.2,
        cardinal: 0.05,
        jitter: 0.45,
        blockLen: 115,
        blockDepth: 70,
        branchProb: 0.55,
        continueProb: 0.82,
        deadEndLanes: 0.2,
        lotFront: 15,
        lotDepth: 20,
        coverage: 0.3,
        plans: P(0.08, 0.05, 0.02, 0.85),
        roof: "gable",
        ridgeAcross: 0.6,
        fieldKind: "paddy",
        wStreet: 4.6,
        wLane: 3
      }
    },
    // —— 幻想城市风格 ——
    sylvan: {
      label: "\u7CBE\u7075\u6797\u57CE",
      family: "west",
      preferredPlan: "organic",
      fantasy: "sylvan",
      palette: ["#5f7f52", "#6d8c5a", "#4f6f4c", "#7a9a62", "#587a5e", "#83a26d"],
      params: {
        gridWeight: 0.08,
        radialWeight: 0.4,
        cardinal: 0.05,
        jitter: 0.62,
        blockLen: 150,
        blockDepth: 118,
        branchProb: 0.55,
        continueProb: 0.68,
        deadEndLanes: 0.35,
        lotFront: 20,
        lotDepth: 24,
        coverage: 0.3,
        plans: P(0.04, 0.08, 0.13, 0.75),
        roof: "hip",
        ridgeAcross: 0,
        fieldKind: "strip",
        wStreet: 5,
        wLane: 3
      }
    },
    astral: {
      label: "\u661F\u8F89\u6CD5\u57CE",
      family: "west",
      preferredPlan: "radial",
      fantasy: "astral",
      palette: ["#4b5794", "#5a4a8a", "#3f6a96", "#6a5aa0", "#43508a", "#7a6bb0"],
      params: {
        gridWeight: 0.15,
        radialWeight: 1.25,
        cardinal: 0.2,
        jitter: 0.1,
        blockLen: 112,
        blockDepth: 82,
        branchProb: 0.85,
        continueProb: 0.95,
        deadEndLanes: 0.05,
        lotFront: 14,
        lotDepth: 26,
        coverage: 0.6,
        plans: P(0.3, 0.15, 0.45, 0.1),
        roof: "hip",
        ridgeAcross: 0.2,
        wStreet: 7,
        wLane: 3.6
      }
    },
    dwarven: {
      label: "\u77EE\u4EBA\u77F3\u9636\u5C71\u57CE",
      family: "west",
      preferredPlan: "grid",
      fantasy: "dwarven",
      palette: ["#6b6a68", "#7a7672", "#5c5b5a", "#86817a", "#666260", "#8f8a82"],
      params: {
        gridWeight: 1.25,
        radialWeight: 0.05,
        cardinal: 1,
        jitter: 0.04,
        blockLen: 92,
        blockDepth: 68,
        branchProb: 0.95,
        continueProb: 0.98,
        deadEndLanes: 0.02,
        lotFront: 12,
        lotDepth: 22,
        coverage: 0.84,
        plans: P(0.7, 0.15, 0.15, 0),
        roof: "flat",
        ridgeAcross: 0,
        storeys: [2, 3],
        fieldKind: "strip",
        wStreet: 6,
        wLane: 3.2,
        terraces: true
      }
    }
  };
  var BY_ID: Record<string, string> = {
    "realistic-00": "east",
    "realistic-01": "west",
    "realistic-02": "mediterranean",
    "realistic-03": "slavic",
    "realistic-04": "steppe",
    "realistic-05": "iranian",
    "realistic-06": "mideast",
    "realistic-07": "southasian",
    "realistic-08": "archipelago",
    "realistic-09": "celtic",
    "realistic-10": "boreal",
    "realistic-11": "swahili",
    "historical-chinese": "east",
    "historical-latin": "mediterranean",
    "historical-gaelic": "celtic",
    "fantasy-astral": "astral",
    "fantasy-elder": "steppe",
    "fantasy-sylvan": "sylvan",
    "realistic-japanese": "japanese",
    "realistic-korean": "korean",
    "fantasy-eastern-dynastic": "east",
    "fantasy-eastern-riverlands": "jiangnan",
    "fantasy-eastern-highlands": "shancheng",
    "fantasy-eastern-steppe": "steppe",
    "fantasy-caravan-sultanates": "mideast",
    "fantasy-island-leagues": "archipelago",
    "fantasy-mountain-citadels": "dwarven",
    "fantasy-northern-fjords": "fjord",
    "fantasy-romance-marches": "mediterranean",
    "fantasy-insular-shires": "west",
    "realistic-new-world-arctic": "arctic",
    "fantasy-new-world-arctic": "arctic"
  };
  var BY_STYLE: string[] = [
    "east",
    "west",
    "mediterranean",
    "slavic",
    "steppe",
    "iranian",
    "mideast",
    "southasian",
    "archipelago",
    "celtic",
    "boreal",
    "swahili"
  ];
  var BY_CAT: Record<string, string> = {
    agrarian: "east",
    maritime: "mediterranean",
    pastoral: "steppe",
    highland: "iranian",
    tribal: "swahili",
    "new-world": "arctic"
  };
  function chooseTradition(lib: TraditionLibrary | null | undefined): string {
    if (!lib || typeof lib !== "object") return "east";
    const choice = lib.plan?.tradition;
    if (Object.hasOwn(TRADITIONS, choice as string)) return choice as string;
    if (typeof lib.id === "string" && BY_ID[lib.id]) return BY_ID[lib.id];
    const s = Number(lib.style);
    if (Number.isInteger(s) && s > 0 && s < BY_STYLE.length) return BY_STYLE[s];
    if (s === 0 && (lib.cat === "agrarian" || lib.cat == null)) return "east";
    if (typeof lib.cat === "string" && BY_CAT[lib.cat]) return BY_CAT[lib.cat];
    return "east";
  }

