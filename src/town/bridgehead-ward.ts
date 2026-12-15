  // 星球推演 · 城市生成器源码/src/bridgehead-ward.ts
  var at = (p: any, i: number): [number, number] => [p[i], p[i + 1]];
  var node = (g: any, n: number): [number, number] => [g.x[n], g.y[n]];
  var distance2 = (a: any, b: any): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
  var vertex2 = (p: any, x: number, y: number): number => distPolySeg(p, x, y, x, y);
  function windowAround(bounds: any, pad: number, maxCells: number): any {
    const [l, t, r, b] = bounds, span = Math.max(r - l, b - t) + 2 * pad, cell = Math.max(3, span / maxCells);
    return { x: l - pad, y: t - pad, cell, n: Math.ceil(span / cell) + 2 };
  }
  function paint(mask: any, w: any, p: any): void {
    rasterPoly(mask, w.n, w.cell, 0, Float64Array.from(p, (v: number, i: number) => v - (i % 2 ? w.y : w.x)), 1);
  }
  function rings(field: any, w: any): any[] {
    return marching(field, w.n, 0.5).map((r) => {
      const contour = douglas(r, 0.8).slice(0, -2);
      return contour.map((v: number, i: number) => (i % 2 ? w.y : w.x) + v * w.cell);
    }).filter((r: any[]) => r.length >= 8 && isSimple(r));
  }
  var physicalBanks: WeakMap<any, any> = /* @__PURE__ */ new WeakMap();
  function existingLandRings({ site, fort }: any): any {
    let result = physicalBanks.get(fort);
    if (result) return result;
    const w = windowAround(bbox(fort.poly), 10, 380), dry3 = new Uint8Array(w.n * w.n);
    paint(dry3, w, fort.poly);
    for (let k = 0; k < dry3.length; k++) if (dry3[k] && site.wet(w.x + k % w.n * w.cell, w.y + Math.floor(k / w.n) * w.cell, 1.4)) dry3[k] = 0;
    result = rings(dry3, w);
    physicalBanks.set(fort, result);
    return result;
  }
  function landRoutes(o: any): any {
    const g = o.g, limit = Math.max(150, Math.min(360, o.builtR * 0.42));
    const lengths = new Float64Array(g.nodeCount).fill(Infinity), heap = lfHeap(2 * g.ea.length + 2);
    lengths[o.far] = 0;
    heap.push(o.far, 0);
    while (heap.size()) {
      const d = heap.topV(), n = heap.pop();
      if (d !== lengths[n]) continue;
      for (const e of g.adj[n]) {
        if (!g.alive[e] || g.ebridge[e]) continue;
        const m = g.other(e, n), a = node(g, n), b = node(g, m), length = distance2(a, b), nd = d + length;
        if (nd > limit || nd >= lengths[m] || !o.site.segDry(...a, ...b, 0, 6)) continue;
        lengths[m] = nd;
        heap.push(m, nd);
      }
    }
    return (point: any, e: number): number => {
      const a = g.ea[e], b = g.eb[e], p = node(g, a), q = node(g, b);
      const first = lengths[a] + distance2(p, point), second = lengths[b] + distance2(q, point);
      const result = Math.min(first, second);
      if (result > limit || !o.site.segDry(...first <= second ? p : q, ...point, 0, 6)) return Infinity;
      return result;
    };
  }
  function parcelAnchor(b: any, ring: any, site: any): any {
    const inside = (p: any): boolean => pointInPoly(...(p as [number, number]), b.poly) && pointInPoly(...(p as [number, number]), ring) && !site.wet(...p, 1);
    const c = centroid(b.poly);
    if (inside(c)) return c;
    for (let i = 0; i < b.poly.length; i += 2) {
      const a = at(b.poly, (i - 2 + b.poly.length) % b.poly.length), v = at(b.poly, i), z = at(b.poly, (i + 2) % b.poly.length);
      for (const t of [0.25, 0.1, 0.03]) {
        const p = [v[0] + (a[0] + z[0] - 2 * v[0]) * t, v[1] + (a[1] + z[1] - 2 * v[1]) * t];
        if (inside(p)) return p;
      }
    }
    return null;
  }
  function residentialQuarter(lots: any[]): boolean {
    return lots.length >= 4 && lots.filter((b: any) => !b.suburb && !b.riverFrontage).length >= 2;
  }
  function quarterCenter(ring: any, lots: any[], site: any): any {
    const target = centroid(ring);
    const seats = lots.map((b: any) => ({ b, xy: parcelAnchor(b, ring, site) })).filter((s: any) => s.xy !== null);
    seats.sort((a: any, b: any) => distance2(a.xy, target) - distance2(b.xy, target) || b.b.area - a.b.area);
    return seats[0]?.xy;
  }
  function markQuarter(ring: any, lots: any[], gates: any[], addedGateCount: number, reused: boolean, center: any): any {
    for (const b of lots) b.daughterCity = true;
    return {
      ring: Float32Array.from(ring),
      center,
      gate: gates[0],
      gates,
      blockCount: lots.length,
      parcelIds: lots.map((b) => b.id),
      addedGateCount,
      reusedWalls: reused
    };
  }
  function gateFits(o: any, e: number, point: any, width: number): boolean {
    const f = gateFeature(o.g, e, point, width), s = f.s, r = f.passageWidth / 2 + s * 0.5, ux = Math.cos(f.ang), uy = Math.sin(f.ang);
    const footprint2: any = Float32Array.from([[-s * 0.5, -r], [s * 0.5, -r], [s * 0.5, r], [-s * 0.5, r]].flatMap(([u, v]: any) => [point[0] + ux * u - uy * v, point[1] + uy * u + ux * v]));
    if (!o.site.polyDry(footprint2, 0.5, 2)) return false;
    const [l, t, rr, b] = bbox(footprint2);
    return !o.blocks.some((lot: any) => lot.bbox[0] < rr && lot.bbox[2] > l && lot.bbox[1] < b && lot.bbox[3] > t && (pointInPoly(...at(lot.poly, 0), footprint2) || [0, 2, 4, 6].some((i) => distPolySeg(lot.poly, ...at(footprint2, i), ...at(footprint2, (i + 2) % 8)) < 0.25)));
  }
  function gateFeature(g: any, e: number, point: any, wallW: number): any {
    const a = g.ea[e], b = g.eb[e];
    return {
      kind: "gatehouse",
      x: point[0],
      y: point[1],
      ang: Math.atan2(g.y[b] - g.y[a], g.x[b] - g.x[a]),
      s: Math.max(7, wallW * 1.65),
      passageWidth: g.ew[e] + 1.4,
      daughterGate: true
    };
  }
  function landingGate(o: any, ring: any, routes: any, width: number): any {
    const { g } = o, far = node(g, o.far);
    const outgoing = g.adj[o.far].filter((e: number) => g.alive[e] && !g.ebridge[e]).sort((a: number, b: number) => g.ecls[a] - g.ecls[b]);
    let landing: any = null;
    for (const e of outgoing) {
      const other = node(g, g.other(e, o.far)), len = distance2(far, other);
      for (const d of [9, 15, 23, 5, 31]) {
        const t = Math.min(0.85, d / Math.max(1, len));
        const point: [number, number] = [far[0] + (other[0] - far[0]) * t, far[1] + (other[1] - far[1]) * t];
        if (!pointInPoly(...point, ring) || !Number.isFinite(routes(point, e)) || !gateFits(o, e, point, width)) continue;
        landing = { e, point };
        break;
      }
      if (landing) break;
    }
    return landing;
  }
  function standingCurtain(fort: any, site: any, rim: any, river: any): any {
    const margin = Math.max(13, fort.wallW + 5), segments: any[] = [], ends: any[] = [];
    let protectedLength = 0;
    for (const wall of fort.walls) {
      if (wall.kind !== "main" || wall.closed || wall.pts.length < 4) continue;
      const line = new LfLine(wall.pts);
      const step2 = Math.max(12, Math.min(23, line.length / 8)), count2 = Math.max(2, Math.ceil(line.length / step2));
      let near = 0;
      for (let i = 0; i < count2; i++) {
        const [x, y] = line.at(line.length * (i + 0.5) / count2);
        if (rim.near(x, y, margin)) near++;
      }
      if (near / count2 < 0.84) continue;
      segments.push(line);
      protectedLength += line.length * near / count2;
      for (const pt of [at(wall.pts, 0), at(wall.pts, wall.pts.length - 2)]) {
        if (rim.near(...pt, margin) && river.near(...pt, margin) && site.riverWidthAt(...pt) >= 12 && !ends.some((other: any) => distance2(pt, other) < margin * 2)) ends.push(pt);
      }
    }
    if (ends.length < 2 || protectedLength < Math.max(65, rim.length * 0.21)) return null;
    const count = Math.max(12, Math.ceil(rim.length / 12)), step = rim.length / count;
    let open = 0, longest = 0, total = 0, wrappedPrefix = 0;
    for (let i = 0; i < count; i++) {
      const [x, y] = rim.at(step * (i + 0.5));
      if (site.wet(x, y, margin) || segments.some((line: any) => line.near(x, y, margin))) {
        open = 0;
        continue;
      }
      open += step;
      total += step;
      longest = Math.max(longest, open);
      if (i * step <= wrappedPrefix + 1e-6) wrappedPrefix += step;
    }
    if (total > rim.length * 0.12 || Math.max(longest, open + wrappedPrefix) > Math.max(45, margin * 3.4)) return null;
    return { reusedWallLength: Math.round(protectedLength), shoreTermini: ends };
  }
  function existingQuarter(o: any, routes: any, river: any): any {
    const { fort, g, site, candidates } = o, far = node(g, o.far), home = node(g, o.home);
    if (!river || fort.wall !== "follow" || !candidates.some((b: any) => fort.inside(...centroid(b.poly)))) return null;
    const motherArea = Math.abs(area(fort.poly));
    for (const ring of existingLandRings(o)) {
      if (pointInPoly(...home, ring) || vertex2(ring, ...far) > Math.max(30, o.streetWidth * 3) || Math.abs(area(ring)) > motherArea * 0.76) continue;
      const lots = candidates.filter((b: any) => pointInPoly(...(centroid(b.poly) as [number, number]), ring));
      if (!residentialQuarter(lots)) continue;
      const rim = new LfLine([...ring, ring[0], ring[1]]);
      const curtain = standingCurtain(fort, site, rim, river);
      if (!curtain) continue;
      const center = quarterCenter(ring, lots, site);
      if (!center) continue;
      const entries = fort.gates.flatMap((gt: any) => {
        if (!rim.near(gt.x, gt.y, Math.max(15, fort.wallW + 4))) return [];
        const point: [number, number] = [gt.x, gt.y];
        const edges = g.edgesNear(gt.x - 12, gt.y - 12, gt.x + 12, gt.y + 12).filter((e: number) => !g.ebridge[e] && distPtSeg(...point, ...node(g, g.ea[e]), ...node(g, g.eb[e])) <= g.ew[e] / 2 + 1);
        if (!edges.length) return [];
        return [{ point, walk: Math.min(...edges.map((e: number) => routes(point, e))) }];
      }).sort((a: any, b: any) => a.walk - b.walk);
      const gates = entries.map((q: any) => q.point);
      let added = 0;
      if (!entries.length || entries[0].walk > Math.max(35, Math.min(60, o.streetWidth * 3))) {
        const landing = landingGate(o, ring, routes, fort.wallW * 0.74);
        if (!landing) continue;
        const nearGate = fort.features.find((f: any) => f.kind === "gatehouse" && distance2([f.x, f.y], landing.point) < 8 && distPtSeg(f.x, f.y, ...node(g, g.ea[landing.e]), ...node(g, g.eb[landing.e])) < 2);
        if (nearGate) gates.unshift([nearGate.x, nearGate.y]);
        else {
          fort.features.push(gateFeature(g, landing.e, landing.point, fort.wallW * 0.74));
          gates.unshift(landing.point);
          added++;
        }
      }
      return { ...markQuarter(ring, lots, gates, added, true, center), ...curtain };
    }
    return null;
  }
  function crossingRiver(o: any, crossing: any = o.crossing): any {
    let channel: any = null, best = Infinity;
    for (const water3 of o.site.rivers) {
      if (!water3?.length) continue;
      const pts: number[] = [];
      let width2 = 0;
      for (let i = 0; i < water3.length; i += 3) {
        pts.push(water3[i], water3[i + 1]);
        width2 = Math.max(width2, water3[i + 2]);
      }
      const line2 = new LfLine(pts), q = line2.near(...(crossing as [number, number]), Math.max(width2, 8));
      if (q && q.d < best) {
        channel = { line: line2, width: width2 };
        best = q.d;
      }
    }
    if (!channel) return null;
    const { line, width } = channel;
    const near = (x: number, y: number, margin: number): boolean => {
      const q = line.near(x, y, width / 2 + margin + 5);
      return !!q && q.d <= o.site.riverWidthAt(x, y) / 2 + margin + 3 && o.site.riverDist(x, y) <= margin;
    };
    const tip = (point: number[], radius: number): any => {
      const q = line.near(...point, width / 2 + 28);
      if (!q) return null;
      const [cx, cy] = line.at(q.s);
      if (!o.site.wet(cx, cy, radius) || o.site.wet(...point, radius)) return null;
      let dry3 = 0, wet = 1;
      for (let i = 0; i < 12; i++) {
        const t = (dry3 + wet) / 2, x = point[0] + (cx - point[0]) * t, y = point[1] + (cy - point[1]) * t;
        if (o.site.wet(x, y, radius)) wet = t;
        else dry3 = t;
      }
      return [point[0] + (cx - point[0]) * dry3, point[1] + (cy - point[1]) * dry3];
    };
    return { near, tip };
  }
  function waterfront(line: any, onBank: any, margin: number, focus?: any): any {
    const L = line.length, count = Math.max(8, Math.ceil(L / 3)), step = L / count;
    const test = (s: number): boolean => {
      const [x, y] = line.at((s % L + L) % L);
      return onBank(x, y, margin);
    };
    const flags = Array.from({ length: count }, (_: any, i: number) => test((i + 0.5) * step));
    const begin = flags.indexOf(false);
    if (begin < 0) return null;
    let run = 0, longest = 0, last = 0;
    for (let k = 1; k <= count; k++) {
      if (flags[(begin + k) % count]) {
        run++;
        if (run > longest) {
          longest = run;
          last = begin + k;
        }
      } else run = 0;
    }
    if (focus !== void 0) {
      const anchor = Math.floor(focus / step) % count;
      if (!flags[anchor]) return null;
      let lo = anchor, hi = anchor;
      while (hi - lo < count - 1 && flags[(hi + 1) % count]) hi++;
      while (hi - lo < count - 1 && flags[(lo - 1 + count) % count]) lo--;
      last = hi;
      longest = hi - lo + 1;
    }
    if (longest * step < 32 || longest > count * 0.82) return null;
    const refine = (s: number, enter: boolean): number => {
      let l = s - step * 0.5, r = s + step * 0.5;
      for (let k = 0; k < 8; k++) {
        const m = (l + r) / 2;
        if (test(m) === enter) r = m;
        else l = m;
      }
      return (l + r) / 2;
    };
    const start = (refine((last - longest + 1) * step, true) % L + L) % L, endLength = refine((last + 1) * step, false) - refine((last - longest + 1) * step, true);
    const end = start + endLength, point = (s: number): any => line.at(s % L).slice(0, 2);
    const termini = [point(start), point(end)];
    if (distance2(termini[0], termini[1]) < 22) return null;
    return { start, end, termini, covers: (s: number): boolean => (s - start + L) % L <= end - start };
  }
  function solidCurtains(line: any, holes: any, width: number): any {
    const L = line.length, ordered = holes.flatMap(([a, b]: any) => [-2 * L, -L, 0, L, 2 * L].map((shift: number) => [a + shift, b + shift])).sort((a: any, b: any) => a[0] - b[0]);
    const merged: any[] = [];
    for (const cut of ordered) {
      const prev = merged[merged.length - 1];
      if (prev && cut[0] <= prev[1]) prev[1] = Math.max(prev[1], cut[1]);
      else merged.push(cut);
    }
    const pieces: any[] = [];
    for (let i = 1; i < merged.length; i++) {
      const start = merged[i - 1][1], end = merged[i][0];
      if (start < 0 || start >= L || end - start < 0.01) continue;
      if (end - start < width * 1.4) return null;
      const atS = (s: number): any => line.at((s % L + L) % L).slice(0, 2);
      const pts = atS(start);
      for (const shift of [0, L]) for (let k = 0; k < line.acc.length - 1; k++) {
        const s = line.acc[k] + shift;
        if (s > start && s < end) pts.push(line.P[2 * k], line.P[2 * k + 1]);
      }
      pts.push(...atS(end));
      pieces.push(Float32Array.from(pts));
    }
    return pieces.length ? pieces : null;
  }
  function thresholds(g: any, line: any, width: number, fronts: any[]): any {
    const list: any[] = [];
    for (let i = 2; i < line.P.length; i += 2) {
      const a = at(line.P, i - 2), b = at(line.P, i), len = distance2(a, b);
      for (const e of g.edgesNear(Math.min(a[0], b[0]) - 1, Math.min(a[1], b[1]) - 1, Math.max(a[0], b[0]) + 1, Math.max(a[1], b[1]) + 1)) {
        const p = node(g, g.ea[e]), q = node(g, g.eb[e]), hit = segX(...a, ...b, ...p, ...q);
        if (!hit) continue;
        const pt = [a[0] + (b[0] - a[0]) * hit[0], a[1] + (b[1] - a[1]) * hit[0]];
        const s = line.acc[i / 2 - 1] + len * hit[0];
        if (fronts.some((front: any) => front.covers(s)) || list.some((h: any) => distance2(h.point, pt) < 2)) continue;
        const sin = Math.abs((b[0] - a[0]) * (q[1] - p[1]) - (b[1] - a[1]) * (q[0] - p[0])) / (len * distance2(p, q));
        if (sin < 0.28 || g.ebridge[e]) return null;
        list.push({ point: pt, edge: e, s, gap: (g.ew[e] / 2 + width / 2 + 1.2) / sin });
      }
    }
    if (!list.length && !fronts.length || list.length > 10) return null;
    const holes = list.map((h: any) => [h.s - h.gap, h.s + h.gap]);
    for (const front of fronts) holes.push([front.start, front.end]);
    const pieces = solidCurtains(line, holes, width);
    return pieces ? { line, list, pieces } : null;
  }
  function dryIsland(w: any, site: any, closest: any, maxArea: number): any {
    const n = w.n, mask = new Uint8Array(n * n);
    const xy = (k: number): number[] => [w.x + k % n * w.cell, w.y + Math.floor(k / n) * w.cell];
    const start = Math.round((closest[1] - w.y) / w.cell) * n + Math.round((closest[0] - w.x) / w.cell), queue2 = [start];
    mask[start] = 1;
    for (let i = 0; i < queue2.length; i++) {
      const k = queue2[i], a = xy(k);
      if (queue2.length * w.cell * w.cell > maxArea) return { open: true };
      if (k < n || k >= n * (n - 1) || k % n === 0 || k % n === n - 1) return { open: true };
      for (const j of [k - n, k - 1, k + 1, k + n]) {
        if (mask[j]) continue;
        const b = xy(j);
        if (site.wet(...b, 0)) {
          mask[j] = 2;
          continue;
        }
        if (!site.segDry(...a, ...b, 0, w.cell * 0.46)) continue;
        mask[j] = 1;
        queue2.push(j);
      }
    }
    const island = rings(Uint8Array.from(mask, (v: number) => Number(v === 1)), w).find((r: any) => pointInPoly(...(closest as [number, number]), r));
    return { open: false, island };
  }
  function waterEnclosedQuarter(o: any): any {
    const { g, site, fort, candidates } = o, far = node(g, o.far), home = node(g, o.home);
    if (!residentialQuarter(candidates) || !candidates.some((b2: any) => !fort.inside(...centroid(b2.poly)))) return null;
    const bounds = [
      Math.min(...candidates.map((b2: any) => b2.bbox[0])),
      Math.min(...candidates.map((b2: any) => b2.bbox[1])),
      Math.max(...candidates.map((b2: any) => b2.bbox[2])),
      Math.max(...candidates.map((b2: any) => b2.bbox[3]))
    ];
    const closest = candidates.map((b2: any) => centroid(b2.poly)).filter((p: any) => !site.wet(...p, 1)).sort((a: any, b2: any) => distance2(a, far) - distance2(b2, far))[0];
    if (!closest) return null;
    const maxArea = Math.abs(area(fort.poly)) * 0.66;
    let w = windowAround(bounds, Math.max(65, Math.min(200, o.builtR * 0.25)), 320);
    let trace = dryIsland(w, site, closest, maxArea);
    if (trace.open) {
      w = windowAround(bounds, Math.max(650, Math.min(1e3, o.builtR * 0.9)), 550);
      trace = dryIsland(w, site, closest, maxArea);
    }
    const island = trace.island;
    if (!island || pointInPoly(...home, island) || vertex2(island, ...far) > w.cell * 2 || Math.abs(area(island)) > Math.abs(area(fort.poly)) * 0.66) return null;
    const lots = candidates.filter((b2: any) => pointInPoly(...(centroid(b2.poly) as [number, number]), island));
    if (!residentialQuarter(lots) || lots.length < candidates.length * 0.55 || lots.reduce((sum: number, b2: any) => sum + b2.area, 0) < Math.abs(area(island)) * 0.115) return null;
    const perimeter2 = new LfLine([...island, island[0], island[1]]);
    const outside = Math.sign(area(island));
    for (let s = 0; s < perimeter2.length; s += Math.min(3, w.cell)) {
      const [x, y, tx, ty] = perimeter2.at(s);
      if (![0.7, 1.4, 2.3].some((scale) => site.wet(x + outside * ty * w.cell * scale, y - outside * tx * w.cell * scale, 0))) return null;
    }
    const [l, t, r, b] = bbox(island), visited: Set<number> = /* @__PURE__ */ new Set(), landings: Map<number, any> = /* @__PURE__ */ new Map();
    for (const edge of g.edgesNear(l - w.cell, t - w.cell, r + w.cell, b + w.cell)) {
      const a = node(g, g.ea[edge]), z = node(g, g.eb[edge]), inside = pointInPoly(...a, island);
      if (inside === pointInPoly(...z, island)) continue;
      if (!g.ebridge[edge]) {
        if (site.segDry(...a, ...z, 0, 2)) return null;
        continue;
      }
      if (visited.has(edge)) continue;
      const queue2 = [edge], ends: Set<number> = /* @__PURE__ */ new Set();
      let channel = false;
      visited.add(edge);
      for (let i = 0; i < queue2.length; i++) {
        const e = queue2[i];
        channel ||= site.riverCrossings(...node(g, g.ea[e]), ...node(g, g.eb[e])).some((p: any) => p.w >= 12 && site.waterKindAt(p.x, p.y) === 3);
        for (const n2 of [g.ea[e], g.eb[e]]) for (const next of g.adj[n2]) {
          if (!g.alive[next]) continue;
          if (!g.ebridge[next]) {
            ends.add(n2);
            continue;
          }
          if (!visited.has(next)) {
            visited.add(next);
            queue2.push(next);
          }
        }
      }
      const inner = [...ends].filter((n2: number) => pointInPoly(...node(g, n2), island));
      if (!channel || inner.length !== 1 || ends.size !== 2) return null;
      const n = inner[0], deck = g.adj[n].find((e: number) => g.alive[e] && g.ebridge[e]);
      if (deck === void 0) return null;
      landings.set(n, deck);
    }
    if (!landings.has(o.far) || !landings.size) return null;
    const center = quarterCenter(island, lots, site);
    if (!center) return null;
    const width = Math.max(3.2, Math.min(6, fort.wallW * 0.72)), entries: any[] = [];
    for (const [n, deck] of [...landings].sort(([a]: any, [b2]: any) => Number(b2 === o.far) - Number(a === o.far))) {
      const origin = node(g, n), option = { ...o, far: n }, roads = g.adj[n].filter((e: number) => g.alive[e] && !g.ebridge[e]);
      const gate = gateFits(o, deck, origin, width) ? { e: deck, point: origin } : roads.length === 1 ? landingGate(option, island, landRoutes(option), width) : null;
      if (!gate) return null;
      entries.push(gate);
    }
    for (const { point, e } of entries) fort.features.push(gateFeature(g, e, point, width));
    return { ...markQuarter(island, lots, entries.map((q) => q.point), entries.length, false, center), waterEnclosed: true };
  }
  function buildBridgeheadWard(o: any): any {
    if (o.candidates.length < 2) return null;
    const routes = landRoutes(o), river = crossingRiver(o);
    const standing = existingQuarter(o, routes, river);
    if (standing) return standing;
    const island = waterEnclosedQuarter(o);
    if (island) return island;
    const { site, g, fort, candidates, blocks } = o, far = node(g, o.far), home = node(g, o.home);
    const targets = candidates.filter((p: any) => !fort.inside(...centroid(p.poly)));
    if (targets.length < 2) return null;
    const bounds = [
      Math.min(...targets.map((b: any) => b.bbox[0])),
      Math.min(...targets.map((b: any) => b.bbox[1])),
      Math.max(...targets.map((b: any) => b.bbox[2])),
      Math.max(...targets.map((b: any) => b.bbox[3]))
    ];
    const w = windowAround(bounds, 70, 320), mask = new Uint8Array(w.n * w.n);
    for (const b of targets) paint(mask, w, b.face || b.poly);
    const reach = lfDist(mask, w.n, w.n, w.cell), width = Math.max(3.2, Math.min(6, fort.wallW * 0.72));
    const near = blocks.filter((b: any) => b.bbox[0] < bounds[2] + 65 && b.bbox[2] > bounds[0] - 65 && b.bbox[1] < bounds[3] + 65 && b.bbox[3] > bounds[1] - 65);
    const passable = new Uint8Array(mask.length), onBank: any = river?.near;
    for (let k = 0; k < reach.length; k++) {
      if (reach[k] > 49) continue;
      const x = w.x + k % w.n * w.cell, y = w.y + Math.floor(k / w.n) * w.cell;
      const tight = width / 2 + w.cell * 1.5;
      if (site.slopeAt(x, y) > o.maxSlope * 1.55 || fort.inside(x, y)) continue;
      if (site.wet(x, y, tight) && (!onBank?.(x, y, tight) || site.wet(x, y, 1.4))) continue;
      passable[k] = 1;
    }
    const groups = rings(Uint8Array.from(reach, (d: any, k: number) => Number(passable[k] && d <= Math.max(10, Math.min(18, o.streetWidth * 1.65)))), w).map((r: any) => new Set(targets.filter((b: any) => pointInPoly(...(centroid(b.poly) as [number, number]), r))));
    const minLots = Math.min(4, targets.length);
    if (!groups.some((group) => group.size >= minLots)) return null;
    for (const pad of [18, 29, 11, 43]) {
      const field = Uint8Array.from(passable, (v: number, k: number) => Number(v && reach[k] <= pad));
      const options = rings(field, w).map((ring: any) => ({ ring, lots: targets.filter((b: any) => pointInPoly(...(centroid(b.poly) as [number, number]), ring)) })).filter((q: any) => q.lots.length >= minLots && groups.some((group: any) => q.lots.filter((b: any) => group.has(b)).length >= Math.max(minLots, Math.ceil(q.lots.length * 0.65))) && vertex2(q.ring, ...far) < Math.max(90, Math.min(260, o.builtR * 0.28)) && !pointInPoly(...home, q.ring)).sort((a: any, b: any) => b.lots.length - a.lots.length || vertex2(a.ring, ...far) - vertex2(b.ring, ...far));
      for (const { ring, lots } of options) {
        if (!residentialQuarter(lots)) continue;
        if (Math.abs(area(ring)) > Math.abs(area(fort.poly)) * 0.7) continue;
        const line = new LfLine([...ring, ring[0], ring[1]]);
        const margin = width / 2 + w.cell * 1.65 + 1.2;
        const fronts: any[] = [], waters: any[] = [];
        const primary = river ? waterfront(line, river.near, margin) : null;
        if (primary && river) {
          fronts.push(primary);
          waters.push(river);
        }
        const [l, t, r, b] = bbox(ring);
        for (const e of g.edgesNear(l, t, r, b)) {
          if (!g.ebridge[e]) continue;
          const a = node(g, g.ea[e]), z = node(g, g.eb[e]);
          const contact = line.near(...a, margin * 2) || line.near(...z, margin * 2);
          if (!contact || fronts.some((front: any) => front.covers(contact.s))) continue;
          for (const water3 of site.riverCrossings?.(...a, ...z) || []) {
            if (water3.w < 12) continue;
            const arm = crossingRiver(o, [water3.x, water3.y]), front = arm && waterfront(line, arm.near, margin, contact.s);
            if (!arm || !front || fronts.some((q: any) => q.covers(front.start) || q.covers(front.end) || front.covers(q.start))) continue;
            fronts.push(front);
            waters.push(arm);
            break;
          }
        }
        const hit = thresholds(g, line, width, fronts);
        if (!hit) continue;
        let joined = 0;
        for (let f = 0; f < fronts.length; f++) {
          const front = fronts[f], water3 = waters[f];
          for (let k = 0; k < front.termini.length; k++) {
            const seam = front.termini[k], tip = water3.tip(seam, width * 0.55);
            if (!tip) continue;
            for (let i = 0; i < hit.pieces.length; i++) {
              const pts = hit.pieces[i];
              if (distance2(at(pts, 0), seam) < 0.05) hit.pieces[i] = Float32Array.from([...tip, ...pts]);
              else if (distance2(at(pts, pts.length - 2), seam) < 0.05) hit.pieces[i] = Float32Array.from([...pts, ...tip]);
              else continue;
              front.termini[k] = tip;
              joined++;
              break;
            }
          }
        }
        if (joined !== fronts.length * 2) continue;
        const entries = hit.list.map((h: any) => ({ h, walk: routes(h.point, h.edge) })).sort((a: any, b2: any) => a.walk - b2.walk);
        const landing = primary && vertex2(ring, ...far) < Math.max(26, o.streetWidth * 3) && (!entries.length || entries[0].walk > 35) ? landingGate(o, ring, routes, width) : null;
        if (!landing && !Number.isFinite(entries[0]?.walk) || !hit.list.every((h: any) => gateFits(o, h.edge, h.point, width))) continue;
        if (primary && vertex2(ring, ...far) < Math.max(26, o.streetWidth * 3) && !landing && entries[0]?.walk > 60) continue;
        const center = quarterCenter(ring, lots, site);
        if (!center) continue;
        let safe = true;
        for (const pts of hit.pieces) for (let i = 2; i < pts.length && safe; i += 2) {
          const a = at(pts, i - 2), b2 = at(pts, i), l2 = Math.min(a[0], b2[0]) - width, r2 = Math.max(a[0], b2[0]) + width, t2 = Math.min(a[1], b2[1]) - width, z = Math.max(a[1], b2[1]) + width;
          if (!site.segDry(...a, ...b2, width / 2, 2.5)) safe = false;
          if (near.some((q: any) => q.bbox[0] < r2 && q.bbox[2] > l2 && q.bbox[1] < z && q.bbox[3] > t2 && distPolySeg(q.poly, ...a, ...b2) < width / 2 + 0.7)) safe = false;
          if (fort.mask.some(([x, y, xx, yy, pad2]: any) => Math.min(x, xx) - pad2 < r2 && Math.max(x, xx) + pad2 > l2 && Math.min(y, yy) - pad2 < z && Math.max(y, yy) + pad2 > t2 && distSegSeg(...a, ...b2, x, y, xx, yy) < pad2 + width / 2)) safe = false;
          if (g.edgesNear(l2 - 14, t2 - 14, r2 + 14, z + 14).some((e: number) => distSegSeg(...a, ...b2, ...node(g, g.ea[e]), ...node(g, g.eb[e])) < width / 2 + g.ew[e] / 2 + 0.25)) safe = false;
        }
        if (!safe) continue;
        for (const pts of hit.pieces) {
          fort.walls.push({ pts, w: width, closed: false, kind: "daughter" });
          for (let i = 2; i < pts.length; i += 2) fort.mask.push([...at(pts, i - 2), ...at(pts, i), width / 2 + 1]);
        }
        if (landing) fort.features.push(gateFeature(g, landing.e, landing.point, width));
        for (const gate of hit.list) fort.features.push(gateFeature(g, gate.edge, gate.point, width));
        for (let s = 42; s < hit.line.length; s += 95) {
          const [x, y, dx, dy] = hit.line.at(s);
          if (fronts.some((front: any) => front.covers(s)) || hit.list.some((h: any) => distance2(h.point, [x, y]) < h.gap + width * 1.5) || site.wet(x, y, width * 0.8) || g.edgesNear(x - 14, y - 14, x + 14, y + 14).some((e: number) => distPtSeg(x, y, ...node(g, g.ea[e]), ...node(g, g.eb[e])) < width * 0.74 + g.ew[e] / 2) || near.some((p: any) => x > p.bbox[0] - width && x < p.bbox[2] + width && y > p.bbox[1] - width && y < p.bbox[3] + width && vertex2(p.poly, x, y) < width)) continue;
          fort.towers.push(x, y, width * 0.84, Number(o.culture === "east"), Math.atan2(dy, dx));
        }
        const gates = entries.map((q: any) => q.h.point);
        if (landing) gates.unshift(landing.point);
        return { ...markQuarter(ring, lots, gates, gates.length, false, center), shoreTermini: fronts.flatMap((f) => f.termini) };
      }
    }
    return null;
  }

