  // 星球推演 · 城市生成器源码/src/seat-site.ts
  function streetGates(ring: any, g: any, site: any, width: number, primary?: any, court2?: any): any[] {
    const gates: any[] = [];
    for (let i = 0; i < ring.length; i += 2) {
      const j = (i + 2) % ring.length, dx = ring[j] - ring[i], dy = ring[j + 1] - ring[i + 1];
      const length = Math.hypot(dx, dy);
      if (length < width * 1.4) continue;
      const x = (ring[i] + ring[j]) / 2, y = (ring[i + 1] + ring[j + 1]) / 2;
      const nx = dy / length, ny = -dx / length;
      if (primary && (Math.hypot(x - primary.x, y - primary.y) < Math.max(26, width * 2.5) || Math.abs(nx * Math.cos(primary.ang) + ny * Math.sin(primary.ang)) > 0.86)) continue;
      const courtX = x - nx * width, courtY = y - ny * width;
      if (!pointInPoly(courtX, courtY, court2 ?? ring)) continue;
      let best: any = null;
      for (const e of g.edgesNear(x - 44, y - 44, x + 44, y + 44)) {
        if (!g.alive[e] || g.ebridge[e]) continue;
        const a = g.ea[e], b = g.eb[e];
        const t = projSeg(x, y, g.x[a], g.y[a], g.x[b], g.y[b]);
        const rx = g.x[a] + t * (g.x[b] - g.x[a]), ry = g.y[a] + t * (g.y[b] - g.y[a]);
        const d = Math.hypot(rx - x, ry - y);
        if (d > 45 || (rx - x) * nx + (ry - y) * ny < d * 0.6) continue;
        if (!primary && !site.segDry(rx, ry, courtX, courtY, 1, 3)) continue;
        if (primary) {
          if (pointInPoly(rx, ry, ring) || Math.hypot(rx - primary.access[0], ry - primary.access[1]) < 24 || !site.segDry(rx, ry, x, y, 1, 3) || !site.segDry(x, y, courtX, courtY, 1, 3)) continue;
          let crosses = false;
          for (let k = 0; k < ring.length; k += 2) {
            if (k === i) continue;
            const next = (k + 2) % ring.length;
            if (segX(rx, ry, x, y, ring[k], ring[k + 1], ring[next], ring[next + 1], 1e-6) || segX(x, y, courtX, courtY, ring[k], ring[k + 1], ring[next], ring[next + 1], 1e-6)) {
              crosses = true;
              break;
            }
          }
          if (crosses) continue;
        }
        const score = d + g.ecls[e] * 3;
        if (!best || score < best.score) best = { score, kind: "gatehouse", seatGate: true, x, y, ang: Math.atan2(ny, nx), s: width, access: [rx, ry, x, y, courtX, courtY] };
      }
      if (best) gates.push(best);
    }
    return gates.sort((a, b) => a.score - b.score);
  }
  function castleSideGates(block: any, fort: any, graph: any, site: any, court2?: any): any[] {
    const wall = fort?.walls?.[block.seatWall];
    if (!block.entry || !wall?.closed || wall.kind !== "citadel") return [];
    const primary = fort.features.find((f: any) => f.seatGate && f.access && Math.hypot(f.access[4] - block.entry[0], f.access[5] - block.entry[1]) < 0.01);
    if (!primary) return [];
    return streetGates(wall.pts.slice(0, -2), graph, site, Math.max(8, primary.s * 0.8), primary, court2);
  }
  function vacantSeat(c: any, fort: any, blocks: any[], g: any) {
    const { site, M, p, builtR } = c;
    const range = Math.max(100, builtR * 1.12), walled = fort && fort.wall !== "open";
    let best: any;
    for (const e of g.edgesNear(M[0] - range, M[1] - range, M[0] + range, M[1] + range)) {
      if (!g.alive[e] || g.ebridge[e] || g.ecls[e] > 2) continue;
      const a = g.ea[e], b = g.eb[e], dx = g.x[b] - g.x[a], dy = g.y[b] - g.y[a], len = Math.hypot(dx, dy);
      if (len < 12) continue;
      const ux = dx / len, uy = dy / len;
      for (const t of [0.5, 0.25, 0.75]) for (const side of [-1, 1]) {
        const nx = uy * side, ny = -ux * side, rx = g.x[a] + t * dx, ry = g.y[a] + t * dy;
        const setback = g.ew[e] / 2 + 2.4, x = rx + nx * setback, y = ry + ny * setback;
        const inward = walled && fort.inside(x, y);
        for (const [w, d] of [[28, 20], [22, 16], [18, 14]]) {
          const score = Math.hypot(x - M[0], y - M[1]) + d * 0.6 + g.ecls[e] * 9 + (walled && !inward ? 45 : 0) - w * d * 0.03;
          if (best && score >= best.approach.score) continue;
          const px = ux * side * w / 2, py = uy * side * w / 2, ex = x + nx * d, ey = y + ny * d;
          const poly: any = Float32Array.of(x + px, y + py, x - px, y - py, ex - px, ey - py, ex + px, ey + py);
          if (!site.polyDry(poly, 2, 3)) continue;
          const ix = x + nx * 4, iy = y + ny * 4;
          if (!site.segDry(rx, ry, ix, iy, 0.8, 2) || fort?.crosses(rx, ry, ix, iy)) continue;
          if (poly.some((q: number, i: number) => i % 2 === 0 && (site.slopeAt(q, poly[i + 1]) > p.maxSlope * 1.22 || walled && (fort.inside(q, poly[i + 1]) !== inward || fort.dWall(q, poly[i + 1], fort.wallW + 5) <= fort.wallW / 2 + 3)))) continue;
          const bounds = bbox(poly), [l, b0, r, t0] = bounds;
          if (blocks.some((o) => l < o.bbox[2] && r > o.bbox[0] && b0 < o.bbox[3] && t0 > o.bbox[1] && polysOverlap(poly, o.poly))) continue;
          if (g.edgesNear(l - 16, b0 - 16, r + 16, t0 + 16).some((j: number) => g.alive[j] && j !== e && distPolySeg(poly, g.x[g.ea[j]], g.y[g.ea[j]], g.x[g.eb[j]], g.y[g.eb[j]]) < g.ew[j] / 2 + 2)) continue;
          const block = { id: blocks.length, poly, face: poly, bbox: bounds, area: area(poly), edgeCls: Uint8Array.of(g.ecls[e], 255, 255, 255), density: 0.6, wealth: 0.85 };
          const approach2 = { score, kind: "gatehouse", seatGate: true, x, y, ang: Math.atan2(-ny, -nx), s: 5, access: [rx, ry, x, y, ix, iy] };
          best = { block, approach: approach2 };
        }
      }
    }
    return best;
  }
  function placeSeat(c: any, fort: any, blocks: any[], g: any, labels: any[]): void {
    const role = c.CP.seat;
    if (!role) return;
    const enclosed = role === "palace" || role === "castle";
    const walled = fort && fort.wall !== "open";
    const P2 = c.input.city.population, small = P2 < 1e4;
    const { targetArea, maxArea, imperial } = seatScale(enclosed ? role : "townhall", c.input.city.realm, P2, c.p.builtArea);
    const candidates: any[] = [];
    for (const block of blocks) {
      if (block.village || block.role || ![BLOCK_KIND.res, BLOCK_KIND.market, BLOCK_KIND.harbor].includes(block.kind)) continue;
      const [x, y] = centroidOf(block.poly);
      if (walled && !fort.inside(x, y) || !pointInPoly(x, y, block.poly)) continue;
      const compact2 = 4 * Math.PI * block.area / perimeter(block.poly) ** 2;
      const score = Math.abs(Math.log(block.area / targetArea)) * 2 + Math.hypot(x - c.M[0], y - c.M[1]) / Math.max(80, c.builtR) + (1 - compact2) * 4 + (block.kind === BLOCK_KIND.res ? 0 : 1);
      candidates.push({ block, x, y, score });
    }
    candidates.sort((a, b) => a.score - b.score || a.block.id - b.block.id);
    const minFootprint = enclosed ? 900 : 450;
    const available = candidates.reduce((sum, b) => sum + b.block.area, 0);
    const parcelLimit = Math.max(minFootprint, small ? Math.min(maxArea, available * 0.1) : maxArea);
    let compact: any;
    for (const candidate of candidates) {
      const parcel = planFrontage(candidate.block, 300, parcelLimit, c.site);
      if (!parcel || !c.site.polyDry(parcel.lot.poly, 0.2, 5)) continue;
      const plot: any = parcel.lot;
      if (!compact) {
        const approach2 = streetGates(plot.poly, g, c.site, 4)[0];
        if (approach2) compact = { lot: candidate.block, parcel, approach: approach2 };
      }
      if (!enclosed) {
        if (compact) break;
        continue;
      }
      const width = Math.min(c.CP.wallW, small ? 3 : 6, Math.sqrt(plot.area) * 0.08);
      const line = insetEdges(plot.poly, Array(plot.poly.length / 2).fill(width / 2 + 0.8));
      if (!line) continue;
      const ring = line.inner;
      const garden4 = insetEdges(ring, Array(ring.length / 2).fill(width / 2 + 1));
      if (!garden4 || area(garden4.inner) < 180) continue;
      const gate = streetGates(ring, g, c.site, Math.min(14, width * 2 + 2))[0] || streetGates(ring, g, c.site, Math.max(5, width * 1.25))[0];
      if (!gate) continue;
      const block = commitFrontage(blocks, candidate.block, parcel);
      const F = fort || (c.extraFort = { wall: "castle", walls: [], towers: [], moats: [], features: [], gates: [], mask: [] });
      F.walls.push({ pts: Float32Array.from([...ring, ring[0], ring[1]]), closed: true, w: width, kind: role === "castle" ? "citadel" : "palace" });
      F.features.push(gate);
      const inner = garden4.inner, [cx, cy] = centroidOf(inner);
      block['kind'] = BLOCK_KIND.civic;
      block['role'] = role;
      block['imperial'] = imperial;
      block['front'] = [Math.cos(gate.ang), Math.sin(gate.ang)];
      block['entry'] = gate.access.slice(-2);
      if (role === "castle") {
        block['seatWall'] = F.walls.length - 1;
      }
      block.poly = Float32Array.from(inner);
      block.area = area(inner);
      block['bbox'] = bbox(inner);
      if (role === "castle") {
        for (let i = 0; i < ring.length; i += 2) {
          const j = (i + ring.length - 2) % ring.length, k = (i + 2) % ring.length;
          if (distPtSeg(ring[i], ring[i + 1], ring[j], ring[j + 1], ring[k], ring[k + 1]) > width)
            F.towers.push(ring[i], ring[i + 1], width * 1.45, 0, gate.ang);
        }
        F.features.push({ kind: "keep", seatKeep: true, x: cx, y: cy, s: Math.min(32, Math.sqrt(block.area) * 0.25), ang: gate.ang });
      }
      return;
    }
    const vacant = compact ? null : vacantSeat(c, fort, blocks, g);
    if (compact || vacant) {
      const block = compact ? commitFrontage(blocks, compact.lot, compact.parcel) : vacant.block;
      const { approach: approach2 } = compact ?? vacant;
      if (vacant) blocks.push(block);
      const [x, y] = centroidOf(block.poly);
      block.kind = BLOCK_KIND.civic;
      block.role = role;
      block.imperial = imperial;
      block.front = [Math.cos(approach2.ang), Math.sin(approach2.ang)];
      block.entry = approach2.access.slice(-2);
      block.seatAccess = approach2.access;
      const title = c.CP.seatTitle;
      const text = title === "\u9886\u4E3B\u57CE\u5821" ? "\u9886\u4E3B\u5927\u5385" : title === "\u738B\u57CE" ? "\u738B\u5BAB" : title === "\u7687\u57CE" ? "\u7687\u5BAB" : title;
      labels.unshift({ role, text, x, y, seat: true, kind: "landmark" });
    }
  }

