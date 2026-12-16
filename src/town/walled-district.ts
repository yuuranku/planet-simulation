  // 星球推演 · 城市生成器源码/src/walled-district.js
  function landOnSide(poly: number[], a: any, b: any): number {
    const arc: number[] = [a.x, a.y];
    for (let j = (a.side + 2) % poly.length; j !== (b.side + 2) % poly.length; j = (j + 2) % poly.length)
      arc.push(poly[j], poly[j + 1]);
    arc.push(b.x, b.y);
    return Math.abs(area(arc));
  }
  function streetAcross(face: any, g: any, open: any, typical: number): any {
    const { poly, nodes, area: size } = face;
    const [x0, y0, x1, y1] = bbox(poly), [cx, cy] = centroid(poly);
    const radius = Math.hypot(x1 - x0, y1 - y0);
    const edges = nodes.map((a: number, i: number) => {
      const b = nodes[(i + 1) % nodes.length], edge = g.edgeBetween(a, b);
      const dx = g.x[b] - g.x[a], dy = g.y[b] - g.y[a];
      return { a, b, side: i * 2, dx, dy, length: Math.hypot(dx, dy), joins: edge >= 0 && !g.ebridge[edge] };
    });
    const longest = edges.reduce((a: any, b: any) => b.length > a.length ? b : a);
    const axis = Math.atan2(longest.dy, longest.dx);
    let best: any = null;
    for (let i = 0; i < 8; i++) {
      const angle = axis + i * Math.PI / 8, ux = Math.cos(angle), uy = Math.sin(angle);
      const vx = -uy, vy = ux;
      for (const shift of [0, -0.12, 0.12, -0.24, 0.24]) {
        const x = cx + radius * shift * vx, y = cy + radius * shift * vy;
        const ax = x - radius * ux, ay = y - radius * uy, bx = x + radius * ux, by = y + radius * uy;
        const cuts: any[] = [];
        for (const { a, b, side, dx, dy, length, joins } of edges) {
          if (length < 0.05) continue;
          const hit = segX(ax, ay, bx, by, g.x[a], g.y[a], g.x[b], g.y[b], 1e-6);
          if (!hit) continue;
          cuts.push({
            t: hit[0],
            side,
            x: ax + (bx - ax) * hit[0],
            y: ay + (by - ay) * hit[0],
            angle: joins ? Math.abs(dx * uy - dy * ux) / length : 0
          });
        }
        cuts.sort((a: any, b: any) => a.t - b.t);
        for (let k = 1; k < cuts.length; k++) {
          const a = cuts[k - 1], b = cuts[k];
          const length = (b.t - a.t) * radius * 2;
          if (a.side === b.side || length < 35 || Math.min(a.angle, b.angle) < 0.4 || !pointInPoly((a.x + b.x) / 2, (a.y + b.y) / 2, poly)) continue;
          const portion = landOnSide(poly, a, b), smaller = Math.min(portion, size - portion);
          if (smaller < typical * 0.65) continue;
          const start = g.nearestNode(a.x, a.y, 0.2), end = g.nearestNode(b.x, b.y, 0.2);
          if (start >= 0 && end >= 0 && g.edgeBetween(start, end) >= 0) continue;
          const score = smaller / size + Math.min(a.angle, b.angle) * 0.1 - length / radius * 0.28;
          if (best && score <= best.score || !open(a.x, a.y, b.x, b.y)) continue;
          best = { a, b, score };
        }
      }
    }
    return best;
  }
  // 从市集往外逐排闭合街坊。只长出接在已有路网上、四边都能落地的街坊。
  function marketStreets(g: any, origin: number, angle: number, p: any, radius: number, site: any, urbanAt: any, segOK: any): void {
    const dx = Math.min(p.blockLen, radius * (.34+.052*p.smallScale));
    const dy = Math.min(p.blockDepth, radius * (.28-.022*p.smallScale));
    const ux = Math.cos(angle), uy = Math.sin(angle);
    const pad = p.wStreet / 2 + 1.5;
    const points: Map<string, number[]> = new Map();
    function corner(i: number, j: number): any {
      const key = i + ',' + j;
      if (!points.has(key)) {
        const jitter = rng(hash32(p.seed, "market", i, j));
        const irregular=.22+.19*p.smallScale;
        const u = i ? dx * (i + (jitter() - .5) * irregular) : 0;
        const v = j ? dy * (j + (jitter() - .5) * irregular) : 0;
        points.set(key, [g.x[origin] + ux*u - uy*v, g.y[origin] + uy*u + ux*v]);
      }
      return points.get(key);
    }
    const connected: Map<any, any> = new Map([[corner(0,0), origin]]);
    function street(a: number[], b: number[]): boolean {
      if (!segOK(...a, ...b, pad, 3)) return false;
      for (let k = 0; k <= 8; k++) {
        const x = a[0] + (b[0] - a[0]) * k/8, y = a[1] + (b[1] - a[1]) * k/8;
        if (urbanAt(x,y) < .36 || site.slopeAt(x,y) > p.maxSlope * 1.2 ||
            site.fine?.cd && site.fbil(site.fine.cd, x, y) < pad) return false;
      }
      return true;
    }
    // 小镇先在主要来路两旁各留一排市宅，优先向纵深延长主街。
    const rows=p.smallScale>.25 ? 1 : 2;
    for (let row = 0; row <= rows; row++) for (const i of [-1,1]) for (const j of [-1,1]) {
      for (let col = 0; col <= row; col++) {
        // 背街只在有空间的一侧继续一进，保留另一侧的菜地和边路。
        if (p.smallScale>.25 && row!==col && j!==((p.seed&1) ? 1 : -1)) continue;
        const x = col*i, y = (row-col)*j;
        const path = [corner(x,y), corner(x+i,y), corner(x+i,y+j), corner(x,y+j), corner(x,y)];
        let node = connected.get(path[0]);
        if (node == null || !path.slice(1).every((b,k) => street(path[k], b))) continue;
        for (const b of path.slice(1)) {
          const next = connected.get(b);
          if (next != null && g.edgeBetween(node, next) >= 0) node = next;
          else node = g.addSegment(node, ...b, p.wStreet, 1, false, 2);
          connected.set(b, node);
        }
      }
    }
  }
  function completeWalledDistrict(wall: any, g: any, site: any, p: any, segOK: any): void {
    const typical = p.blockLen * p.blockDepth;
    const buffer = p.wStreet / 2 + 1;
    const clear = (ax: number, ay: number, bx: number, by: number): boolean => {
      if (!segOK(ax, ay, bx, by, buffer, 4)) return false;
      const steps2 = Math.ceil(Math.hypot(bx - ax, by - ay) / 6);
      for (let j = 0; j <= steps2; j++) {
        const f = j / steps2, x = ax + (bx - ax) * f, y = ay + (by - ay) * f;
        if (site.slopeAt(x, y) > p.maxSlope * 1.35 || site.fine?.cd && site.fbil(site.fine.cd, x, y) < buffer) return false;
      }
      return true;
    };
    for (let round = 0; round < 8; round++) {
      let split = 0;
      for (const nodes of g.faces()) {
        if (nodes.length < 3) continue;
        const poly = nodes.flatMap((n: any) => [g.x[n], g.y[n]]), size = area(poly);
        if (size < typical * 5 || nodes.some((n: any) => !pointInPoly(g.x[n], g.y[n], wall.poly))) continue;
        const cut = streetAcross({ poly, nodes, area: size }, g, clear, typical);
        if (!cut) continue;
        const { a, b } = cut;
        const start = g.locate(a.x, a.y, 0.2);
        const count = g.ea.length;
        const end = g.addSegment(start, b.x, b.y, p.wStreet, 1, false, 0.2);
        if (end !== start && g.ea.length > count) split++;
      }
      if (!split) break;
    }
  }

