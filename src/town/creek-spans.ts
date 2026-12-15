  // 星球推演 · 城市生成器源码/src/creek-spans.ts
interface CreekGraph {
    ew: number[];
    ebridge: boolean[];
    ea: number[];
    eb: number[];
    x: number[];
    y: number[];
    adj: number[][];
    alive: boolean[];
    edgesNear(x1: number, y1: number, x2: number, y2: number): number[];
}
interface CreekRun {
    edge: number;
    lo: number;
    hi: number;
    crosses: boolean;
}
  var creekWidths = [1.6, 3.2, 6];
  function creekBand(width: number): number {
    return width < 2.4 ? 0 : width < 4.6 ? 1 : 2;
  }
  function footprint(ax: number, ay: number, bx: number, by: number, radius: number, half: number): { lo: number; hi: number } {
    let lo = Infinity, hi = -Infinity;
    function include(x: number) {
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
    function cap(x: number, y: number) {
      const off = Math.max(0, Math.abs(y) - half);
      if (off > radius) return;
      const run = Math.sqrt(radius * radius - off * off);
      include(x - run);
      include(x + run);
    }
    cap(ax, ay);
    cap(bx, by);
    const length = Math.hypot(bx - ax, by - ay);
    if (length > 1e-3) {
      const ox = -(by - ay) * radius / length, oy = (bx - ax) * radius / length;
      for (const sign of [-1, 1]) {
        const x0 = ax + sign * ox, y0 = ay + sign * oy;
        if (Math.abs(by - ay) < 1e-5) {
          if (Math.abs(y0) <= half) {
            include(x0);
            include(bx + sign * ox);
          }
          continue;
        }
        const t0 = (-half - y0) / (by - ay), t1 = (half - y0) / (by - ay);
        const from = Math.max(0, Math.min(t0, t1)), to = Math.min(1, Math.max(t0, t1));
        if (from <= to) {
          include(x0 + (bx - ax) * from);
          include(x0 + (bx - ax) * to);
        }
      }
    }
    return { lo, hi };
  }
  function creekBridgeSpans(g: CreekGraph, creeks: number[][]): Map<number, [number, number][]> {
    const spans = /* @__PURE__ */ new Map<number, [number, number][]>();
    if (!creeks.length) return spans;
    const candidates = /* @__PURE__ */ new Map<number, CreekRun[]>();
    const widestRoad = g.ew.reduce((w, v) => Math.max(w, v), 0);
    for (const stream of creeks) for (let i = 3; i < stream.length; i += 3) {
      const ax = stream[i - 3], ay = stream[i - 2], bx = stream[i], by = stream[i + 1];
      const radius = creekWidths[creekBand(stream[i + 2])] / 2;
      const margin = 1, pad = widestRoad / 2 + radius + margin;
      for (const edge of g.edgesNear(Math.min(ax, bx) - pad, Math.min(ay, by) - pad, Math.max(ax, bx) + pad, Math.max(ay, by) + pad)) {
        if (g.ebridge[edge]) continue;
        const a = g.ea[edge], b = g.eb[edge], x = g.x[a], y = g.y[a];
        const dx = g.x[b] - x, dy = g.y[b] - y, len = Math.hypot(dx, dy);
        if (len < 0.01) continue;
        const ux = dx / len, uy = dy / len, half = g.ew[edge] / 2;
        const x0 = (ax - x) * ux + (ay - y) * uy, y0 = (ay - y) * ux - (ax - x) * uy;
        const x1 = (bx - x) * ux + (by - y) * uy, y1 = (by - y) * ux - (bx - x) * uy;
        if (Math.min(y0, y1) > half + radius + margin || Math.max(y0, y1) < -half - radius - margin) continue;
        const deck = footprint(x0, y0, x1, y1, radius + margin, half);
        // 桥台沿道路方向退到岸上。横向仍取真实河宽，避免把沿溪路抬成桥。
        if (deck.hi <= 0 || deck.lo >= len || deck.hi < deck.lo) continue;
        const landing = Math.min(6, Math.max(2.5, half * .65));
        const lo = Math.max(0, (deck.lo - landing) / len), hi = Math.min(1, (deck.hi + landing) / len);
        if (hi - lo < 1e-5) continue;
        const axis = footprint(x0, y0, x1, y1, radius, 0);
        const crosses = axis.hi >= 0 && axis.lo <= len && axis.hi >= axis.lo;
        if (!candidates.has(edge)) candidates.set(edge, []);
        candidates.get(edge)!.push({ edge, lo, hi, crosses });
      }
    }
    const atNode = /* @__PURE__ */ new Map<number, CreekRun[]>(), active = /* @__PURE__ */ new Set<CreekRun>(), queue2: CreekRun[] = [];
    for (const [edge, runs] of candidates) {
      runs.sort((a, b) => a.lo - b.lo);
      const merged: CreekRun[] = [];
      for (const r of runs) {
        const prev = merged[merged.length - 1];
        if (!prev || r.lo > prev.hi + 1e-5) merged.push(r);
        else {
          prev.hi = Math.max(prev.hi, r.hi);
          prev.crosses ||= r.crosses;
        }
      }
      candidates.set(edge, merged);
      for (const r of merged) {
        for (const node2 of [r.lo === 0 ? g.ea[edge] : -1, r.hi === 1 ? g.eb[edge] : -1]) {
          if (node2 < 0) continue;
          if (!atNode.has(node2)) atNode.set(node2, []);
          atNode.get(node2)!.push(r);
          if (g.adj[node2].some((other) => g.alive[other] && g.ebridge[other])) r.crosses = true;
        }
        if (r.crosses) {
          active.add(r);
          queue2.push(r);
        }
      }
    }
    for (let i = 0; i < queue2.length; i++) {
      const reach = queue2[i];
      const ends = [reach.lo === 0 ? g.ea[reach.edge] : -1, reach.hi === 1 ? g.eb[reach.edge] : -1];
      for (const node2 of ends) for (const next of atNode.get(node2) || []) {
        if (active.has(next)) continue;
        active.add(next);
        queue2.push(next);
      }
    }
    for (const [edge, runs] of candidates) {
      const covered = runs.filter((r) => active.has(r)).map((r): [number, number] => [r.lo, r.hi]);
      if (covered.length) spans.set(edge, covered);
    }
    return spans;
  }

