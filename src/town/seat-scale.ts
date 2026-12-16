  // 星球推演 · 城市生成器源码/src/seat-scale.ts
interface SeatScaleRealm {
    pop?: number;
    popMax?: number;
    cities?: number;
    area?: number;
    imperial?: boolean;
    form?: string;
    formLabel?: string;
}

  function positive(value: unknown, fallback: number = 0): number {
    return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
  }
  function unit(value: number): number {
    return Math.min(1, Math.max(0, value));
  }
  function seatScale(role: string, realm: SeatScaleRealm | null | undefined, population: number | undefined, builtArea: number | undefined): { targetArea: number; maxArea: number; minArea: number; power: number; imperial: boolean } {
    const pop = positive(population);
    const subjects = positive(realm?.pop, pop);
    const largestRealm = positive(realm?.popMax);
    const absolutePopulation = unit(Math.log1p(subjects / 5e3) / Math.log1p(25e6 / 5e3));
    const populationShare = largestRealm > 0 ? unit(subjects / largestRealm) ** 0.42 : absolutePopulation;
    const towns = unit(Math.log1p(positive(realm?.cities, 1)) / Math.log1p(75));
    const territory = unit(Math.log1p(positive(realm?.area) / 2e3) / Math.log1p(45e5 / 2e3));
    const power = 0.47 * absolutePopulation + 0.22 * populationShare + 0.19 * towns + 0.12 * territory;
    const imperial = role !== "townhall" && (realm?.imperial === true || realm?.form === "empire");
    const duchy = ["duchy", "vassal"].includes(realm?.form ?? "") || /(?:公国|封臣国)$/.test(realm?.formLabel ?? "");
    const profile = role === "townhall" ? { base: 3e-3, growth: 9e-3, ceiling: 0.018, cap: 6e4, floor: 420 } : imperial && role === "palace" ? { base: 0.035, growth: 0.072, ceiling: 0.125, cap: 25e5, floor: 900 } : role === "palace" ? { base: 0.018, growth: 0.05, ceiling: 0.083, cap: 14e5, floor: 780 } : imperial ? { base: 0.019, growth: 0.047, ceiling: 0.08, cap: 13e5, floor: 780 } : duchy ? { base: 8e-3, growth: 0.028, ceiling: 0.048, cap: 55e4, floor: 680 } : { base: 0.011, growth: 0.037, ceiling: 0.066, cap: 9e5, floor: 720 };
    const capacity = Math.min(positive(builtArea, 12e3), Math.max(12e3, 140 * pop));
    const ceiling = Math.min(capacity * 0.14, Math.max(profile.floor * 1.35, Math.min(profile.cap, capacity * profile.ceiling)));
    const targetArea = Math.min(ceiling, Math.max(profile.floor, capacity * (profile.base + profile.growth * power)));
    const maxArea = Math.min(ceiling, targetArea * 1.35);
    const minArea = Math.min(targetArea, Math.max(280, targetArea * 0.45));
    return { targetArea, maxArea, minArea, power, imperial };
  }
