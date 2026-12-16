  // 星球推演 · 城市生成器源码/src/natural-bridge-land.ts
  function roadside(site: any, g: any, node2: number, ids: any): any {
    const limit = Math.max(60, Math.min(115, site.cell * 3));
    const visit = [{ n: node2, d: 0 }], best: Map<number, any> = /* @__PURE__ */ new Map([[node2, 0]]), samples: Map<number, any> = /* @__PURE__ */ new Map();
    for (let i = 0; i < visit.length; i++) {
      const { n, d } = visit[i];
      if (d !== best.get(n)) continue;
      for (const e of g.adj[n]) {
        if (!g.alive[e] || g.ebridge[e]) continue;
        const m = g.other(e, n), ax = g.x[n], ay = g.y[n], dx = g.x[m] - ax, dy = g.y[m] - ay;
        const length = Math.hypot(dx, dy), end = Math.min(length, limit - d);
        if (!length || end <= 0) continue;
        const nx = dx / length, ny = dy / length;
        if (!site.segDry(ax, ay, ax + end * nx, ay + end * ny, 0, 4)) continue;
        for (let s = 0; s <= end; s += Math.max(4, site.cell * 0.4)) {
          const x = ax + s * nx, y = ay + s * ny;
          for (const offset of [0, site.cell * 0.55, -site.cell * 0.55]) {
            const px = x - ny * offset, py = y + nx * offset, k2 = site.idx(px, py), distance4 = d + s + Math.abs(offset);
            if (k2 < 0 || distance4 >= (samples.get(k2) ?? Infinity) || site.wet(px, py, 1)) continue;
            samples.set(k2, distance4);
          }
        }
        if (d + length < limit && d + length < (best.get(m) ?? Infinity)) {
          best.set(m, d + length);
          visit.push({ n: m, d: d + length });
        }
      }
    }
    const cells = [...samples.keys()].sort((a: number, b: number) => samples.get(a) - samples.get(b));
    const k = cells.find((k2: number) => ids[k2] >= 0);
    return { cells, district: k === void 0 ? -1 : ids[k] };
  }
  function neighboringCells(k: number, n: number): number[] {
    const cells: number[] = [];
    if (k % n) cells.push(k - 1);
    if (k % n < n - 1) cells.push(k + 1);
    if (k >= n) cells.push(k - n);
    if (k + n < n * n) cells.push(k + n);
    return cells;
  }
  var cellPoint = (site: any, k: number): number[] => [site.X(k % site.n), site.Y(Math.floor(k / site.n))];
  function boundedBasin(site: any, approach2: any, components: any, landing: number[], reach: number, slope: number): number[] {
    const cell = site.cell, depth = Math.max(12, Math.min(26, cell * 0.85));
    const visited: Set<number> = /* @__PURE__ */ new Set(), ids = components.ids;
    const usable2 = (k: number, pad: number): boolean => {
      const [x, y] = cellPoint(site, k);
      return !site.wet(x, y, pad) && site.slopeAt(x, y) <= slope;
    };
    for (const start of approach2.cells) {
      if (visited.has(start) || !usable2(start, depth)) continue;
      const cells = [start];
      visited.add(start);
      let enclosed = true;
      for (let i = 0; i < cells.length; i++) {
        const k = cells[i], [x, y] = cellPoint(site, k);
        if (k % site.n === 0 || k % site.n === site.n - 1 || k < site.n || k >= ids.length - site.n || Math.hypot(x - landing[0], y - landing[1]) >= reach || ids[k] === components.main || cells.length > components.sizes[components.main] * 0.45) {
          enclosed = false;
          break;
        }
        for (const j of neighboringCells(k, site.n)) {
          if (visited.has(j) || !usable2(j, depth)) continue;
          const [xx, yy] = cellPoint(site, j);
          if (!site.segDry(x, y, xx, yy, depth * 0.5, cell * 0.45)) continue;
          visited.add(j);
          cells.push(j);
        }
      }
      if (!enclosed) return [];
      if (cells.length < 5 || cells.length * cell * cell < 5e3) continue;
      const fringe: Set<number> = new Set(cells);
      for (const k of cells) for (const j of neighboringCells(k, site.n)) {
        if (fringe.has(j) || ids[j] === components.main || !usable2(j, 3)) continue;
        const a = cellPoint(site, k), b = cellPoint(site, j);
        if (site.segDry(...a, ...b, 2, cell * 0.4)) fringe.add(j);
      }
      return [...fringe];
    }
    return [];
  }
  function naturalBridgeLand(site: any, g: any, components: any, maxSlope: number, builtR: number, worldSpans: any[], oneBank: boolean = false): any {
    const { ids, main, sizes } = components;
    if (main < 0 || !sizes.length || !worldSpans.length) return null;
    const cell = site.cell, reach = Math.min(500, Math.max(160, builtR * 0.56));
    let mask: any = null;
    for (const { a, b, hit } of riverBridges(site, g).crossings) {
      if (!worldSpans.some((p: any) => distPtSeg(...(hit as [number, number]), p[0], p[1], p[2], p[3]) < 3)) continue;
      const banks = [roadside(site, g, a, ids), roadside(site, g, b, ids)], home = banks.findIndex((q) => q.district === main);
      if (home < 0) continue;
      const far = banks[1 - home], id = far.district, landing = home === 0 ? b : a, point = [g.x[landing], g.y[landing]];
      if (id === main || id < 0 && !oneBank) continue;
      let cells: any;
      if (id < 0) {
        cells = boundedBasin(site, far, components, point, reach, maxSlope);
      } else {
        if (sizes[id] > sizes[main] * 0.5 || sizes[id] < 4 || sizes[id] * cell * cell < 3500) continue;
        cells = [];
        for (let k = 0; k < ids.length; k++) if (ids[k] === id) {
          const [x, y] = cellPoint(site, k);
          if (Math.hypot(x - point[0], y - point[1]) <= reach) cells.push(k);
        }
        if (cells.length < sizes[id] * 0.7) continue;
      }
      if (cells.length < 4 || cells.length * cell * cell < 3500) continue;
      const vertices: number[] = [], center = [0, 0], used: Set<number> = new Set(cells);
      for (const k of cells) {
        const [x, y] = cellPoint(site, k);
        center[0] += x;
        center[1] += y;
        if (neighboringCells(k, site.n).some((j) => !used.has(j))) vertices.push(x, y);
      }
      center[0] /= cells.length;
      center[1] /= cells.length;
      if (!shelteredBankFootprint(site, center, vertices, cells.length * cell * cell, hit, maxSlope)) continue;
      mask ??= new Uint8Array(ids.length);
      for (const k of cells) mask[k] = 1;
    }
    return mask;
  }

