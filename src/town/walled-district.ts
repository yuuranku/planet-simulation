  // 星球推演 · 城市生成器源码/src/walled-district.js
  interface DistrictStreetCut {
    side: number; x: number; y: number; angle: number; t: number;
  }
  function landOnSide(poly: number[], a: DistrictStreetCut, b: DistrictStreetCut): number {
    const arc: number[] = [a.x, a.y];
    for (let j = (a.side + 2) % poly.length; j !== (b.side + 2) % poly.length; j = (j + 2) % poly.length)
      arc.push(poly[j], poly[j + 1]);
    arc.push(b.x, b.y);
    return Math.abs(area(arc));
  }
  function streetAcross(
    face: { poly: number[]; nodes: number[]; area: number }, g: InstanceType<typeof RoadGraph>,
    open: (ax: number, ay: number, bx: number, by: number) => boolean, typical: number, width: number
  ) {
    const { poly, nodes, area: size } = face;
    const [x0, y0, x1, y1] = bbox(poly), [cx, cy] = centroid(poly);
    const radius = Math.hypot(x1 - x0, y1 - y0);
    const edges = nodes.map((a: number, i: number) => {
      const b = nodes[(i + 1) % nodes.length], edge = g.edgeBetween(a, b);
      const dx = g.x[b] - g.x[a], dy = g.y[b] - g.y[a];
      return { a, b, side: i * 2, dx, dy, length: Math.hypot(dx, dy), joins: edge >= 0 && !g.ebridge[edge] };
    });
    const longest = edges.reduce((a, b) => b.length > a.length ? b : a);
    const axis = Math.atan2(longest.dy, longest.dx);
    // Avoid opening two junctions within the same street width. Retain a direct
    // continuation through a T-junction when the new street actually meets it.
    const crowded = (a: DistrictStreetCut, b: DistrictStreetCut) => {
      const node = g.nearestNode(a.x, a.y, width + 2);
      if (node < 0 || g.degree(node) < 3) return false;
      return Math.hypot(g.x[node] - a.x, g.y[node] - a.y) > 0.2 ||
        g.degree(node) >= 4 || g.minAngleAt(node, b.x - a.x, b.y - a.y) < minStreetAngle;
    };
    let best: { a: DistrictStreetCut; b: DistrictStreetCut; score: number } | null = null;
    for (let i = 0; i < 8; i++) {
      const angle = axis + i * Math.PI / 8, ux = Math.cos(angle), uy = Math.sin(angle);
      const vx = -uy, vy = ux;
      for (const shift of [0, -0.12, 0.12, -0.24, 0.24]) {
        const x = cx + radius * shift * vx, y = cy + radius * shift * vy;
        const ax = x - radius * ux, ay = y - radius * uy, bx = x + radius * ux, by = y + radius * uy;
        const cuts: DistrictStreetCut[] = [];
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
        cuts.sort((a, b) => a.t - b.t);
        for (let k = 1; k < cuts.length; k++) {
          const a = cuts[k - 1], b = cuts[k];
          const length = (b.t - a.t) * radius * 2;
          if (a.side === b.side || length < 35 || Math.min(a.angle, b.angle) < 0.4 || !pointInPoly((a.x + b.x) / 2, (a.y + b.y) / 2, poly)) continue;
          const portion = landOnSide(poly, a, b), smaller = Math.min(portion, size - portion);
          if (smaller < typical * 0.65) continue;
          const start = g.nearestNode(a.x, a.y, 0.2), end = g.nearestNode(b.x, b.y, 0.2);
          if (start >= 0 && end >= 0 && g.edgeBetween(start, end) >= 0) continue;
          const score = smaller / size + Math.min(a.angle, b.angle) * 0.1 - length / radius * 0.28;
          if (best && score <= best.score || crowded(a, b) || crowded(b, a) || !open(a.x, a.y, b.x, b.y)) continue;
          best = { a, b, score };
        }
      }
    }
    return best;
  }
  // 同址的几版沿不同来路发展。使用独立的抽样序列，改屋顶或重绘不会改变城镇骨架。
  function townGrowth(site: InstanceType<typeof Site>, roads: {pts: Float32Array; cls: string}[],
                      seed: number, variant: number, radius: number, maxSlope: number) {
    const { worldSeed, cityIndex } = site.input.key;
    const order = ["long", "compact", "fan", "offset"];
    const shuffle = rng(hash32(worldSeed, cityIndex, "districts", Math.floor(variant / order.length)));
    for (let i = order.length - 1; i > 0; --i) {
      const j = shuffle.int(i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
    const form = order[variant % order.length];
    const roll = rng(hash32(seed, "approach"));
    const directions: { angle: number; score: number }[] = [];
    for (const road of roads) for (const [x,y] of frameRoadEnds(road.pts, site.half)) {
      const angle = Math.atan2(y, x);
      if (directions.some(d => Math.cos(d.angle - angle) > .985)) continue;
      let room = 0;
      for (const arm of [-.35, 0, .35]) for (const t of [.3, .6, .9]) {
        const u = Math.cos(angle + arm) * radius * t, v = Math.sin(angle + arm) * radius * t;
        if (!site.wet(u, v, 8) && site.slopeAt(u, v) <= maxSlope) room++;
      }
      const weight = road.cls === "trunk" ? 1.5 : road.cls === "regional" ? 1.2 : 1;
      directions.push({angle, score: roll() ** (1 / (weight * (room + 1)))});
    }
    directions.sort((a,b) => b.score - a.score);
    const main = directions[0]?.angle ?? roll() * Math.PI * 2;
    const side = roll() < .5 ? -1 : 1;
    const second = directions.find(d => Math.abs(Math.cos(d.angle - main)) < .76)?.angle ?? main + side * 1.15;
    const bias = form === "compact" ? .08 : form === "offset" ? .38 : .21;
    const shift = radius * bias * roll.range(.7, 1.15);
    return {form, main, second, side, shift};
  }

  // 从市集往外逐排闭合街坊。只长出接在已有路网上、四边都能落地的街坊。
  function marketStreets(g: InstanceType<typeof RoadGraph>, origin: number, angle: number,
      p: {blockLen:number;blockDepth:number;smallScale:number;wStreet:number;seed:number;maxSlope:number;tradition:string}, radius: number,
      site: InstanceType<typeof Site>, urbanAt: (x:number,y:number) => number,
      segOK: (ax:number,ay:number,bx:number,by:number,pad:number,step:number) => boolean,
      growth?: ReturnType<typeof townGrowth>): void {
    const dx = Math.min(p.blockLen, radius * (.34+.052*p.smallScale));
    const dy = Math.min(p.blockDepth, radius * (.28-.022*p.smallScale));
    const ux = Math.cos(angle), uy = Math.sin(angle);
    const pad = p.wStreet / 2 + 1.5;
    const points = new Map<string, [number, number]>();
    // 海床上的市街沿礁台弯折。相邻街坊共用拐角，外侧街巷沿同一条弧线收放。
    const shelf=site.fine?.deep && !site.fine.deep.cave;
    const curve=shelf ? noise2(hash32(p.seed,"shelf-market")) : null;
    function corner(i: number, j: number): [number, number] {
      const key = i + ',' + j;
      if (!points.has(key)) {
        const jitter = rng(hash32(p.seed, "market", i, j));
        const irregular=.22+.19*p.smallScale;
        let u = i ? dx * (i + (jitter() - .5) * irregular) : 0;
        let v = j ? dy * (j + (jitter() - .5) * irregular) : 0;
        if (growth?.form === "fan") u += v * Math.cos(growth.second - angle) * Math.sign(Math.sin(growth.second - angle));
        if (growth?.form === "long") v *= .84;
        if (growth?.form === "offset") v += growth.side * Math.abs(u) * .2;
        if(curve) {
          const bend=curve(u/(dx*2.6)+2.8,.4)-curve(2.8,.4);
          const inlet=curve(-4,v/(dy*2.3)+1.1)-curve(-4,1.1);
          v+=dy*bend*.83;
          u+=dx*inlet*.52;
        }
        points.set(key, [g.x[origin] + ux*u - uy*v, g.y[origin] + uy*u + ux*v]);
      }
      return points.get(key)!;
    }
    const connected = new Map([[corner(0,0), origin]]);
    function street(a: [number,number], b: [number,number]): boolean {
      if (!segOK(...a, ...b, pad, 3)) return false;
      for (let k = 0; k <= 8; k++) {
        const x = a[0] + (b[0] - a[0]) * k/8, y = a[1] + (b[1] - a[1]) * k/8;
        if (urbanAt(x,y) < .36 || site.slopeAt(x,y) > p.maxSlope * 1.2 ||
            site.fine?.cd && site.fbil(site.fine.cd, x, y) < pad) return false;
      }
      return true;
    }
    // 小镇先在主要来路两旁各留一排市宅，优先向纵深延长主街。
    // 低层冬居街坊向主街两侧多留一排，仍须逐边通过坡度和水岸检查。
    const winter = p.tradition === "arctic";
    const rows = !winter && p.smallScale > .25 ? 1 : 2;
    for (let row = 0; row <= rows; row++) for (const i of [-1,1]) for (const j of [-1,1]) {
      for (let col = 0; col <= row; col++) {
        // 背街只在有空间的一侧继续一进，保留另一侧的菜地和边路。
        if (growth?.form === "long" && row - col > (winter ? 1 : 0)) continue;
        if (growth?.form === "offset" && row !== col && j !== growth.side) continue;
        if (growth?.form === "fan" && row > 0 && i < 0 && col > 0) continue;
        if (!growth && p.smallScale>.25 && row!==col && j!==((p.seed&1) ? 1 : -1)) continue;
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
  function completeDistrictStreets(
    wall: { poly: ArrayLike<number> } | null, g: InstanceType<typeof RoadGraph>,
    site: { slopeAt(x: number, y: number): number; fine?: {cd: Float32Array}; fbil(field: Float32Array, x: number, y: number): number },
    p: { blockLen: number; blockDepth: number; lotDepth: number; wStreet: number; maxSlope: number },
    segOK: (ax: number, ay: number, bx: number, by: number, buffer: number, step: number) => boolean,
    urbanAt: (x: number, y: number) => number
  ): void {
    // 一条街能服务两排沿街住宅。用实际宅地进深限制街坊宽度，保留宅后的内院。
    const typical = p.blockLen * Math.min(p.blockDepth, p.lotDepth * 2 + p.wStreet);
    const minArea = Math.max(5400, typical * 2.15);
    const buffer = p.wStreet / 2 + 1;
    const clear = (ax: number, ay: number, bx: number, by: number): boolean => {
      if (!segOK(ax, ay, bx, by, buffer, 4)) return false;
      const steps2 = Math.ceil(Math.hypot(bx - ax, by - ay) / 6);
      for (let j = 0; j <= steps2; j++) {
        const f = j / steps2, x = ax + (bx - ax) * f, y = ay + (by - ay) * f;
        if ((!wall && urbanAt(x, y) < 0.44) || site.slopeAt(x, y) > p.maxSlope * 1.35 || site.fine?.cd && site.fbil(site.fine.cd, x, y) < buffer) return false;
      }
      return true;
    };
    for (let round = 0; round < 8; round++) {
      let split = 0;
      for (const nodes of g.faces()) {
        if (nodes.length < 3) continue;
        const poly = nodes.flatMap(n => [g.x[n], g.y[n]]), size = area(poly);
        if (size < minArea) continue;
        if (wall && nodes.some(n => !pointInPoly(g.x[n], g.y[n], wall.poly))) continue;
        if (!wall && (size > p.blockLen * p.blockDepth * 14 || urbanAt(...centroid(poly)) < 0.6)) continue;
        const cut = streetAcross({ poly, nodes, area: size }, g, clear, typical, p.wStreet);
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

