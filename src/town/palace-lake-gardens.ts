  // 星球推演 · 城市生成器源码/src/palace-lake-gardens.ts
  var overlaps = (a: number[], b: number[]) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  function planPalaceLakeGardens(st: any, blocks: any[]): void {
    const fort = st.skeleton.fort;
    if (!fort) return;
    const rings2 = fort.walls.filter((w: any) => w.closed && w.kind === "palace").sort((a: any, b: any) => Math.abs(area(a.pts)) - Math.abs(area(b.pts)));
    if (!rings2.length) return;
    const lakes = (st.skeleton.water || []).filter((w: any) => w.kind === 2 || w.kind === 4);
    if (!lakes.length) return;
    const { site, graph } = st;
    const planted: any[] = [];
    for (const ring of rings2) {
      const bounds = bbox(ring.pts);
      const nearby = lakes.filter((l: any) => overlaps(bounds, bbox(l.pts)) && Array.from(l.pts as number[]).some((x, i) => i % 2 === 0 && pointInPoly(x, l.pts[i + 1], ring.pts)));
      if (!nearby.length) continue;
      const occupied: any[] = [];
      const reserve = (poly: any) => occupied.push({ poly, box: bbox(poly) });
      for (const b of blocks) {
        if (!overlaps(bounds, b.bbox)) continue;
        if (b.estateMember || b.role === "palace" || b.role === "palace-wing") {
          for (const r of [...b.assembly?.roofs || [], ...b.assembly?.yards || []]) reserve(r.poly);
        } else reserve(b.poly);
      }
      const gates = fort.features.filter((f: any) => f.kind === "gatehouse");
      for (const f of fort.features) if (f.kind === "estatePaving") for (const poly of f.paths || []) reserve(poly);
      for (const lake of nearby) {
        const shore = lake.pts, candidates: any[] = [];
        let until = 0;
        for (let i = 0, j = shore.length - 2; i < shore.length; j = i, i += 2) {
          const ax = shore[j], ay = shore[j + 1], dx = shore[i] - ax, dy = shore[i + 1] - ay, length = Math.hypot(dx, dy);
          if (length < 0.01) continue;
          const tx = dx / length, ty = dy / length;
          for (; until < length; until += 17) {
            const x = ax + tx * until, y = ay + ty * until;
            if (!pointInPoly(x, y, ring.pts)) continue;
            const side = pointInPoly(x - ty * 2, y + tx * 2, shore) ? -1 : 1;
            const nx = -ty * side, ny = tx * side;
            let found = false;
            for (const [w, d] of [[77, 39], [54, 29], [33, 20]]) {
              for (const setback of [5, 13]) {
                const origin = [x + nx * setback, y + ny * setback];
                const corner = (along: number, inland: number) => [origin[0] + tx * along + nx * inland, origin[1] + ty * along + ny * inland];
                const poly = [...corner(-w / 2, 0), ...corner(w / 2, 0), ...corner(w / 2, d), ...corner(-w / 2, d)];
                const box2 = bbox(poly), [cx, cy] = corner(0, d / 2);
                if (!poly.every((v, k) => k % 2 || pointInPoly(v, poly[k + 1], ring.pts))) continue;
                if (site.slopeAt(cx, cy) > st.params.maxSlope || !site.polyDry(poly, 1.8, 3) || !site.segDry(...corner(-w / 2, d / 2), ...corner(w / 2, d / 2), 1.8, 3)) continue;
                if (occupied.some((o) => overlaps(box2, o.box) && polysOverlap(poly, o.poly))) continue;
                if (gates.some((g: any) => distPolySeg(poly, g.x, g.y, g.x, g.y) < g.s + 2)) continue;
                if (wallsNearBlock(st, { bbox: box2 }).some(([a, b, c, z, pad]: any) => distPolySeg(poly, a, b, c, z) < pad + 1)) continue;
                const road = graph.edgesNear(box2[0] - 24, box2[1] - 24, box2[2] + 24, box2[3] + 24).some((e: number) => {
                  const a = graph.ea[e], b = graph.eb[e];
                  return distPolySeg(poly, graph.x[a], graph.y[a], graph.x[b], graph.y[b]) < graph.ew[e] / 2 + 1;
                });
                if (road) continue;
                if (area(poly) < 0) poly.splice(2, 6, poly[6], poly[7], poly[4], poly[5], poly[2], poly[3]);
                candidates.push({ x: cx, y: cy, front: [nx, ny], poly, w, d });
                found = true;
                break;
              }
              if (found) break;
            }
          }
          until -= length;
        }
        const count = Math.min(5, Math.max(1, Math.floor(perimeter(shore) / 150)));
        for (let n = 0; n < count; n++) {
          let best: any, priority = -Infinity;
          for (const c2 of candidates) {
            const nearest = planted.reduce((min, q) => Math.min(min, Math.hypot(c2.x - q.x, c2.y - q.y)), Infinity);
            if (nearest < Math.max(50, c2.w * 1.03) || planted.some((q) => polysOverlap(q.poly, c2.poly))) continue;
            const score = c2.w + Math.min(140, nearest) * 0.34;
            if (score > priority) {
              best = c2;
              priority = score;
            }
          }
          if (!best) break;
          const c = best, poly: any = Float32Array.from(c.poly);
          const b: any = {
            id: blocks.length,
            kind: BLOCK_KIND.civic,
            role: "palace-wing",
            estateUse: "garden",
            estateMember: true,
            poly,
            face: poly,
            edgeCls: new Uint8Array(4),
            bbox: bbox(poly),
            area: Math.abs(area(poly)),
            wealth: 1,
            density: 0.24,
            front: c.front,
            lakesideEntry: void 0,
            assembly: void 0
          };
          const frame = instFrame({ b }, c.poly, c.front);
          if (!frame) {
            candidates.splice(candidates.indexOf(c), 1);
            n--;
            continue;
          }
          b.lakesideEntry = frame.P(0.5, 0.96);
          const layout = originalPalacePlan({ p: st.params, b }, poly, frame as any, n);
          b.assembly = layout;
          blocks.push(b);
          planted.push(c);
          reserve(poly);
        }
      }
    }
  }
  function plantPalacePark(site: any, fort: any, blocks: any[], trees: any[], seed: any): void {
    const parks = fort?.features.filter((f: any) => f.kind === "palacePark") || [];
    if (!parks.length) return;
    const walks = fort.features.filter((f: any) => f.kind === "gardenWalk").flatMap((f: any) => f.paths || []);
    const groves = noise2(hash32(seed, "park-groves"));
    for (const { poly } of parks) {
      if (!poly) continue;
      const [x, y, X, Y] = poly, w = Math.hypot(X - x, Y - y), d = Math.hypot(poly[6] - x, poly[7] - y);
      const ux = (X - x) / w, uy = (Y - y) / w, vx = (poly[6] - x) / d, vy = (poly[7] - y) / d;
      const bounds = bbox(poly), lots = blocks.filter((b) => overlaps(bounds, b.bbox));
      for (let v = 12; v < d - 9; v += 13) for (let u = 12; u < w - 9; u += 13) {
        const roll = hash32(seed, "orchard", u, v);
        const grove = groves(u / 82, v / 67), boundary = u < 31 || u > w - 31;
        if (!boundary && (grove < 0.1 || (roll & 7) === 0)) continue;
        const i = boundary ? u : u + ((roll & 7) - 3) * 0.64, j = boundary ? v : v + ((roll >>> 4 & 7) - 3) * 0.7;
        const xx = x + ux * i + vx * j, yy = y + uy * i + vy * j, r = 2.6 + (roll >>> 9 & 7) * 0.22;
        if (site.wet(xx, yy, r + 2) || lots.some((b) => xx > b.bbox[0] - r && xx < b.bbox[2] + r && yy > b.bbox[1] - r && yy < b.bbox[3] + r && distPolySeg(b.poly, xx, yy, xx, yy) < r + 1.5)) continue;
        if (walks.some((path: any) => {
          for (let k = 2; k < path.length; k += 2) if (distPtSeg(xx, yy, path[k - 2], path[k - 1], path[k], path[k + 1]) < r + 2.3) return true;
          return false;
        })) continue;
        trees.push(xx, yy, r);
      }
    }
  }

