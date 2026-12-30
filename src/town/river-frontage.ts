  // 星球推演 · 城市生成器源码/src/river-frontage.ts
  function box(cx: number, cy: number, ux: number, uy: number, width: number, depth: number): number[] {
    const dx = ux * width / 2, dy = uy * width / 2, ex = -uy * depth / 2, ey = ux * depth / 2;
    return [cx - dx - ex, cy - dy - ey, cx + dx - ex, cy + dy - ey, cx + dx + ex, cy + dy + ey, cx - dx + ex, cy - dy + ey];
  }
  interface ShoreFrontage {
    x: number; y: number;
    ux: number; uy: number;
    channel: number; k: number;
  }
  const frontageByShore = new WeakMap<object, ShoreFrontage[]>();
  // 海湾、河口、弯道共用实测水陆分界；沿两侧采样求切向，避免逐格转动房屋。
  function shoreFrontages(site: Pick<InstanceType<typeof Site>, "fine" | "half" | "waterKindAt">): ShoreFrontage[] {
    const { fine, half } = site;
    if (!fine) return [];
    const cached = frontageByShore.get(site);
    if (cached) return cached;
    const result: ShoreFrontage[] = [];
    const { wd, nf, cf } = fine;
    for (const [channel, line] of marching(wd, nf, 0).entries()) {
      const points = lfResample(line.map((p) => p * cf - half), 15);
      for (let i = 2; i + 3 < points.length; i += 2) {
        const x = points[i], y = points[i+1];
        if (Math.abs(x) > half - 55 || Math.abs(y) > half - 55) continue;
        const dx = points[i+2] - points[i-2], dy = points[i+3] - points[i-1], len = Math.hypot(dx, dy);
        if (len < 17) continue;
        // marching(wd,0) 的正值侧为陆地，负值侧为水面。
        const ux = dx / len, uy = dy / len;
        const kind = site.waterKindAt(x + uy * cf, y - ux * cf);
        if (kind !== 1 && kind !== 3) continue;
        result.push({ x, y, ux, uy, channel, k: i/2 });
      }
    }
    frontageByShore.set(site, result);
    return result;
  }
  function addRiverFrontage({ site, g, blocks, docks, defenses, seed, maxSlope, urbanAt, clearOfMoat }: any): number {
    if (!blocks.length || cottageShare(housingStock(site.input.city)) > 0) return 0;
    const alleyWidth = 2.25, alleyClearance = alleyWidth / 2 + 0.15;
    const shapes: number[][] = [], grid = new Grid(56), stamp: number[] = [];
    let mark = 0;
    function reserve(poly: number[]): void {
      const bounds = bbox(poly);
      grid.insertBox(shapes.length, bounds[0], bounds[1], bounds[2], bounds[3]);
      shapes.push(poly);
    }
    blocks.forEach((b: any) => reserve(b.poly));
    docks.forEach((d: any) => reserve(d.poly));
    const originalCount = blocks.length;
    const near = (x: number, y: number, xx: number, yy: number, pad: number) => grid.query(Math.min(x, xx) - pad, Math.min(y, yy) - pad, Math.max(x, xx) + pad, Math.max(y, yy) + pad, [], stamp, ++mark);
    const edge = (e: number): [number, number, number, number] => [g.x[g.ea[e]], g.y[g.ea[e]], g.x[g.eb[e]], g.y[g.eb[e]]];
    const shield = new Grid(64);
    defenses.forEach(([x, y, xx, yy, w]: any, i: number) => shield.insertBox(i, Math.min(x, xx) - w, Math.min(y, yy) - w, Math.max(x, xx) + w, Math.max(y, yy) + w));
    function clearLine(a: [number, number], b: [number, number], pad: number): boolean {
      const [x, y] = a, [xx, yy] = b;
      if (!site.polyDry([x, y, xx, yy], pad, 2.8) || !clearOfMoat(x, y, xx, yy, pad)) return false;
      const walls = shield.query(Math.min(x, xx) - pad, Math.min(y, yy) - pad, Math.max(x, xx) + pad, Math.max(y, yy) + pad, []);
      return walls.every((i) => {
        const [wx, wy, wx1, wy1, w] = defenses[i];
        return distSegSeg(x, y, xx, yy, wx, wy, wx1, wy1) >= w + pad;
      });
    }
    const greenBelt = Math.max(16, Math.min(28, (site.fine?.cf || 8) * 1.6));
    // 码头与桥头往往在城墙外，城内密度图覆盖不到；已有岸街与港区也可形成聚落。
    const pending: ShoreFrontage[] = [];
    for (const station of shoreFrontages(site)) {
      const { x, y, ux, uy } = station, nx = -uy, ny = ux;
      for (const id of near(x, y, x, y, greenBelt)) {
        const b = blocks[id];
        if (b && (!b.village || b.suburb) && (b.kind === BLOCK_KIND.res || b.kind === BLOCK_KIND.harbor) && distPolySeg(b.poly, x, y, x, y) < greenBelt) b.openRiverbank = true;
      }
      const urban = Math.max(urbanAt(x + nx * 35, y + ny * 35), urbanAt(x + nx * 75, y + ny * 75)) >= 0.23;
      const reach = urban ? 104 : 80;
      const settled = near(x, y, x, y, reach).some((id) => {
        if (id < originalCount ? blocks[id].village && !blocks[id].suburb : docks[id-originalCount].kind === "mole") return false;
        return distPolySeg(shapes[id], x, y, x, y) < reach;
      });
      if (!settled) continue;
      pending.push(station);
    }
    const placed = /* @__PURE__ */ new Set<number>();
    const attempt = (i: number): void => {
      if (placed.has(i)) return;
      const { x, y, ux, uy, channel, k } = pending[i], nx = -uy, ny = ux;
      const h = hash32(seed, "river-frontage", channel, k);
      const width = 8.7 + (h & 7) * 0.61, depth = 6.9 + (h >>> 3 & 7) * 0.48;
      for (const setback of [7, 15, 23, 31]) {
        const d = setback + depth / 2, cx = x + nx * d, cy = y + ny * d;
        if (site.wet(cx, cy, depth / 2 + 1.6) || site.groundAt(cx, cy) - site.groundAt(x, y) < -0.4) continue;
        const roof2 = box(cx, cy, ux, uy, width, depth), lot = box(cx, cy, ux, uy, width + 2.8, depth + 3.8);
        // 粗格坡度可能混入水下陡坡，宅基按干地四角与中心的真实高差验收。
        const base = site.groundAt(cx, cy), rise = Math.hypot(width, depth) * .5 * maxSlope;
        if (roof2.some((v, i) => i % 2 === 0 && (Math.abs(site.groundAt(v, roof2[i+1]) - base) > rise || site.slopeAt(v, roof2[i+1]) > maxSlope * 1.25))) continue;
        const bb = bbox(lot);
        if (!site.polyDry(lot, 1.2, 2.5) || near(bb[0], bb[1], bb[2], bb[3], 0.1).some((j) => polysOverlap(lot, shapes[j], 0))) continue;
        if (g.edgesNear(bb[0] - 15, bb[1] - 15, bb[2] + 15, bb[3] + 15).some((e: number) => distPolySeg(lot, ...edge(e)) < g.ew[e] / 2 + 0.4)) continue;
        if (lot.some((_, t) => t % 2 === 0 && !clearLine([lot[t], lot[t + 1]], [lot[(t + 2) % 8], lot[(t + 3) % 8]], 0.5))) continue;
        let best: { door: [number, number]; porch: [number, number]; target: [number, number]; distance: number } | undefined;
        for (const face of [1, -1]) {
          const door2: [number, number] = [cx + nx * face * depth / 2, cy + ny * face * depth / 2];
          const porch: [number, number] = [door2[0] + nx * face * 3.5, door2[1] + ny * face * 3.5];
          const reach = 56;
          for (const e of g.edgesNear(porch[0] - reach, porch[1] - reach, porch[0] + reach, porch[1] + reach)) {
            if (g.ebridge[e]) continue;
            const [ax, ay, bx, by] = edge(e), t = projSeg(...porch, ax, ay, bx, by);
            const target: [number, number] = [ax + (bx - ax) * t, ay + (by - ay) * t];
            const distance4 = Math.hypot(target[0] - porch[0], target[1] - porch[1]);
            if (distance4 > reach || best && distance4 >= best.distance || distPolySeg(lot, ...porch, ...target) < alleyClearance || !clearLine(porch, target, alleyClearance)) continue;
            if (near(...porch, ...target, alleyClearance).some((j) => distPolySeg(shapes[j], ...porch, ...target) < alleyClearance)) continue;
            best = { door: door2, porch, target, distance: distance4 };
          }
        }
        if (!best) continue;
        const node2 = g.locate(...best.target, 0.08);
        const pathEnd = best.distance > 0.1 ? g.addSegment(node2, ...best.porch, alleyWidth, 2, false, 0.08) : node2;
        if (pathEnd === node2 && best.distance > 0.1) continue;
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
          riverFrontage: { roof: roof2, door: best.door, pathEnd: [g.x[pathEnd], g.y[pathEnd]], angle: Math.atan2(uy, ux), channel }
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

