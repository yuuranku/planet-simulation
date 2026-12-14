  // 星球推演 · 城市生成器源码/src/river-frontage.ts
  function box(cx, cy, ux, uy, width, depth) {
    const dx = ux * width / 2, dy = uy * width / 2, ex = -uy * depth / 2, ey = ux * depth / 2;
    return [cx - dx - ex, cy - dy - ey, cx + dx - ex, cy + dy - ey, cx + dx + ex, cy + dy + ey, cx - dx + ex, cy - dy + ey];
  }
  function addRiverFrontage({ site, g, blocks, docks, defenses, seed, maxSlope, urbanAt, clearOfMoat }) {
    if (!site.rivers.length || !blocks.length) return 0;
    const alleyWidth = 2.25, alleyClearance = alleyWidth / 2 + 0.15;
    const shapes = [], grid = new Grid(56), stamp = [];
    let mark = 0;
    function reserve(poly) {
      const bounds = bbox(poly);
      grid.insertBox(shapes.length, bounds[0], bounds[1], bounds[2], bounds[3]);
      shapes.push(poly);
    }
    blocks.forEach((b) => reserve(b.poly));
    docks.forEach((d) => reserve(d.poly));
    const originalCount = blocks.length;
    const near = (x, y, xx, yy, pad) => grid.query(Math.min(x, xx) - pad, Math.min(y, yy) - pad, Math.max(x, xx) + pad, Math.max(y, yy) + pad, [], stamp, ++mark);
    const edge = (e) => [g.x[g.ea[e]], g.y[g.ea[e]], g.x[g.eb[e]], g.y[g.eb[e]]];
    const shield = new Grid(64);
    defenses.forEach(([x, y, xx, yy, w], i) => shield.insertBox(i, Math.min(x, xx) - w, Math.min(y, yy) - w, Math.max(x, xx) + w, Math.max(y, yy) + w));
    function clearLine(a, b, pad) {
      const [x, y] = a, [xx, yy] = b;
      if (!site.polyDry([x, y, xx, yy], pad, 2.8) || !clearOfMoat(x, y, xx, yy, pad)) return false;
      const walls = shield.query(Math.min(x, xx) - pad, Math.min(y, yy) - pad, Math.max(x, xx) + pad, Math.max(y, yy) + pad, []);
      return walls.every((i) => {
        const [wx, wy, wx1, wy1, w] = defenses[i];
        return distSegSeg(x, y, xx, yy, wx, wy, wx1, wy1) >= w + pad;
      });
    }
    const greenBelt = Math.max(16, Math.min(28, (site.fine?.cf || 8) * 1.6));
    const pending = [];
    for (const [channel, line] of site.rivers.entries()) {
      let next = 8, k = 0;
      for (let i = 3; i < line.length; i += 3) {
        const ax = line[i - 3], ay = line[i - 2], dx = line[i] - ax, dy = line[i + 1] - ay, len = Math.hypot(dx, dy);
        if (len < 0.01) continue;
        const ux = dx / len, uy = dy / len;
        for (; next < len; next += 16, k++) {
          const t = next / len, cx = ax + dx * t, cy = ay + dy * t, half = (line[i - 1] + (line[i + 2] - line[i - 1]) * t) / 2;
          for (const bank of [-1, 1]) {
            const nx = -uy * bank, ny = ux * bank;
            let land = half;
            for (let j = 0; j < 3; j++) land -= Math.max(-12, Math.min(12, site.riverDist(cx + nx * land, cy + ny * land)));
            const x = cx + nx * land, y = cy + ny * land;
            if (Math.abs(x) > site.half - 55 || Math.abs(y) > site.half - 55) continue;
            for (const id of near(x, y, x, y, greenBelt)) {
              const b = blocks[id];
              if (b && !b.village && (b.kind === BLOCK_KIND.res || b.kind === BLOCK_KIND.harbor) && distPolySeg(b.poly, x, y, x, y) < greenBelt) b.openRiverbank = true;
            }
            if (Math.max(urbanAt(x + nx * 35, y + ny * 35), urbanAt(x + nx * 75, y + ny * 75)) < 0.23) continue;
            if (!near(x, y, x, y, 110).some((i2) => i2 < originalCount && !blocks[i2].village && distPolySeg(shapes[i2], x, y, x, y) < 104)) continue;
            pending.push({ x, y, ux, uy, bank, channel, k });
          }
        }
        next -= len;
      }
    }
    const placed = /* @__PURE__ */ new Set();
    const attempt = (i) => {
      if (placed.has(i)) return;
      const { x, y, ux, uy, bank, channel, k } = pending[i], nx = -uy * bank, ny = ux * bank;
      const h = hash32(seed, "river-frontage", channel, k, bank);
      const width = 8.7 + (h & 7) * 0.61, depth = 6.9 + (h >>> 3 & 7) * 0.48;
      for (const setback of [7, 15, 25]) {
        const d = setback + depth / 2, cx = x + nx * d, cy = y + ny * d;
        if (site.wet(cx, cy, depth / 2 + 1.6) || site.slopeAt(cx, cy) > maxSlope || site.fine && site.groundAt(cx, cy) - site.groundAt(x, y) < -0.4) continue;
        const roof2 = box(cx, cy, ux, uy, width, depth), lot = box(cx, cy, ux, uy, width + 2.8, depth + 3.8);
        const bb = bbox(lot);
        if (!site.polyDry(lot, 1.2, 2.5) || near(bb[0], bb[1], bb[2], bb[3], 0.1).some((j) => polysOverlap(lot, shapes[j], 0))) continue;
        if (g.edgesNear(bb[0] - 15, bb[1] - 15, bb[2] + 15, bb[3] + 15).some((e) => distPolySeg(lot, ...edge(e)) < g.ew[e] / 2 + 0.4)) continue;
        if (lot.some((_, t) => t % 2 === 0 && !clearLine([lot[t], lot[t + 1]], [lot[(t + 2) % 8], lot[(t + 3) % 8]], 0.5))) continue;
        let best;
        for (const face of [1, -1]) {
          const door2 = [cx + nx * face * depth / 2, cy + ny * face * depth / 2];
          const porch = [door2[0] + nx * face * 3.5, door2[1] + ny * face * 3.5];
          const reach = 56;
          for (const e of g.edgesNear(porch[0] - reach, porch[1] - reach, porch[0] + reach, porch[1] + reach)) {
            if (g.ebridge[e]) continue;
            const [ax, ay, bx, by] = edge(e), t = projSeg(...porch, ax, ay, bx, by);
            const target = [ax + (bx - ax) * t, ay + (by - ay) * t];
            const distance4 = Math.hypot(target[0] - porch[0], target[1] - porch[1]);
            if (distance4 > reach || best && distance4 >= best.distance || distPolySeg(lot, ...porch, ...target) < alleyClearance || !clearLine(porch, target, alleyClearance)) continue;
            if (near(...porch, ...target, alleyClearance).some((j) => distPolySeg(shapes[j], ...porch, ...target) < alleyClearance)) continue;
            best = { door: door2, porch, target, distance: distance4 };
          }
        }
        if (!best) continue;
        const node2 = g.locate(...best.target, 0.08);
        const pathEnd = best.distance > 0.1 ? g.addSegment(node2, ...best.porch, alleyWidth, 2, false, 0.08) : node2;
        g.nodeKeep[pathEnd] = 3;
        blocks.push({
          id: blocks.length,
          kind: BLOCK_KIND.res,
          poly: Float32Array.from(lot),
          bbox: bb,
          area: area(lot),
          edgeCls: new Uint8Array([255, 255, 255, 255]),
          density: 0.69,
          wealth: 0.45,
          riverFrontage: { roof: roof2, door: best.door, pathEnd: [g.x[pathEnd], g.y[pathEnd]], angle: Math.atan2(uy, ux), bank, channel }
        });
        reserve(lot);
        placed.add(i);
        break;
      }
    };
    for (let i = 0; i < pending.length; i++) attempt(i);
    for (let i = pending.length - 1; i >= 0; i--) attempt(i);
    return placed.size;
  }

