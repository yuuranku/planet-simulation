  // 星球推演 · 城市生成器源码/src/palace-lake-access.ts
  var distance = (a: ArrayLike<number>, b: ArrayLike<number>) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  var mix = (a: ArrayLike<number>, b: ArrayLike<number>, t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  var vertex = (p: any, i: number) => [p[i], p[i + 1]];
  function rimDistance(p: any, ring: any): number {
    let d = Infinity;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) d = Math.min(d, (distPtSeg as any)(...p, ...vertex(ring, j), ...vertex(ring, i)));
    return d;
  }
  function trimPublicStreets(g: any, ring: any): any[] {
    const [l, t, r, b] = bbox(ring), cuts: any[] = [];
    for (const e of g.edgesNear(l, t, r, b)) {
      const a = g.ea[e], b0 = g.eb[e], p: any = [g.x[a], g.y[a]], q: any = [g.x[b0], g.y[b0]];
      const hits: any[] = [];
      for (let i = 0; i < ring.length; i += 2) {
        const j = (i + 2) % ring.length;
        const h = (segX as any)(...p, ...q, ...vertex(ring, i), ...vertex(ring, j));
        if (h && !hits.some((c) => Math.abs(c.t - h[0]) < 1e-6)) hits.push({ t: Math.max(0, Math.min(1, h[0])), side: i });
      }
      hits.sort((a2, b2) => a2.t - b2.t);
      const stations = [0, ...hits.map((h) => h.t).filter((t2) => t2 > 1e-6 && t2 < 1 - 1e-6), 1];
      const interior = stations.slice(1).map((z, i) => {
        const m: any = mix(p, q, (z + stations[i]) / 2);
        return (pointInPoly as any)(...m, ring) && rimDistance(m, ring) > 0.015;
      });
      if (!interior.includes(true)) continue;
      g.removeEdge(e);
      const nodes = stations.map((t2) => {
        if (t2 === 0) return a;
        if (t2 === 1) return b0;
        const pos: any = mix(p, q, t2);
        return g.locate(...pos, 0.025);
      });
      for (let i = 0; i < interior.length; i++) if (!interior[i]) g.link(nodes[i], nodes[i + 1], g.ew[e], g.ecls[e], g.ebridge[e]);
      for (const hit of hits) {
        const k = stations.findIndex((t2) => Math.abs(hit.t - t2) < 1e-6), i = hit.side, j = (i + 2) % ring.length;
        if (k < 0 || cuts.some((c) => c.node === nodes[k])) continue;
        const ax = ring[j] - ring[i], ay = ring[j + 1] - ring[i + 1], len = Math.hypot(ax, ay);
        if (!len) continue;
        const pos = mix(p, q, hit.t), norm = [-ay / len, ax / len];
        if (!pointInPoly(pos[0] + norm[0], pos[1] + norm[1], ring)) {
          norm[0] *= -1;
          norm[1] *= -1;
        }
        cuts.push({ node: nodes[k], pos, norm, side: i, width: g.ew[e], cls: g.ecls[e] });
      }
    }
    return cuts.filter((c) => g.degree(c.node) > 0).sort((a, b2) => a.cls - b2.cls || b2.width - a.width);
  }
  function parkNavigation(site: any, ring: any, fort: any, blocks: any[]): any {
    const [l, t, r, b] = bbox(ring), step = Math.max(3, Math.max(r - l, b - t) / 145), n = Math.ceil(Math.max(r - l, b - t) / step) + 1;
    const width = 3.2, margin = width / 2 + 0.12;
    const grounds = blocks.filter((v) => v.assembly && v.bbox[0] < r && v.bbox[2] > l && v.bbox[1] < b && v.bbox[3] > t);
    const roofs = grounds.flatMap((v: any) => v.assembly.roofs.map((roof2: any) => ({ poly: roof2.poly, box: bbox(roof2.poly) })));
    const barriers = grounds.flatMap((v: any) => v.assembly.walls || []);
    for (const wall of fort.walls) if (!wall.closed && wall.kind === "palace") {
      for (let i = 2; i < wall.pts.length; i += 2) barriers.push([wall.pts[i - 2], wall.pts[i - 1], wall.pts[i], wall.pts[i + 1]]);
    }
    const tiles = /* @__PURE__ */ new Map();
    const tileWidth = 32, tilesPerRow = Math.ceil((r - l) / tileWidth) + 2;
    const clear = (p: any) => {
      const [x, y] = p;
      if (!pointInPoly(x, y, ring) || rimDistance(p, ring) < margin || site.wet(x, y, margin) || site.fine?.cd && site.fbil(site.fine.cd, x, y) < margin) return false;
      const col = Math.floor((x - l) / tileWidth), row = Math.floor((y - t) / tileWidth), key = col + row * tilesPerRow;
      let tile = tiles.get(key);
      if (!tile) {
        const left = l + col * tileWidth - margin, top = t + row * tileWidth - margin, right = left + tileWidth + 2 * margin, bottom = top + tileWidth + 2 * margin;
        tile = {
          roofs: roofs.filter(({ box: [a, b2, c, d] }) => a <= right && c >= left && b2 <= bottom && d >= top),
          barriers: barriers.filter(([a, b2, c, d]) => Math.min(a, c) <= right && Math.max(a, c) >= left && Math.min(b2, d) <= bottom && Math.max(b2, d) >= top)
        };
        tiles.set(key, tile);
      }
      for (const { poly, box: [a, b2, c, d] } of tile.roofs) {
        if (x < a - margin || x > c + margin || y < b2 - margin || y > d + margin) continue;
        if (pointInPoly(x, y, poly) || rimDistance(p, poly) < margin) return false;
      }
      return !tile.barriers.some(([a, b2, c, d]: any) => x >= Math.min(a, c) - margin && x <= Math.max(a, c) + margin && y >= Math.min(b2, d) - margin && y <= Math.max(b2, d) + margin && distPtSeg(x, y, a, b2, c, d) < margin);
    };
    const straight = (a: any, b2: any) => {
      const pieces = Math.max(1, Math.ceil(distance(a, b2) / 1.4));
      for (let j = 0; j <= pieces; j++) if (!clear(mix(a, b2, j / pieces))) return false;
      return true;
    };
    const xy = (k: number): [number, number] => [l + k % n * step, t + Math.floor(k / n) * step];
    const cost = new Float32Array(n * n).fill(Infinity);
    for (let k = 0; k < cost.length; k++) {
      const p = xy(k);
      if (clear(p)) {
        const bank = site.fine ? site.fbil(site.fine.wd, ...p) : site.riverDist(p[0], p[1], 100);
        cost[k] = 1 + Math.min(1.6, Math.abs(bank - 10) * 0.012);
      }
    }
    const snap = (p: readonly number[]): number => {
      const i = Math.round((p[0] - l) / step), j = Math.round((p[1] - t) / step);
      let best = -1, closest = Infinity;
      for (let y = Math.max(0, j - 3); y <= Math.min(n - 1, j + 3); y++) for (let x = Math.max(0, i - 3); x <= Math.min(n - 1, i + 3); x++) {
        const k = y * n + x, q = xy(k), d = distance(p, q);
        if (d < closest && Number.isFinite(cost[k]) && straight(p, q)) {
          best = k;
          closest = d;
        }
      }
      return best;
    };
    const passes = /* @__PURE__ */ new Map();
    const canTraverse = (a: number, b2: number) => {
      const id = Math.min(a, b2) * cost.length + Math.max(a, b2);
      let pass = passes.get(id);
      if (pass === void 0) {
        pass = straight(xy(a), xy(b2));
        passes.set(id, pass);
      }
      return pass;
    };
    const route = (start: any, end: any) => {
      const a = snap(start), z = snap(end);
      if (a < 0 || z < 0) return null;
      const indices = astar(n, cost, a, z, 1, cost.length, canTraverse);
      if (!indices) return null;
      const raw = [start, ...indices.map(xy), end], simple: any[] = [start];
      for (let i = 0; i < raw.length - 1; ) {
        let j = i + 1;
        if (!straight(raw[i], raw[j])) return null;
        while (j + 1 < raw.length && j - i < 9 && straight(raw[i], raw[j + 1])) j++;
        if (distance(raw[i], raw[j]) > 0.05) simple.push(raw[j]);
        i = j;
      }
      return simple.length >= 2 ? simple : null;
    };
    return { route, clear };
  }
  function connectPalaceLakeGardens(site: any, g: any, fort: any, blocks: any[], water3: any[]): void {
    if (!fort || !site.fine) return;
    const gardens = blocks.filter((b) => b.lakesideEntry);
    const lakes = water3.filter((w) => w.kind === 2 || w.kind === 4);
    if (!gardens.length && !lakes.length) return;
    const walls = fort.walls.filter((w: any) => w.closed && w.kind === "palace").sort((a: any, b: any) => Math.abs(area(a.pts)) - Math.abs(area(b.pts)));
    const assigned = /* @__PURE__ */ new Set<any>(), claimedLakes = /* @__PURE__ */ new Set<any>();
    for (const wall of walls) {
      const ring = wall.pts.slice(0, -2);
      const lots = gardens.filter((b) => !assigned.has(b) && (pointInPoly as any)(...b.lakesideEntry, ring));
      const [x0, y0, x1, y1] = bbox(ring);
      const enclosed = lakes.filter((w) => !claimedLakes.has(w) && w.pts.some((x: number, i: number) => !(i % 2) && x >= x0 && x <= x1 && w.pts[i + 1] >= y0 && w.pts[i + 1] <= y1 && pointInPoly(x, w.pts[i + 1], ring)));
      if (!lots.length && !enclosed.length) continue;
      for (const w of enclosed) claimedLakes.add(w);
      wall.seatPerimeter = true;
      for (const b of lots) assigned.add(b);
      const nav = parkNavigation(site, ring, fort, blocks), crosses = trimPublicStreets(g, ring);
      const inner = (at2: any, norm: any, offset: number) => [at2[0] + norm[0] * offset, at2[1] + norm[1] * offset];
      const gates = fort.features.filter((f: any) => f.seatGate && f.access && rimDistance([f.x, f.y], ring) < 1);
      const entries: any[] = [];
      const roadAt = (p: any, range: number) => {
        let limit = range, best: any = null;
        for (const e of g.edgesNear(p[0] - range, p[1] - range, p[0] + range, p[1] + range)) {
          const a = g.ea[e], b = g.eb[e];
          const t = (projSeg as any)(...p, g.x[a], g.y[a], g.x[b], g.y[b]);
          const q = [g.x[a] + (g.x[b] - g.x[a]) * t, g.y[a] + (g.y[b] - g.y[a]) * t];
          if (distance(p, q) < limit) {
            best = q;
            limit = distance(p, q);
          }
        }
        return best;
      };
      for (const feature of gates) {
        const pos = [feature.x, feature.y], norm = [-Math.cos(feature.ang), -Math.sin(feature.ang)];
        const publicEnd = roadAt([feature.access[0], feature.access[1]], 18) ?? roadAt(pos, 18);
        if (!publicEnd || !site.segDry(...publicEnd, ...pos, 2, 2)) continue;
        const start = [inner(pos, norm, Math.max(5, wall.w + 2)), vertex(feature.access, 4)].find((p) => nav.clear(p) && site.segDry(...pos, ...p, 2, 2));
        if (start) entries.push({ pos, pathStart: start, feature: { ...feature, access: [...publicEnd, ...pos, ...start] }, existing: true });
      }
      for (const c of crosses) {
        if (entries.some((e) => distance(e.pos, c.pos) < 20)) continue;
        const start = inner(c.pos, c.norm, Math.max(5, wall.w + 2));
        if (!nav.clear(start) || !site.segDry(...c.pos, ...start, 2, 1.5)) continue;
        entries.push({ pos: c.pos, pathStart: start, node: c.node, existing: false, feature: {
          kind: "gatehouse",
          seatGate: true,
          x: c.pos[0],
          y: c.pos[1],
          ang: Math.atan2(-c.norm[1], -c.norm[0]),
          s: Math.max(7, Math.min(14, c.width + 2)),
          access: [...c.pos, ...c.pos, ...start]
        } });
      }
      const frontages: any[] = [];
      for (let i = 0; i < ring.length; i += 2) {
        const a = vertex(ring, i), b = vertex(ring, (i + 2) % ring.length), len = distance(a, b);
        if (len < 24) continue;
        for (const f of [0.5, 0.25, 0.75]) {
          const pos = mix(a, b, f), n = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
          if (!(pointInPoly as any)(...inner(pos, n, 1), ring)) {
            n[0] *= -1;
            n[1] *= -1;
          }
          const out = roadAt(inner(pos, n, -8), 26), start = inner(pos, n, Math.max(5, wall.w + 2));
          if (!out || (out[0] - pos[0]) * n[0] + (out[1] - pos[1]) * n[1] > -0.5 || !nav.clear(start) || !site.segDry(...out, ...pos, 2, 2) || !site.segDry(...pos, ...start, 2, 2)) continue;
          if (entries.some((e) => distance(e.pos, pos) < 20)) continue;
          frontages.push({ pos, pathStart: start, existing: false, feature: {
            kind: "gatehouse",
            seatGate: true,
            x: pos[0],
            y: pos[1],
            ang: Math.atan2(-n[1], -n[0]),
            s: 9,
            access: [...out, ...pos, ...start]
          } });
        }
      }
      frontages.sort((a, b) => distance(a.pos, vertex(a.feature.access, 0)) - distance(b.pos, vertex(b.feature.access, 0)));
      entries.push(...frontages);
      const palace = blocks.find((b) => b.role === "palace" && b.assembly?.roofs.some((r: any) => r.use === "audience" && pointInPoly(r.poly[0], r.poly[1], ring)));
      const hall3 = palace?.assembly.roofs.filter((r: any) => r.use === "audience").sort((a: any, b: any) => Math.abs(area(b.poly)) - Math.abs(area(a.poly)))[0];
      const thresholds2: any[] = [];
      if (hall3) {
        if (palace.estateEntry && nav.clear(palace.estateEntry)) thresholds2.push(palace.estateEntry);
        for (let i = 0; i < hall3.poly.length; i += 2) {
          const a = vertex(hall3.poly, i), b = vertex(hall3.poly, (i + 2) % hall3.poly.length), m = mix(a, b, 0.5), len = distance(a, b);
          if (len < 1) continue;
          for (const side of [-1, 1]) {
            const p = [m[0] + (b[1] - a[1]) * side * 4 / len, m[1] - (b[0] - a[0]) * side * 4 / len];
            if (nav.clear(p)) thresholds2.push(p);
          }
        }
      }
      const hallPath = (sources: any) => {
        const options = thresholds2.flatMap((p) => sources.map((q: any) => ({ p, q, d: distance(p, q) }))).sort((a, b) => a.d - b.d);
        for (const o of options.slice(0, 24)) {
          const path = nav.route(o.q, o.p);
          if (path) return path;
        }
        return null;
      };
      let hallJoined = false;
      const network: any[] = [];
      const paths: any[] = [];
      const addPath = (path: any) => {
        paths.push(path);
        network.push(...path);
      };
      const accessible = /* @__PURE__ */ new Set<any>();
      const chosen = /* @__PURE__ */ new Set<any>();
      for (const e of entries) {
        let connects = false;
        const supply = network.length !== 0;
        const byDistance = lots.slice().sort((a, b) => distance(a.lakesideEntry, e.pathStart) - distance(b.lakesideEntry, e.pathStart));
        for (const lot of byDistance) {
          if (accessible.has(lot)) continue;
          const anchors = connects ? network.slice().sort((a, b) => distance(a, lot.lakesideEntry) - distance(b, lot.lakesideEntry)).slice(0, 8) : [];
          let path = null;
          for (const a of [...anchors, e.pathStart]) {
            path = nav.route(a, lot.lakesideEntry);
            if (path) break;
          }
          if (!path) continue;
          addPath(path);
          accessible.add(lot);
          connects = true;
        }
        if (!supply && !connects && !hallJoined) {
          const path = hallPath([e.pathStart]);
          if (path) {
            addPath(path);
            connects = true;
            hallJoined = true;
          }
        }
        if (!connects && supply && !e.existing && e.node !== void 0 && chosen.size < 3 && ![...chosen].some((c) => distance(c.pos, e.pos) < 60)) {
          const options = network.slice().sort((a, b) => distance(a, e.pathStart) - distance(b, e.pathStart));
          for (const p of options.slice(0, 3)) {
            const path = nav.route(e.pathStart, p);
            if (path) {
              addPath(path);
              connects = true;
              break;
            }
          }
        }
        if (connects) chosen.add(e);
      }
      if (!hallJoined && network.length) {
        const path = hallPath(network);
        if (path) addPath(path);
      }
      for (const e of chosen) {
        if (e.existing) {
          const old = gates.find((g2: any) => g2.x === e.pos[0] && g2.y === e.pos[1]);
          if (old) Object.assign(old, e.feature);
        } else fort.features.push(e.feature);
      }
      for (const old of gates) {
        if ([...chosen].some((e) => e.existing && distance(e.pos, [old.x, old.y]) < 0.1)) continue;
        if (!site.segDry(old.x, old.y, old.access[4], old.access[5], 1.6, 1.5))
          fort.features.splice(fort.features.indexOf(old), 1);
      }
      for (const c of crosses) {
        if (entries.some((e) => chosen.has(e) && distance(e.pos, c.pos) < 1)) {
          g.nodeKeep[c.node] = 1;
          continue;
        }
        let node2 = c.node;
        while (g.degree(node2) === 1 && !g.nodeKeep[node2]) {
          const e = g.adj[node2][0];
          if (g.ebridge[e]) break;
          node2 = g.other(e, node2);
          g.removeEdge(e);
        }
      }
      for (const b of lots) b.lakesideAccessible = accessible.has(b);
      if (paths.length) fort.features.push({ kind: "gardenWalk", width: 3.2, paths: paths.map((path) => Float32Array.from(path.flat())) });
    }
    for (let i = blocks.length - 1; i >= 0; i--) if (blocks[i].lakesideEntry && !blocks[i].lakesideAccessible) blocks.splice(i, 1);
    for (let i = 0; i < blocks.length; i++) if (blocks[i].lakesideEntry) blocks[i].id = i;
  }

