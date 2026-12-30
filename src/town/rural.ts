  // 星球推演 · 城市生成器源码/src/rural.js
  var COVER: Record<string, number> = { none: 0, field: 1, meadow: 2, forest: 3, garden: 4, marsh: 5, rock: 6, terrace: 7, barren: 8, strand: 9 };
  function rasterPoly(M: Uint8Array, bn: number, bc: number, half: number, poly: ArrayLike<number>, v: number): void {
    let y0 = Infinity, y1 = -Infinity;
    for (let i = 1; i < poly.length; i += 2) {
      y0 = Math.min(y0, poly[i]);
      y1 = Math.max(y1, poly[i]);
    }
    const j0 = Math.max(0, Math.ceil((y0 + half) / bc)), j1 = Math.min(bn - 1, Math.floor((y1 + half) / bc)), n = poly.length;
    const xs: number[] = [];
    for (let j = j0; j <= j1; j++) {
      const y = -half + j * bc;
      xs.length = 0;
      for (let i = 0, k = n - 2; i < n; k = i, i += 2) {
        const ay = poly[k + 1], by = poly[i + 1];
        if (ay > y !== by > y) xs.push(poly[k] + (poly[i] - poly[k]) * (y - ay) / (by - ay));
      }
      xs.sort((a, b) => a - b);
      for (let q = 0; q + 1 < xs.length; q += 2) {
        const i0 = Math.max(0, Math.ceil((xs[q] + half) / bc)), i1 = Math.min(bn - 1, Math.floor((xs[q + 1] + half) / bc));
        for (let i = i0; i <= i1; i++) M[j * bn + i] = v;
      }
    }
  }
  function rasterLine(M: any, bn: number, bc: number, half: number, ax: number, ay: number, bx: number, by: number, r: number, v: number): void {
    const L = Math.hypot(bx - ax, by - ay), st = Math.max(1, Math.ceil(L / (bc * 0.7))), rc = Math.ceil(r / bc);
    for (let s = 0; s <= st; s++) {
      const x = ax + (bx - ax) * s / st, y = ay + (by - ay) * s / st, ci = Math.round((x + half) / bc), cj = Math.round((y + half) / bc);
      for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) {
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= bn || j >= bn || Math.hypot(di, dj) * bc > r + bc * 0.5) continue;
        M[j * bn + i] = v;
      }
    }
  }
  function chordConvex(poly: any, px: number, py: number, dx: number, dy: number) {
    const n = poly.length, hits: number[] = [];
    for (let i = 0, k = n - 2; i < n; k = i, i += 2) {
      const ax = poly[k], ay = poly[k + 1], bx = poly[i], by = poly[i + 1];
      const sa = (ax - px) * -dy + (ay - py) * dx, sb = (bx - px) * -dy + (by - py) * dx;
      if (sa > 0 === sb > 0) continue;
      const t = sa / (sa - sb);
      hits.push(ax + (bx - ax) * t, ay + (by - ay) * t);
    }
    return hits.length >= 4 ? hits.slice(0, 4) : null;
  }
  function countryTrack(site: any, g: any, tracks: any[], origin: any, reach: number, startGap: number, blocked: any, clear: any, outward?: any): any {
    const [x, y] = origin;
    let best = null, bestCost = Infinity;
    const tryJoin = (ax: number, ay: number, bx: number, by: number, width: number, shared: boolean) => {
      const span = Math.hypot(bx - ax, by - ay);
      if (span < 0.5) return;
      const tx = (bx - ax) / span, ty = (by - ay) / span;
      const near = projSeg(x, y, ax, ay, bx, by);
      const offset = Math.min(45, Math.hypot(ax + tx * span * near - x, ay + ty * span * near - y) * 0.42) / span;
      for (const t of new Set([near - offset, near + offset, near].map((v) => Math.max(0, Math.min(1, v))))) {
        const px = ax + tx * span * t, py = ay + ty * span * t;
        const dx = px - x, dy = py - y, distance4 = Math.hypot(dx, dy), newJunction = shared ? 0 : 24;
        if (distance4 < startGap || distance4 > reach || distance4 + newJunction >= bestCost || outward && dx * outward[0] + dy * outward[1] < 0) continue;
        const forward = dx * tx + dy * ty < 0 ? -1 : 1, bank = dy * tx - dx * ty < 0 ? -1 : 1;
        const lead = Math.min(24, distance4 * 0.28), join = Math.min(38, distance4 * 0.3);
        const x1 = x + lead * (outward ? outward[0] : dx / distance4), y1 = y + lead * (outward ? outward[1] : dy / distance4);
        const x2 = px - join * (0.72 * tx * forward - 0.69 * ty * bank);
        const y2 = py - join * (0.72 * ty * forward + 0.69 * tx * bank);
        const points = [x, y], steps2 = Math.max(3, Math.ceil(distance4 / 14));
        let cost = newJunction, valid = true;
        for (let i = 1; i <= steps2; i++) {
          const u = i / steps2, v = 1 - u;
          const cx = v ** 3 * x + 3 * v * v * u * x1 + 3 * v * u * u * x2 + u ** 3 * px;
          const cy = v ** 3 * y + 3 * v * v * u * y1 + 3 * v * u * u * y2 + u ** 3 * py;
          const x0 = points[points.length - 2], y0 = points[points.length - 1];
          if (!clear(x0, y0, cx, cy) || !site.segDry(x0, y0, cx, cy, 2, 3)) {
            valid = false;
            break;
          }
          const length = Math.hypot(cx - x0, cy - y0), samples = Math.max(1, Math.ceil(length / 3));
          for (let j = 1; j <= samples; j++) {
            const sx = x0 + (cx - x0) * j / samples, sy = y0 + (cy - y0) * j / samples;
            if (site.fine?.cd && site.fbil(site.fine.cd, sx, sy) < 2 || Math.hypot(sx - x, sy - y) > startGap && Math.hypot(sx - px, sy - py) > width / 2 + 6 && blocked(sx, sy)) {
              valid = false;
              break;
            }
          }
          if (!valid) break;
          cost += length + 5 * Math.abs(site.groundAt(cx, cy) - site.groundAt(x0, y0));
          points.push(cx, cy);
        }
        if (valid && cost < bestCost) {
          best = points;
          bestCost = cost;
        }
      }
    };
    for (const e of g.edgesNear(x - reach, y - reach, x + reach, y + reach)) {
      if (g.ebridge[e] || g.ecls[e] > 1) continue;
      const a = g.ea[e], b = g.eb[e];
      tryJoin(g.x[a], g.y[a], g.x[b], g.y[b], g.ew[e], false);
    }
    for (const track of tracks) for (let i = 2; i < track.length; i += 2)
      tryJoin(track[i - 2], track[i - 1], track[i], track[i + 1], 2.6, true);
    return best;
  }
  const ruralTrackClearance = 2.6 / 2 + .01; // 路面半宽，加上坐标存入 Float32Array 的余量。
  // 小路按村心到大路的顺序存放。从接入点向村心走，圆形路头碰到第一处院界时停下。
  function hamletApproach(track: number[], plots: { pq: number[] }[]): number[] | null {
    for (let i = track.length - 2; i >= 2; i -= 2) {
      const x = track[i], y = track[i + 1], dx = track[i - 2] - x, dy = track[i - 1] - y;
      const clear = (t: number) => plots.every(({pq}) => distPolySeg(pq, x, y, x + t * dx, y + t * dy) >= ruralTrackClearance);
      if (clear(1)) continue;
      let lo = 0, hi = 1;
      for (let j = 0; j < 12; j++) {
        const t = (lo + hi) / 2;
        if (clear(t)) lo = t;
        else hi = t;
      }
      if (Math.hypot(dx, dy) * lo < .1) return i + 2 < track.length ? track.slice(i) : null;
      return [x + lo * dx, y + lo * dy, ...track.slice(i)];
    }
    return track;
  }
  // 距离场在放置农庄前生成。已建农庄的新小路要直接按线段和路宽检查。
  function farmClearOfTracks(poly: number[], tracks: number[][], start: number): boolean {
    for (let j = start; j < tracks.length; j++) {
      const pts = tracks[j];
      for (let k = 2; k < pts.length; k += 2) {
        if (distPolySeg(poly, pts[k-2], pts[k-1], pts[k], pts[k+1]) < ruralTrackClearance) return false;
      }
    }
    return true;
  }
  function plotOccupancy(blocks: {poly: number[]; bbox: number[]}[]) {
    const grid = new Grid(96), stamp: number[] = [], near: number[] = [], occupied: { poly: number[]; bbox: number[] }[] = [];
    let mark = 0;
    const add = (block: typeof blocks[number]) => {
      grid.insertBox(occupied.length, ...(block.bbox as [number, number, number, number]));
      occupied.push(block);
    };
    for (const block of blocks) add(block);
    const overlaps = (poly: any, bounds: any = bbox(poly)) => {
      near.length = 0;
      grid.query(...(bounds as [number, number, number, number]), near, stamp, ++mark);
      return near.some((id) => {
        const block = occupied[id], bb = block.bbox;
        return bounds[0] < bb[2] && bounds[2] > bb[0] && bounds[1] < bb[3] && bounds[3] > bb[1] && blockInteriorsOverlap(poly, block.poly);
      });
    };
    const clearsTrack = (ax: number, ay: number, bx: number, by: number) => {
      near.length = 0;
      grid.query(Math.min(ax,bx)-2, Math.min(ay,by)-2, Math.max(ax,bx)+2, Math.max(ay,by)+2, near, stamp, ++mark);
      return near.every(id => distPolySeg(occupied[id].poly, ax, ay, bx, by) >= ruralTrackClearance);
    };
    return { add, overlaps, clearsTrack };
  }
  function countryside(c: any): any {
    const { site, p, input, g, blocks, M, builtR, docks, fort, trackClear, precincts = [] } = c;
    const nomad = p.regime === "nomad";
    const half = site.half, axes = p.axes, cl = input.climate, seed = hash32(p.seed, "rural");
    const R = rng(seed), notes: string[] = [], nzO0 = noise2(hash32(seed, "farmOrient"));
    const { zone, cover: biomeCover, archipelago } = site.landscape;
    const treeless = biomeCover === "ice" || biomeCover === "tundra";
    const moistForest = biomeCover === "temperateRainforest";
    const arid = zone === "desert", dry3 = arid || zone === "steppe", cold = zone === "boreal" || zone === "tundra";
    const humidTropics = [zone, biomeCover].includes("rainforest");
    const rainwood = humidTropics || zone === "monsoon" || biomeCover === "monsoon";
    const forestBiome = rainwood ? 0.4 : zone === "boreal" || cl.biome === 4 || cl.biome === 5 ? 0.25 : 0;
    const habitableOutlyingLand = (x: number, y: number) => !input.city.deep && (!arid || site.freshWaterDistance(x, y) < 380);
    const snowLine = cl.snowLineM, treeLine = snowLine - 700;
    const bc = Math.max(5, 2 * half / 1300), bn = Math.ceil(2 * half / bc) + 1, built = new Uint8Array(bn * bn);
    for (const b of blocks) rasterPoly(built, bn, bc, half, b.face || b.poly, 1);
    for (const pr of precincts) rasterPoly(built, bn, bc, half, pr.ring, 1);
    for (const park of fort?.features || []) if (park.kind === "palacePark")
      rasterPoly(built, bn, bc, half, park.poly, 1);
    for (let e = 0; e < g.ea.length; e++) if (g.alive[e]) rasterLine(built, bn, bc, half, g.x[g.ea[e]], g.y[g.ea[e]], g.x[g.eb[e]], g.y[g.eb[e]], g.ew[e] / 2 + 1.5, 1);
    for (const d of docks) rasterPoly(built, bn, bc, half, d.poly, 1);
    if (fort) for (const s of fort.mask) rasterLine(built, bn, bc, half, s[0], s[1], s[2], s[3], s[4], 1);
    const tracks: number[][] = [];
    const reserveTrack = (track: number[]) => {
      tracks.push(track);
      for (let i = 2; i < track.length; i += 2)
        rasterLine(built, bn, bc, half, track[i - 2], track[i - 1], track[i], track[i + 1], 2.5, 1);
    };
    const villages: any[] = [], plotsInUse = plotOccupancy([...blocks, ...precincts.map((pr: any) => ({ poly: pr.ring, bbox: pr.bounds }))]);
    const clearPath = (ax: number, ay: number, bx: number, by: number) =>
      trackClear(ax, ay, bx, by) && plotsInUse.clearsTrack(ax, ay, bx, by);
    {
      const spacing = 1050 + 500 * R(), cand: any[] = [];
      for (let e = 0; e < g.ea.length; e++) {
        if (!g.alive[e] || g.ebridge[e] || g.ecls[e] > 1) continue;
        const a = g.ea[e], b = g.eb[e], L = Math.hypot(g.x[b] - g.x[a], g.y[b] - g.y[a]);
        for (let s = 0; s < L; s += 60) {
          const x = g.x[a] + (g.x[b] - g.x[a]) * s / L, y = g.y[a] + (g.y[b] - g.y[a]) * s / L;
          cand.push({ x, y, ang: Math.atan2(g.y[b] - g.y[a], g.x[b] - g.x[a]), e });
        }
      }
      const villageMax = Math.floor(Math.max(2, Math.round(2 * half * (2 * half) / 32e5))*p.settlementScale);
      cand.sort((A, B) => hash32(seed, "vc", Math.round(A.x), Math.round(A.y)) - hash32(seed, "vc", Math.round(B.x), Math.round(B.y)));
      for (const q of cand) {
        if (villages.length >= villageMax) break;
        const dm = Math.hypot(q.x - M[0], q.y - M[1]);
        if (dm < builtR * 1.5 + 500 || Math.abs(q.x) > half - 250 || Math.abs(q.y) > half - 250) continue;
        if (villages.some((v) => Math.hypot(v.x - q.x, v.y - q.y) < spacing)) continue;
        if (site.slopeAt(q.x, q.y) > 0.09 || site.wet(q.x, q.y, 40) || site.groundAt(q.x, q.y) > treeLine - 150) continue;
        if (!habitableOutlyingLand(q.x, q.y)) continue;
        // 路肩随实际路宽退让。至少一侧有可建宅地，才占用村距和耕作半径。
        const v = q, firstPlot = blocks.length, off = g.ew[v.e] / 2 + 1.5 + bc;
        const ux = Math.cos(v.ang), uy = Math.sin(v.ang), vx = -uy, vy = ux, len = 90 + 130 * R(), dep = 34 + 18 * R();
        for (const sg of [1, -1]) {
          if (R() < 0.2) continue;
          const a0 = -len / 2 + (R() - 0.5) * 30, a1 = len / 2 + (R() - 0.5) * 30;
          const poly = [v.x + ux * a0 + vx * off * sg, v.y + uy * a0 + vy * off * sg, v.x + ux * a1 + vx * off * sg, v.y + uy * a1 + vy * off * sg, v.x + ux * a1 + vx * (off + dep) * sg, v.y + uy * a1 + vy * (off + dep) * sg, v.x + ux * a0 + vx * (off + dep) * sg, v.y + uy * a0 + vy * (off + dep) * sg];
          const pp = area(poly) > 0 ? poly : [poly[6], poly[7], poly[4], poly[5], poly[2], poly[3], poly[0], poly[1]];
          if (!site.polyDry(pp, 4, 8)) continue;
          let clash = false;
          for (let k = 0; k < 8 && !clash; k += 2) {
            const i = Math.round((pp[k] + half) / bc), j = Math.round((pp[k + 1] + half) / bc);
            if (i < 0 || j < 0 || i >= bn || j >= bn || built[j * bn + i]) clash = true;
          }
          if (clash || plotsInUse.overlaps(pp)) continue;
          const id = blocks.length;
          blocks.push({ id, poly: Float32Array.from(pp), edgeCls: Uint8Array.from([2, 2, 2, 2]), kind: BLOCK_KIND.res, density: 0.18, bbox: bbox(pp), area: area(pp), face: Float32Array.from(pp), village: true });
          plotsInUse.add(blocks[blocks.length - 1]);
          rasterPoly(built, bn, bc, half, pp, 1);
        }
        if (blocks.length > firstPlot) villages.push(v);
      }
      if (villages.length && nomad) notes.push("营地外沿路有 " + villages.length + " 处小聚落。");
      else if (villages.length) notes.push(`\u57CE\u5916\u6CBF\u8DEF\u6709 ${villages.length} \u5904\u6751\u843D\uFF0C\u5404\u81EA\u5E26\u4E00\u5708\u83DC\u56ED\u4E0E\u7530\u5730\u3002`);
    }
    let hamlets = 0;
    {
      const tm = new Uint8Array(bn * bn);
      for (const b of blocks) if (!b.village || b.suburb) rasterPoly(tm, bn, bc, half, b.face || b.poly, 1);
      if (fort) for (const s2 of fort.mask) rasterLine(tm, bn, bc, half, s2[0], s2[1], s2[2], s2[3], s2[4], 1);
      let anyTown = false;
      for (let k = 0; k < tm.length; k += 7) if (tm[k]) {
        anyTown = true;
        break;
      }
      if (anyTown) {
        const dT = lfDist(tm, bn, bn, bc), dBu = lfDist(built, bn, bn, bc);
        const at2 = (F: any, x: number, y: number) => {
          const i = Math.round((x + half) / bc), j = Math.round((y + half) / bc);
          return i < 0 || j < 0 || i >= bn || j >= bn ? 1e9 : F[j * bn + i];
        };
        const RH = rng(hash32(seed, "hamlet")), pop = input.city.population;
        const want = Math.floor(p.settlementScale*Math.max(3, Math.min(26, Math.round(2 * Math.PI * builtR / 230 * Math.min(1.3, 0.55 + Math.sqrt(pop) / 400)))));
        const cand: any[] = [];
        const sp2 = Math.max(30, bc * 6);
        for (let y = -half + 200; y < half - 200; y += sp2) for (let x = -half + 200; x < half - 200; x += sp2) {
          const jx = x + (RH() - 0.5) * sp2, jy = y + (RH() - 0.5) * sp2, dt = at2(dT, jx, jy);
          if (dt < 45 || dt > 480) continue;
          cand.push({ x: jx, y: jy, dt, h: hash32(seed, "hc", Math.round(jx), Math.round(jy)) });
        }
        cand.sort((A, B) => A.dt / 480 + (A.h & 1023) / 1023 * 0.9 - (B.dt / 480 + (B.h & 1023) / 1023 * 0.9));
        const centers: any[] = [];
        for (const q of cand) {
          if (centers.length >= want) break;
          if (centers.some((c2) => Math.hypot(c2.x - q.x, c2.y - q.y) < 150)) continue;
          if (at2(dBu, q.x, q.y) < 26 || site.wet(q.x, q.y, 30) || site.slopeAt(q.x, q.y) > 0.09) continue;
          if (!habitableOutlyingLand(q.x, q.y)) continue;
          const ae = nearestArterialAngle(g, q.x, q.y, 300), a0 = ae ? ae[0] + (RH() < 0.5 ? 0 : Math.PI / 2) : RH() * Math.PI;
          const nH = 2 + Math.floor(RH() * 4), plots: { pq: number[]; cx: number; cy: number }[] = [];
          for (let t = 0; t < nH * 3 && plots.length < nH; t++) {
            const r: number = plots.length ? 18 + RH() * 34 : RH() * 8, a = RH() * Math.PI * 2;
            const cx: number = q.x + Math.cos(a) * r, cy: number = q.y + Math.sin(a) * r, ang = a0 + (RH() - 0.5) * 0.7 + (RH() < 0.3 ? Math.PI / 2 : 0);
            const w = 15 + RH() * 16, d = 11 + RH() * 10, ux = Math.cos(ang), uy = Math.sin(ang), vx = -uy, vy = ux;
            let pq: number[] = [cx - ux * w / 2 - vx * d / 2, cy - uy * w / 2 - vy * d / 2, cx + ux * w / 2 - vx * d / 2, cy + uy * w / 2 - vy * d / 2, cx + ux * w / 2 + vx * d / 2, cy + uy * w / 2 + vy * d / 2, cx - ux * w / 2 + vx * d / 2, cy - uy * w / 2 + vy * d / 2];
            if (area(pq) < 0) pq = [pq[6], pq[7], pq[4], pq[5], pq[2], pq[3], pq[0], pq[1]];
            let ok = site.polyDry(pq, 3, 6);
            for (let k = 0; k < 8 && ok; k += 2) if (at2(dBu, pq[k], pq[k + 1]) < 6 || at2(dT, pq[k], pq[k + 1]) < 30) ok = false;
            if (ok && at2(dBu, cx, cy) < 8) ok = false;
            if (ok) {
              for (const o of plots) if (polysOverlap(pq, o.pq, -4) || Math.hypot(o.cx - cx, o.cy - cy) < (w + d) * 0.45) ok = false;
            }
            if (!ok || plotsInUse.overlaps(pq)) continue;
            // dBu 是挑选聚落之前的快照，后来选中的宅地还须让开已接通的村道。
            if (tracks.some(path => {
              for (let i = 2; i < path.length; i += 2)
                if (distPolySeg(pq, path[i-2], path[i-1], path[i], path[i+1]) < ruralTrackClearance) return true;
              return false;
            })) continue;
            plots.push({ pq, cx, cy });
          }
          if (plots.length < 2) continue;
          centers.push(q);
          hamlets++;
          let mx = 0, my = 0;
          for (const pl of plots) {
            mx += pl.cx;
            my += pl.cy;
          }
          mx /= plots.length;
          my /= plots.length;
          // 村心来路受阻时，靠路一侧的宅地仍可接入。先裁到院外，再登记为后续村庄可共用的路。
          const blocked = (x: number, y: number) => at2(dT, x, y) < 12;
          for (const {cx, cy} of [{cx: mx, cy: my}, ...plots]) {
            const track = countryTrack(site, g, tracks, [cx, cy], 220, 22, blocked, clearPath);
            if (!track) continue;
            const path = hamletApproach(track, plots);
            if (path) {
              reserveTrack(path);
              break;
            }
          }
          for (const pl of plots) {
            const pq = pl.pq, ec = [255, 255, 255, 255];
            let fe = 0, fd = Infinity;
            for (let e2 = 0; e2 < 4; e2++) {
              const ex = (pq[e2 * 2] + pq[(e2 + 1) % 4 * 2]) / 2, ey = (pq[e2 * 2 + 1] + pq[(e2 + 1) % 4 * 2 + 1]) / 2, dd = Math.hypot(ex - mx, ey - my);
              if (dd < fd) {
                fd = dd;
                fe = e2;
              }
            }
            ec[fe] = 2;
            blocks.push({ id: blocks.length, poly: Float32Array.from(pq), edgeCls: Uint8Array.from(ec), kind: BLOCK_KIND.res, density: 0.3 + RH() * 0.25, wealth: 0.25, bbox: bbox(pq), area: area(pq), face: Float32Array.from(pq), village: true, hamlet: true });
            plotsInUse.add(blocks[blocks.length - 1]);
            rasterPoly(built, bn, bc, half, pq, 1);
          }
        }
        if (hamlets) notes.push(`\u57CE\u90CA\u6563\u7740 ${hamlets} \u7C07\u5C0F\u805A\u843D\uFF0C\u5176\u4E2D ${tracks.length} \u7C07\u6709\u5C0F\u8DEF\u63A5\u5165\u8DEF\u7F51\u3002`);
      }
    }
    let dB = lfDist(built, bn, bn, bc);
    const bAt = (x: number, y: number) => {
      const i = Math.round((x + half) / bc), j = Math.round((y + half) / bc);
      return i < 0 || j < 0 || i >= bn || j >= bn ? 1e9 : dB[j * bn + i];
    };
    const villageD = (x: number, y: number) => {
      let d = 1e9;
      for (const v of villages) d = Math.min(d, Math.hypot(v.x - x, v.y - y));
      return d;
    };
    const townM = new Uint8Array(bn * bn);
    for (const b of blocks) if (!b.village || b.suburb) rasterPoly(townM, bn, bc, half, b.face || b.poly, 1);
    if (fort) for (const s2 of fort.mask) rasterLine(townM, bn, bc, half, s2[0], s2[1], s2[2], s2[3], s2[4], 1);
    const dTown = lfDist(townM, bn, bn, bc);
    const tAt = (x: number, y: number) => {
      const i = Math.round((x + half) / bc), j = Math.round((y + half) / bc);
      return i < 0 || j < 0 || i >= bn || j >= bn ? 1e9 : dTown[j * bn + i];
    };
    const roadM = new Uint8Array(bn * bn);
    for (let e = 0; e < g.ea.length; e++) if (g.alive[e] && g.ecls[e] <= 1) rasterLine(roadM, bn, bc, half, g.x[g.ea[e]], g.y[g.ea[e]], g.x[g.eb[e]], g.y[g.eb[e]], 3, 1);
    const dRoad = lfDist(roadM, bn, bn, bc);
    const rAt = (x: number, y: number) => {
      const i = Math.round((x + half) / bc), j = Math.round((y + half) / bc);
      return i < 0 || j < 0 || i >= bn || j >= bn ? 1e9 : dRoad[j * bn + i];
    };
    const cc = Math.max(12, 2 * half / 620), cn = Math.ceil(2 * half / cc) + 1, cover = new Uint8Array(cn * cn);
    const nzF = noise2(hash32(seed, "forest")), nzA = noise2(hash32(seed, "arable")), nzW = noise2(hash32(seed, "wet"));
    const cultR = Math.max(900, builtR * 2.2 + 900), agri = Math.max(0.1, cl.agri), veg = cl.veg;
    const east = axes.culture === "east", mid = axes.culture === "mideast";
    const fieldSlope = east ? 0.1 : 0.12, terraceSlope = east || p.terraces ? 0.3 : 0;
    const gardenR = mid ? 95 : east ? 65 : 50, nzG = noise2(hash32(seed, "garden"));
    const fz = site.fine;
    const wetland = input.wetland?.some((value: number) => value >= 0.3) ? input.wetland : null;
    const slopeF = (x: number, y: number) => {
      const h = Math.max(20, cc), G = (a: number, b: number) => site.groundAt(a, b);
      return Math.hypot(G(x + h, y) - G(x - h, y), G(x, y + h) - G(x, y - h)) / (2 * h);
    };
    let nForest = 0;
    const wildCand: number[] = [], wildScore: number[] = [];
    for (let j = 0; j < cn; j++) for (let i = 0; i < cn; i++) {
      const x = -half + i * cc, y = -half + j * cc, k = j * cn + i;
      if (site.wet(x, y, 2)) continue;
      const db = bAt(x, y);
      if(fz?.deep){
        if(db<4) continue;
        const d=fz.deep, sl=slopeF(x,y), stone=site.fbil(d.ridge,x,y);
        const fertile=d.cave && site.fbil(d.food,x,y)>111 && db<half*.56 && sl<.13;
        cover[k]=stone>76||sl>.19 ? COVER['rock'] : fertile ? COVER['field'] : COVER['barren'];
        continue;
      }
      if (wetland && fz && !arid && biomeCover !== "ice") {
        const distance4 = site.fbil(fz.wd, x, y);
        if (distance4 < 53 && site.bil(wetland, x, y) >= 0.3 && slopeF(x, y) < 0.065) {
          const belt = 29 + 12 * nzW(x / 95, y / 95);
          if (distance4 < belt) {
            cover[k] = COVER['marsh'];
            continue;
          }
          if (distance4 < belt + 12) {
            cover[k] = COVER['meadow'];
            continue;
          }
        }
      }
      if (db < 4) continue;
      const e = site.groundAt(x, y), sl = slopeF(x, y), dp = fz ? site.fbil(fz.depth, x, y) : -1e3, above = dp > -900 ? -dp : 99;
      const dc = Math.min(db, villageD(x, y) * 0.9 + 60);
      const fn = fbm(nzF, x / 1100, y / 1100, 3), an = fbm(nzA, x / 420, y / 420, 2);
      if (biomeCover === "ice" || e > snowLine || sl > 0.75) {
        cover[k] = COVER['rock'];
        continue;
      }
      if (treeless || e > treeLine) {
        cover[k] = sl > 0.45 ? COVER['rock'] : COVER['meadow'];
        continue;
      }
      const irrigable = arid ? irrigationReach(site, x, y, sl, an) : 0;
      if (archipelago && fz) {
        const shore = site.fbil(fz.wd, x, y);
        if (shore < 16 + 8 * fn && site.freshWaterDistance(x, y) > shore + 15) {
          cover[k] = rainwood && above < 1 && sl < 0.035 ? COVER['marsh'] : COVER['strand'];
          continue;
        }
      }
      if (arid && irrigable < 0.13) {
        cover[k] = COVER['barren'];
        continue;
      }
      const riverEdge = site.maxRiverW && tAt(x, y) < 150 ? site.riverDist(x, y) : Infinity;
      const floodWidth = 26 + 30 * Math.max(0, 1 - above / 3) + 18 * nzW(x / 155, y / 155);
      if (riverEdge < floodWidth) {
        cover[k] = arid && irrigable > 0.65 ? COVER['forest'] : above < 1.15 && sl < 0.045 && !arid ? COVER['marsh'] : COVER['meadow'];
        continue;
      }
      if (above < 0.9 && sl < 0.03 && nzW(x / 260, y / 260) > -0.15) {
        cover[k] = east && db < cultR ? COVER['field'] : COVER['marsh'];
        continue;
      }
      if (db < gardenR * (0.55 + 0.9 * (nzG(x / 240, y / 240) + 0.5)) && sl < 0.16 || villageD(x, y) < 90 && sl < 0.14) {
        cover[k] = COVER['garden'];
        continue;
      }
      const reachF = Math.max(0, (dc - cultR) / cultR);
      const arable = agri * 1.15 + 0.35 + an * 0.45 - reachF * 0.9 - (dry3 && !east ? 0.1 : 0) - (above < 2.2 && !east ? 0.35 : 0);
      const wood = veg * 0.9 - 0.15 + forestBiome + fn * 1.1 + reachF * 0.45 - (arid ? 0.6 : 0) - (cold ? 0.1 : 0) + (above < 3 ? 0.1 : 0);
      if (sl > fieldSlope) {
        if (terraceSlope && sl < terraceSlope && dc < cultR * 0.8 && arable > 0.5 && an > -0.1) cover[k] = COVER['terrace'];
        else cover[k] = wood > -0.05 ? COVER['forest'] : COVER['meadow'];
        continue;
      }
      const wx = x + 380 * nzA(x / 1500 + 3.1, y / 1500), wy = y + 380 * nzA(x / 1500, y / 1500 - 7.7);
      const dv = villageD(x, y), dr = rAt(x, y);
      const prox = Math.max(Math.exp(-tAt(x, y) / (500 + builtR * 0.3)), Math.exp(-dv / 480), 0.4 * Math.exp(-dr / 220));
      const fert = Math.min(1.2, agri) * 0.55 + an * 0.35 - (above < 2.2 && !east ? 0.3 : 0) - (dry3 && !east ? 0.12 : 0) - Math.min(1, sl / fieldSlope) * 0.2;
      const patch = fbm(nzF, wx / 900, wy / 900, 4);
      const cultivation = arid ? 0.55 * irrigable : humidTropics ? -0.35 : moistForest ? -0.24 : rainwood ? -0.1 : 0;
      const fieldS = prox * 1.3 + fert - 0.85 - patch * 0.4 + (east ? 0.12 : 0) + cultivation;
      if (fieldS > 0) cover[k] = COVER['field'];
      else if (arid) cover[k] = irrigable > 0.6 && (fn > -0.25 || above < 2.5) ? COVER['forest'] : COVER['meadow'];
      else {
        const w2 = patch * 0.9 + nzW(wx / 700, wy / 700) * 0.5 - prox * 1.2;
        cover[k] = COVER['meadow'];
        wildCand.push(k);
        wildScore.push(w2);
      }
    }
    if (wildCand.length) {
      const forestShare: Record<string, number> = { rainforest: 0.9, monsoon: 0.72, savanna: 0.23, steppe: 0.09, mediterranean: 0.32, boreal: 0.7 };
      const fr = biomeCover === "grassland" ? 0.075 : moistForest ? 0.84 : forestShare[biomeCover as string] ?? forestShare[zone as string] ?? Math.max(0.3, Math.min(0.72, 0.38 + veg * 0.3 + forestBiome * 0.4));
      const ord = wildCand.map((_, i) => i).sort((a2, b2) => wildScore[b2] - wildScore[a2]);
      for (let q = 0; q < Math.round(ord.length * fr); q++) cover[wildCand[ord[q]]] = COVER['forest'];
    }
    for (let k = 0; k < cover.length; k++) {
      if (fz?.realm && cover[k] && cover[k] !== COVER['strand'] && cover[k] !== COVER['rock']) {
        const soil = magicCover(site,(k%cn)*cc-half,Math.floor(k/cn)*cc-half);
        if (soil) cover[k] = soil;
      }
      if(fz?.ancient && cover[k] && cover[k]!==COVER['strand'] && cover[k]!==COVER['marsh']) {
        const x=(k%cn)*cc-half,y=Math.floor(k/cn)*cc-half;
        if(site.fbil(fz.ancient.ridge,x,y)>89) cover[k]=COVER['rock'];
        else if(fz.ancient.forest && site.fbil(fz.ancient.forest,x,y)>142 && cover[k]!==COVER['rock']) cover[k]=COVER['forest'];
      }
      if (input.city.refuge && cover[k] && cover[k] !== COVER['rock']) cover[k]=COVER['barren'];
      if (nomad && (cover[k] === COVER['field'] || cover[k] === COVER['garden'] || cover[k] === COVER['terrace'])) cover[k] = COVER['meadow'];
      if (cover[k] === COVER['forest']) nForest++;
    }
    for (let pass = 0; pass < 2; pass++) {
      const nxt = cover.slice();
      for (let j = 1; j < cn - 1; j++) for (let i = 1; i < cn - 1; i++) {
        const k = j * cn + i, v = cover[k];
        if (v === 0 || v === COVER['rock'] || v === COVER['barren'] || v === COVER['strand']) continue;
        const cnt = new Uint8Array(10);
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) cnt[cover[k + dj * cn + di]]++;
        let best = v;
        for (let q = 1; q < cnt.length; q++) if (q !== COVER['rock'] && cnt[q] > cnt[best]) best = q;
        if (cnt[best] >= 5 && cnt[v] <= 3) nxt[k] = best;
      }
      cover.set(nxt);
    }
    const coverAt = (x: number, y: number) => {
      const i = Math.round((x + half) / cc), j = Math.round((y + half) / cc);
      return i < 0 || j < 0 || i >= cn || j >= cn ? 0 : cover[j * cn + i];
    };
    let farms = 0;
    const fp: number[] = [], foff: number[] = [], ftone: number[] = [], furrows: number[] = [], hedges: number[] = [], trees: number[] = [], wet: number[] = [];
    if(fz?.deep) {
      if(!nomad && fz.deep.cave) growMushroomBeds(site, seed, coverAt, bAt, rAt, half, cc, cn, cover, fp, foff, ftone);
      return landscape();
    }
    const hamletLinks = tracks.length;
    if (!nomad) {
      const spF = east ? 165 : mid ? 240 : 210, fr0 = rng(hash32(seed, "farms"));
      const gi0 = Math.floor(-half / spF), gi1 = Math.ceil(half / spF);
      const okCell = (x: number, y: number) => {
        const v = coverAt(x, y);
        return v === COVER['field'] || v === COVER['garden'] || v === COVER['meadow'] || v === COVER['terrace'];
      };
      const farmTrackStart = tracks.length;
      for (let gj = gi0; gj <= gi1; gj++) for (let gi = gi0; gi <= gi1; gi++) {
        const h = hash32(seed, "farm", gi, gj), x = (gi + 0.5 + ((h & 1023) / 1023 - 0.5) * 0.8) * spF, y = (gj + 0.5 + ((h >>> 10 & 1023) / 1023 - 0.5) * 0.8) * spF;
        if (Math.abs(x) > half - 60 || Math.abs(y) > half - 60) continue;
        if (coverAt(x, y) !== COVER['field'] && coverAt(x, y) !== COVER['terrace']) continue;
        const dt = tAt(x, y), dv = villageD(x, y);
        if (dt < 140 || dv < 200) continue;
        const pr = p.settlementScale * 0.62 * Math.exp(-Math.max(0, Math.min(dt, dv * 1.2) - 250) / 1500);
        if ((h >>> 20) / 4096 > pr) continue;
        if (site.slopeAt(x, y) > 0.08 || site.wet(x, y, 25) || bAt(x, y) < 22) continue;
        const ae = nearestArterialAngle(g, x, y, 260), a = ae ? ae[0] : nzO0(x / 1400, y / 1400) * Math.PI;
        const ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux, fw = (east ? 20 : 24) + 12 * fr0(), fd = (east ? 16 : 18) + 8 * fr0();
        const P2 = (u: number, v: number) => [x + ux * u + vx * v, y + uy * u + vy * v];
        let q = [...P2(-fw / 2, -fd / 2), ...P2(fw / 2, -fd / 2), ...P2(fw / 2, fd / 2), ...P2(-fw / 2, fd / 2)];
        if (area(q) < 0) q = rev(q);
        let clear = true;
        for (let dv2 = -fd / 2 - 8; dv2 <= fd / 2 + 8 && clear; dv2 += 6) for (let du = -fw / 2 - 8; du <= fw / 2 + 8; du += 6) {
          const [px, py] = P2(du, dv2);
          if (bAt(px, py) < 6 || !okCell(px, py) || site.wet(px, py, 4)) {
            clear = false;
            break;
          }
        }
        if (!clear || !site.polyDry(q, 3, 6) || precinctOverlap(precincts, q) || !farmClearOfTracks(q, tracks, farmTrackStart)) continue;
        const ec = [255, 255, 255, 255];
        let front = 0;
        if (ae) {
          let bd = Infinity;
          for (let e2 = 0; e2 < 4; e2++) {
            const mx = (q[e2 * 2] + q[(e2 + 1) % 4 * 2]) / 2, my = (q[e2 * 2 + 1] + q[(e2 + 1) % 4 * 2 + 1]) / 2, d = rAt(mx, my);
            if (d < bd) {
              bd = d;
              front = e2;
            }
          }
        } else front = fr0() < 0.5 ? 0 : 2;
        ec[front] = 2;
        const fx = (q[front * 2] + q[(front + 1) % 4 * 2]) / 2, fy = (q[front * 2 + 1] + q[(front + 1) % 4 * 2 + 1]) / 2;
        // 农庄与村落采用相同的接路半径，避免找到邻近道路后又被更短的搜索范围排除。
        const reach = 220;
        if (rAt(fx, fy) < reach) {
          const gap = Math.hypot(fx - x, fy - y);
          const blocked = (px: number, py: number) => {
            const i = Math.round((px + half) / bc), j = Math.round((py + half) / bc);
            return i < 0 || j < 0 || i >= bn || j >= bn || built[j * bn + i];
          };
          const track = countryTrack(
            site,
            g,
            tracks,
            [fx, fy],
            reach,
            8,
            blocked,
            clearPath,
            [(fx - x) / gap, (fy - y) / gap]
          );
          if (track) reserveTrack(track);
        }
        const id = blocks.length;
        blocks.push({ id, poly: Float32Array.from(q), edgeCls: Uint8Array.from(ec), kind: BLOCK_KIND.res, density: 0.12, bbox: bbox(q), area: area(q), face: Float32Array.from(q), village: true, farm: true });
        plotsInUse.add(blocks[id]);
        rasterPoly(built, bn, bc, half, q, 1);
        farms++;
      }
      if (farms) {
        dB = lfDist(built, bn, bn, bc);
        for (const b of blocks) {
          if (!b.farm) continue;
          const [cx, cy] = centroidOf(b.poly);
          for (let dy = -40; dy <= 40; dy += cc) for (let dx = -40; dx <= 40; dx += cc) {
            if (dx * dx + dy * dy > 1600) continue;
            const i = Math.round((cx + dx + half) / cc), j = Math.round((cy + dy + half) / cc);
            if (i < 0 || j < 0 || i >= cn || j >= cn) continue;
            const k = j * cn + i;
            if (cover[k] === COVER['field'] || cover[k] === COVER['meadow']) cover[k] = COVER['garden'];
          }
        }
        notes.push(`周边有 ${farms} 处农庄用地，其中 ${tracks.length - hamletLinks} 处通过田间小路接入路网。`);
      }
    }
    const S0 = east ? 150 + 60 * R() : mid ? 130 : 240 + 80 * R(), S = S0 * (arid || rainwood ? 0.41 : 0.62), jit = 0.45;
    const gx0 = Math.floor(-half / S) - 2, gx1 = Math.ceil(half / S) + 2;
    const nzS = noise2(hash32(seed, "size"));
    const keepSeed = (x: number, y: number, h: number) => {
      const dc = Math.min(Math.hypot(x - M[0], y - M[1]) - builtR, villageD(x, y));
      const pr = 0.78 - 0.45 * lfStep(300, 2500, dc) + 0.4 * nzS(x / 1500, y / 1500);
      return (h >>> 20) / 4096 < pr;
    };
    const seedPt = (a: number, b: number): any => {
      const h = hash32(seed, "vor", a, b), x = (a + 0.5 + ((h & 1023) / 1023 - 0.5) * 2 * jit) * S, y = (b + 0.5 + ((h >>> 10 & 1023) / 1023 - 0.5) * 2 * jit) * S;
      return [x, y, h, keepSeed(x, y, h)];
    };
    const enclosed = axes.culture === "west" && (input.city.era === "industrial" || (hash32(seed, "encl") & 3) === 0);
    const nzO = noise2(hash32(seed, "orient"));
    const isArable = (v: number) => v === COVER['field'] || v === COVER['terrace'];
    const furlongs = [];
    for (let b = gx0; !nomad && b <= gx1; b++) for (let a = gx0; a <= gx1; a++) {
      const [sx, sy, h, keep] = seedPt(a, b);
      if (!keep || Math.abs(sx) > half + S || Math.abs(sy) > half + S) continue;
      const E = S * 3.2;
      let poly = [sx - E, sy - E, sx + E, sy - E, sx + E, sy + E, sx - E, sy + E];
      for (let db2 = -4; db2 <= 4; db2++) for (let da = -4; da <= 4; da++) {
        if (!da && !db2) continue;
        const [tx, ty, , k2] = seedPt(a + da, b + db2);
        if (!k2) continue;
        const mx = (sx + tx) / 2, my = (sy + ty) / 2;
        poly = clipHalf(poly, mx, my, sx - tx, sy - ty);
        if (poly.length < 6) break;
      }
      if (poly.length < 6) continue;
      let good = 0, tot = 0, terr = 0;
      const bb = bbox(poly), st = Math.max(S / 6, Math.sqrt(Math.abs(area(poly))) / 10);
      for (let y = bb[1] + st / 2; y < bb[3]; y += st) for (let x = bb[0] + st / 2; x < bb[2]; x += st) {
        if (!pointInPoly(x, y, poly)) continue;
        tot++;
        const v = coverAt(x, y);
        if (isArable(v)) good++;
        if (v === COVER['terrace']) terr++;
      }
      if (!tot || good / tot < 0.3) continue;
      furlongs.push({ poly, sx, sy, h, terr: terr / Math.max(1, good) > 0.5 });
    }
    for (const F of furlongs) {
      const { poly, sx, sy, h } = F, fr = rng(h);
      let ang;
      const ae = nearestArterialAngle(g, sx, sy, 380), sl = slopeF(sx, sy);
      if (arid && sl <= 0.035) {
        const dx = site.freshWaterDistance(sx + 15, sy) - site.freshWaterDistance(sx - 15, sy);
        const dy = site.freshWaterDistance(sx, sy + 15) - site.freshWaterDistance(sx, sy - 15);
        ang = Math.hypot(dx, dy) > 0.1 ? Math.atan2(dy, dx) + Math.PI / 2 : ae ? ae[0] : nzO(sx / 1400, sy / 1400) * Math.PI;
      } else if (F.terr || sl > 0.035) {
        const hh = 12, G = (x: number, y: number) => site.groundAt(x, y);
        ang = Math.atan2(G(sx, sy + hh) - G(sx, sy - hh), G(sx + hh, sy) - G(sx - hh, sy)) + Math.PI / 2;
      } else if (ae && fr() < 0.75) ang = ae[0] + (fr() < 0.5 ? 0 : Math.PI / 2);
      else ang = nzO(sx / 1400, sy / 1400) * Math.PI * 1.5 + (fr() < 0.3 ? Math.PI / 2 : 0);
      const okAt = (x: number, y: number) => isArable(coverAt(x,y)) && bAt(x,y)>5 && !site.wet(x,y,3);
      subdivideFurlong(poly,sx,sy,h,fr,ang,F.terr,{east,mid,arid,rainwood,enclosed},okAt,{fp,foff,ftone,furrows});
      if (axes.culture === "west" && enclosed) {
        for (let i = 0, k = poly.length - 2; i < poly.length; k = i, i += 2) {
          if (fr() < 0.62) continue;
          const ax = poly[k], ay = poly[k + 1], bx = poly[i], by = poly[i + 1], L = Math.hypot(bx - ax, by - ay);
          let run: any = null;
          for (let s = 0; s <= L; s += 12) {
            const x = ax + (bx - ax) * s / L, y = ay + (by - ay) * s / L, ok = isArable(coverAt(x, y)) && bAt(x, y) > 6 && !site.wet(x, y, 2);
            if (ok) {
              if (!run) run = [x, y];
              if (fr() < 0.22) trees.push(x + (fr() - 0.5) * 4, y + (fr() - 0.5) * 4, 2.4 + 2 * fr());
            }
            if ((!ok || s + 12 > L) && run) {
              if (Math.hypot(x - run[0], y - run[1]) > 18) hedges.push(run[0], run[1], x, y);
              run = null;
            }
          }
        }
      }
    }
    const forestArea = nForest * cc * cc, sp = Math.max(9, Math.min(22, Math.sqrt(forestArea / 9e4)));
    const tn = noise2(hash32(seed, "trees"));
    for (let y = -half; y < half; y += sp) for (let x = -half; x < half; x += sp) {
      const jx = x + (tn(x * 0.37, y * 0.37) + 0.5) * sp * 0.9, jy = y + (tn(y * 0.41 + 9, x * 0.41) + 0.5) * sp * 0.9;
      const v = coverAt(jx, jy);
      if (v === COVER['forest']) {
        const edge = fbm(nzF, jx / 1100, jy / 1100, 3);
        if (!rainwood && edge < -0.25 && tn(jx * 0.05, jy * 0.05) < 0) continue;
        const e = site.groundAt(jx, jy), conifer = e > treeLine - 600 || cold;
        const radius = (conifer ? 2.6 : rainwood ? 4.2 : biomeCover === "scrub" ? 1.6 : 3.4) + (rainwood ? 5.3 : biomeCover === "scrub" ? 1.7 : 2.6) * Math.abs(tn(jx * 0.9, jy * 0.9)) * (sp / 14);
        if (bAt(jx, jy) < radius + 1 || site.wet(jx, jy, radius)) continue;
        trees.push(jx, jy, radius);
      } else if (v === COVER['meadow'] && !treeless && tn(jx * 0.11, jy * 0.13) > (dry3 || biomeCover === "grassland" ? 0.72 : 0.42) && bAt(jx, jy) > 8) trees.push(jx, jy, 3 + 2 * R());
      else if (v === COVER['marsh'] && R() < 0.5) wet.push(jx, jy, 5 + R() * 8);
    }
    if (!nomad) {
      const gs = mid ? 9 : 7;
      for (let y = -half; y < half; y += gs) for (let x = -half; x < half; x += gs) {
        if (coverAt(x, y) !== COVER['garden']) continue;
        const db = bAt(x, y);
        if (db < 5 || site.wet(x, y, 3)) continue;
        const pi = Math.floor(x / 36), pj = Math.floor(y / 36), hk = hash32(seed, "plot", pi, pj);
        if ((hk & 3) === 0) {
          if ((Math.round(x / gs) + Math.round(y / gs)) % 2 === 0) trees.push(x, y, 1.9 + (hk >>> 4 & 7) * 0.12);
        } else if ((hk & 3) === 1 && R() < 0.06) trees.push(x + (R() - 0.5) * 3, y + (R() - 0.5) * 3, 2.6);
      }
      const gp = 26;
      for (let y = -half; y < half; y += gp) for (let x = -half; x < half; x += gp) {
        const hk = hash32(seed, "veg", Math.round(x), Math.round(y));
        if ((hk & 3) === 0) continue;
        const cx = x + gp / 2, cy = y + gp / 2;
        if (coverAt(cx, cy) !== COVER['garden'] || (hash32(seed, "plot", Math.floor(cx / 36), Math.floor(cy / 36)) & 3) === 0) continue;
        const ae = nearestArterialAngle(g, cx, cy, 300), a = ae ? ae[0] : 0, ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux, hw = gp / 2 - 1.5;
        const q = [cx - ux * hw - vx * hw, cy - uy * hw - vy * hw, cx + ux * hw - vx * hw, cy + uy * hw - vy * hw, cx + ux * hw + vx * hw, cy + uy * hw + vy * hw, cx - ux * hw + vx * hw, cy - uy * hw + vy * hw];
        let ok = true;
        for (let k = 0; k < 8; k += 2) if (bAt(q[k], q[k + 1]) < 4 || site.wet(q[k], q[k + 1], 2) || coverAt(q[k], q[k + 1]) !== COVER['garden']) ok = false;
        if (!ok) continue;
        foff.push(fp.length / 2);
        fp.push(...q);
        ftone.push(6);
        for (let off = -hw; off < hw; off += 1.6) {
          const ch = chordConvex(q, cx + vx * off, cy + vy * off, ux, uy);
          if (ch) furrows.push(...ch);
        }
      }
    }
    if (fz && !arid && fz.lakeDistance) {
      const rp = rng(hash32(seed, "pond-reeds")), nf = fz.nf, cf = fz.cf, rs = 7;
      const pondNear = (x: number, y: number) => {
        for (const [dx, dy] of [[0, 0], [9, 0], [-9, 0], [0, 9], [0, -9]]) {
          const i = Math.round((x + dx + half) / cf), j = Math.round((y + dy + half) / cf);
          if (i >= 0 && j >= 0 && i < nf && j < nf && fz.kind[j * nf + i] === 4) return true;
        }
        return false;
      };
      for (let y = -half; y < half; y += rs) for (let x = -half; x < half; x += rs) {
        const w = site.fbil(fz.wd, x, y);
        if (w < 0.5 || w > 9 || site.fbil(fz.lakeDistance, x, y) > 10 || !pondNear(x, y)) continue;
        if (w > 0 && bAt(x, y) < 5) continue;
        if (rp() < 0.6) wet.push(x + (rp() - 0.5) * 5, y + (rp() - 0.5) * 5, 2.6 + rp() * 2.8);
      }
    }
    if (fz) {
      const reeds = wetland && !arid ? rng(hash32(seed, "urban-wetland-reeds")) : null;
      const rs = 16;
      for (let y = -half; y < half; y += rs) for (let x = -half; x < half; x += rs) {
        const w = site.fbil(fz.wd, x, y);
        if (w < 3 || w > 22) continue;
        const v = coverAt(x, y);
        if (v === COVER['field'] || v === COVER['barren'] || v === COVER['strand'] || treeless || v === 0) continue;
        if (bAt(x, y) < 6) {
          if (reeds && v === COVER['marsh'] && w > 6 && w < 19 && reeds() < 0.46) {
            wet.push(x + (reeds() - 0.5) * 5, y + (reeds() - 0.5) * 5, 3 + reeds() * 3);
          }
          continue;
        }
        if (R() < 0.45) trees.push(x + (R() - 0.5) * 8, y + (R() - 0.5) * 8, 2.8 + R() * 2.4);
      }
    }
    for (const cr of input.hydro ? input.hydro.creeks : []) for (let i = 0; i < cr.length; i += 3) {
      const ia = Math.max(0, i - 3), ib = Math.min(cr.length - 3, i + 3), tdx = cr[ib] - cr[ia], tdy = cr[ib + 1] - cr[ia + 1], tdl = Math.hypot(tdx, tdy) || 1;
      for (const sg of [1, -1]) {
        if (R() < 0.45) continue;
        const off = cr[i + 2] / 2 + 6 + R() * 6, along = (R() - 0.5) * 10;
        const x = cr[i] - sg * tdy / tdl * off + tdx / tdl * along, y = cr[i + 1] + sg * tdx / tdl * off + tdy / tdl * along;
        const v = coverAt(x, y);
        if (treeless || v === COVER['barren'] || v === COVER['strand'] || bAt(x, y) < 6 || site.wet(x, y, 3) || isArable(v) && R() < 0.6) continue;
        trees.push(x, y, 2.6 + R() * 2.2);
      }
    }
    return landscape();
    function landscape(){
      const counts: Record<string, number> = {};
      for (const v of cover) counts[v] = (counts[v] || 0) + 1;
      const share = (k: number) => ((counts[k] || 0) / cover.length * 100).toFixed(0) + "%";
      if (nomad) notes.push("营地周围的草甸约占图内面积的 " + share(COVER['meadow']) + "，水草丰茂处用来放牧。");
      else if(fz?.deep) notes.push(fz.deep.cave ?
        "沿渗水缓坡经营 "+ftone.length+" 畦菌床，岩脊占 "+share(6)+"。" :
        "海床沿水流分布着天然藻丛和礁群，礁台占 "+share(6)+"。");
      else notes.push(`\u57CE\u5916\u7528\u5730\uFF1A\u8015\u5730 ${share(1)}\u3001\u6797\u5730 ${share(3)}\u3001\u8349\u7538\u7267\u573A ${share(2)}\u3001\u83DC\u56ED\u679C\u56ED ${share(4)}\u3001\u6E7F\u5730 ${share(5)}\u3001\u68AF\u7530 ${share(7)}\u3001\u65F1\u8352\u5730 ${share(8)}\u3001\u6D77\u6EE8\u6EE9\u5730 ${share(9)}\u3002`);
      return {
        fields: { pts: Float32Array.from(fp), off: Uint32Array.from(foff), tone: Uint8Array.from(ftone) },
        farms,
        farmTracks: tracks,
        hamlets,
        furrows: Float32Array.from(furrows),
        hedges,
        trees,
        wet,
        notes,
        villages: villages.length,
        builtDistance: bAt,
        cover: { n: cn, c: cc, v: cover }
      };
    }
  }

  // 一丛菌床沿洞壁或等高线分叉。中心线和两侧同时验地，留出道路、水岸和采收间隙。
  function growMushroomBeds(site: any, seed: number, coverAt: any, bAt: any, rAt: any, half: number, cc: number, cn: number, cover: any, fp: number[], foff: number[], ftone: number[]): void {
    const random=rng(hash32(seed,"mushroom")), occupied=new Set<number>(), pitch=6, stride=Math.ceil(half*2/pitch)+2;
    const cell=(x: number, y: number)=>Math.floor((x+half)/pitch)+stride*Math.floor((y+half)/pitch);
    const ok=(x: number, y: number)=>coverAt(x,y)===COVER['field'] && bAt(x,y)>7 && rAt(x,y)>8 &&
      !occupied.has(cell(x,y)) && !site.wet(x,y,4);
    const G=(x: number, y: number)=>site.groundAt(x,y);
    const candidates: number[]=[];
    for(let k=0;k<cover.length;k++) if(cover[k]===COVER['field'] && random()<Math.min(.65,cc*cc/4750)) candidates.push(k);
    for(const k of candidates){
      const x=(k%cn+random()-.5)*cc-half,y=((k/cn|0)+random()-.5)*cc-half;
      if(!ok(x,y)) continue;
      const dx=G(x+27,y)-G(x-27,y),dy=G(x,y+27)-G(x,y-27);
      const a=Math.atan2(dy,dx)+Math.PI/2+(random()-.5)*.43;
      const cs=Math.cos(a),sn=Math.sin(a), bend=(random()-.5)*.019;
      const count=2+Math.floor(random()*2), hue=Math.floor(random()*4);
      for(let i=0;i<count;i++){
        const length=16+random()*37, width=6+random()*6.5, bias=(random()-.5)*22;
        const offset=i===0?0:i===1?21:-21, rim: number[]=[], base: number[]=[], stamps: any[]=[];
        const steps=Math.ceil(length/3);
        for(let j=0;j<=steps;j++){
          const q=2*j/steps-1, u=q*length+bias, v=offset+bend*u*u+1.9*Math.sin(q*3+i);
          const w=(.85+.32*random()+.16*Math.sin(7*q+offset))*width*Math.sqrt(Math.max(.02,1-q*q));
          const X=x+cs*u-sn*v,Y=y+sn*u+cs*v;
          if(!ok(X,Y)||!ok(X-sn*w,Y+cs*w)||!ok(X+sn*w,Y-cs*w)){
            if(stamps.length>=6)break;
            rim.length=base.length=stamps.length=0;
            continue;
          }
          rim.push(X-sn*w,Y+cs*w);
          base.push(X+sn*w,Y-cs*w);
          stamps.push([X,Y,w]);
        }
        if(stamps.length<6)continue;
        foff.push(fp.length/2);
        ftone.push((hue+i)%4);
        fp.push(...rim);
        for(let j=base.length-2;j>=0;j-=2)fp.push(base[j],base[j+1]);
        for(const [X,Y,w] of stamps)for(let v=-w-1;v<=w+2;v+=3)occupied.add(cell(X-sn*v,Y+cs*v));
      }
    }
  }

