  // 星球推演 · 城市生成器源码/src/road-outlets.ts
interface RoadOutletSite {
    half: number;
    cell: number;
    fine?: { cd: Float32Array };
    segDry(ax: number, ay: number, bx: number, by: number, buffer: number, step: number): boolean;
    fbil(field: Float32Array, x: number, y: number): number;
}

  function frameOutlet(site: RoadOutletSite, x: number, y: number, dx: number, dy: number, width: number, crossings?: [number, number][]): [number, number] | null {
    const half = site.half;
    // 寻路止于图框内两格。优先接回同一条世界道路的实际交点，不沿最后一格的折线外推。
    if (crossings?.length) {
      const distance = ([u, v]: [number, number]) => Math.hypot(u - x, v - y);
      const target = crossings.reduce((a, b) => distance(a) <= distance(b) ? a : b);
      if (distance(target) <= site.cell * 4 && site.segDry(x, y, ...target, width / 2 + 0.6, 3) &&
          (!site.fine?.cd || site.fbil(site.fine.cd, ...target) >= width / 2 + 1)) return target;
    }
    const distance4 = half - Math.max(Math.abs(x), Math.abs(y));
    const sides: Array<[number, number]> = [];
    if (half - Math.abs(x) <= distance4 + site.cell * 0.5) sides.push([Math.sign(x), 0]);
    if (half - Math.abs(y) <= distance4 + site.cell * 0.5) sides.push([0, Math.sign(y)]);
    const bearing = Math.atan2(dy, dx);
    const spread = Math.PI * 0.39;
    const candidates: Array<{ x: number; y: number; score: number }> = [];
    for (const [nx, ny] of sides) {
      const normal = Math.atan2(ny, nx);
      const delta = dx || dy ? Math.atan2(Math.sin(bearing - normal), Math.cos(bearing - normal)) : 0;
      const preferred = Math.max(-spread, Math.min(spread, delta));
      const angles = /* @__PURE__ */ new Set([preferred, 0]);
      for (let i = 1; i <= 7; i++) {
        angles.add(i * spread / 7);
        angles.add(-i * spread / 7);
      }
      for (const angle of angles) {
        const offset = (half - x * nx - y * ny) * Math.tan(angle);
        const ex = nx ? nx * half : x - ny * offset;
        const ey = ny ? ny * half : y + nx * offset;
        if (Math.max(Math.abs(ex), Math.abs(ey)) > half + 1e-6) continue;
        candidates.push({ x: ex, y: ey, score: Math.abs(angle - delta) + 0.04 * Math.abs(angle) });
      }
    }
    candidates.sort((a, b) => a.score - b.score);
    for (const target of candidates) {
      if (!site.segDry(x, y, target.x, target.y, width / 2 + 0.6, 3)) continue;
      if (site.fine?.cd && site.fbil(site.fine.cd, target.x, target.y) < width / 2 + 1) continue;
      return [target.x, target.y];
    }
    return null;
  }
