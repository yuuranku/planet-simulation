  // 星球推演 · 城市生成器源码/src/shore-streets.ts
interface ShoreStreetsGraph {
    nodeCount: number;
    nodeKeep: number[];
    adj: number[][];
    x: number[];
    y: number[];
    ea: number[];
    eb: number[];
    ew: number[];
    ebridge: boolean[];
    degree(u: number): number;
    other(e: number, n: number): number;
    removeEdge(e: number): void;
    edgesNear(x0: number, y0: number, x1: number, y1: number): number[];
    addSegment(na: number, bx: number, by: number, w: number, cls: number, bridge: boolean, snapEnd: number): number;
}
interface ShoreStreetsSite {
    fine?: { cf: number; wd: Float32Array; [key: string]: any } | null;
    fbil(field: Float32Array, x: number, y: number): number;
    waterKindAt(x: number, y: number): number;
    [key: string]: any;
}
  function joinShoreStreets(g: ShoreStreetsGraph, site: ShoreStreetsSite, width: number, blockLength: number, canBuild: (ax: number, ay: number, bx: number, by: number, margin: number) => boolean, onBend?: (u: number, width: number) => void): number {
    const fine = site.fine;
    if (!fine) return 0;
    const shoreDistance = (x: number, y: number) => site.fbil(fine.wd, x, y);
    const step = Math.max(6, Math.min(12, fine.cf));
    const limit = Math.max(100, Math.min(360, blockLength * 3.5));
    const nodes = g.nodeCount;
    let joined = 0;
    for (let u = 0; u < nodes; u++) {
      if (g.nodeKeep[u] || g.degree(u) !== 1) continue;
      const original = g.adj[u][0], back = g.other(original, u);
      if (g.ebridge[original]) continue;
      const x = g.x[u], y = g.y[u], dx = x - g.x[back], dy = y - g.y[back], length = Math.hypot(dx, dy);
      const distance4 = shoreDistance(x, y);
      if (distance4 < width / 2 || distance4 > Math.max(23, g.ew[original] + fine.cf) || length < 0.5) continue;
      let meetsWater = false;
      for (let d = step; d <= distance4 + 3 * step; d += step) {
        const kind = site.waterKindAt(x + dx * d / length, y + dy * d / length);
        if (kind === 2 || kind === 3 || kind === 4) {
          meetsWater = true;
          break;
        }
      }
      if (!meetsWater) continue;
      if (length < 2.4 * step && g.degree(back) >= 3 && g.adj[back].some((e) => {
        if (e === original || g.ebridge[e]) return false;
        const n = g.other(e, back), vx = g.x[n] - g.x[back], vy = g.y[n] - g.y[back], l = Math.hypot(vx, vy);
        return l > 0 && Math.abs((vx * dx + vy * dy) / (l * length)) < 0.65 && Math.abs(shoreDistance(g.x[back] + vx / l * step, g.y[back] + vy / l * step) - shoreDistance(g.x[back], g.y[back])) < step * 0.58;
      })) {
        g.removeEdge(original);
        joined++;
        continue;
      }
      const setback = Math.max(width / 2 + 3, distance4);
      const follow = (side: number): [number, number][] | null => {
        const points: [number, number][] = [[x, y]];
        let walked = 0;
        while (walked < limit) {
          const [ax, ay] = points[points.length - 1];
          const gx = shoreDistance(ax + step, ay) - shoreDistance(ax - step, ay);
          const gy = shoreDistance(ax, ay + step) - shoreDistance(ax, ay - step), m = Math.hypot(gx, gy);
          if (m < step * 0.12) return null;
          const nx = gx / m, ny = gy / m, correction = Math.max(-step * 0.65, Math.min(step * 0.65, setback - shoreDistance(ax, ay)));
          const bx = ax - side * ny * step + nx * correction, by = ay + side * nx * step + ny * correction;
          if (walked > 3 * step && Math.hypot(bx - x, by - y) < step * 1.35) return null;
          const reach = step * 1.15, near = g.edgesNear(Math.min(ax, bx) - reach, Math.min(ay, by) - reach, Math.max(ax, bx) + reach, Math.max(ay, by) + reach);
          let best: [number, number] | null = null, cost = Infinity;
          for (const e of near) {
            if (e === original) continue;
            const a = g.ea[e], b = g.eb[e];
            if (a === back || b === back) continue;
            const vx = g.x[b] - g.x[a], vy = g.y[b] - g.y[a];
            const hit = segX(ax, ay, bx, by, g.x[a], g.y[a], g.x[b], g.y[b], -1e-8);
            if (g.ebridge[e]) {
              if (hit) return null;
              continue;
            }
            const t = hit ? hit[1] : projSeg(bx, by, g.x[a], g.y[a], g.x[b], g.y[b]);
            const tx = g.x[a] + t * vx, ty = g.y[a] + t * vy;
            const gap = Math.hypot(tx - bx, ty - by), progress = (tx - ax) * (bx - ax) + (ty - ay) * (by - ay);
            if (!hit && (gap > reach || progress < step * step * 0.35)) continue;
            if (distPtSeg(tx, ty, x, y, g.x[back], g.y[back]) < width || Math.hypot(tx - x, ty - y) < 2 * width) continue;
            const score = hit ? -2 + hit[0] : gap;
            if (score < cost && canBuild(ax, ay, tx, ty, width / 2 + 1)) {
              best = [tx, ty];
              cost = score;
            }
          }
          if (best) return [...points, best];
          if (!canBuild(ax, ay, bx, by, width / 2 + 1)) return null;
          points.push([bx, by]);
          walked += Math.hypot(bx - ax, by - ay);
        }
        return null;
      };
      const left = follow(-1), right = follow(1);
      const path = !left ? right : !right || left.length <= right.length ? left : right;
      if (!path) {
        const dead: number[] = [];
        let from = u, e = original, traversed = 0;
        while (traversed < blockLength * 1.5 && !g.ebridge[e]) {
          const to = g.other(e, from);
          traversed += Math.hypot(g.x[to] - g.x[from], g.y[to] - g.y[from]);
          if (traversed > blockLength * 1.5 || g.nodeKeep[to]) break;
          dead.push(e);
          if (g.degree(to) >= 3) {
            for (const spur of dead) g.removeEdge(spur);
            joined++;
            break;
          }
          if (g.degree(to) !== 2) break;
          e = g.adj[to].find((next) => next !== e) as number;
          from = to;
        }
        continue;
      }
      let node2 = u;
      for (const [bx, by] of path.slice(1)) node2 = g.addSegment(node2, bx, by, width, 1, false, 0.03);
      onBend?.(u, width);
      joined++;
    }
    return joined;
  }
