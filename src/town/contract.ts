  // 星球推演 · 城市生成器源码/src/contract.js
  // 世界线程只发布当前城址可见的摘要。地形栅格与技术年表始终留在世界线程。
  interface TownGeography {
    geoEditRev: number;
    rock: number;
    loess: boolean;
    stone: string;
    minerals: ResourceKey[];
    port: 'deep' | 'sheltered' | 'roadstead' | null;
    iceMonthMask: number;
    fishery: number;
    supply: 'spring' | 'qanat' | null;
    levee: boolean;
  }
  var TOWN_ALGO: string = "town-1.2.52";
  var BLOCK_KIND = { res: 0, market: 1, civic: 2, harbor: 3, garden: 4, ribbon: 5 };
  var ROOF = { gable: 0, hip: 1, flat: 2, dome: 3, tower: 4, shed: 5, stall: 6, ger: 7, hut: 8 };
