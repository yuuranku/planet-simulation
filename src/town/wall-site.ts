  // 星球推演 · 城市生成器源码/src/wall-site.ts
interface WallSiteFrame {
    cx: number;
    cy: number;
    ux: number;
    uy: number;
    a: number;
    b: number;
}
interface WallSiteMeasure {
    exposure: number;
    largeWater: number;
    steep: number;
    leading: number;
    trailing: number;
}
interface WallSiteCut {
    x: number;
    y: number;
    nx: number;
    ny: number;
}

  function creekWater(site: any, clearance: number): ((x: number, y: number) => boolean) | null {
    const segments: Array<{ ax: number; ay: number; bx: number; by: number; wa: number; wb: number }> = [];
    const grid = new Grid(48);
    for (const points of site.input.hydro?.creeks || []) {
      for (let i = 3; i < points.length; i += 3) {
        const ax = points[i - 3], ay = points[i - 2], wa = points[i - 1];
        const bx = points[i], by = points[i + 1], wb = points[i + 2];
        const r = Math.max(wa, wb) / 2 + clearance;
        grid.insertBox(segments.length, Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.max(ax, bx) + r, Math.max(ay, by) + r);
        segments.push({ ax, ay, bx, by, wa: wa / 2, wb: wb / 2 });
      }
    }
    if (!segments.length) return null;
    const marks = new Int32Array(segments.length);
    const hits: number[] = [];
    let query = 0;
    return (x, y) => {
      hits.length = 0;
      grid.query(x, y, x, y, hits, marks, ++query);
      return hits.some((i) => {
        const { ax, ay, bx, by, wa, wb } = segments[i];
        const t = projSeg(x, y, ax, ay, bx, by);
        return Math.hypot(ax + (bx - ax) * t - x, ay + (by - ay) * t - y) <= wa + (wb - wa) * t + clearance;
      });
    };
  }
  function alignWallWithCreeks(frame: WallSiteFrame, site: any, creek: (x: number, y: number) => boolean, wallW: number, maxSlope: number): WallSiteFrame {
    const clearance = Math.max(1, wallW * 0.22);
    const preferredCrossing = Math.max(28, wallW * 2.5);
    const sides = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const measure = ({ cx, cy, ux, uy, a, b }: WallSiteFrame, u: number, v: number): WallSiteMeasure => {
      const half = u ? b : a, n = Math.ceil(2 * half / 3);
      const step = 2 * half / n;
      let creekRun = 0, exposure = 0, largeWater = 0, steep = 0, leading = 0, atStart = true;
      for (let i = 0; i <= n; i++) {
        const t = (u < 0 || v > 0 ? -1 : 1) * (-half + i * step);
        const dx = u ? u * a : t, dy = v ? v * b : t;
        const x = cx + dx * ux - dy * uy, y = cy + dx * uy + dy * ux;
        if (Math.max(Math.abs(x), Math.abs(y)) > site.half * 0.92)
          return { exposure: Infinity, largeWater: Infinity, steep: Infinity, leading: 0, trailing: 0 };
        if (site.wet(x, y, clearance)) largeWater += step;
        if (site.slopeAt(x, y) > maxSlope) steep += step;
        if (creek(x, y)) creekRun += step;
        else {
          if (atStart) leading = creekRun;
          atStart = false;
          exposure += Math.max(0, creekRun - preferredCrossing);
          creekRun = 0;
        }
      }
      exposure += Math.max(0, creekRun - preferredCrossing);
      return { exposure, largeWater, steep, leading: atStart ? creekRun : leading, trailing: creekRun };
    };
    const sum = (tests: WallSiteMeasure[], field: keyof WallSiteMeasure): number => tests.reduce((n, t) => n + t[field], 0);
    const cornerCost = (tests: WallSiteMeasure[], i: number): number => 2 * Math.min(tests[i].trailing, tests[(i + 1) % 4].leading);
    const creekCost = (tests: WallSiteMeasure[]): number => sum(tests, "exposure") + tests.reduce((total, _, i) => total + cornerCost(tests, i), 0);
    let current = frame;
    let measurements = sides.map(([u, v]) => measure(current, u, v));
    for (const [side, [u, v]] of sides.entries()) {
      if (measurements[side].exposure + cornerCost(measurements, side) + cornerCost(measurements, (side + 3) % 4) <= 0) continue;
      const { ux, uy, cx, cy, a, b } = current;
      const margin = Math.min(120, 0.24 * Math.min(a, b));
      const baselineWater = sum(measurements, "largeWater"), baselineSlope = sum(measurements, "steep");
      let best = { frame: current, measurements, score: creekCost(measurements) };
      for (let amount = 4; amount <= margin; amount += 4) {
        for (const d of [-amount, amount]) {
          const candidate = {
            ...current,
            cx: cx + (u * ux - v * uy) * d / 2,
            cy: cy + (u * uy + v * ux) * d / 2,
            a: a + Math.abs(u) * d / 2,
            b: b + Math.abs(v) * d / 2
          };
          const test = sides.map(([qx, qy]) => measure(candidate, qx, qy));
          const extraWater = sum(test, "largeWater") - baselineWater, extraSlope = sum(test, "steep") - baselineSlope;
          if (extraWater > wallW + 6 || extraSlope > wallW + 6) continue;
          const score = creekCost(test) + amount * 0.3 + Math.max(0, extraWater) * 2 + Math.max(0, extraSlope);
          if (score < best.score) best = { frame: candidate, measurements: test, score };
        }
        if (amount * 0.3 >= best.score) break;
      }
      current = best.frame;
      measurements = best.measurements;
    }
    return current;
  }
  function wallClearsLakes(frame: WallSiteFrame, site: any, wallWidth: number): boolean {
    const fine = site.fine;
    if (!fine?.lakeDistance) return true;
    const { cx, cy, ux, uy, a, b } = frame;
    const clearance = wallWidth / 2 + fine.cf * 0.75;
    for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const half = u ? b : a;
      const count = Math.max(1, Math.ceil(2 * half / Math.max(1, fine.cf * 0.6)));
      for (let i = 0; i <= count; i++) {
        const t = half * (2 * i / count - 1), dx = u ? u * a : t, dy = v ? v * b : t;
        if (site.fbil(fine.lakeDistance, cx + dx * ux - dy * uy, cy + dy * ux + dx * uy) < clearance) return false;
      }
    }
    return true;
  }
  function trimBankCorners(poly: number[], site: any, wallWidth: number, creek: ((x: number, y: number) => boolean) | null | undefined, maxSlope: number): { points: number[]; cuts: WallSiteCut[] } {
    const points: number[] = [], cuts: WallSiteCut[] = [];
    const margin = wallWidth * 1.1 + 1;
    for (let i = 0; i < 8; i += 2) {
      const x = poly[i], y = poly[i + 1];
      let joined = false;
      if (site.wet(x, y, Math.max(1, wallWidth * 0.22))) {
        const j = (i + 6) % 8, k = (i + 2) % 8;
        const al = Math.hypot(poly[j] - x, poly[j + 1] - y), bl = Math.hypot(poly[k] - x, poly[k + 1] - y);
        const az = [(poly[j] - x) / al, (poly[j + 1] - y) / al], bz = [(poly[k] - x) / bl, (poly[k + 1] - y) / bl];
        const cap = Math.min(al, bl) * 0.24, stride = Math.max(3, wallWidth * 0.5);
        const firstBank = (dir: number[]) => {
          let d = stride;
          while (d <= cap && site.wet(x + dir[0] * d, y + dir[1] * d, margin)) d += stride;
          return d;
        };
        const a = firstBank(az), b = firstBank(bz);
        for (let pad = 0; Math.max(a, b) + pad <= cap; pad += stride) {
          const ax = x + az[0] * (a + pad), ay = y + az[1] * (a + pad);
          const bx = x + bz[0] * (b + pad), by = y + bz[1] * (b + pad);
          const len = Math.hypot(bx - ax, by - ay), n = Math.ceil(len / 2);
          let dry3 = true;
          for (let q = 0; q <= n; q++) {
            const u = q / n, sx = ax + (bx - ax) * u, sy = ay + (by - ay) * u;
            if (site.wet(sx, sy, margin) || creek?.(sx, sy) || site.slopeAt(sx, sy) > maxSlope) {
              dry3 = false;
              break;
            }
          }
          if (!dry3) continue;
          points.push(ax, ay, bx, by);
          cuts.push({ x: ax, y: ay, nx: (ay - by) / len, ny: (bx - ax) / len });
          joined = true;
          break;
        }
      }
      if (!joined) points.push(x, y);
    }
    return { points, cuts };
  }
  function clipBankStreet(cuts: WallSiteCut[], ax: number, ay: number, bx: number, by: number, margin: number): number[] | null {
    let a = 0, b = 1;
    for (const cut of cuts) {
      const start = (ax - cut.x) * cut.nx + (ay - cut.y) * cut.ny - margin;
      const end = (bx - cut.x) * cut.nx + (by - cut.y) * cut.ny - margin;
      if (start < -1e-6 && end < -1e-6) return null;
      if (start < -1e-6) a = Math.max(a, start / (start - end));
      if (end < -1e-6) b = Math.min(b, start / (start - end));
      if (a >= b) return null;
    }
    return [ax + (bx - ax) * a, ay + (by - ay) * a, ax + (bx - ax) * b, ay + (by - ay) * b];
  }

