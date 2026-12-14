  // 星球推演 · 城市生成器源码/src/daughter-city.ts
  var centerOf = (b: any): number[] => [(b.bbox[0] + b.bbox[2]) / 2, (b.bbox[1] + b.bbox[3]) / 2];
  var distance3 = (x: number, y: number, p: any): number => Math.hypot(x - p[0], y - p[1]);
  function riverBridges(site: any, g: any): any {
    const deck = new Uint8Array(g.ea.length), visited = new Uint8Array(g.ea.length), crossings: any[] = [];
    for (let start = 0; start < g.ea.length; start++) {
      if (!g.alive[start] || !g.ebridge[start] || visited[start]) continue;
      const queue2 = [start], ends: Set<number> = /* @__PURE__ */ new Set();
      const channels: any[] = [];
      let branched = false;
      visited[start] = 1;
      for (let i = 0; i < queue2.length; i++) {
        const edge = queue2[i], a2 = g.ea[edge], b2 = g.eb[edge];
        for (const p of site.riverCrossings(g.x[a2], g.y[a2], g.x[b2], g.y[b2])) {
          if (p.w < 12 || site.waterKindAt(p.x, p.y) !== 3) continue;
          if (!channels.some((q: any) => Math.hypot(q.x - p.x, q.y - p.y) < 1)) channels.push(p);
        }
        for (const n of [a2, b2]) {
          let wet = 0, dry3 = 0;
          for (const e of g.adj[n]) {
            if (!g.alive[e]) continue;
            if (!g.ebridge[e]) {
              dry3++;
              continue;
            }
            wet++;
            if (!visited[e]) {
              visited[e] = 1;
              queue2.push(e);
            }
          }
          if (wet > 2 || wet > 1 && dry3) branched = true;
          if (wet === 1 && dry3) ends.add(n);
        }
      }
      if (!channels.length) continue;
      for (const e of queue2) deck[e] = 1;
      if (ends.size !== 2 || branched || channels.length !== 1) continue;
      const [a, b] = ends, water3 = channels[0];
      const shore = (n: number): number => (g.x[n] - water3.x) * water3.ty - (g.y[n] - water3.y) * water3.tx;
      const left = shore(a), right = shore(b);
      if (left * right < 0 && Math.min(Math.abs(left), Math.abs(right)) >= Math.max(2, water3.w * 0.12))
        crossings.push({ a, b, hit: [water3.x, water3.y] });
    }
    return { crossings, deck };
  }
  function bankNetwork(site: any, g: any, deck: any): any {
    const parent = Int32Array.from({ length: g.nodeCount }, (_, i) => i);
    const root = (n: number): number => {
      while (n !== parent[n]) {
        parent[n] = parent[parent[n]];
        n = parent[n];
      }
      return n;
    };
    for (let e = 0; e < g.ea.length; e++) {
      if (!g.alive[e] || deck[e]) continue;
      const a = g.ea[e], b = g.eb[e];
      if (site.riverCrossings(g.x[a], g.y[a], g.x[b], g.y[b]).some((p: any) => p.w >= 12 && site.waterKindAt(p.x, p.y) === 3)) continue;
      const ca = root(a), cb = root(b);
      if (ca !== cb) parent[cb] = ca;
    }
    return parent.map((_, i) => root(i));
  }
  function parcelBank(block: any, g: any, network: any): number {
    const face = block.face;
    if (face && !block.suburb) {
      for (let i = 0; i < face.length; i += 2) {
        const n = g.nearestNode(face[i], face[i + 1], 1);
        if (n >= 0 && g.degree(n)) return network[n];
      }
    }
    const [l, t, r, b] = block.bbox, pad = 20;
    let best = pad, bank = -1;
    for (const e of g.edgesNear(l - pad, t - pad, r + pad, b + pad)) {
      if (!g.alive[e] || g.ebridge[e]) continue;
      const a = g.ea[e], k = g.eb[e];
      if (network[a] !== network[k]) continue;
      const d = distPolySeg(block.poly, g.x[a], g.y[a], g.x[k], g.y[k]) - g.ew[e] / 2;
      if (d < best) {
        best = d;
        bank = network[a];
      }
    }
    return bank;
  }
  function shelteredBankFootprint(site: any, center: number[], vertices: number[], area2: number, crossing: number[], maxSlope: number): boolean {
    const [x, y] = center;
    const inland = Math.atan2(y - crossing[1], x - crossing[0]);
    const reach = Math.max(28, Math.min(95, Math.sqrt(area2) * 0.23));
    const fronts: number[] = [];
    for (const angle of [-90, -60, -30, 0, 30, 60, 90]) {
      const a = inland + angle * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a);
      let end = -Infinity, px = x, py = y;
      for (let i = 0; i < vertices.length; i += 2) {
        const dx = vertices[i] - x, dy = vertices[i + 1] - y, t = dx * ux + dy * uy;
        if (t <= end || Math.abs(dx * uy - dy * ux) > reach) continue;
        end = t;
        px = x + dx;
        py = y + dy;
      }
      if (end <= 0) continue;
      for (let d = 4; d <= reach; d += 7) {
        const bx = px + d * ux, by = py + d * uy, k = site.waterKindAt(bx, by);
        if (k && (k !== 3 || site.riverWidthAt(bx, by) >= 12) || site.slopeAt(bx, by) > maxSlope) {
          fronts.push(angle);
          break;
        }
      }
    }
    return fronts.length >= 2 && fronts[fronts.length - 1] - fronts[0] >= 60;
  }
  function shelteredLots(site: any, lots: any[], area2: number, crossing: number[], maxSlope: number): boolean {
    const vertices: number[] = [];
    const center = [0, 0];
    for (const b of lots) {
      const p = centerOf(b);
      center[0] += p[0] * b.area / area2;
      center[1] += p[1] * b.area / area2;
      for (const coordinate of b.poly) vertices.push(coordinate);
    }
    return shelteredBankFootprint(site, center, vertices, area2, crossing, maxSlope);
  }
  function oppositeBankWards(opts: any): any {
    const { site, g, fort, blocks, marketNode, builtR, kind, urbanComponents } = opts;
    if (!fort || ["open", "none"].includes(fort.wall) || ["pass", "fort"].includes(kind) || !site.rivers.length || marketNode < 0 || !g.degree(marketNode)) return [];
    const { crossings, deck } = riverBridges(site, g);
    if (!crossings.length) return [];
    const network = bankNetwork(site, g, deck), main = network[marketNode];
    const fromTown = crossings.filter((b: any) => network[b.a] === main !== (network[b.b] === main));
    if (!fromTown.length) return [];
    const groups: Map<any, any[]> = /* @__PURE__ */ new Map(), seats: Set<any> = /* @__PURE__ */ new Set();
    for (const block of blocks) {
      if (block.village && !block.suburb) continue;
      const residence = block.kind === BLOCK_KIND.res || block.kind === BLOCK_KIND.harbor || block.kind === BLOCK_KIND.ribbon;
      const seat = block.estateMember || ["palace", "castle", "residenz", "saray"].includes(block.role || "");
      if (!residence && !seat) continue;
      const bank = parcelBank(block, g, network);
      if (bank < 0) continue;
      if (seat) {
        seats.add(bank);
        continue;
      }
      const existing = groups.get(bank);
      if (existing) existing.push(block);
      else groups.set(bank, [block]);
    }
    const mother = (groups.get(main) || []).filter((b: any) => fort.inside(...centerOf(b)));
    const parentArea = mother.reduce((s: number, b: any) => s + b.area, 0);
    if (mother.length < 5 || !parentArea) return [];
    const indexRow = (p: any): number => urbanComponents?.ids[site.idx(...p)] ?? -1;
    const reach = Math.max(180, Math.min(builtR * 0.78, 900));
    const shoreReach = Math.max(85, Math.min(215, site.cell * 3.6));
    const near = (blocks2: any[], x: number, y: number, r: number): boolean => blocks2.some((b: any) => x >= b.bbox[0] - r && x <= b.bbox[2] + r && y >= b.bbox[1] - r && y <= b.bbox[3] + r && distPolySeg(b.poly, x, y, x, y) < r);
    const plans2: any[] = [];
    for (const { a, b, hit } of fromTown) {
      const home = network[a] === main ? a : b, far = home === a ? b : a;
      const bank = network[far], native = groups.get(bank);
      if (!native || seats.has(bank) || !near(mother, g.x[home], g.y[home], shoreReach)) continue;
      const fx = g.x[far], fy = g.y[far];
      if (!near(native, fx, fy, shoreReach)) continue;
      const size = native.reduce((sum, b2) => sum + b2.area, 0);
      if (size < 3500 || size > parentArea * 0.69) continue;
      let local = native.filter((b2: any) => distance3(fx, fy, centerOf(b2)) <= reach);
      const exterior = local.filter((b2: any) => !fort.inside(...centerOf(b2)));
      const exteriorArea = exterior.reduce((sum: number, b2: any) => sum + b2.area, 0);
      const nearbyArea = local.reduce((sum: number, b2: any) => sum + b2.area, 0);
      if (fort.wall !== "follow" || exteriorArea > nearbyArea / 2) local = exterior;
      if (local.length < 4 || local.filter((b2) => !b2.suburb && !b2.riverFrontage).length < 2) continue;
      const localArea = local.reduce((sum: number, b2: any) => sum + b2.area, 0);
      if (localArea < size * 0.55 || !near(local, fx, fy, shoreReach)) continue;
      const naturalRegions: Map<any, number> = /* @__PURE__ */ new Map();
      for (const block of local) {
        const id = indexRow(centerOf(block));
        if (id >= 0) naturalRegions.set(id, (naturalRegions.get(id) || 0) + block.area);
      }
      const evidence = urbanComponents && [...naturalRegions].some(([id, m]: any) => id !== urbanComponents.main && m > localArea * 0.25);
      const enclosedArea = local.reduce((sum: number, b2: any) => sum + (fort.inside(...centerOf(b2)) ? b2.area : 0), 0);
      if (enclosedArea > localArea / 2 && (!evidence || size > parentArea * 0.5 || !shelteredLots(site, local, localArea, hit, opts.maxSlope))) continue;
      const meanDistance = local.reduce((sum: number, b2: any) => sum + b2.area * distance3(fx, fy, centerOf(b2)), 0) / localArea;
      const score = localArea / size - meanDistance / reach * 0.3 + (evidence ? 0.25 : 0);
      plans2.push({ home, far, crossing: hit, candidates: local, score });
    }
    return plans2.sort((a, b) => b.score - a.score || a.far - b.far);
  }
  function addDaughterCity(opts: any): any {
    if (!opts.fort) return null;
    for (const plan2 of oppositeBankWards(opts)) {
      const result = buildBridgeheadWard({ ...opts, fort: opts.fort, ...plan2 });
      if (!result) continue;
      return {
        ...result,
        access: "bridge",
        siteType: "river",
        crossing: plan2.crossing,
        junction: [opts.g.x[plan2.far], opts.g.y[plan2.far]],
        name: "\u6865\u5934\u5B50\u57CE"
      };
    }
    return null;
  }

