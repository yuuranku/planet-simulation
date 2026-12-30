  // 星球推演 · 城市生成器源码/src/bank-housing.js
  var stationsBySite: WeakMap<any, any> = /* @__PURE__ */ new WeakMap();
  function bankStations(st: any): any {
    let cached = stationsBySite.get(st.site);
    if (cached) return cached;
    const stations: { x: number; y: number; dx: number; dy: number; width: number; channel: number }[] = [], grid = new Grid(48);
    for (const {x,y,ux,uy,channel} of shoreFrontages(st.site)) {
      grid.insertBox(stations.length, x - 31, y - 31, x + 31, y + 31);
      stations.push({ x, y, dx: ux, dy: uy, width: 0, channel: -1-channel });
    }
    for (const [channel, line] of (st.skeleton?.creeks || []).entries()) {
      let next = 7;
      for (let i = 3; i < line.length; i += 3) {
        const ax = line[i - 3], ay = line[i - 2], dx = line[i] - ax, dy = line[i + 1] - ay, span = Math.hypot(dx, dy);
        if (span < 0.01) continue;
        while (next < span) {
          const t = next / span, x = ax + dx * t, y = ay + dy * t;
          const width = line[i - 1] + (line[i + 2] - line[i - 1]) * t;
          const radius = Math.max(0, width / 2) + 31;
          grid.insertBox(stations.length, x - radius, y - radius, x + radius, y + radius);
          stations.push({ x, y, dx: dx / span, dy: dy / span, width, channel });
          next += 13.5;
        }
        next -= span;
      }
    }
    cached = { grid, stations, stamp: new Int32Array(stations.length), mark: 0 };
    stationsBySite.set(st.site, cached);
    return cached;
  }
  function bankAccess(ctx: any, x: number, y: number, nx: number, ny: number, house: any, occupied: any[], anchors: any[]): any {
    const { graph: g, site } = ctx.st;
    let best: any = null, distance4 = 35;
    const consider = (tx: number, ty: number, shore: boolean) => {
      const d = Math.hypot(tx - x, ty - y);
      if (d >= distance4 || d < 0.4 || shore && d > 25 || (tx - x) * nx + (ty - y) * ny < (shore ? -Math.min(3.5, d * 0.23) : 0.4)) return;
      if (!site.segDry(x, y, tx, ty, 1.1, 2.5)) return;
      if (ctx.wallSegments.some((w: any) => distPolySeg([x, y, tx, ty], w[0], w[1], w[2], w[3]) < w[4] + 0.5)) return;
      if (distPolySeg(house, x, y, tx, ty) < 1.28 || occupied.some((q) => distPolySeg(q, x, y, tx, ty) < 1.28)) return;
      best = [tx, ty];
      distance4 = d;
    };
    for (const e of g.edgesNear(x - 36, y - 36, x + 36, y + 36)) {
      if (g.ebridge[e]) continue;
      const a = g.ea[e], b = g.eb[e], ax = g.x[a], ay = g.y[a], bx = g.x[b], by = g.y[b];
      const t = projSeg(x, y, ax, ay, bx, by), tx = ax + (bx - ax) * t, ty = ay + (by - ay) * t;
      consider(tx, ty, false);
    }
    for (const [tx, ty] of anchors) consider(tx, ty, true);
    return best && { point: best, distance: distance4 };
  }
  function rectAt(x: number, y: number, ux: number, uy: number, w: number, d: number): number[] {
    const a = w / 2, b = d / 2, vx = -uy, vy = ux;
    return [
      x - ux * a - vx * b,
      y - uy * a - vy * b,
      x + ux * a - vx * b,
      y + uy * a - vy * b,
      x + ux * a + vx * b,
      y + uy * a + vy * b,
      x - ux * a + vx * b,
      y - uy * a + vy * b
    ];
  }
  function bankHousing(ctx: any, reservedLots: any[], fits2: any): any {
    const { st, b, o, p } = ctx;
    if ((b.village && !b.suburb) || b.area < 220 || !st.skeleton?.creeks?.length && !b.openRiverbank) return [];
    const index = bankStations(st), near: number[] = [];
    index.grid.query(...b.bbox, near, index.stamp, ++index.mark);
    if (!near.length) return [];
    const occupied: any[] = [];
    for (let i = 0; i < o.parts.length; i += 8) occupied.push(o.parts.slice(i, i + 8));
    const built: any[] = [], lanes: any[] = [], bankRoutes: Map<any, any> = /* @__PURE__ */ new Map(), placed: Set<number> = /* @__PURE__ */ new Set();
    for (let i = 0; i < o.lanes.length; i += 5) lanes.push(o.lanes.slice(i, i + 5));
    near.sort((a, b2) => a - b2);
    for (const n of [...near, ...near.slice().reverse()]) {
      const { x, y, dx, dy, width, channel } = index.stations[n], seed = hash32(p.seed, "bank frontage", n);
      const frontage = 8.5 + (seed & 7) * 0.53, depth = 6.8 + (seed >>> 5 & 7) * 0.44;
      for (const side of channel < 0 ? [1] : [-1, 1]) {
        const key = channel * 2 + (side === 1 ? 1 : 0), station = n * 2 + (side === 1 ? 1 : 0);
        if (placed.has(station)) continue;
        const anchors = bankRoutes.get(key) || [];
        const nx = -dy * side, ny = dx * side;
        for (const dry3 of [4.4, 10.2, 16]) {
          const off = width / 2 + dry3 + 10 - depth / 2, cx = x + nx * off, cy = y + ny * off;
          if (!pointInPoly(cx, cy, b.poly) || st.site.wet(cx, cy, 2 + depth / 2)) continue;
          const poly = rectAt(cx, cy, dx, dy, frontage, depth);
          if (!fits2(ctx, b.poly, poly) || occupied.some((q) => polysOverlap(poly, q)) || lanes.some(([a, b2, c, d, w]) => distPolySeg(poly, a, b2, c, d) < w / 2)) continue;
          const lots = reservedLots.filter((q) => polysOverlap(poly, q));
          const sharesLot = lots.length === 1 && fits2(ctx, lots[0], poly);
          if (lots.length && !sharesLot) continue;
          const faces: any[] = [];
          for (const sign of [-1, 1]) {
            const door3 = [cx + nx * sign * (depth / 2), cy + ny * sign * (depth / 2)];
            const start2 = [door3[0] + nx * sign * 1.32, door3[1] + ny * sign * 1.32];
            const access2 = bankAccess(ctx, start2[0], start2[1], nx * sign, ny * sign, poly, occupied, anchors);
            if (access2) faces.push({ door: door3, start: start2, access: access2 });
          }
          faces.sort((a, b2) => a.access.distance - b2.access.distance);
          if (!faces.length) continue;
          const { door: door2, start, access } = faces[0];
          const lane = [...start, ...access.point, 2.5];
          const landing = rectAt((door2[0] + start[0]) * 0.5, (door2[1] + start[1]) * 0.5, dx, dy, 2.5, 1.32);
          occupied.push(poly);
          lanes.push(lane);
          anchors.push(start);
          bankRoutes.set(key, anchors);
          placed.add(station);
          built.push({ poly, door: door2, lane, landing, sharesLot, angle: Math.atan2(dy, dx), tone: (seed >>> 9) % 6 });
          break;
        }
      }
    }
    return built;
  }

