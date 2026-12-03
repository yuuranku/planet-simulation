importScripts("institution-placement.js?build=160-civic-plots", "institution-grounds.js?build=1641-courtyard-links", "bridge-water.js?build=160-city-crossings");
(() => {
  // 星球推演 · 城市生成器源码/src/landscape-art.js
  var colors = {
    // Valley floor, lower slopes, uplands, woodland, cultivated greens, canopy ink.
    rainforest: ["9cb89a", "7d9b73", "818968", "3d765b", "769f70", "365f49"],
    monsoon: ["bac999", "95ac76", "a0906b", "577f55", "91b376", "466c48"],
    savanna: ["cbb77f", "b49b65", "a18e69", "797e4b", "a3a363", "636f40"],
    desert: ["e3c997", "d7af80", "b29980", "799361", "91ae71", "556f48"],
    steppe: ["c5bf86", "b8a877", "a49a7e", "87935d", "a6ad75", "68794e"],
    mediterranean: ["cec08b", "baa878", "aa967a", "8a9b66", "a5b176", "65794f"],
    temperateRainforest: ["9bad89", "819773", "8d8b69", "547c62", "91ad77", "47674e"],
    grassland: ["c9c28a", "b9ad79", "a09579", "859365", "a5b277", "687c51"],
    alpine: ["b0b68b", "a9a68a", "aaa29a", "6f8b70", "9ba77e", "58745e"],
    ice: ["e5e9e8", "d0d8d8", "b1bcbd", "a6b1a6", "b2bba9", "858f83"],
    temperate: ["aaba70", "96a462", "968c70", "688048", "a9b76a", "58733a"],
    boreal: ["a8b5a1", "91a597", "8a9184", "5f8078", "96ab89", "45665d"],
    tundra: ["bcbbaa", "aca995", "999991", "97a38a", "a7ad94", "788475"]
  };
  var rgb = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  var palettes = Object.fromEntries(Object.entries(colors).map(([zone, swatches]) => {
    const [low, mid, high, forest, garden4, canopy] = swatches;
    return [zone, {
      low: rgb(low),
      mid: rgb(mid),
      high: rgb(high),
      forest: rgb(forest),
      garden: rgb(garden4),
      dry: rgb("c5a77b"),
      wood: "#" + canopy,
      leaf: "#" + garden4,
      park: "#" + garden4
    }];
  }));
  function landscapeArt({ zone, cover }) {
    return palettes[cover] || palettes[zone];
  }
  function irrigationReach(site, x, y, slope, variation) {
    return (1 - site.freshWaterDistance(x, y) / (320 + 95 * variation)) * (1 - Math.min(1, slope / 0.22));
  }
  // 小河与水濠的水面上不长树：树冠离开画出来的水面和岸线
  function channelClearance(creeks, moats) {
    const segs = [], C = 48, grid = /* @__PURE__ */ new Map();
    const add = (ax, ay, bx, by, r) => {
      const id = segs.length;
      segs.push([ax, ay, bx, by, r]);
      const e = r + 7, i0 = Math.floor((Math.min(ax, bx) - e) / C), i1 = Math.floor((Math.max(ax, bx) + e) / C), j0 = Math.floor((Math.min(ay, by) - e) / C), j1 = Math.floor((Math.max(ay, by) + e) / C);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = i + "," + j;
        let a = grid.get(k);
        if (!a) grid.set(k, a = []);
        a.push(id);
      }
    };
    for (const cr of creeks) for (let i = 3; i < cr.length; i += 3) {
      const w = cr[i + 2] < 2.4 ? 1.6 : cr[i + 2] < 4.6 ? 3.2 : 6;
      add(cr[i - 3], cr[i - 2], cr[i], cr[i + 1], w / 2 + 1.2);
    }
    for (const m of moats) {
      if (!m.water) continue;
      const q = m.pts, n = q.length, closed = m.closed !== false;
      for (let i = 2; i < n + (closed ? 2 : 0); i += 2) add(q[(i - 2) % n], q[(i - 1) % n], q[i % n], q[(i + 1) % n], m.w / 2 + 2);
    }
    if (!segs.length) return () => true;
    return (x, y, r) => {
      const ids = grid.get(Math.floor(x / C) + "," + Math.floor(y / C));
      if (!ids) return true;
      for (const id of ids) {
        const [ax, ay, bx, by, hw] = segs[id], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2));
        if (Math.hypot(x - ax - t * dx, y - ay - t * dy) < hw + r * 0.8) return false;
      }
      return true;
    };
  }
  function supportsTrees(site, x, y) {
    const { zone, cover } = site.landscape;
    if (cover === "ice" || cover === "tundra") return false;
    if (site.groundAt(x, y) >= site.input.climate.snowLineM - 700) return false;
    return zone !== "desert" || site.freshWaterDistance(x, y) < 385;
  }
  function canopyForm({ zone, cover }, tempC) {
    if (cover === "alpine") return "needle";
    if (cover === "temperateRainforest") return tempC < 14 ? "needle" : "broad";
    if (cover === "scrub" || zone === "mediterranean") return "scrub";
    if (cover === "savanna" || zone === "savanna") return "umbrella";
    if (zone === "rainforest" || zone === "monsoon" || cover === "rainforest" || cover === "monsoon") return "broad";
    if (zone === "boreal" || cover === "taiga") return "needle";
    if (zone === "desert" && tempC >= 16) return "palm";
    return "round";
  }

  // 星球推演 · 城市生成器源码/src/contract.js
  var TOWN_ALGO = "town-1.2.29";
  var BLOCK_KIND = { res: 0, market: 1, civic: 2, harbor: 3, garden: 4, ribbon: 5 };
  var ROOF = { gable: 0, hip: 1, flat: 2, dome: 3, tower: 4, shed: 5, stall: 6, ger: 7, hut: 8 };

  // 星球推演 · 城市生成器源码/src/geom.js
  function area(p) {
    let s = 0;
    const n = p.length;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) s += p[j] * p[i + 1] - p[i] * p[j + 1];
    return s / 2;
  }
  function centroid(p) {
    let a = 0, cx = 0, cy = 0;
    const n = p.length;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const f = p[j] * p[i + 1] - p[i] * p[j + 1];
      a += f;
      cx += (p[j] + p[i]) * f;
      cy += (p[j + 1] + p[i + 1]) * f;
    }
    if (Math.abs(a) < 1e-9) {
      let sx = 0, sy = 0;
      for (let i = 0; i < n; i += 2) {
        sx += p[i];
        sy += p[i + 1];
      }
      return [sx / (n / 2), sy / (n / 2)];
    }
    return [cx / (3 * a), cy / (3 * a)];
  }
  function perimeter(p) {
    let s = 0;
    const n = p.length;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) s += Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1]);
    return s;
  }
  function bbox(p) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      const x = p[i], y = p[i + 1];
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    return [x0, y0, x1, y1];
  }
  function pointInPoly(x, y, p) {
    let inside = false;
    const n = p.length;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const yi = p[i + 1], yj = p[j + 1];
      if (yi > y !== yj > y && x < (p[j] - p[i]) * (y - yi) / (yj - yi) + p[i]) inside = !inside;
    }
    return inside;
  }
  function segX(ax, ay, bx, by, cx, cy, dx, dy, eps = 1e-9) {
    const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy, den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-12) return null;
    const t = ((cx - ax) * sy - (cy - ay) * sx) / den, u = ((cx - ax) * ry - (cy - ay) * rx) / den;
    if (t < -eps || t > 1 + eps || u < -eps || u > 1 + eps) return null;
    return [t, u];
  }
  function properCross(ax, ay, bx, by, cx, cy, dx, dy, dtol = 1e-4) {
    const l1 = Math.hypot(bx - ax, by - ay) || 1, l2 = Math.hypot(dx - cx, dy - cy) || 1;
    const o1 = ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / l1, o2 = ((bx - ax) * (dy - ay) - (by - ay) * (dx - ax)) / l1;
    const o3 = ((dx - cx) * (ay - cy) - (dy - cy) * (ax - cx)) / l2, o4 = ((dx - cx) * (by - cy) - (dy - cy) * (bx - cx)) / l2;
    return (o1 > dtol && o2 < -dtol || o1 < -dtol && o2 > dtol) && (o3 > dtol && o4 < -dtol || o3 < -dtol && o4 > dtol);
  }
  function distPtSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let t = L > 0 ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(px - ax - dx * t, py - ay - dy * t);
  }
  function projSeg(px, py, ax, ay, bx, by) {
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let t = L > 0 ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
    return t < 0 ? 0 : t > 1 ? 1 : t;
  }
  function distSegSeg(ax, ay, bx, by, cx, cy, dx, dy) {
    if (segX(ax, ay, bx, by, cx, cy, dx, dy, 0)) return 0;
    return Math.min(distPtSeg(ax, ay, cx, cy, dx, dy), distPtSeg(bx, by, cx, cy, dx, dy), distPtSeg(cx, cy, ax, ay, bx, by), distPtSeg(dx, dy, ax, ay, bx, by));
  }
  function distPolySeg(p, ax, ay, bx, by) {
    if (pointInPoly(ax, ay, p) || pointInPoly(bx, by, p)) return 0;
    let d = Infinity;
    const n = p.length;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const e = distSegSeg(p[j], p[j + 1], p[i], p[i + 1], ax, ay, bx, by);
      if (e < d) d = e;
      if (d === 0) return 0;
    }
    return d;
  }
  function clipHalf(p, px, py, nx, ny) {
    const out = [], n = p.length;
    if (!n) return out;
    for (let i = 0; i < n; i += 2) {
      const j = (i + 2) % n, ax = p[i], ay = p[i + 1], bx = p[j], by = p[j + 1];
      const da = (ax - px) * nx + (ay - py) * ny, db = (bx - px) * nx + (by - py) * ny;
      if (da >= 0) out.push(ax, ay);
      if (da >= 0 !== db >= 0) {
        const t = da / (da - db);
        out.push(ax + (bx - ax) * t, ay + (by - ay) * t);
      }
    }
    return out;
  }
  function clipConvex(p, clip) {
    let r = p;
    const n = clip.length;
    for (let i = 0; i < n && r.length >= 6; i += 2) {
      const j = (i + 2) % n, dx = clip[j] - clip[i], dy = clip[j + 1] - clip[i + 1];
      r = clipHalf(r, clip[i], clip[i + 1], -dy, dx);
    }
    return r;
  }
  function isSimple(p) {
    const n = p.length / 2;
    if (n < 3) return false;
    for (let i = 0; i < n; i++) {
      const a = i * 2, b = (i + 1) % n * 2;
      for (let j = i + 1; j < n; j++) {
        if (j === i || (j + 1) % n === i || (i + 1) % n === j) continue;
        const c = j * 2, d = (j + 1) % n * 2;
        if (segX(p[a], p[a + 1], p[b], p[b + 1], p[c], p[c + 1], p[d], p[d + 1], -1e-7)) return false;
      }
    }
    return true;
  }
  function insetEdges(p, dist) {
    const n = p.length / 2;
    if (n < 3) return null;
    const lx = new Float64Array(n), ly = new Float64Array(n), tx = new Float64Array(n), ty = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = i * 2, b = (i + 1) % n * 2, dx = p[b] - p[a], dy = p[b + 1] - p[a + 1], L = Math.hypot(dx, dy) || 1;
      tx[i] = dx / L;
      ty[i] = dy / L;
      lx[i] = p[a] - ty[i] * dist[i];
      ly[i] = p[a + 1] + tx[i] * dist[i];
    }
    const meet = (i, j) => {
      const den = tx[i] * ty[j] - ty[i] * tx[j];
      if (Math.abs(den) < 1e-6) return [lx[j], ly[j]];
      const s = ((lx[j] - lx[i]) * ty[j] - (ly[j] - ly[i]) * tx[j]) / den;
      return [lx[i] + tx[i] * s, ly[i] + ty[i] * s];
    };
    let active = [];
    for (let i = 0; i < n; i++) active.push(i);
    for (let guard = 0; guard < n; guard++) {
      if (active.length < 3) return null;
      const m = active.length, V = [];
      for (let k = 0; k < m; k++) V.push(meet(active[(k - 1 + m) % m], active[k]));
      let drop = -1, worst = 0;
      for (let k = 0; k < m; k++) {
        const a = V[k], b = V[(k + 1) % m], e = active[k];
        const d = (b[0] - a[0]) * tx[e] + (b[1] - a[1]) * ty[e];
        if (d < worst - 1e-9) {
          worst = d;
          drop = k;
        }
      }
      if (drop < 0) {
        const inner = [];
        for (const v of V) inner.push(v[0], v[1]);
        if (area(inner) <= 0.5 || !isSimple(inner)) return null;
        const per = [], isAct = new Int32Array(n).fill(-1);
        active.forEach((e, k) => isAct[e] = k);
        for (let i = 0; i < n; i++) {
          let b = i;
          while (isAct[b] < 0) b = (b + 1) % n;
          const v = V[isAct[b]];
          per.push(v[0], v[1]);
        }
        return { inner, perVertex: per, edges: active.slice() };
      }
      active.splice(drop, 1);
    }
    return null;
  }
  function obb(p) {
    const n = p.length;
    let best = null;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const dx = p[i] - p[j], dy = p[i + 1] - p[j + 1], L = Math.hypot(dx, dy);
      if (L < 1e-6) continue;
      const ux2 = dx / L, uy2 = dy / L;
      let u02 = Infinity, u12 = -Infinity, v02 = Infinity, v12 = -Infinity;
      for (let k = 0; k < n; k += 2) {
        const u = p[k] * ux2 + p[k + 1] * uy2, v = -p[k] * uy2 + p[k + 1] * ux2;
        if (u < u02) u02 = u;
        if (u > u12) u12 = u;
        if (v < v02) v02 = v;
        if (v > v12) v12 = v;
      }
      const a = (u12 - u02) * (v12 - v02);
      if (!best || a < best.a) best = { a, ux: ux2, uy: uy2, u0: u02, u1: u12, v0: v02, v1: v12 };
    }
    if (!best) return null;
    let { ux, uy, u0, u1, v0, v1 } = best;
    if (v1 - v0 > u1 - u0) {
      const nux = -uy, nuy = ux;
      const nu0 = v0, nu1 = v1, nv0 = -u1, nv1 = -u0;
      ux = nux;
      uy = nuy;
      u0 = nu0;
      u1 = nu1;
      v0 = nv0;
      v1 = nv1;
    }
    const cu = (u0 + u1) / 2, cv = (v0 + v1) / 2;
    return { ux, uy, cx: cu * ux - cv * uy, cy: cu * uy + cv * ux, hu: (u1 - u0) / 2, hv: (v1 - v0) / 2 };
  }
  function satDepth(a, b) {
    let minDepth = Infinity;
    for (const P2 of [a, b]) {
      const n = P2.length;
      for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
        const ex = P2[i] - P2[j], ey = P2[i + 1] - P2[j + 1], L = Math.hypot(ex, ey);
        if (L < 1e-9) continue;
        const nx = -ey / L, ny = ex / L;
        let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
        for (let k = 0; k < a.length; k += 2) {
          const d = a[k] * nx + a[k + 1] * ny;
          if (d < a0) a0 = d;
          if (d > a1) a1 = d;
        }
        for (let k = 0; k < b.length; k += 2) {
          const d = b[k] * nx + b[k + 1] * ny;
          if (d < b0) b0 = d;
          if (d > b1) b1 = d;
        }
        const o = Math.min(a1, b1) - Math.max(a0, b0);
        if (o < minDepth) minDepth = o;
        if (minDepth <= 0) return minDepth;
      }
    }
    return minDepth;
  }
  function polysOverlap(a, b, shrink = 0.02) {
    const s = (p) => {
      const [cx, cy] = centroid(p), o = [];
      for (let i = 0; i < p.length; i += 2) {
        const dx = p[i] - cx, dy = p[i + 1] - cy, L = Math.hypot(dx, dy) || 1, k = Math.max(0, L - shrink) / L;
        o.push(cx + dx * k, cy + dy * k);
      }
      return o;
    };
    const A = s(a), B = s(b);
    for (let i = 0; i < A.length; i += 2) if (pointInPoly(A[i], A[i + 1], B)) return true;
    for (let i = 0; i < B.length; i += 2) if (pointInPoly(B[i], B[i + 1], A)) return true;
    const na = A.length, nb = B.length;
    for (let i = 0, j = na - 2; i < na; j = i, i += 2) for (let k = 0, l = nb - 2; k < nb; l = k, k += 2)
      if (segX(A[j], A[j + 1], A[i], A[i + 1], B[l], B[l + 1], B[k], B[k + 1], -1e-7)) return true;
    return false;
  }
  function douglas(pts, tol) {
    const n = pts.length / 2;
    if (n <= 2) return pts.slice();
    const keep = new Uint8Array(n);
    keep[0] = keep[n - 1] = 1;
    const st = [[0, n - 1]];
    while (st.length) {
      const [a, b] = st.pop();
      let md = 0, mi = -1;
      for (let i = a + 1; i < b; i++) {
        const d = distPtSeg(pts[i * 2], pts[i * 2 + 1], pts[a * 2], pts[a * 2 + 1], pts[b * 2], pts[b * 2 + 1]);
        if (d > md) {
          md = d;
          mi = i;
        }
      }
      if (md > tol && mi > 0) {
        keep[mi] = 1;
        st.push([a, mi], [mi, b]);
      }
    }
    const o = [];
    for (let i = 0; i < n; i++) if (keep[i]) o.push(pts[i * 2], pts[i * 2 + 1]);
    return o;
  }
  function chaikin(pts, iters, ok) {
    let p = pts;
    for (let it = 0; it < iters; it++) {
      const n = p.length / 2;
      if (n < 3) return p;
      const o = [p[0], p[1]];
      for (let i = 0; i < n - 1; i++) {
        const ax = p[i * 2], ay = p[i * 2 + 1], bx = p[i * 2 + 2], by = p[i * 2 + 3];
        const q = [ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25, ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75];
        if (i > 0) {
          if (!ok || ok(q[0], q[1])) o.push(q[0], q[1]);
          else o.push(ax, ay);
        }
        if (i < n - 2) {
          if (!ok || ok(q[2], q[3])) o.push(q[2], q[3]);
        }
      }
      o.push(p[p.length - 2], p[p.length - 1]);
      p = o;
    }
    return p;
  }
  function chaikinClosed(p, iters) {
    let q = p;
    for (let it = 0; it < iters; it++) {
      const n = q.length, o = [];
      for (let i = 0; i < n; i += 2) {
        const j = (i + 2) % n, ax = q[i], ay = q[i + 1], bx = q[j], by = q[j + 1];
        o.push(ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25, ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75);
      }
      q = o;
    }
    return q;
  }
  var Grid = class {
    cell;
    map = /* @__PURE__ */ new Map();
    constructor(cell) {
      this.cell = cell;
    }
    key(i, j) {
      return (i + 32768) * 65536 + (j + 32768);
    }
    insertBox(id, x0, y0, x1, y1) {
      const c = this.cell, i0 = Math.floor(x0 / c), i1 = Math.floor(x1 / c), j0 = Math.floor(y0 / c), j1 = Math.floor(y1 / c);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const k = this.key(i, j);
        let a = this.map.get(k);
        if (!a) this.map.set(k, a = []);
        a.push(id);
      }
    }
    query(x0, y0, x1, y1, out, stamp, mark) {
      const c = this.cell, i0 = Math.floor(x0 / c), i1 = Math.floor(x1 / c), j0 = Math.floor(y0 / c), j1 = Math.floor(y1 / c);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const a = this.map.get(this.key(i, j));
        if (!a) continue;
        for (const id of a) {
          if (stamp) {
            if (stamp[id] === mark) continue;
            stamp[id] = mark;
          }
          out.push(id);
        }
      }
      return out;
    }
  };
  function marching(v, n, level) {
    const segs = [];
    const at2 = (i, j) => v[j * n + i] - level;
    const ip = (x0, y0, x1, y1, a, b) => {
      const t = a / (a - b);
      return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
    };
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = at2(i, j), b = at2(i + 1, j), c = at2(i + 1, j + 1), d = at2(i, j + 1);
      const code = (a > 0 ? 8 : 0) | (b > 0 ? 4 : 0) | (c > 0 ? 2 : 0) | (d > 0 ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const T = () => ip(i, j, i + 1, j, a, b), R = () => ip(i + 1, j, i + 1, j + 1, b, c), B = () => ip(i, j + 1, i + 1, j + 1, d, c), L = () => ip(i, j, i, j + 1, a, d);
      const add = (p, q) => segs.push(p[0], p[1], q[0], q[1]);
      switch (code) {
        case 1:
          add(L(), B());
          break;
        case 14:
          add(B(), L());
          break;
        case 2:
          add(B(), R());
          break;
        case 13:
          add(R(), B());
          break;
        case 3:
          add(L(), R());
          break;
        case 12:
          add(R(), L());
          break;
        case 4:
          add(R(), T());
          break;
        case 11:
          add(T(), R());
          break;
        case 6:
          add(B(), T());
          break;
        case 9:
          add(T(), B());
          break;
        case 7:
          add(L(), T());
          break;
        case 8:
          add(T(), L());
          break;
        case 5: {
          const m2 = a + b + c + d > 0;
          if (m2) {
            add(L(), T());
            add(R(), B());
          } else {
            add(L(), B());
            add(R(), T());
          }
          break;
        }
        case 10: {
          const m2 = a + b + c + d > 0;
          if (m2) {
            add(T(), R());
            add(B(), L());
          } else {
            add(T(), L());
            add(B(), R());
          }
          break;
        }
      }
    }
    const key = (x, y) => Math.round(x * 1e3) * 1e7 + Math.round(y * 1e3);
    const m = segs.length / 4, startOf = /* @__PURE__ */ new Map(), used = new Uint8Array(m);
    for (let s = 0; s < m; s++) {
      const k = key(segs[s * 4], segs[s * 4 + 1]);
      let a = startOf.get(k);
      if (!a) startOf.set(k, a = []);
      a.push(s);
    }
    const endOf = /* @__PURE__ */ new Map();
    for (let s = 0; s < m; s++) {
      const k = key(segs[s * 4 + 2], segs[s * 4 + 3]);
      let a = endOf.get(k);
      if (!a) endOf.set(k, a = []);
      a.push(s);
    }
    const lines = [];
    for (let s0 = 0; s0 < m; s0++) {
      if (used[s0]) continue;
      used[s0] = 1;
      const line = [segs[s0 * 4], segs[s0 * 4 + 1], segs[s0 * 4 + 2], segs[s0 * 4 + 3]];
      for (; ; ) {
        const k = key(line[line.length - 2], line[line.length - 1]);
        const c = startOf.get(k);
        let nx = -1;
        if (c) {
          for (const s of c) if (!used[s]) {
            nx = s;
            break;
          }
        }
        if (nx < 0) break;
        used[nx] = 1;
        line.push(segs[nx * 4 + 2], segs[nx * 4 + 3]);
      }
      for (; ; ) {
        const k = key(line[0], line[1]);
        const c = endOf.get(k);
        let nx = -1;
        if (c) {
          for (const s of c) if (!used[s]) {
            nx = s;
            break;
          }
        }
        if (nx < 0) break;
        used[nx] = 1;
        line.unshift(segs[nx * 4], segs[nx * 4 + 1]);
      }
      lines.push(line);
    }
    return lines;
  }

  // 星球推演 · 城市生成器源码/src/rng.js
  function hash32(...parts) {
    let h = 2166136261 >>> 0;
    for (const p of parts) {
      const s = typeof p === "number" ? Number.isInteger(p) ? String(p) : p.toFixed(4) : p;
      for (let i = 0; i < s.length; i++) {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
      }
      h ^= 255;
      h = Math.imul(h, 16777619) >>> 0;
    }
    h ^= h >>> 16;
    h = Math.imul(h, 2146121005) >>> 0;
    h ^= h >>> 15;
    h = Math.imul(h, 2221713035) >>> 0;
    h ^= h >>> 16;
    return h >>> 0;
  }
  function rng(seed) {
    let s = seed >>> 0;
    const f = (() => {
      s = s + 1831565813 >>> 0;
      let t = s;
      t = Math.imul(t ^ t >>> 15, t | 1);
      t ^= t + Math.imul(t ^ t >>> 7, t | 61);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    });
    f.int = (n) => Math.floor(f() * n);
    f.range = (a, b) => a + (b - a) * f();
    f.pick = (a) => a[Math.floor(f() * a.length)];
    f.chance = (p) => f() < p;
    return f;
  }
  function noise2(seed) {
    const perm = new Uint8Array(512), r = rng(seed);
    for (let i = 0; i < 256; i++) perm[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = r.int(i + 1);
      const t = perm[i];
      perm[i] = perm[j];
      perm[j] = t;
    }
    for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
    const g = new Float32Array(256);
    for (let i = 0; i < 256; i++) g[i] = r() * 2 - 1;
    const fade = (t) => t * t * (3 - 2 * t);
    return (x, y) => {
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, X = xi & 255, Y = yi & 255;
      const a = g[perm[perm[X] + Y]], b = g[perm[perm[X + 1] + Y]], c = g[perm[perm[X] + Y + 1]], d = g[perm[perm[X + 1] + Y + 1]];
      const u = fade(fx), v = fade(fy);
      return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
    };
  }
  function fbm(n, x, y, oct = 3) {
    let s = 0, a = 1, f = 1, t = 0;
    for (let i = 0; i < oct; i++) {
      s += n(x * f + i * 17.3, y * f - i * 9.1) * a;
      t += a;
      a *= 0.5;
      f *= 2.03;
    }
    return s / t;
  }

  // 星球推演 · 城市生成器源码/src/graph.js
  var RoadGraph = class {
    x = [];
    y = [];
    adj = [];
    keep = null;
    nodeKeep = [];
    ea = [];
    eb = [];
    ew = [];
    ecls = [];
    ebridge = [];
    alive = [];
    ng = new Grid(30);
    eg = new Grid(40);
    estamp = new Int32Array(1 << 16);
    emark = 1;
    nstamp = new Int32Array(1 << 16);
    nmark = 1;
    snap;
    constructor(snap = 2) {
      this.snap = snap;
    }
    get nodeCount() {
      return this.x.length;
    }
    addNode(x, y) {
      const id = this.x.length;
      this.x.push(x);
      this.y.push(y);
      this.adj.push([]);
      this.nodeKeep.push(0);
      this.ng.insertBox(id, x, y, x, y);
      if (id >= this.nstamp.length) {
        const s = new Int32Array(this.nstamp.length * 2);
        s.set(this.nstamp);
        this.nstamp = s;
      }
      return id;
    }
    nearestNode(x, y, r, exclude = -1) {
      const out = [];
      this.nmark++;
      this.ng.query(x - r, y - r, x + r, y + r, out, this.nstamp, this.nmark);
      let best = -1, bd = r;
      for (const id of out) {
        if (id === exclude || !this.adj[id]) continue;
        const d = Math.hypot(this.x[id] - x, this.y[id] - y);
        if (d <= bd) {
          bd = d;
          best = id;
        }
      }
      return best;
    }
    edgesNear(x0, y0, x1, y1) {
      const out = [];
      this.emark++;
      this.eg.query(x0, y0, x1, y1, out, this.estamp, this.emark);
      return out.filter((e) => this.alive[e]);
    }
    pushEdge(a, b, w, cls, bridge) {
      const id = this.ea.length;
      this.ea.push(a);
      this.eb.push(b);
      this.ew.push(w);
      this.ecls.push(cls);
      this.ebridge.push(bridge);
      this.alive.push(true);
      this.adj[a].push(id);
      this.adj[b].push(id);
      if (id >= this.estamp.length) {
        const s = new Int32Array(this.estamp.length * 2);
        s.set(this.estamp);
        this.estamp = s;
      }
      const xa = this.x[a], ya = this.y[a], xb = this.x[b], yb = this.y[b];
      this.eg.insertBox(id, Math.min(xa, xb), Math.min(ya, yb), Math.max(xa, xb), Math.max(ya, yb));
      return id;
    }
    edgeBetween(a, b) {
      for (const e of this.adj[a]) if (this.alive[e] && (this.ea[e] === b || this.eb[e] === b)) return e;
      return -1;
    }
    other(e, n) {
      return this.ea[e] === n ? this.eb[e] : this.ea[e];
    }
    degree(n) {
      let d = 0;
      for (const e of this.adj[n]) if (this.alive[e]) d++;
      return d;
    }
    removeEdge(e) {
      if (!this.alive[e]) return;
      this.alive[e] = false;
      for (const n of [this.ea[e], this.eb[e]]) {
        const a = this.adj[n], i = a.indexOf(e);
        if (i >= 0) a.splice(i, 1);
      }
    }
    splitEdge(e, x, y) {
      const a = this.ea[e], b = this.eb[e];
      if (Math.hypot(this.x[a] - x, this.y[a] - y) < 0.01) return a;
      if (Math.hypot(this.x[b] - x, this.y[b] - y) < 0.01) return b;
      const m = this.addNode(x, y), w = this.ew[e], c = this.ecls[e], br = this.ebridge[e];
      this.removeEdge(e);
      this.pushEdge(a, m, w, c, br);
      this.pushEdge(m, b, w, c, br);
      return m;
    }
    /** 吸附到附近节点或边；都没有则新建节点 */
    locate(x, y, r = this.snap) {
      const n = this.nearestNode(x, y, r);
      if (n >= 0) return n;
      let best = -1, bd = r, bt = 0;
      for (const e of this.edgesNear(x - r, y - r, x + r, y + r)) {
        const a = this.ea[e], b = this.eb[e], d = distPtSeg(x, y, this.x[a], this.y[a], this.x[b], this.y[b]);
        if (d < bd) {
          bd = d;
          best = e;
          bt = projSeg(x, y, this.x[a], this.y[a], this.x[b], this.y[b]);
        }
      }
      if (best >= 0) {
        const a = this.ea[best], b = this.eb[best];
        return this.splitEdge(best, this.x[a] + (this.x[b] - this.x[a]) * bt, this.y[a] + (this.y[b] - this.y[a]) * bt);
      }
      return this.addNode(x, y);
    }
    /** 加入一段道路：先定终点（吸附），再按实际连线在交点拆分既有边，返回终点节点 */
    addSegment(na, bx, by, w, cls, bridge = false, snapEnd = this.snap) {
      const ax = this.x[na], ay = this.y[na];
      let endN = this.nearestNode(bx, by, snapEnd, na);
      if (endN >= 0) {
        bx = this.x[endN];
        by = this.y[endN];
      }
      const hits = [];
      for (const e of this.edgesNear(Math.min(ax, bx) - 1, Math.min(ay, by) - 1, Math.max(ax, bx) + 1, Math.max(ay, by) + 1)) {
        const a = this.ea[e], b = this.eb[e];
        if (a === na || b === na || endN >= 0 && (a === endN || b === endN)) continue;
        const r = segX(ax, ay, bx, by, this.x[a], this.y[a], this.x[b], this.y[b], 1e-9);
        if (!r || r[0] < 1e-6) continue;
        hits.push({ t: r[0], e, x: ax + (bx - ax) * r[0], y: ay + (by - ay) * r[0] });
      }
      hits.sort((p, q) => p.t - q.t);
      let cur = na;
      for (const h of hits) {
        if (!this.alive[h.e]) {
          const sub = this.edgesNear(h.x - 0.5, h.y - 0.5, h.x + 0.5, h.y + 0.5).find((e) => distPtSeg(h.x, h.y, this.x[this.ea[e]], this.y[this.ea[e]], this.x[this.eb[e]], this.y[this.eb[e]]) < 0.01);
          if (sub === void 0) continue;
          h.e = sub;
        }
        if (h.t > 1 - 1e-6 && endN < 0) {
          const m2 = this.splitEdge(h.e, h.x, h.y);
          if (m2 !== cur) this.link(cur, m2, w, cls, bridge);
          return m2;
        }
        const m = this.splitEdge(h.e, h.x, h.y);
        if (m !== cur) {
          this.link(cur, m, w, cls, bridge);
          cur = m;
        }
      }
      if (endN < 0) {
        endN = this.nearestNode(bx, by, 0.05, cur);
        if (endN < 0) {
          const near = this.edgesNear(bx - 0.05, by - 0.05, bx + 0.05, by + 0.05).find((e) => this.ea[e] !== cur && this.eb[e] !== cur && distPtSeg(bx, by, this.x[this.ea[e]], this.y[this.ea[e]], this.x[this.eb[e]], this.y[this.eb[e]]) < 0.02);
          endN = near !== void 0 ? this.splitEdge(near, bx, by) : this.addNode(bx, by);
        }
      }
      if (endN !== cur) this.link(cur, endN, w, cls, bridge);
      return endN;
    }
    onEdge(n, e) {
      return this.ea[e] === n || this.eb[e] === n;
    }
    link(a, b, w, cls, bridge) {
      if (a === b) return -1;
      const ex = this.edgeBetween(a, b);
      if (ex >= 0) {
        if (cls < this.ecls[ex]) {
          this.ecls[ex] = cls;
          this.ew[ex] = Math.max(w, this.ew[ex]);
        }
        return ex;
      }
      return this.pushEdge(a, b, w, cls, bridge);
    }
    /** 新边与端点处既有边的最小夹角（弧度） */
    minAngleAt(n, dx, dy) {
      let m = Math.PI;
      const L = Math.hypot(dx, dy) || 1;
      for (const e of this.adj[n]) {
        if (!this.alive[e]) continue;
        const o = this.other(e, n), ex = this.x[o] - this.x[n], ey = this.y[o] - this.y[n], l = Math.hypot(ex, ey) || 1;
        const c = (dx * ex + dy * ey) / (L * l);
        m = Math.min(m, Math.acos(Math.max(-1, Math.min(1, c))));
      }
      return m;
    }
    /** 线段 a→b 的第一个与既有边的交点（不含 a 的关联边） */
    firstHit(na, bx, by, ignoreEdge = -1) {
      const ax = this.x[na], ay = this.y[na];
      let best = null;
      for (const e of this.edgesNear(Math.min(ax, bx) - 1, Math.min(ay, by) - 1, Math.max(ax, bx) + 1, Math.max(ay, by) + 1)) {
        if (e === ignoreEdge) continue;
        const a = this.ea[e], b = this.eb[e];
        if (a === na || b === na) continue;
        const r = segX(ax, ay, bx, by, this.x[a], this.y[a], this.x[b], this.y[b], 1e-9);
        if (!r || r[0] < 1e-4) continue;
        if (!best || r[0] < best.t) best = { t: r[0], e, x: ax + (bx - ax) * r[0], y: ay + (by - ay) * r[0] };
      }
      return best;
    }
    /** 点到最近非关联边的距离 */
    clearance(x, y, r, skipNodes) {
      let d = r;
      for (const e of this.edgesNear(x - r, y - r, x + r, y + r)) {
        const a = this.ea[e], b = this.eb[e];
        if (skipNodes.includes(a) || skipNodes.includes(b)) continue;
        d = Math.min(d, distPtSeg(x, y, this.x[a], this.y[a], this.x[b], this.y[b]));
      }
      return d;
    }
    /** 半边法提取所有有界面（逆时针、正面积），返回节点序列 */
    faces() {
      const E = this.ea.length, used = new Uint8Array(E * 2), out = [];
      const sorted = this.adj.map((list, n) => list.filter((e) => this.alive[e]).map((e) => e).sort((p, q) => {
        const op = this.other(p, n), oq = this.other(q, n);
        return Math.atan2(this.y[op] - this.y[n], this.x[op] - this.x[n]) - Math.atan2(this.y[oq] - this.y[n], this.x[oq] - this.x[n]);
      }));
      for (let e = 0; e < E; e++) {
        if (!this.alive[e]) continue;
        for (let s = 0; s < 2; s++) {
          const h0 = e * 2 + s;
          if (used[h0]) continue;
          const face = [];
          let h = h0, guard = 0;
          while (!used[h] && guard++ < 1e5) {
            used[h] = 1;
            const ee = h >> 1, from = h & 1 ? this.eb[ee] : this.ea[ee], to = h & 1 ? this.ea[ee] : this.eb[ee];
            face.push(from);
            const lst = sorted[to], idx = lst.indexOf(ee), k = lst.length;
            const ne = lst[(idx - 1 + k) % k];
            h = ne * 2 + (this.ea[ne] === to ? 0 : 1);
          }
          out.push(face);
        }
      }
      return out;
    }
  };

  // 星球推演 · 城市生成器源码/src/shore-streets.ts
  function joinShoreStreets(g, site, width, blockLength, canBuild, onBend) {
    const fine = site.fine;
    if (!fine) return 0;
    const shoreDistance = (x, y) => site.fbil(fine.wd, x, y);
    const step = Math.max(6, Math.min(12, fine.cf));
    const limit = Math.max(100, Math.min(360, blockLength * 3.5));
    const nodes = g.nodeCount;
    let joined = 0;
    for (let u = 0; u < nodes; u++) {
      if (g.nodeKeep[u] || g.degree(u) !== 1) continue;
      const original = g.adj[u][0], back = g.other(original, u);
      if (g.ebridge[original]) continue;
      const x = g.x[u], y = g.y[u], dx = x - g.x[back], dy = y - g.y[back], length = Math.hypot(dx, dy);
      const distance4 = shoreDistance(x, y);
      if (distance4 < width / 2 || distance4 > Math.max(23, g.ew[original] + fine.cf) || length < 0.5) continue;
      let meetsWater = false;
      for (let d = step; d <= distance4 + 3 * step; d += step) {
        const kind = site.waterKindAt(x + dx * d / length, y + dy * d / length);
        if (kind === 2 || kind === 3 || kind === 4) {
          meetsWater = true;
          break;
        }
      }
      if (!meetsWater) continue;
      if (length < 2.4 * step && g.degree(back) >= 3 && g.adj[back].some((e) => {
        if (e === original || g.ebridge[e]) return false;
        const n = g.other(e, back), vx = g.x[n] - g.x[back], vy = g.y[n] - g.y[back], l = Math.hypot(vx, vy);
        return l > 0 && Math.abs((vx * dx + vy * dy) / (l * length)) < 0.65 && Math.abs(shoreDistance(g.x[back] + vx / l * step, g.y[back] + vy / l * step) - shoreDistance(g.x[back], g.y[back])) < step * 0.58;
      })) {
        g.removeEdge(original);
        joined++;
        continue;
      }
      const setback = Math.max(width / 2 + 3, distance4);
      const follow = (side) => {
        const points = [[x, y]];
        let walked = 0;
        while (walked < limit) {
          const [ax, ay] = points[points.length - 1];
          const gx = shoreDistance(ax + step, ay) - shoreDistance(ax - step, ay);
          const gy = shoreDistance(ax, ay + step) - shoreDistance(ax, ay - step), m = Math.hypot(gx, gy);
          if (m < step * 0.12) return null;
          const nx = gx / m, ny = gy / m, correction = Math.max(-step * 0.65, Math.min(step * 0.65, setback - shoreDistance(ax, ay)));
          const bx = ax - side * ny * step + nx * correction, by = ay + side * nx * step + ny * correction;
          if (walked > 3 * step && Math.hypot(bx - x, by - y) < step * 1.35) return null;
          const reach = step * 1.15, near = g.edgesNear(Math.min(ax, bx) - reach, Math.min(ay, by) - reach, Math.max(ax, bx) + reach, Math.max(ay, by) + reach);
          let best = null, cost = Infinity;
          for (const e of near) {
            if (e === original) continue;
            const a = g.ea[e], b = g.eb[e];
            if (a === back || b === back) continue;
            const vx = g.x[b] - g.x[a], vy = g.y[b] - g.y[a];
            const hit = segX(ax, ay, bx, by, g.x[a], g.y[a], g.x[b], g.y[b], -1e-8);
            if (g.ebridge[e]) {
              if (hit) return null;
              continue;
            }
            const t = hit ? hit[1] : projSeg(bx, by, g.x[a], g.y[a], g.x[b], g.y[b]);
            const tx = g.x[a] + t * vx, ty = g.y[a] + t * vy;
            const gap = Math.hypot(tx - bx, ty - by), progress = (tx - ax) * (bx - ax) + (ty - ay) * (by - ay);
            if (!hit && (gap > reach || progress < step * step * 0.35)) continue;
            if (distPtSeg(tx, ty, x, y, g.x[back], g.y[back]) < width || Math.hypot(tx - x, ty - y) < 2 * width) continue;
            const score = hit ? -2 + hit[0] : gap;
            if (score < cost && canBuild(ax, ay, tx, ty, width / 2 + 1)) {
              best = [tx, ty];
              cost = score;
            }
          }
          if (best) return [...points, best];
          if (!canBuild(ax, ay, bx, by, width / 2 + 1)) return null;
          points.push([bx, by]);
          walked += Math.hypot(bx - ax, by - ay);
        }
        return null;
      };
      const left = follow(-1), right = follow(1);
      const path = !left ? right : !right || left.length <= right.length ? left : right;
      if (!path) {
        const dead = [];
        let from = u, e = original, traversed = 0;
        while (traversed < blockLength * 1.5 && !g.ebridge[e]) {
          const to = g.other(e, from);
          traversed += Math.hypot(g.x[to] - g.x[from], g.y[to] - g.y[from]);
          if (traversed > blockLength * 1.5 || g.nodeKeep[to]) break;
          dead.push(e);
          if (g.degree(to) >= 3) {
            for (const spur of dead) g.removeEdge(spur);
            joined++;
            break;
          }
          if (g.degree(to) !== 2) break;
          e = g.adj[to].find((next) => next !== e);
          from = to;
        }
        continue;
      }
      let node2 = u;
      for (const [bx, by] of path.slice(1)) node2 = g.addSegment(node2, bx, by, width, 1, false, 0.03);
      onBend?.(u, width);
      joined++;
    }
    return joined;
  }

  // 星球推演 · 城市生成器源码/src/shore-road-widths.ts
  function shoreApproachWidths(g, bends) {
    const widths = /* @__PURE__ */ new Map();
    for (const [corner, narrow] of bends) {
      if (g.degree(corner) !== 2) continue;
      const edge = g.adj[corner].find((e2) => g.alive[e2] && !g.ebridge[e2] && g.ew[e2] > narrow * 1.35);
      if (edge === void 0) continue;
      const wide = g.ew[edge], reach = Math.max(narrow * 2, (wide - narrow) * 2.5);
      let tip = corner, e = edge, travelled = 0;
      while (travelled < reach) {
        let back = g.other(e, tip);
        const dx = g.x[back] - g.x[tip], dy = g.y[back] - g.y[tip];
        const length = Math.hypot(dx, dy);
        if (length < 0.05) break;
        const run = Math.min(length, reach - travelled);
        if (length - run > 0.1 && !widths.has(e)) {
          back = g.splitEdge(e, g.x[tip] + dx * run / length, g.y[tip] + dy * run / length);
          e = g.edgeBetween(tip, back);
        }
        const next = g.degree(back) === 2 ? g.adj[back].find((other) => other !== e && g.alive[other] && !g.ebridge[other] && Math.abs(g.ew[other] - wide) < 0.1) : void 0;
        const atTip = narrow + (wide - narrow) * travelled / reach;
        travelled += run;
        const atBack = next === void 0 ? wide : narrow + (wide - narrow) * travelled / reach;
        const pair = widths.get(e) || [wide, wide];
        const i = g.ea[e] === tip ? 0 : 1;
        pair[i] = Math.min(pair[i], atTip);
        pair[1 - i] = Math.min(pair[1 - i], atBack);
        widths.set(e, pair);
        if (next === void 0) break;
        tip = back;
        e = next;
      }
    }
    return widths;
  }

  // 星球推演 · 城市生成器源码/src/road-outlets.ts
  function frameOutlet(site, x, y, dx, dy, width) {
    const half = site.half;
    const distance4 = half - Math.max(Math.abs(x), Math.abs(y));
    const sides = [];
    if (half - Math.abs(x) <= distance4 + site.cell * 0.5) sides.push([Math.sign(x), 0]);
    if (half - Math.abs(y) <= distance4 + site.cell * 0.5) sides.push([0, Math.sign(y)]);
    const bearing = Math.atan2(dy, dx);
    const spread = Math.PI * 0.39;
    const candidates = [];
    for (const [nx, ny] of sides) {
      const normal = Math.atan2(ny, nx);
      const delta = dx || dy ? Math.atan2(Math.sin(bearing - normal), Math.cos(bearing - normal)) : 0;
      const preferred = Math.max(-spread, Math.min(spread, delta));
      const angles = /* @__PURE__ */ new Set([preferred, 0]);
      for (let i = 1; i <= 7; i++) {
        angles.add(i * spread / 7);
        angles.add(-i * spread / 7);
      }
      for (const angle of angles) {
        const offset = (half - x * nx - y * ny) * Math.tan(angle);
        const ex = nx ? nx * half : x - ny * offset;
        const ey = ny ? ny * half : y + nx * offset;
        if (Math.max(Math.abs(ex), Math.abs(ey)) > half + 1e-6) continue;
        candidates.push({ x: ex, y: ey, score: Math.abs(angle - delta) + 0.04 * Math.abs(angle) });
      }
    }
    candidates.sort((a, b) => a.score - b.score);
    for (const target of candidates) {
      if (!site.segDry(x, y, target.x, target.y, width / 2 + 0.6, 3)) continue;
      if (site.fine?.cd && site.fbil(site.fine.cd, target.x, target.y) < width / 2 + 1) continue;
      return [target.x, target.y];
    }
    return null;
  }

  // 星球推演 · 城市生成器源码/src/city-landscape.js
  var covers = ["ice", "tundra", "taiga", "grassland", "deciduous", "temperateRainforest", "scrub", "desert", "desert", "savanna", "monsoon", "rainforest", "alpine"];
  var zoneForCover = { ice: "tundra", tundra: "tundra", alpine: "tundra", taiga: "boreal", grassland: "steppe", deciduous: "temperate", temperateRainforest: "temperate", scrub: "mediterranean", desert: "desert", savanna: "savanna", monsoon: "monsoon", rainforest: "rainforest" };
  function climateZone(climate) {
    const k = climate.koppen;
    if (!k) return zoneForCover[covers[climate.biome]] || "temperate";
    if (k === "Af") return "rainforest";
    if (k === "Am") return "monsoon";
    if (k === "Aw") return "savanna";
    if (k.startsWith("BW")) return "desert";
    if (k.startsWith("BS")) return "steppe";
    if (k.startsWith("Cs")) return "mediterranean";
    if (k.startsWith("E")) return "tundra";
    if (k === "Dfc" || k === "Dfd" || k === "Cfc") return "boreal";
    return "temperate";
  }
  function cityLandscape(site) {
    const { input } = site, climate = input.climate;
    const zone = climateZone(climate), cover = covers[climate.biome] || "deciduous";
    const archipelago = input.region?.archipelago === true;
    const oasis = zone === "desert" && cover === "desert" && nearFreshGround(site);
    const wet = input.wetland;
    let wetLand = 0, valid = 0;
    if (wet?.length && wet.some((v) => v > 0.25)) {
      const reach = Math.min(site.half * 0.55, Math.max(400, Math.sqrt(input.city.population / 0.011 / Math.PI)));
      for (let k = 0; k < wet.length; k++) {
        if (site.land[k] <= 0 || Math.hypot(site.X(k % site.n), site.Y(Math.floor(k / site.n))) > reach) continue;
        valid++;
        if (wet[k] >= 0.25 && site.slope[k] < 0.1) wetLand++;
      }
    }
    return { zone, cover, archipelago, oasis, wetland: valid > 0 && wetLand / valid >= 0.24 };
  }
  function nearFreshGround(site) {
    const radius = Math.min(site.half * 0.55, Math.max(300, Math.sqrt(site.input.city.population / 0.011 / Math.PI)));
    const center = site.idx(0, 0);
    if (site.land[center] > 0) return site.freshWaterDistance(0, 0) <= radius + 180;
    let nearest = -1, best = Infinity;
    for (let k = 0; k < site.land.length; k++) {
      if (site.land[k] <= 0 || site.kind[k] !== 0 || site.riverD[k] < 0) continue;
      const x = site.X(k % site.n), y = site.Y(Math.floor(k / site.n)), d = Math.hypot(x, y);
      if (d < best) {
        best = d;
        nearest = k;
      }
    }
    return nearest >= 0 && best <= radius && site.freshWaterDistance(site.X(nearest % site.n), site.Y(Math.floor(nearest / site.n))) <= radius + 180 - best;
  }
  function channelAreaFactor(climate) {
    const zone = climateZone(climate);
    if (zone === "rainforest" || climate.biome === 5) return 0.68;
    if (zone === "monsoon") return 0.82;
    if (zone === "desert") return 1.85;
    if (zone === "steppe" || zone === "savanna") return 1.25;
    if (zone === "mediterranean") return 1.12;
    return 1;
  }

  // 星球推演 · 城市生成器源码/src/site.js
  var Site = class {
    input;
    n;
    cell;
    half;
    elev;
    land;
    kind;
    /** 河道段：ax,ay,bx,by,wa,wb */
    rseg;
    rgrid;
    rstamp;
    rmark = 1;
    slope;
    shoreD;
    riverD;
    maxRiverW = 0;
    /** 城图用河道（世界河段 + 格下河曲），x,y,w */
    rivers = [];
    /** 精细地形与水面（先地形后城市）：dem 地面、wd 离水距离（水中为负）、rd 离河距离 */
    fine = null;
    constructor(input) {
      this.input = input;
      const f = input.frame;
      this.n = f.n;
      this.cell = f.cell;
      this.half = f.half;
      this.elev = input.elevation;
      this.land = input.land;
      this.kind = input.waterKind;
      this.fine = input.fine || null;
      this.hasSnow = (this.fine?.dem || this.elev).some((h) => h > input.climate.snowLineM);
      this.rivers = input.rivers.map((r, k) => r.shaped ? Float64Array.from(r.pts) : this.meander(r.pts, hash32("river", input.key.worldSeed, input.key.cityIndex, k)));
      const segs = [];
      for (const p of this.rivers) {
        for (let i = 3; i < p.length; i += 3) {
          segs.push(p[i - 3], p[i - 2], p[i], p[i + 1], p[i - 1], p[i + 2]);
          this.maxRiverW = Math.max(this.maxRiverW, p[i - 1], p[i + 2]);
        }
      }
      this.rseg = Float64Array.from(segs);
      this.rgrid = new Grid(80);
      this.rstamp = new Int32Array(segs.length / 6 + 1);
      for (let s = 0; s < segs.length / 6; s++) {
        const o = s * 6, m = Math.max(segs[o + 4], segs[o + 5]) / 2 + 2;
        this.rgrid.insertBox(s, Math.min(segs[o], segs[o + 2]) - m, Math.min(segs[o + 1], segs[o + 3]) - m, Math.max(segs[o], segs[o + 2]) + m, Math.max(segs[o + 1], segs[o + 3]) + m);
      }
      const n = this.n, N = n * n, c = this.cell;
      this.slope = new Float32Array(N);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const e = this.elev, i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(n - 1, j + 1);
        const gx = (e[j * n + i1] - e[j * n + i0]) / ((i1 - i0) * c), gy = (e[j1 * n + i] - e[j0 * n + i]) / ((j1 - j0) * c);
        this.slope[j * n + i] = Math.hypot(gx, gy);
      }
      this.riverD = new Float32Array(N);
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) this.riverD[j * n + i] = this.riverDist(this.X(i), this.Y(j), 400);
      const D = new Float32Array(N).fill(1e9);
      for (let k = 0; k < N; k++) if (this.land[k] <= 0) D[k] = 0;
      const d1 = c, d2 = c * Math.SQRT2;
      for (let pass = 0; pass < 2; pass++) for (let jj = 0; jj < n; jj++) {
        const j = pass ? n - 1 - jj : jj;
        for (let ii = 0; ii < n; ii++) {
          const i = pass ? n - 1 - ii : ii, k = j * n + i;
          let v = D[k];
          const s = pass ? 1 : -1;
          const jy = j + s, ix = i + s;
          if (ix >= 0 && ix < n) v = Math.min(v, D[j * n + ix] + d1);
          if (jy >= 0 && jy < n) {
            v = Math.min(v, D[jy * n + i] + d1);
            if (ix >= 0 && ix < n) v = Math.min(v, D[jy * n + ix] + d2);
            const ox = i - s;
            if (ox >= 0 && ox < n) v = Math.min(v, D[jy * n + ox] + d2);
          }
          D[k] = v;
        }
      }
      this.shoreD = D;
      this.landscape = cityLandscape(this);
    }
    // 沿陆地到常流河或有出流的淡水湖。海峡、咸湖、季节性洼塘不供灌溉。
    freshWaterDistance(x, y) {
      if (!this.freshD) {
        const n2 = this.n, cost = new Float32Array(n2 * n2), sources = [];
        const lakes = this.input.freshLake;
        for (let k2 = 0; k2 < cost.length; k2++) {
          const lake = this.kind[k2] === 2 && lakes?.[k2];
          const land = this.land[k2] > 0 && this.kind[k2] === 0;
          cost[k2] = land || lake ? this.cell * (1 + Math.min(2, this.slope[k2] * 5)) : Infinity;
          if (lake || land && this.riverD[k2] <= this.cell * 0.72) sources.push(k2);
        }
        const distances = dijkstra(n2, cost, sources);
        for (let k2 = 0; k2 < distances.length; k2++) if (!Number.isFinite(distances[k2])) distances[k2] = 1e7;
        this.freshD = distances;
      }
      const k = this.idx(x, y);
      if (k < 0 || this.freshD[k] >= 1e7) return 1e7;
      const n = this.n, u = Math.min(n - 1.0001, Math.max(0, (x + this.half) / this.cell)), v = Math.min(n - 1.0001, Math.max(0, (y + this.half) / this.cell));
      const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, p = j * n + i, d = this.freshD;
      let sum = 0, w = 0;
      for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
        const weight = (dx ? a : 1 - a) * (dy ? b : 1 - b), dist = d[p + dy * n + dx];
        if (dist < 1e7) {
          sum += weight * dist;
          w += weight;
        }
      }
      return w ? sum / w : d[k];
    }
    /** 世界河段加密并加格下河曲：幅度随河宽，端点（汇口、入海处）渐收为零，不推入海湖 */
    meander(src, seed) {
      const pts = [], n = src.length / 3;
      if (n < 2) return Float64Array.from(src);
      const cr = (a0, a1, a2, a3, t) => 0.5 * (2 * a1 + (-a0 + a2) * t + (2 * a0 - 5 * a1 + 4 * a2 - a3) * t * t + (-a0 + 3 * a1 - 3 * a2 + a3) * t * t * t);
      for (let i = 0; i < n - 1; i++) {
        const g = (k, o) => src[Math.max(0, Math.min(n - 1, k)) * 3 + o];
        const L = Math.hypot(g(i + 1, 0) - g(i, 0), g(i + 1, 1) - g(i, 1)), m2 = Math.max(1, Math.ceil(L / 20));
        for (let s = 0; s < m2; s++) {
          const t = s / m2;
          pts.push(cr(g(i - 1, 0), g(i, 0), g(i + 1, 0), g(i + 2, 0), t), cr(g(i - 1, 1), g(i, 1), g(i + 1, 1), g(i + 2, 1), t), g(i, 2) + (g(i + 1, 2) - g(i, 2)) * t);
        }
      }
      pts.push(src[(n - 1) * 3], src[(n - 1) * 3 + 1], src[(n - 1) * 3 + 2]);
      const m = pts.length / 3, acc = new Float64Array(m);
      for (let i = 1; i < m; i++) acc[i] = acc[i - 1] + Math.hypot(pts[i * 3] - pts[i * 3 - 3], pts[i * 3 + 1] - pts[i * 3 - 2]);
      const total = acc[m - 1], lim = this.half * 1.45, nz = noise2(seed), ph = seed % 1e3 / 159.2;
      const inWin = (k) => Math.abs(pts[k * 3]) < lim && Math.abs(pts[k * 3 + 1]) < lim;
      const t0 = inWin(0), t1 = inWin(m - 1);
      const out = new Float64Array(m * 3);
      for (let i = 0; i < m; i++) {
        const a = Math.max(0, i - 1), b = Math.min(m - 1, i + 1), tx = pts[b * 3] - pts[a * 3], ty = pts[b * 3 + 1] - pts[a * 3 + 1], tl = Math.hypot(tx, ty) || 1;
        const w = pts[i * 3 + 2], lam = Math.min(1600, Math.max(260, w * 14)), amp = Math.min(this.half * 0.06, Math.max(25, w * 2.2));
        let taper = 1;
        if (t0) taper = Math.min(taper, acc[i] / 400);
        if (t1) taper = Math.min(taper, (total - acc[i]) / 400);
        taper = Math.max(0, Math.min(1, taper));
        const off = taper * (amp * Math.sin(acc[i] / lam * 2 * Math.PI + ph + 1.3 * nz(acc[i] / 900, 3.1)) + Math.min(this.half * 0.1, 500) * nz(acc[i] / 2600, 7.7));
        let x = pts[i * 3] - ty / tl * off, y = pts[i * 3 + 1] + tx / tl * off;
        if (this.bil(this.land, x, y) <= 0 && this.bil(this.land, pts[i * 3], pts[i * 3 + 1]) > 0) {
          x = pts[i * 3];
          y = pts[i * 3 + 1];
        }
        out[i * 3] = x;
        out[i * 3 + 1] = y;
        out[i * 3 + 2] = w;
      }
      return out;
    }
    X(i) {
      return -this.half + i * this.cell;
    }
    Y(j) {
      return -this.half + j * this.cell;
    }
    idx(x, y) {
      const i = Math.round((x + this.half) / this.cell), j = Math.round((y + this.half) / this.cell);
      if (i < 0 || j < 0 || i >= this.n || j >= this.n) return -1;
      return j * this.n + i;
    }
    bil(F, x, y) {
      const n = this.n;
      let fx = (x + this.half) / this.cell, fy = (y + this.half) / this.cell;
      fx = fx < 0 ? 0 : fx > n - 1.0001 ? n - 1.0001 : fx;
      fy = fy < 0 ? 0 : fy > n - 1.0001 ? n - 1.0001 : fy;
      const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, k = j * n + i;
      return (F[k] * (1 - tx) + F[k + 1] * tx) * (1 - ty) + (F[k + n] * (1 - tx) + F[k + n + 1] * tx) * ty;
    }
    elevAt(x, y) {
      return this.bil(this.elev, x, y);
    }
    slopeAt(x, y) {
      return this.bil(this.slope, x, y);
    }
    fbil(F, x, y) {
      const fz = this.fine, nf = fz.nf, c = fz.cf, h = this.half;
      let fx = (x + h) / c, fy = (y + h) / c;
      fx = fx < 0 ? 0 : fx > nf - 1.0001 ? nf - 1.0001 : fx;
      fy = fy < 0 ? 0 : fy > nf - 1.0001 ? nf - 1.0001 : fy;
      const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, k = j * nf + i;
      return (F[k] * (1 - tx) + F[k + 1] * tx) * (1 - ty) + (F[k + nf] * (1 - tx) + F[k + nf + 1] * tx) * ty;
    }
    /** 精细地面高程（米） */
    snowAt(x, y) {
      return this.hasSnow && this.groundAt(x, y) > this.input.climate.snowLineM;
    }
    groundAt(x, y) {
      return this.fine ? this.fbil(this.fine.dem, x, y) : this.elevAt(x, y);
    }
    /** 带宽度的河道距离：<0 在河槽内 */
    riverDist(x, y, reach = 200) {
      if (this.fine) return this.fbil(this.fine.rd, x, y);
      if (!this.rseg.length) return 1e9;
      const out = [];
      this.rmark++;
      this.rgrid.query(x - reach, y - reach, x + reach, y + reach, out, this.rstamp, this.rmark);
      let d = 1e9;
      const S = this.rseg;
      for (const s of out) {
        const o = s * 6, t = projSeg(x, y, S[o], S[o + 1], S[o + 2], S[o + 3]), w = S[o + 4] + (S[o + 5] - S[o + 4]) * t;
        const v = distPtSeg(x, y, S[o], S[o + 1], S[o + 2], S[o + 3]) - w / 2;
        if (v < d) d = v;
      }
      return d;
    }
    /** 河道宽度（最近段） */
    riverWidthAt(x, y) {
      const out = [];
      this.rmark++;
      this.rgrid.query(x - 300, y - 300, x + 300, y + 300, out, this.rstamp, this.rmark);
      let best = 1e9, w = 0;
      const S = this.rseg;
      for (const s of out) {
        const o = s * 6, d = distPtSeg(x, y, S[o], S[o + 1], S[o + 2], S[o + 3]);
        if (d < best) {
          best = d;
          const t = projSeg(x, y, S[o], S[o + 1], S[o + 2], S[o + 3]);
          w = S[o + 4] + (S[o + 5] - S[o + 4]) * t;
        }
      }
      return w;
    }
    /** 水面判定（海湖曲面与河槽），buffer 为离岸余量（米） */
    wet(x, y, buffer = 0) {
      if (this.fine) return this.fbil(this.fine.wd, x, y) < buffer;
      if (this.bil(this.land, x, y) <= 0) return true;
      if (buffer > 0 && this.bil(this.shoreD, x, y) < buffer + this.cell * 0.15 && this.wetNear(x, y, buffer)) return true;
      return this.riverDist(x, y, 200) < buffer;
    }
    wetNear(x, y, r) {
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4;
        if (this.bil(this.land, x + Math.cos(a) * r, y + Math.sin(a) * r) <= 0) return true;
      }
      return false;
    }
    waterKindAt(x, y) {
      if (!this.fine) return this.kind[this.idx(x, y)] || 0;
      const { nf, cf, kind, wd } = this.fine;
      const i = Math.max(0, Math.min(nf - 1, Math.round((x + this.half) / cf)));
      const j = Math.max(0, Math.min(nf - 1, Math.round((y + this.half) / cf)));
      return this.fbil(wd, x, y) < 0 ? kind[j * nf + i] : 0;
    }
    // 海和静水湖泊不能按河槽架桥。港口候选仍由世界水系决定。
    seaAt(x, y) {
      const kind = this.waterKindAt(x, y);
      return kind === 1 || kind === 2 || kind === 4;
    }
    /** 线段是否全程在陆上（不含河槽），步长 step */
    segDry(ax, ay, bx, by, buffer = 0, step = 3) {
      const L = Math.hypot(bx - ax, by - ay), k = Math.max(1, Math.ceil(L / step));
      for (let i = 0; i <= k; i++) {
        const t = i / k;
        if (this.wet(ax + (bx - ax) * t, ay + (by - ay) * t, buffer)) return false;
      }
      return true;
    }
    /** 多边形（含边上加密点）全在陆上 */
    polyDry(p, buffer = 0, step = 3) {
      const n = p.length;
      if (this.fine && this.fine.cd) {
        const cd = this.fine.cd;
        for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
          const L = Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1]), k = Math.max(1, Math.ceil(L / step));
          for (let q = 0; q <= k; q++) if (this.fbil(cd, p[j] + (p[i] - p[j]) * q / k, p[j + 1] + (p[i + 1] - p[j + 1]) * q / k) < 0.5 + buffer) return false;
        }
      }
      for (let i = 0, j = n - 2; i < n; j = i, i += 2) if (!this.segDry(p[j], p[j + 1], p[i], p[i + 1], buffer, step)) return false;
      return true;
    }
    /** 河道段与线段的交点：返回 {t, x, y, nx, ny（河道法向）, w} */
    riverCrossings(ax, ay, bx, by) {
      const out = [];
      if (!this.rseg.length) return out;
      const ids = [];
      this.rmark++;
      this.rgrid.query(Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by), ids, this.rstamp, this.rmark);
      const S = this.rseg;
      for (const s of ids) {
        const o = s * 6, cx = S[o], cy = S[o + 1], dx = S[o + 2], dy = S[o + 3];
        const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy, den = rx * sy - ry * sx;
        if (Math.abs(den) < 1e-12) continue;
        const t = ((cx - ax) * sy - (cy - ay) * sx) / den, u = ((cx - ax) * ry - (cy - ay) * rx) / den;
        if (t < 0 || t > 1 || u < 0 || u > 1) continue;
        const L = Math.hypot(sx, sy) || 1;
        out.push({ t, x: ax + rx * t, y: ay + ry * t, tx: sx / L, ty: sy / L, w: S[o + 4] + (S[o + 5] - S[o + 4]) * u });
      }
      out.sort((a, b) => a.t - b.t);
      return out;
    }
  };
  function astar(n, cost, start, goal, hScale, maxExpand = 4e5, canTraverse) {
    const N = n * n, g = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const heap = [], hf = [];
    const gi = goal % n, gj = goal / n | 0;
    const h = (k2) => {
      const i = k2 % n, j = k2 / n | 0, dx = Math.abs(i - gi), dy = Math.abs(j - gj);
      return (Math.max(dx, dy) + 0.41421356 * Math.min(dx, dy)) * hScale;
    };
    const push = (k2, f) => {
      heap.push(k2);
      hf.push(f);
      let c = heap.length - 1;
      while (c > 0) {
        const p = c - 1 >> 1;
        if (hf[p] <= hf[c]) break;
        [heap[p], heap[c]] = [heap[c], heap[p]];
        [hf[p], hf[c]] = [hf[c], hf[p]];
        c = p;
      }
    };
    const pop = () => {
      const top = heap[0], lk = heap.pop(), lf = hf.pop();
      if (heap.length) {
        heap[0] = lk;
        hf[0] = lf;
        let c = 0;
        for (; ; ) {
          const l = c * 2 + 1, r = l + 1;
          let m = c;
          if (l < heap.length && hf[l] < hf[m]) m = l;
          if (r < heap.length && hf[r] < hf[m]) m = r;
          if (m === c) break;
          [heap[m], heap[c]] = [heap[c], heap[m]];
          [hf[m], hf[c]] = [hf[c], hf[m]];
          c = m;
        }
      }
      return top;
    };
    if (!isFinite(cost[start]) || !isFinite(cost[goal])) return null;
    g[start] = 0;
    push(start, h(start));
    let expanded = 0;
    const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1];
    while (heap.length) {
      const k2 = pop();
      if (closed[k2]) continue;
      closed[k2] = 1;
      if (k2 === goal) break;
      if (++expanded > maxExpand) return null;
      const i = k2 % n, j = k2 / n | 0;
      for (let d = 0; d < 8; d++) {
        const ii = i + DI[d], jj = j + DJ[d];
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        const q = jj * n + ii;
        if (closed[q]) continue;
        const cq = cost[q];
        if (!isFinite(cq)) continue;
        if (d >= 4 && (!isFinite(cost[j * n + ii]) || !isFinite(cost[jj * n + i]))) continue;
        if (canTraverse && !canTraverse(k2, q)) continue;
        const ng = g[k2] + (d >= 4 ? 1.41421356 : 1) * (cost[k2] + cq) * 0.5;
        if (ng < g[q]) {
          g[q] = ng;
          from[q] = k2;
          push(q, ng + h(q));
        }
      }
    }
    if (from[goal] < 0 && goal !== start) return null;
    const path = [goal];
    let k = goal;
    while (k !== start) {
      k = from[k];
      if (k < 0) return null;
      path.push(k);
    }
    return path.reverse();
  }
  function dijkstra(n, cost, sources) {
    const N = n * n, g = new Float32Array(N).fill(Infinity), heap = [], hf = [];
    const push = (k, f) => {
      heap.push(k);
      hf.push(f);
      let c = heap.length - 1;
      while (c > 0) {
        const p = c - 1 >> 1;
        if (hf[p] <= hf[c]) break;
        [heap[p], heap[c]] = [heap[c], heap[p]];
        [hf[p], hf[c]] = [hf[c], hf[p]];
        c = p;
      }
    };
    const pop = () => {
      const top = heap[0], lk = heap.pop(), lf = hf.pop();
      if (heap.length) {
        heap[0] = lk;
        hf[0] = lf;
        let c = 0;
        for (; ; ) {
          const l = c * 2 + 1, r = l + 1;
          let m = c;
          if (l < heap.length && hf[l] < hf[m]) m = l;
          if (r < heap.length && hf[r] < hf[m]) m = r;
          if (m === c) break;
          [heap[m], heap[c]] = [heap[c], heap[m]];
          [hf[m], hf[c]] = [hf[c], hf[m]];
          c = m;
        }
      }
      return top;
    };
    for (const s of sources) if (isFinite(cost[s])) {
      g[s] = 0;
      push(s, 0);
    }
    const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1];
    while (heap.length) {
      const f = hf[0], k = pop();
      if (f > g[k]) continue;
      const i = k % n, j = k / n | 0;
      for (let d = 0; d < 8; d++) {
        const ii = i + DI[d], jj = j + DJ[d];
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        const q = jj * n + ii, cq = cost[q];
        if (!isFinite(cq)) continue;
        if (d >= 4 && (!isFinite(cost[j * n + ii]) || !isFinite(cost[jj * n + i]))) continue;
        const ng = Math.fround(g[k] + (d >= 4 ? 1.41421356 : 1) * (cost[k] + cq) * 0.5);
        if (ng < g[q]) {
          g[q] = ng;
          push(q, ng);
        }
      }
    }
    return g;
  }
  function buildCost(site, p, forBuild) {
    const n = site.n, N = n * n, cost = new Float32Array(N);
    const s0 = 0.08;
    const creek = !forBuild && site.input.hydro?.creeks.length ? site.fine.cd : null;
    const creekBand2 = site.cell * 0.65 + p.wArterial / 2;
    for (let k = 0; k < N; k++) {
      if (site.land[k] <= 0 || site.kind[k] === 4 || forBuild && site.snowAt(site.X(k % n), site.Y(k / n | 0))) {
        cost[k] = Infinity;
        continue;
      }
      const rd = site.riverD[k], s = site.slope[k];
      let c = 1 + p.slopeCost * (s / s0) * (s / s0);
      if (forBuild) {
        if (s > p.maxSlope * 1.25) c += 30;
        if (rd < 0) {
          cost[k] = Infinity;
          continue;
        }
        if (rd < p.floodBand) c += 4;
        if (p.waterAttract > 0) {
          const near = Math.min(site.shoreD[k], Math.max(0, rd));
          c *= 1 - p.waterAttract * Math.exp(-near / 350) * 0.6;
        }
      } else {
        if (s > 0.35) c += 12;
        if (creek) {
          const d = site.fbil(creek, site.X(k % n), site.Y(k / n | 0));
          c += 6 * Math.max(0, 1 - d / creekBand2);
        }
      }
      cost[k] = c;
    }
    return cost;
  }

  // 星球推演 · 城市生成器源码/src/archipelago-shelf.js
  var clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  function shelfCrest(input, k, offsets) {
    const z = input.elevation[k];
    let best = 0, axis = 0;
    for (const offset of offsets) {
      const a = k + offset.index, b = k - offset.index;
      if (input.waterKind[a] !== 1 || input.waterKind[b] !== 1) continue;
      const relief = z - Math.max(input.elevation[a], input.elevation[b]);
      if (relief > best) {
        best = relief;
        axis = offset.angle + Math.PI / 2;
      }
    }
    return best > Math.max(3e-3, -z * 9e-3) ? { relief: best, axis } : null;
  }
  function exposeArchipelagoShelf(input, fine, seaLandDistance, channels, seed) {
    if (!input.region?.archipelago) return 0;
    const { n, cell, half } = input.frame;
    const { nf, cf, dem, kind, level, creekDistance } = fine;
    const depthLimit = clamp(2 + (input.region.relief || 0) * 0.045, 2, 12);
    const support = Math.max(2, Math.round(400 / cell)), offsets = [];
    for (let a = 0; a < 16; a++) {
      const angle = a * Math.PI / 16;
      offsets.push({ index: Math.round(support * Math.sin(angle)) * n + Math.round(support * Math.cos(angle)), angle });
    }
    let approach2 = Infinity, nx = 0, ny = 0;
    for (let k = 0; k < n * n; k++) {
      if (input.waterKind[k] !== 1) continue;
      const x = k % n * cell - half, y = Math.floor(k / n) * cell - half, r = Math.hypot(x, y);
      if (r > 0 && r < approach2) {
        approach2 = r;
        nx = x / r;
        ny = y / r;
      }
    }
    const candidates = [], stride = Math.max(1, Math.round(40 / cell));
    for (let j = support; j < n - support; j += stride) for (let i = support; i < n - support; i += stride) {
      const k = j * n + i, bed = input.elevation[k], offshore = seaLandDistance[k];
      if (input.waterKind[k] !== 1 || bed > 0 || bed < -depthLimit || offshore < 130 || offshore > 950) continue;
      const ridge = shelfCrest(input, k, offsets);
      if (!ridge) continue;
      const x = i * cell - half, y = j * cell - half;
      const length = clamp(50 + offshore * 0.1 + Math.min(24, ridge.relief * 10), 55, 140);
      const width = length * clamp(0.46 + ridge.relief * 0.09, 0.46, 0.7);
      if (x * nx + y * ny > 0 && Math.abs(nx * y - ny * x) < length + 150) continue;
      if (channels.some((channel) => channel.line.near(x, y, length + 180 + channel.w * 3))) continue;
      candidates.push({
        x,
        y,
        length,
        width,
        axis: ridge.axis,
        score: ridge.relief / (0.3 - bed),
        height: clamp(0.8 - bed * 0.13 + ridge.relief * 1.8, 0.8, 4.5)
      });
    }
    candidates.sort((a, b) => b.score - a.score);
    const noise = noise2(hash32(seed, "shelf-crest")), accepted = [];
    for (const c of candidates) {
      if (accepted.some((p) => Math.hypot(p.x - c.x, p.y - c.y) < 3 * (p.length + c.length))) continue;
      const guard = c.length + Math.max(90, cell * 4);
      if (Math.max(Math.abs(c.x), Math.abs(c.y)) + guard >= half) continue;
      const bounds = (r) => [
        Math.floor((c.x - r + half) / cf),
        Math.ceil((c.x + r + half) / cf),
        Math.floor((c.y - r + half) / cf),
        Math.ceil((c.y + r + half) / cf)
      ];
      const [x0, x1, y0, y1] = bounds(guard);
      let clear = true;
      for (let j = y0; j <= y1 && clear; j++) for (let i = x0; i <= x1; i++) {
        const dx = i * cf - half - c.x, dy = j * cf - half - c.y, k = j * nf + i;
        if (dx * dx + dy * dy > guard * guard) continue;
        const ck = Math.round(j * cf / cell) * n + Math.round(i * cf / cell);
        if (kind[k] !== 1 || level[k] !== 0 || dem[k] >= 0 || creekDistance[k] < 50 || input.waterKind[ck] !== 1 || dx * dx + dy * dy <= c.length * c.length && input.elevation[ck] < -depthLimit) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      const cos = Math.cos(c.axis), sin = Math.sin(c.axis);
      const [bx, ex, by, ey] = bounds(c.length);
      for (let j = by; j <= ey; j++) for (let i = bx; i <= ex; i++) {
        const x = i * cf - half, y = j * cf - half, dx = x - c.x, dy = y - c.y, k = j * nf + i;
        const u = (dx * cos + dy * sin) / c.length, v = (-dx * sin + dy * cos) / c.width;
        const bend = 0.14 * Math.sin(u * 3.8) + 0.1 * noise(x / 70, y / 70);
        const r = Math.max(Math.hypot(dx, dy) / c.length, Math.hypot(u, v + bend) * (1 + 0.16 * noise(x / 47 + 8, y / 47 - 3)));
        if (r >= 1) continue;
        if (r < 0.55) {
          dem[k] = c.height * (1 - (r / 0.55) ** 2);
          kind[k] = 0;
          level[k] = -1e9;
        } else {
          const t = (r - 0.55) / 0.45;
          dem[k] *= t * t * (3 - 2 * t);
        }
      }
      accepted.push(c);
      if (accepted.length === 3) break;
    }
    return accepted.length;
  }
  function dressCoast(input, fine, channels, seed, builtR, rough) {
    const { nf, cf, dem, kind, level } = fine, NF = nf * nf, half = (nf - 1) * cf / 2;
    const XF = (i) => -half + i * cf;
    const water = (k) => level[k] > -1e8 && dem[k] < level[k];
    const sea = new Uint8Array(NF), dry = new Uint8Array(NF), bigLake = new Uint8Array(NF);
    let seaN = 0, lakeN = 0;
    for (let k = 0; k < NF; k++) {
      if (!water(k)) dry[k] = 1;
      else if (kind[k] === 1) {
        sea[k] = 1;
        seaN++;
      } else if (kind[k] === 2) {
        bigLake[k] = 1;
        lakeN++;
      }
    }
    const open = seaN > NF * 0.02 ? sea : lakeN > NF * 0.06 ? bigLake : null;
    if (!open) return null;
    const isSea = open === sea;
    const dLand = lfDist(dry, nf, nf, cf);
    const R = rng(hash32(seed, "coast-dress")), nz = noise2(hash32(seed, "coast-dress-shape"));
    // 粗格陆地占比：岬角处小于一半
    const cs = Math.max(2, Math.round(40 / cf)), cn = Math.ceil(nf / cs), frac = new Float32Array(cn * cn);
    for (let j = 0; j < cn; j++) for (let i = 0; i < cn; i++) frac[j * cn + i] = dry[Math.min(nf - 1, j * cs) * nf + Math.min(nf - 1, i * cs)];
    const rad = Math.max(1, Math.round(260 / (cs * cf)));
    let F = frac;
    for (const axis of [1, cn]) {
      const o = new Float32Array(cn * cn);
      for (let j = 0; j < cn; j++) for (let i = 0; i < cn; i++) {
        let s = 0, c = 0;
        for (let d = -rad; d <= rad; d++) {
          const ii = axis === 1 ? i + d : i, jj = axis === 1 ? j : j + d;
          if (ii < 0 || jj < 0 || ii >= cn || jj >= cn) continue;
          s += F[jj * cn + ii];
          c++;
        }
        o[j * cn + i] = s / c;
      }
      F = o;
    }
    const landFrac = (x, y) => F[Math.min(cn - 1, Math.max(0, Math.round((y + half) / (cs * cf)))) * cn + Math.min(cn - 1, Math.max(0, Math.round((x + half) / (cs * cf))))];
    const at = (x, y) => Math.min(nf - 1, Math.max(0, Math.round((y + half) / cf))) * nf + Math.min(nf - 1, Math.max(0, Math.round((x + half) / cf)));
    let ax = 0, ay = 0, best = Infinity;
    for (let k = 0; k < NF; k += 5) if (open[k]) {
      const x = XF(k % nf), y = XF(k / nf | 0), d = x * x + y * y;
      if (d < best) {
        best = d;
        ax = x;
        ay = y;
      }
    }
    const al = Math.hypot(ax, ay) || 1;
    ax /= al;
    ay /= al;
    // 港口一侧：城心到最近水面的方向两旁留出航道
    const harborClear = (x, y, extra) => {
      const r = Math.hypot(x, y);
      if (r < builtR + extra) return false;
      const along = x * ax + y * ay, cross = Math.abs(x * ay - y * ax);
      return !(along > 0 && cross < builtR * 0.9 + 700 && r < builtR + al + 2200);
    };
    const mouthClear = (x, y, r) => !channels.some((ch) => ch.line.near(x, y, r + ch.w * 2));
    const placed = [], rocks = [], reefs = [];
    const free = (x, y, r) => placed.every((p) => Math.hypot(p.x - x, p.y - y) > p.r + r + 60);
    const stamp = (cx, cy, r, fn) => {
      const i0 = Math.max(1, Math.floor((cx - r + half) / cf)), i1 = Math.min(nf - 2, Math.ceil((cx + r + half) / cf));
      const j0 = Math.max(1, Math.floor((cy - r + half) / cf)), j1 = Math.min(nf - 2, Math.ceil((cy + r + half) / cf));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * nf + i, XF(i), XF(j));
    };
    const rocky = Math.max(0, Math.min(1, rough * 1.6 + 0.15)), ms = Math.max(1, Math.min(1.8, Math.sqrt(half / 2400)));
    // —— 小岛 ——
    const wantIslets = isSea ? Math.min(4, Math.floor(0.7 + R() * 1.4 + 2.4 * rocky)) : Math.min(2, Math.floor(R() * 2.2));
    const cand = [];
    for (let t = 0; t < 900; t++) {
      const x = (R() * 2 - 1) * (half - 160), y = (R() * 2 - 1) * (half - 160), k = at(x, y);
      if (!open[k]) continue;
      const off = dLand[k];
      if (off < 70 * ms || off > (420 + 380 * rocky) * ms || !harborClear(x, y, 380) || !mouthClear(x, y, 260)) continue;
      const lf = landFrac(x, y);
      const score = (lf > 0.04 ? 1 : 0) * (0.6 - Math.abs(lf - 0.2)) + 0.5 * nz(x / 1400, y / 1400) - off / 2400 + R() * 0.35;
      cand.push({ x, y, off, score });
    }
    cand.sort((a, b) => b.score - a.score);
    let islets = 0;
    for (const c of cand) {
      if (islets >= wantIslets) break;
      const r = Math.min(c.off * 0.62, (16 + Math.pow(R(), 1.3) * (60 + 95 * rocky)) * ms);
      if (r < 12 || !free(c.x, c.y, r * 1.7)) continue;
      const top = 0.9 + R() * (1.4 + 7 * rocky), phase = R() * 40, squash = 0.62 + R() * 0.38, ang = R() * Math.PI;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      let landCells = 0;
      stamp(c.x, c.y, r * 1.9, (k, x, y) => {
        if (!open[k]) return;
        const dx = x - c.x, dy = y - c.y, u = (dx * ca + dy * sa) / r, v = (-dx * sa + dy * ca) / (r * squash);
        const wob = 1 + 0.3 * nz(x / (r * 0.9) + phase, y / (r * 0.9) - phase) + 0.12 * nz(x / (r * 0.3) - phase, y / (r * 0.3) + 3.3);
        const rr = Math.hypot(u, v) / Math.max(0.35, wob);
        if (rr < 1) {
          const z = 0.35 + top * Math.pow(1 - rr * rr, 0.75);
          dem[k] = Math.max(dem[k], z);
          kind[k] = 0;
          level[k] = -1e9;
          landCells++;
        } else if (rr < 1.85) {
          const s = (rr - 1) / 0.85, shoal = -0.25 - 1.6 * s * s;
          dem[k] = Math.max(dem[k], shoal);
        }
      });
      if (landCells < 4) continue;
      placed.push({ x: c.x, y: c.y, r });
      islets++;
      const nRocks = Math.round(rocky * (2 + R() * 4) + R() * 1.5);
      for (let q = 0; q < nRocks; q++) {
        const a = R() * Math.PI * 2, d = r * (1.15 + R() * 0.8), x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
        if (open[at(x, y)] && dem[at(x, y)] < 0) rocks.push(x, y, 1.8 + R() * 3.6 * (0.6 + rocky));
      }
    }
    // —— 暗礁浅滩 ——
    const wantReefs = isSea ? Math.round(2 + 6 * rocky + R() * 3) : 0;
    let reefN = 0;
    for (let t = 0; t < 1400 && reefN < wantReefs; t++) {
      const x = (R() * 2 - 1) * (half - 80), y = (R() * 2 - 1) * (half - 80), k = at(x, y);
      if (!open[k]) continue;
      const off = dLand[k], lf = landFrac(x, y);
      if (off < 22 || off > 140 + 260 * rocky || !harborClear(x, y, 220) || !mouthClear(x, y, 140)) continue;
      if (lf > 0.55 && R() < 0.75) continue;
      const r = (9 + Math.pow(R(), 1.4) * (22 + 34 * rocky)) * ms;
      if (!free(x, y, r)) continue;
      const phase = R() * 50;
      stamp(x, y, r * 1.6, (kk, px, py) => {
        if (!open[kk]) return;
        const rr = Math.hypot(px - x, py - y) / (r * (1 + 0.35 * nz(px / (r * 0.7) + phase, py / (r * 0.7))));
        if (rr < 1) dem[kk] = Math.max(dem[kk], -0.3 - 0.9 * rr * rr);
        else if (rr < 1.6) dem[kk] = Math.max(dem[kk], -1.2 - 2.2 * (rr - 1));
      });
      reefs.push(x, y, r);
      placed.push({ x, y, r: r * 0.6 });
      reefN++;
      if (R() < 0.35 + 0.4 * rocky) {
        const m = 1 + Math.floor(R() * (2 + 4 * rocky));
        for (let q = 0; q < m; q++) {
          const a = R() * Math.PI * 2, d = r * R() * 0.7;
          rocks.push(x + Math.cos(a) * d, y + Math.sin(a) * d, 1.4 + R() * 2.6);
        }
      }
    }
    // —— 岬角礁石：陆地伸进海里的地方，贴岸散几块 ——
    if (isSea && rocky > 0.2) {
      const want = Math.round(6 + 30 * rocky);
      let got = 0;
      for (let t = 0; t < 4000 && got < want; t++) {
        const x = (R() * 2 - 1) * (half - 40), y = (R() * 2 - 1) * (half - 40), k = at(x, y);
        if (!open[k] || dLand[k] < 3 || dLand[k] > 16 + 18 * rocky || !harborClear(x, y, 160) || !mouthClear(x, y, 60)) continue;
        if (landFrac(x, y) > 0.46) continue;
        rocks.push(x, y, 1.2 + R() * 2.8);
        got++;
      }
    }
    return { islets, reefs: Float32Array.from(reefs), rocks: Float32Array.from(rocks), water: isSea ? 1 : 2 };
  }

  // 星球推演 · 城市生成器源码/src/lowland-lakes.ts
  function wetlandBasin(reach, cell, size, random, noise) {
    const offset = random() * 190;
    const bend = size * (0.22 + 0.52 * random());
    const sinuosity = 1.8 + 2.4 * random();
    const phase = random() * 2 * Math.PI;
    const breadth = (1 - size) * 0.22 + 0.37 + 0.28 * random();
    const shoreGrain = Math.max(cell * 4, reach * (0.14 + random() * 0.12));
    const shelves = Array.from({ length: 2 }, () => {
      const count = Math.floor(size * (0.6 + 1.6 * random()));
      return Array.from({ length: count }, (_, i) => ({
        along: ((i + 0.19 + 0.62 * random()) / count * 2 - 1) * 0.86,
        width: 0.09 + random() * 0.18,
        intrusion: 0.14 + 0.36 * random(),
        lean: (random() - 0.5) * 0.45
      }));
    });
    return (u, v, groundRise) => {
      const grain = noise(offset + u * 1.7, v * 2.4);
      const along = u + size * (0.16 * grain + 0.09 * Math.sin(v * 3.4 + phase));
      const center = bend * (Math.sin(along * sinuosity + phase) * 0.56 + noise(offset, along * 2.1) * 0.52);
      const across = v - center;
      const side = across < 0 ? 0 : 1;
      let width = breadth * (1 + (0.1 + size * 0.61) * noise(offset + 18 * side, along * 3.05));
      for (const spur of shelves[side]) {
        const dist = (along - spur.along - spur.lean * Math.abs(across)) / spur.width;
        width *= 1 - spur.intrusion * Math.exp(-dist * dist);
      }
      const rim = Math.hypot(along, across / Math.max(width, cell * 2.2 / reach));
      const transition = Math.min(1, rim * rim);
      const detail = noise(offset + u * reach / shoreGrain, v * reach / shoreGrain - 14);
      const texture = (0.16 + 0.28 * size) * grain + (0.04 + 0.13 * size) * detail;
      return rim + transition * (texture + 0.2 * groundRise);
    };
  }
  function formWetlandPools(site) {
    const { dem, level, kind, n, cell, wetness } = site;
    const half = (n - 1) * cell / 2;
    const radius = Math.min(half * 0.9, Math.max(520, site.urbanRadius * 2.3 + 400));
    const ringIn = Math.min(radius * 0.72, Math.max(160, site.urbanRadius * 0.95 + 60));
    const span = Math.max(48, Math.min(175, radius * 0.14));
    const roadLines = site.roads || [];
    const roadGap = (x, y, r) => {
      for (const P2 of roadLines) for (let i = 2; i < P2.length; i += 2) if (distPtSeg(x, y, P2[i - 2], P2[i - 1], P2[i], P2[i + 1]) < r) return false;
      return true;
    };
    const noise = noise2(hash32(site.seed, "wetland-surface"));
    const random = rng(hash32(site.seed, "wetland-belt"));
    const at2 = (x, y) => Math.round((half + y) / cell) * n + Math.round((half + x) / cell);
    const candidates = [];
    for (let i = 0; i < 300; i++) {
      const angle = random() * Math.PI * 2;
      const distance4 = ringIn + (radius - ringIn) * Math.sqrt(random());
      const x = Math.cos(angle) * distance4, y = Math.sin(angle) * distance4;
      const wet = wetness(x, y), k = at2(x, y), z = dem[k];
      if (wet < 0.3 || kind[k]) continue;
      const east = dem[at2(x + span * 0.65, y)], west = dem[at2(x - span * 0.65, y)];
      const south = dem[at2(x, y + span * 0.65)], north = dem[at2(x, y - span * 0.65)];
      const relief = Math.max(east, west, south, north, z) - Math.min(east, west, south, north, z);
      if (relief > 3 + span * 0.019) continue;
      const hollow = (east + west + south + north) * 0.25 - z;
      const score = wet * 2 + Math.max(-1, Math.min(1, hollow)) * 0.8 - relief * 0.12 + 0.55 * noise(x / (radius * 0.75), y / (radius * 0.75)) + 0.2 * (1 - (distance4 - ringIn) / Math.max(1, radius - ringIn)) + random() * 0.35;
      candidates.push({ x, y, score, wet, dx: east - west, dy: south - north });
    }
    candidates.sort((a, b) => b.score - a.score);
    const maxWet = candidates.reduce((best, c) => Math.max(best, c.wet), 0);
    const maxCount = Math.min(5, Math.round(1 + maxWet * Math.min(4, 2 + radius / 600)));
    const maxArea = Math.PI * radius * radius * (0.022 + 0.065 * maxWet);
    const centerClearance = ringIn;
    const centers = [];
    let area2 = 0;
    for (const c of candidates) {
      if (centers.length >= maxCount || area2 > maxArea) break;
      const local = rng(hash32(site.seed, "pool", Math.round(c.x), Math.round(c.y)));
      const size = ((site.seed >>> 4) / 268435456 + centers.length * 0.618034 + local() * 0.17) % 1;
      const reach = span * (0.38 + 0.99 * size);
      const bound = reach * 2.05;
      if (Math.hypot(c.x, c.y) < reach + centerClearance || Math.max(Math.abs(c.x), Math.abs(c.y)) + bound > half - cell) continue;
      if (centers.some((o) => Math.hypot(c.x - o.x, c.y - o.y) < 1.6 * (o.r + reach) + cell * 2)) continue;
      if (!roadGap(c.x, c.y, reach * 2.2 + 30)) continue;
      const confidence = Math.min(1, Math.hypot(c.dx, c.dy) / (span * 0.024));
      const contour = Math.atan2(c.dy, c.dx) + Math.PI * 0.5;
      const belt = noise(c.x / (span * 2.1) + 7, c.y / (span * 2.1) - 2) * Math.PI + (local() - 0.5) * Math.PI;
      const difference = 2 * (contour - belt);
      const bearing = belt + 0.5 * Math.atan2(Math.sin(difference), Math.cos(difference)) * confidence;
      const tx = Math.cos(bearing), ty = Math.sin(bearing);
      const basin = wetlandBasin(reach, cell, size, local, noise);
      const centerElevation2 = dem[at2(c.x, c.y)];
      const reliefScale = 0.6 + reach * 9e-3;
      const shoreDistance = (x, y, z) => {
        const dx = x - c.x, dy = y - c.y;
        const rise = Math.max(-1, Math.min(1, (z - centerElevation2) / reliefScale));
        return basin((dx * tx + dy * ty) / reach, (-dx * ty + dy * tx) / reach, rise);
      };
      const i0 = Math.max(1, Math.floor((c.x - bound + half) / cell));
      const i1 = Math.min(n - 2, Math.ceil((c.x + bound + half) / cell));
      const j0 = Math.max(1, Math.floor((c.y - bound + half) / cell));
      const j1 = Math.min(n - 2, Math.ceil((c.y + bound + half) / cell));
      const stride = i1 - i0 + 3;
      const wetCells = new Uint8Array(stride * (j1 - j0 + 3));
      const cells = [];
      let deepest = -1, minDistance = Infinity;
      let bottom = Infinity, high = -Infinity, openArea = 0, blocked = false;
      for (let j = j0; j <= j1 && !blocked; j++) {
        for (let i = i0; i <= i1; i++) {
          const x = i * cell - half, y = j * cell - half;
          const k = j * n + i;
          const d = shoreDistance(x, y, dem[k]);
          if (d >= 1.13) continue;
          if (kind[k] || site.ground[k] - dem[k] > 0.18 || wetness(x, y) < 0.25 || Math.hypot(x, y) < centerClearance) {
            blocked = true;
            break;
          }
          bottom = Math.min(bottom, dem[k]);
          high = Math.max(high, dem[k]);
          if (high - bottom > 3 + reach * 0.017) {
            blocked = true;
            break;
          }
          const local2 = (j - j0 + 1) * stride + i - i0 + 1;
          if (d < 0.84) {
            wetCells[local2] = 1;
            openArea += cell * cell;
            if (d < minDistance) {
              minDistance = d;
              deepest = local2;
            }
          }
          cells.push({ k, local: local2, d });
        }
      }
      const minimumArea = Math.max(900, cell * cell * 15);
      if (blocked || openArea < minimumArea) continue;
      const queue2 = new Int32Array(wetCells.length);
      const neighbors = [-stride, -1, 1, stride];
      queue2[0] = deepest;
      wetCells[deepest] = 2;
      let tail = 1;
      for (let head = 0; head < tail; head++) {
        for (const step of neighbors) {
          const next = queue2[head] + step;
          if (wetCells[next] !== 1) continue;
          wetCells[next] = 2;
          queue2[tail++] = next;
        }
      }
      openArea = tail * cell * cell;
      if (openArea < minimumArea || area2 + openArea > maxArea) continue;
      const surface = bottom - 0.12, depth = Math.min(2.6, 0.65 + reach * 9e-3);
      for (const { k, local: local2, d } of cells) {
        if (d < 0.84) {
          if (wetCells[local2] !== 2) continue;
          const floor = Math.max(0, d / 0.84) ** 1.65;
          dem[k] = surface - Math.max(1e-3, depth * (1 - floor));
          level[k] = surface;
          kind[k] = 4;
        } else {
          const x = (d - 0.84) / 0.29, blend = x * x * (3 - 2 * x);
          const bank = depth * 1.65 / 0.84 * 0.29 * x * (1 - x) ** 2;
          dem[k] = surface + Math.max(1e-3, bank + (dem[k] - surface) * blend);
          level[k] = surface;
        }
      }
      area2 += openArea;
      centers.push({ x: c.x, y: c.y, r: reach });
    }
    return { count: centers.length, area: area2 };
  }
  function fillLowlandLakes(t, makeHeap) {
    const { n, cell, dem } = t;
    const stride = Math.max(2, Math.round(15 / cell));
    const m = Math.floor((n - 1) / stride) + 1;
    const size = m * m, height = new Float32Array(size), spill = new Float32Array(size).fill(Infinity);
    const heap = makeHeap(size);
    const wet = (k) => t.kind[k] > 0 && dem[k] < t.level[k];
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
      const k = y * m + x, f = y * stride * n + x * stride;
      height[k] = t.basinGround[f];
      if (x === 0 || y === 0 || x === m - 1 || y === m - 1 || wet(f)) {
        spill[k] = height[k];
        heap.push(k, spill[k]);
      }
    }
    while (heap.size()) {
      const level = heap.topV(), k = heap.pop(), y = Math.floor(k / m), x = k % m;
      for (let j = Math.max(0, y - 1); j <= Math.min(m - 1, y + 1); j++) {
        for (let i = Math.max(0, x - 1); i <= Math.min(m - 1, x + 1); i++) {
          const q = j * m + i;
          if (spill[q] !== Infinity) continue;
          spill[q] = Math.max(height[q], level);
          heap.push(q, spill[q]);
        }
      }
    }
    const seeds = [];
    const half = (n - 1) * cell / 2;
    const sampledNeighbors = [-m - 1, -m, -m + 1, -1, 1, m - 1, m, m + 1];
    const freeboard = Math.max(0.08, 0.25 - (t.rain - 520) / 2e3);
    for (let y = 2; y < m - 2; y++) for (let x = 2; x < m - 2; x++) {
      const k = y * m + x, level = spill[k] - freeboard, depth = level - height[k];
      if (depth < 0.16) continue;
      let minimum = true;
      for (const d of sampledNeighbors) {
        if (height[k + d] < height[k] || height[k + d] === height[k] && d < 0) minimum = false;
      }
      if (!minimum) continue;
      const distance5 = Math.hypot(x * stride * cell - half, y * stride * cell - half);
      const ur = Math.max(300, t.urbanRadius), affinity = distance5 < ur * 0.85 ? 0.18 : 1 / (1 + Math.abs(distance5 - ur * 1.4) / ur);
      seeds.push({ k: y * stride * n + x * stride, level, score: Math.min(3, depth) * affinity });
    }
    seeds.sort((a, b) => b.score - a.score);
    const seen = new Uint8Array(n * n), centers = [];
    const maxCells = Math.floor(95e3 / (cell * cell));
    const queue2 = new Int32Array(maxCells + 1);
    const fineNeighbors = [-n - 1, -n, -n + 1, -1, 1, n - 1, n, n + 1];
    const distance4 = (a, b) => cell * Math.hypot(a % n - b % n, Math.floor(a / n) - Math.floor(b / n));
    const roadLines = t.roads || [];
    const nearRoad = (q, r) => {
      const x = q % n * cell - half, y = Math.floor(q / n) * cell - half;
      for (const P2 of roadLines) for (let i = 2; i < P2.length; i += 2) if (distPtSeg(x, y, P2[i - 2], P2[i - 1], P2[i], P2[i + 1]) < r) return true;
      return false;
    };
    for (const seed of seeds.slice(0, 100)) {
      const { k, level } = seed;
      if (nearRoad(k, 30)) continue;
      if (centers.some((other) => distance4(k, other) < 150)) continue;
      if (dem[k] >= level) continue;
      queue2[0] = k;
      seen[k] = 1;
      let length = 1, closed = true;
      for (let p = 0; p < length && closed; p++) {
        const f = queue2[p], i = f % n, j = Math.floor(f / n);
        if (!i || !j || i === n - 1 || j === n - 1 || wet(f) || t.basinGround[f] >= level) {
          closed = false;
          break;
        }
        for (const d of fineNeighbors) {
          const next = f + d;
          if (seen[next] || dem[next] >= level) continue;
          if (length >= maxCells) {
            closed = false;
            break;
          }
          seen[next] = 1;
          queue2[length++] = next;
        }
      }
      const valid = closed && length * cell * cell >= 2400;
      for (let i = 0; i < length; i++) {
        const q = queue2[i];
        seen[q] = 0;
        if (valid) {
          t.level[q] = level;
          t.kind[q] = 4;
        }
      }
      if (valid) centers.push(k);
      if (centers.length === 3) break;
    }
  }
  /** 湖塘整形：去掉细条与钩状支汊（形态学开运算），岸线按低频噪声起伏成湾和岬，湖底改成由岸向心渐深的碗形 */
  function naturalizePonds(t) {
    const { dem, level: lvl, kind, n, cell } = t, NN = n * n, half = (n - 1) * cell / 2;
    const noise = noise2(hash32(t.seed, "pond-shore"));
    const isW = (k) => kind[k] === 4 && lvl[k] > -1e8 && dem[k] < lvl[k];
    const seen = new Uint8Array(NN), st = new Int32Array(NN);
    let kept = 0, removed = 0;
    for (let k0 = 0; k0 < NN; k0++) {
      if (seen[k0] || !isW(k0)) continue;
      let top = 0, cnt = 0, i0 = n, i1 = 0, j0 = n, j1 = 0, lv = 0;
      const comp = [];
      st[top++] = k0;
      seen[k0] = 1;
      while (top) {
        const k = st[--top], i = k % n, j = k / n | 0;
        comp.push(k);
        cnt++;
        lv += lvl[k];
        if (i < i0) i0 = i;
        if (i > i1) i1 = i;
        if (j < j0) j0 = j;
        if (j > j1) j1 = j;
        for (const q of [i > 0 ? k - 1 : -1, i < n - 1 ? k + 1 : -1, j > 0 ? k - n : -1, j < n - 1 ? k + n : -1]) {
          if (q < 0 || seen[q] || !isW(q)) continue;
          seen[q] = 1;
          st[top++] = q;
        }
      }
      const level = lv / cnt, area = cnt * cell * cell, R = Math.sqrt(area / Math.PI);
      const rOpen = Math.max(2.6 * cell, Math.min(26, R * 0.36));
      const amp = Math.max(cell * 0.8, Math.min(14, R * 0.16));
      const pad = Math.ceil((rOpen + amp) / cell) + 3;
      const a0 = Math.max(0, i0 - pad), a1 = Math.min(n - 1, i1 + pad), b0 = Math.max(0, j0 - pad), b1 = Math.min(n - 1, j1 + pad);
      const w = a1 - a0 + 1, h = b1 - b0 + 1, M = w * h;
      const out = new Uint8Array(M);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out[j * w + i] = 1;
      for (const k of comp) out[((k / n | 0) - b0) * w + k % n - a0] = 0;
      const dIn = lfDist(out, w, h, cell);
      const core = new Uint8Array(M);
      let coreN = 0;
      for (let q = 0; q < M; q++) if (dIn[q] > rOpen) {
        core[q] = 1;
        coreN++;
      }
      const toCore = coreN ? lfDist(core, w, h, cell) : null;
      const nm = new Uint8Array(M);
      let nmN = 0;
      if (toCore) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const q = j * w + i, k = (j + b0) * n + i + a0, x = (i + a0) * cell - half, y = (j + b0) * cell - half;
        const wobble = amp * (0.75 * noise(x / Math.max(30, R * 0.7) + 3.1, y / Math.max(30, R * 0.7) - 1.7) + 0.35 * noise(x / Math.max(14, R * 0.25) - 8.3, y / Math.max(14, R * 0.25) + 5.2));
        if (toCore[q] > rOpen + wobble) continue;
        if (kind[k] && kind[k] !== 4 || dem[k] > level + 1.4 && out[q]) continue;
        nm[q] = 1;
        nmN++;
      }
      const minArea = Math.max(1600, cell * cell * 30);
      if (nmN * cell * cell < minArea) {
        for (const k of comp) {
          dem[k] = Math.max(dem[k], level + 0.06);
          lvl[k] = -1e9;
          kind[k] = 0;
        }
        removed++;
        continue;
      }
      const land = new Uint8Array(M);
      for (let q = 0; q < M; q++) land[q] = nm[q] ? 0 : 1;
      const dShore = lfDist(land, w, h, cell), dWater = lfDist(nm, w, h, cell);
      const depthMax = Math.max(0.7, Math.min(3.6, 0.5 + R * 0.014));
      const reach = Math.max(cell * 2, R * 0.55);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const q = j * w + i, k = (j + b0) * n + i + a0;
        if (nm[q]) {
          const s = Math.min(1, dShore[q] / reach), bowl = s * s * (3 - 2 * s);
          dem[k] = Math.min(level - 0.05, level - 0.06 - depthMax * bowl);
          lvl[k] = level;
          kind[k] = 4;
        } else if (dWater[q] < cell * 4.5) {
          if (kind[k] === 4) {
            lvl[k] = -1e9;
            kind[k] = 0;
          }
          if (!kind[k]) dem[k] = Math.max(dem[k], level + 0.05 + dWater[q] * 0.012);
        }
      }
      kept++;
    }
    // 第二遍：整形后仍是碎片或细长条的水面不留
    seen.fill(0);
    for (let k0 = 0; k0 < NN; k0++) {
      if (seen[k0] || !isW(k0)) continue;
      let top = 0;
      const comp = [];
      st[top++] = k0;
      seen[k0] = 1;
      let i0 = n, i1 = 0, j0 = n, j1 = 0;
      while (top) {
        const k = st[--top], i = k % n, j = k / n | 0;
        comp.push(k);
        if (i < i0) i0 = i;
        if (i > i1) i1 = i;
        if (j < j0) j0 = j;
        if (j > j1) j1 = j;
        for (const q of [i > 0 ? k - 1 : -1, i < n - 1 ? k + 1 : -1, j > 0 ? k - n : -1, j < n - 1 ? k + n : -1]) {
          if (q < 0 || seen[q] || !isW(q)) continue;
          seen[q] = 1;
          st[top++] = q;
        }
      }
      const w = i1 - i0 + 3, h = j1 - j0 + 3, out = new Uint8Array(w * h).fill(1);
      for (const k of comp) out[((k / n | 0) - j0 + 1) * w + k % n - i0 + 1] = 0;
      const dIn = lfDist(out, w, h, cell);
      let thick = 0;
      for (const v of dIn) if (v < 1e8 && v > thick) thick = v;
      const area = comp.length * cell * cell;
      if (area >= Math.max(1600, cell * cell * 30) && thick >= Math.max(2.5 * cell, 9) && area / (thick * thick) < 34) continue;
      let lv = 0;
      for (const k of comp) lv += lvl[k];
      lv /= comp.length;
      for (const k of comp) {
        dem[k] = Math.max(dem[k], lv + 0.06);
        lvl[k] = -1e9;
        kind[k] = 0;
      }
      removed++;
    }
    return { kept, removed };
  }
  function mappedLakeLevels(source, elevation, n) {
    const level = new Float32Array(source.length).fill(NaN);
    const queue2 = new Int32Array(source.length);
    let end = 0;
    function neighbors(k, visit) {
      const x = k % n, y = Math.floor(k / n);
      for (let j = Math.max(0, y - 1); j <= Math.min(n - 1, y + 1); j++)
        for (let i = Math.max(0, x - 1); i <= Math.min(n - 1, x + 1); i++) visit(j * n + i);
    }
    for (let k = 0; k < source.length; k++) {
      if (!source[k] || !Number.isNaN(level[k])) continue;
      const start = end;
      let sum = 0;
      queue2[end++] = k;
      level[k] = 0;
      for (let p = start; p < end; p++) {
        const f = queue2[p];
        sum += elevation[f];
        neighbors(f, (q) => {
          if (source[q] && Number.isNaN(level[q])) {
            queue2[end++] = q;
            level[q] = 0;
          }
        });
      }
      for (let p = start; p < end; p++) level[queue2[p]] = sum / (end - start);
    }
    for (let p = 0; p < end; p++) {
      const f = queue2[p];
      neighbors(f, (q) => {
        if (Number.isNaN(level[q])) {
          level[q] = level[f];
          queue2[end++] = q;
        }
      });
    }
    return level;
  }

  // 星球推演 · 城市生成器源码/src/landform.js
  var LF_HURST = 0.6;
  function lfStep(a, b, x) {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }
  function lfCubic(F, n, fx, fy) {
    fx = fx < 0 ? 0 : fx > n - 1.0001 ? n - 1.0001 : fx;
    fy = fy < 0 ? 0 : fy > n - 1.0001 ? n - 1.0001 : fy;
    const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j;
    const cr = (a0, a1, a2, a3, t) => a1 + 0.5 * t * (a2 - a0 + t * (2 * a0 - 5 * a1 + 4 * a2 - a3 + t * (3 * (a1 - a2) + a3 - a0)));
    const row = (jj) => {
      jj = jj < 0 ? 0 : jj > n - 1 ? n - 1 : jj;
      const o = jj * n, g = (ii) => F[o + (ii < 0 ? 0 : ii > n - 1 ? n - 1 : ii)];
      return cr(g(i - 1), g(i), g(i + 1), g(i + 2), tx);
    };
    return cr(row(j - 1), row(j), row(j + 1), row(j + 2), ty);
  }
  // 大河急弯：两段河道之间夹出的细长尖嘴（宽度不到半个河宽）在真实河流里早被冲圆，
  // 这里对河岸陆地做一次形态学开运算：先按半径 r 收缩、再放回，凡回不来的尖嘴改成河水，凸岸随之变圆
  function roundRiverBends(nf, cf, dem, lvl, wkind, channels) {
    const NF = nf * nf;
    let wMax = 0;
    for (const ch of channels || []) wMax = Math.max(wMax, ch.w || 0);
    if (wMax < cf * 3) return 0;
    const r = Math.max(cf * 1.6, Math.min(36, wMax * 0.42));
    const river = new Uint8Array(NF), water = new Uint8Array(NF);
    for (let k = 0; k < NF; k++) {
      if (lvl[k] > -1e8 && dem[k] < lvl[k]) {
        water[k] = 1;
        if (wkind[k] === 3) river[k] = 1;
      }
    }
    const dRiver = lfDist(river, nf, nf, cf), dWater = lfDist(water, nf, nf, cf);
    const core = new Uint8Array(NF);
    for (let k = 0; k < NF; k++) core[k] = !water[k] && dWater[k] > r ? 1 : 0;
    const dCore = lfDist(core, nf, nf, cf);
    let queue = [];
    const spit = new Uint8Array(NF);
    for (let k = 0; k < NF; k++) if (!water[k] && dRiver[k] <= r * 1.05 && dCore[k] > r + cf * 0.5) spit[k] = 1;
    for (let k = 0; k < NF; k++) if (spit[k]) {
      const i = k % nf, j = k / nf | 0;
      for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= nf || jj >= nf) continue;
        if (river[jj * nf + ii]) {
          queue.push(k);
          break;
        }
      }
    }
    let changed = 0;
    while (queue.length) {
      const next = [];
      for (const k of queue) {
        if (!spit[k]) continue;
        const i = k % nf, j = k / nf | 0;
        let level = -1e9, bed = Infinity;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const ii = i + di, jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= nf || jj >= nf) continue;
          const q = jj * nf + ii;
          if (river[q]) {
            level = Math.max(level, lvl[q]);
            bed = Math.min(bed, dem[q]);
          }
        }
        if (level < -1e8) continue;
        spit[k] = 0;
        river[k] = 1;
        lvl[k] = level;
        wkind[k] = 3;
        dem[k] = Math.min(dem[k], Math.max(bed, level - 1.2));
        changed++;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ii = i + di, jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= nf || jj >= nf) continue;
          if (spit[jj * nf + ii]) next.push(jj * nf + ii);
        }
      }
      queue = next;
    }
    return changed;
  }
  function lfDist(src, nx, ny, c) {
    const D = new Float32Array(nx * ny), d1 = c, d2 = c * Math.SQRT2;
    for (let k = 0; k < D.length; k++) D[k] = src[k] ? 0 : 1e9;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i;
      let v = D[k];
      if (v === 0) continue;
      if (i > 0) v = Math.min(v, D[k - 1] + d1);
      if (j > 0) {
        v = Math.min(v, D[k - nx] + d1);
        if (i > 0) v = Math.min(v, D[k - nx - 1] + d2);
        if (i < nx - 1) v = Math.min(v, D[k - nx + 1] + d2);
      }
      D[k] = v;
    }
    for (let j = ny - 1; j >= 0; j--) for (let i = nx - 1; i >= 0; i--) {
      const k = j * nx + i;
      let v = D[k];
      if (v === 0) continue;
      if (i < nx - 1) v = Math.min(v, D[k + 1] + d1);
      if (j < ny - 1) {
        v = Math.min(v, D[k + nx] + d1);
        if (i < nx - 1) v = Math.min(v, D[k + nx + 1] + d2);
        if (i > 0) v = Math.min(v, D[k + nx - 1] + d2);
      }
      D[k] = v;
    }
    return D;
  }
  function lfResample(P2, ds) {
    const out = [P2[0], P2[1]];
    let carry = 0;
    for (let i = 2; i < P2.length; i += 2) {
      const ax = P2[i - 2], ay = P2[i - 1], bx = P2[i], by = P2[i + 1], L = Math.hypot(bx - ax, by - ay);
      let t = ds - carry;
      while (t <= L) {
        out.push(ax + (bx - ax) * t / L, ay + (by - ay) * t / L);
        t += ds;
      }
      carry = L - (t - ds);
    }
    const lx = P2[P2.length - 2], ly = P2[P2.length - 1];
    if (Math.hypot(out[out.length - 2] - lx, out[out.length - 1] - ly) > ds * 0.3) out.push(lx, ly);
    else {
      out[out.length - 2] = lx;
      out[out.length - 1] = ly;
    }
    return out;
  }
  function lfLength(P2) {
    let s = 0;
    for (let i = 2; i < P2.length; i += 2) s += Math.hypot(P2[i] - P2[i - 2], P2[i + 1] - P2[i - 1]);
    return s;
  }
  var LfLine = class {
    P;
    acc;
    grid;
    stamp;
    mark = 1;
    constructor(P2, cellSize = 60) {
      this.P = P2;
      const m = P2.length / 2;
      this.acc = new Float64Array(m);
      for (let i = 1; i < m; i++) this.acc[i] = this.acc[i - 1] + Math.hypot(P2[i * 2] - P2[i * 2 - 2], P2[i * 2 + 1] - P2[i * 2 - 1]);
      this.grid = new Grid(cellSize);
      for (let i = 0; i < m - 1; i++) this.grid.insertBox(i, Math.min(P2[i * 2], P2[i * 2 + 2]), Math.min(P2[i * 2 + 1], P2[i * 2 + 3]), Math.max(P2[i * 2], P2[i * 2 + 2]), Math.max(P2[i * 2 + 1], P2[i * 2 + 3]));
      this.stamp = new Int32Array(m + 1);
    }
    get length() {
      return this.acc[this.acc.length - 1];
    }
    near(x, y, r) {
      const ids = [];
      this.mark++;
      this.grid.query(x - r, y - r, x + r, y + r, ids, this.stamp, this.mark);
      const P2 = this.P;
      let best = null, bd = r;
      for (const i of ids) {
        const ax = P2[i * 2], ay = P2[i * 2 + 1], bx = P2[i * 2 + 2], by = P2[i * 2 + 3], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
        let t = L2 > 0 ? ((x - ax) * dx + (y - ay) * dy) / L2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const px = ax + dx * t, py = ay + dy * t, d = Math.hypot(x - px, y - py);
        if (d < bd) {
          bd = d;
          const L = Math.sqrt(L2) || 1, side = dx * (y - ay) - dy * (x - ax) >= 0 ? 1 : -1;
          best = { d, s: this.acc[i] + t * L, i, t, tx: dx / L, ty: dy / L, side };
        }
      }
      return best;
    }
    /** 里程 s 处的点与走向 */
    at(s) {
      const A = this.acc, m = A.length, P2 = this.P;
      s = s < 0 ? 0 : s > A[m - 1] ? A[m - 1] : s;
      let a = 0, b = m - 1;
      while (b - a > 1) {
        const c = a + b >> 1;
        if (A[c] <= s) a = c;
        else b = c;
      }
      const L = A[b] - A[a] || 1, t = (s - A[a]) / L, dx = P2[b * 2] - P2[a * 2], dy = P2[b * 2 + 1] - P2[a * 2 + 1];
      return [P2[a * 2] + dx * t, P2[a * 2 + 1] + dy * t, dx / L, dy / L];
    }
  };
  function lfJ0(x) {
    const t = x * x / 9;
    return 1 + t * (-2.2499997 + t * (1.2656208 + t * (-0.3163866 + t * (0.0444479 + t * (-39444e-7 + t * 21e-5)))));
  }
  function lfOmega(sinu) {
    const target = 1 / Math.max(1.0001, sinu);
    let a = 0, b = 2.2;
    for (let i = 0; i < 30; i++) {
      const c = (a + b) / 2;
      if (lfJ0(c) > target) a = c;
      else b = c;
    }
    return (a + b) / 2;
  }
  function lfSwing(om) {
    let s = 0;
    const K = 24;
    for (let i = 0; i < K; i++) s += Math.sin(om * Math.cos((i + 0.5) / K * Math.PI / 2));
    return s * (Math.PI / 2 / K) / (2 * Math.PI);
  }
  function lfCurv(P2, passes = 4) {
    const m = P2.length / 2, k = new Float64Array(m);
    for (let i = 1; i < m - 1; i++) {
      const ax1 = P2[i * 2] - P2[i * 2 - 2], ay1 = P2[i * 2 + 1] - P2[i * 2 - 1], ax2 = P2[i * 2 + 2] - P2[i * 2], ay2 = P2[i * 2 + 3] - P2[i * 2 + 1];
      const l1 = Math.hypot(ax1, ay1) || 1, l2 = Math.hypot(ax2, ay2) || 1;
      k[i] = Math.atan2(ax1 * ay2 - ay1 * ax2, ax1 * ax2 + ay1 * ay2) / ((l1 + l2) / 2);
    }
    const o = new Float64Array(m);
    for (let pass = 0; pass < passes; pass++) {
      for (let i = 0; i < m; i++) o[i] = (k[Math.max(0, i - 1)] + 2 * k[i] + k[Math.min(m - 1, i + 1)]) / 4;
      k.set(o);
    }
    return k;
  }
  function meanderChannel(axis, w, opt) {
    const m = axis.length / 2, R = rng(hash32(opt.seed, "mc")), nz = noise2(hash32(opt.seed, "mi"));
    const acc = new Float64Array(m);
    for (let i = 1; i < m; i++) acc[i] = acc[i - 1] + Math.hypot(axis[i * 2] - axis[i * 2 - 2], axis[i * 2 + 1] - axis[i * 2 - 1]);
    const total = acc[m - 1];
    if (m < 5 || total < w * 8) return { pts: Array.from(axis), scars: [], sinu: 1 };
    const psi = new Float64Array(m);
    for (let i = 0; i < m; i++) {
      const a = Math.max(0, i - 2), b = Math.min(m - 1, i + 2);
      psi[i] = Math.atan2(axis[b * 2 + 1] - axis[a * 2 + 1], axis[b * 2] - axis[a * 2]);
      if (i) {
        while (psi[i] - psi[i - 1] > Math.PI) psi[i] -= 2 * Math.PI;
        while (psi[i] - psi[i - 1] < -Math.PI) psi[i] += 2 * Math.PI;
      }
    }
    const beltAt = opt.belt, dampAt = opt.damp || (() => 1);
    const project = (x, y, i0, i1) => {
      let bi = 0, bd = Infinity, bt = 0;
      for (let i = Math.max(0, i0); i <= Math.min(m - 2, i1); i++) {
        const ax2 = axis[i * 2], ay2 = axis[i * 2 + 1], dx = axis[i * 2 + 2] - ax2, dy = axis[i * 2 + 3] - ay2, L2 = dx * dx + dy * dy || 1;
        let t = ((x - ax2) * dx + (y - ay2) * dy) / L2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const d = (x - ax2 - dx * t) ** 2 + (y - ay2 - dy * t) ** 2;
        if (d < bd) {
          bd = d;
          bi = i;
          bt = t;
        }
      }
      const pa = psi[bi] + (psi[bi + 1] - psi[bi]) * bt, ax = axis[bi * 2] + (axis[bi * 2 + 2] - axis[bi * 2]) * bt, ay = axis[bi * 2 + 1] + (axis[bi * 2 + 3] - axis[bi * 2 + 1]) * bt;
      return { i: bi, u: acc[bi] + (acc[bi + 1] - acc[bi]) * bt, v: -(x - ax) * Math.sin(pa) + (y - ay) * Math.cos(pa), pa, ax, ay };
    };
    const bs = [];
    for (let k = 1; k < 12; k++) bs.push(Math.max(0, beltAt(total * k / 12)));
    bs.sort((a, b) => a - b);
    const beltTyp = bs[5];
    const lam0 = w * (10 + 3.6 * R());
    let om0 = lfOmega(opt.sinu);
    while (om0 > 0.06 && lam0 / lfJ0(om0) * lfSwing(om0) > beltTyp * 0.92) om0 *= 0.92;
    const S0 = 1 / lfJ0(om0), M0 = lam0 * S0, aTyp = M0 * lfSwing(om0);
    const ds = Math.max(3, Math.min(26, w * 0.4)), tEnd = opt.tEnd || Math.max(5 * w + 80, 240);
    const Js = (R() < 0.5 ? -1 : 1) * (0.02 + 0.03 * R()), Jf = 1 / 192, hd = (0.14 + 0.1 * R()) * Math.min(1, om0 * 2 + 0.25);
    const driftLen = Math.max(lam0 * 7, 1400), ph0 = R() * 6.2832;
    const march = (scale) => {
      let x = axis[0], y = axis[1], ia = 0, s = 0, phi = ph0, done = false;
      const P3 = [x, y], limit = Math.ceil(total * 6 / ds) + 300;
      const bendA = [], bendL = [];
      const bend = (k) => {
        while (bendA.length <= k) {
          const g1 = (R() + R() + R() - 1.5) * 2, g2 = (R() + R() + R() - 1.5) * 2;
          bendA.push(R() < 0.1 ? 0.1 + 0.2 * R() : Math.max(0.3, Math.min(1.5, Math.exp(0.36 * g1))));
          bendL.push(Math.max(0.65, Math.min(1.65, Math.exp(0.26 * g2))));
        }
      };
      for (let st = 0; st < limit; st++) {
        const q = project(x, y, ia - 8, ia + 16);
        ia = q.i;
        if (q.u >= total - ds * 0.75) {
          done = true;
          break;
        }
        const B = Math.max(0, beltAt(q.u));
        let D = Math.max(0, Math.min(1, q.u / tEnd, (total - q.u) / tEnd)) * dampAt(q.ax, q.ay);
        D = D * D * (3 - 2 * D);
        const kb = Math.floor(phi / Math.PI), tb = phi / Math.PI - kb, sb = tb * tb * (3 - 2 * tb);
        bend(kb + 1);
        const aF = bendA[kb] + (bendA[kb + 1] - bendA[kb]) * sb, M = M0 * (bendL[kb] + (bendL[kb + 1] - bendL[kb]) * sb);
        const om = Math.min(1.75, om0 * scale * aF);
        let th = om * Math.sin(phi) + om * om * om * (Js * Math.cos(3 * phi) - Jf * Math.sin(3 * phi)) + hd * nz(s / (M0 * 0.85), 41.9);
        th = Math.max(-1.72, Math.min(1.72, th));
        const vd = D * 0.85 * nz(q.u / driftLen, 67.3) * Math.max(0, B - aTyp - w * 0.5);
        const Lc = Math.max(2 * w, 0.35 * B) * (0.35 + 0.65 * D);
        let rel = D * th - (0.55 + 0.9 * (1 - D)) * Math.atan((q.v - vd) / Lc);
        rel = Math.max(-2.1, Math.min(2.1, rel));
        const edge = B > 1 ? Math.abs(q.v) / B : 2;
        if (edge > 0.8 && Math.sin(rel) * q.v > 0) {
          const k = Math.max(0, 1 - (edge - 0.8) / 0.2);
          rel = Math.atan2(Math.sin(rel) * k, Math.max(0.25, Math.cos(rel)));
        }
        const h = q.pa + rel;
        x += Math.cos(h) * ds;
        y += Math.sin(h) * ds;
        s += ds;
        phi += 6.2832 * ds / M;
        P3.push(x, y);
      }
      if (!done) return null;
      P3.push(axis[m * 2 - 2], axis[m * 2 - 1]);
      return P3;
    };
    let P2 = march(1) || march(0.6) || march(0.3);
    if (!P2) return { pts: Array.from(axis), scars: [], sinu: 1 };
    for (let pass = 0; pass < 40; pass++) {
      const mm2 = P2.length / 2, gap = Math.max(12, Math.ceil(w * 6 / ds)), gr = new Grid(Math.max(8, w * 1.5)), cand = [];
      for (let i2 = 0; i2 < mm2; i2++) gr.insertBox(i2, P2[i2 * 2], P2[i2 * 2 + 1], P2[i2 * 2], P2[i2 * 2 + 1]);
      let cut = null;
      for (let i2 = 0; i2 < mm2 && !cut; i2++) {
        cand.length = 0;
        gr.query(P2[i2 * 2] - w * 1.3, P2[i2 * 2 + 1] - w * 1.3, P2[i2 * 2] + w * 1.3, P2[i2 * 2 + 1] + w * 1.3, cand, null, 0);
        let bj = -1;
        for (const j2 of cand) if (j2 > i2 + gap && j2 > bj && Math.hypot(P2[j2 * 2] - P2[i2 * 2], P2[j2 * 2 + 1] - P2[i2 * 2 + 1]) < w * 1.25) bj = j2;
        if (bj > 0) cut = [i2, bj];
      }
      if (!cut) break;
      const [i, j] = cut;
      P2 = P2.slice(0, i * 2 + 2).concat(P2.slice(j * 2));
    }
    for (let pass = 0; pass < 2; pass++) for (let i = 1; i < P2.length / 2 - 1; i++) {
      P2[i * 2] = P2[i * 2] * 0.5 + (P2[i * 2 - 2] + P2[i * 2 + 2]) * 0.25;
      P2[i * 2 + 1] = P2[i * 2 + 1] * 0.5 + (P2[i * 2 - 1] + P2[i * 2 + 3]) * 0.25;
    }
    const dsOut = Math.max(5, Math.min(40, w * 0.5));
    P2 = lfResample(P2, dsOut);
    const mm = P2.length / 2, K = lfCurv(P2);
    const scars = [];
    if (aTyp > w * 1.2) {
      let i = 2;
      while (i < mm - 2) {
        const sg = Math.sign(K[i]);
        let j = i, kmax = 0;
        while (j < mm - 2 && Math.sign(K[j]) === sg) {
          kmax = Math.max(kmax, Math.abs(K[j]));
          j++;
        }
        if (sg !== 0 && (j - i) * dsOut > w * 4 && kmax * w > 0.16) {
          const rings2 = 1 + (R() < 0.65 ? 1 : 0) + (kmax * w > 0.3 && R() < 0.5 ? 1 : 0);
          for (let r = 1; r <= rings2; r++) {
            const off = w * (0.95 + 0.75 * r), cutN = Math.round((j - i) * 0.13 * r);
            if (off > 0.78 / kmax) break;
            const line = [];
            for (let q = i + cutN; q < j - cutN; q++) {
              const a = Math.max(0, q - 1), b = Math.min(mm - 1, q + 1), tx = P2[b * 2] - P2[a * 2], ty = P2[b * 2 + 1] - P2[a * 2 + 1], tl = Math.hypot(tx, ty) || 1;
              line.push(P2[q * 2] - ty / tl * off * sg, P2[q * 2 + 1] + tx / tl * off * sg);
            }
            if (line.length >= 8) scars.push(line);
          }
        }
        i = Math.max(j, i + 1);
      }
    }
    return { pts: P2, scars, sinu: lfLength(P2) / total };
  }
  function lfAxisField(P2, n, cell, half) {
    const N = n * n, m = P2.length / 2, idx = new Int32Array(N).fill(-1), D = new Float32Array(N).fill(1e9);
    const acc = new Float64Array(m);
    for (let i = 1; i < m; i++) acc[i] = acc[i - 1] + Math.hypot(P2[i * 2] - P2[i * 2 - 2], P2[i * 2 + 1] - P2[i * 2 - 1]);
    const X = (i) => -half + i * cell;
    for (let a = 0; a < m; a++) {
      const i = Math.round((P2[a * 2] + half) / cell), j = Math.round((P2[a * 2 + 1] + half) / cell);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        const k = jj * n + ii, d = Math.hypot(X(ii) - P2[a * 2], X(jj) - P2[a * 2 + 1]);
        if (d < D[k]) {
          D[k] = d;
          idx[k] = a;
        }
      }
    }
    const relax = (k, q) => {
      const a = idx[q];
      if (a < 0) return;
      const d = Math.hypot(X(k % n) - P2[a * 2], X(k / n | 0) - P2[a * 2 + 1]);
      if (d < D[k]) {
        D[k] = d;
        idx[k] = a;
      }
    };
    for (let pass = 0; pass < 2; pass++) {
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i;
        if (i > 0) relax(k, k - 1);
        if (j > 0) {
          relax(k, k - n);
          if (i > 0) relax(k, k - n - 1);
          if (i < n - 1) relax(k, k - n + 1);
        }
      }
      for (let j = n - 1; j >= 0; j--) for (let i = n - 1; i >= 0; i--) {
        const k = j * n + i;
        if (i < n - 1) relax(k, k + 1);
        if (j < n - 1) {
          relax(k, k + n);
          if (i < n - 1) relax(k, k + n + 1);
          if (i > 0) relax(k, k + n - 1);
        }
      }
    }
    const sd = new Float32Array(N), S = new Float32Array(N);
    for (let k = 0; k < N; k++) {
      const a = idx[k];
      if (a < 0) {
        sd[k] = 1e9;
        continue;
      }
      const b0 = Math.max(0, a - 1), b1 = Math.min(m - 1, a + 1), tx = P2[b1 * 2] - P2[b0 * 2], ty = P2[b1 * 2 + 1] - P2[b0 * 2 + 1], tl = Math.hypot(tx, ty) || 1;
      const vx = X(k % n) - P2[a * 2], vy = X(k / n | 0) - P2[a * 2 + 1];
      const along = (vx * tx + vy * ty) / tl;
      sd[k] = (tx * vy - ty * vx >= 0 ? 1 : -1) * D[k];
      S[k] = acc[a] + along;
    }
    return { sd, s: S, acc };
  }
  function lfHeap(cap) {
    const hk = new Int32Array(cap), hv = new Float64Array(cap);
    let m = 0;
    return {
      size: () => m,
      clear: () => {
        m = 0;
      },
      topV: () => hv[0],
      push(k, v) {
        if (m >= cap) return;
        let c = m++;
        while (c > 0) {
          const p = c - 1 >> 1;
          if (hv[p] <= v) break;
          hk[c] = hk[p];
          hv[c] = hv[p];
          c = p;
        }
        hk[c] = k;
        hv[c] = v;
      },
      pop() {
        const top = hk[0];
        m--;
        if (m > 0) {
          const lk = hk[m], lv = hv[m];
          let c = 0;
          for (; ; ) {
            const l = 2 * c + 1, r = l + 1;
            if (l >= m) break;
            const s = r < m && hv[r] < hv[l] ? r : l;
            if (hv[s] >= lv) break;
            hk[c] = hk[s];
            hv[c] = hv[s];
            c = s;
          }
          hk[c] = lk;
          hv[c] = lv;
        }
        return top;
      }
    };
  }
  function lfDrainTree(n, cell, cost, isBase, start, upX, upY, beta) {
    const N = n * n, dist = new Float64Array(N).fill(Infinity), rec = new Int32Array(N).fill(-1), order = new Int32Array(N), done = new Uint8Array(N);
    const DI = [1, -1, 0, 0, 1, 1, -1, -1, 2, 2, -2, -2, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1, 1, -1, 1, -1, 2, -2, 2, -2];
    const DL = DI.map((di, d) => Math.hypot(di, DJ[d])), DB = DI.map((di, d) => 1 + beta * (1 - (di * upX + DJ[d] * upY) / DL[d]) / 2);
    const heap = lfHeap(N * 17 + 64);
    for (let k = 0; k < N; k++) if (isBase[k]) {
      dist[k] = start[k];
      heap.push(k, start[k]);
    }
    let o = 0;
    while (heap.size()) {
      const v0 = heap.topV(), k = heap.pop();
      if (done[k] || v0 > dist[k]) continue;
      done[k] = 1;
      order[o++] = k;
      const i = k % n, j = k / n | 0;
      for (let d = 0; d < 16; d++) {
        const ii = i + DI[d], jj = j + DJ[d];
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        const q = jj * n + ii;
        if (done[q] || isBase[q] && isBase[q] !== 4) continue;
        const nd = v0 + DL[d] * cell * cost[q] * DB[d];
        if (nd < dist[q]) {
          dist[q] = nd;
          rec[q] = k;
          if (isBase[q] === 4) isBase[q] = 0;
          heap.push(q, nd);
        }
      }
    }
    return { rec, order, count: o };
  }
  function shapeLand(input, want) {
    const now2 = () => typeof performance !== "undefined" ? performance.now() : 0;
    const T0 = now2();
    const f = input.frame, n = f.n, half = f.half, cell = f.cell, N = n * n;
    const seed = hash32("landform-v2", input.key.worldSeed, input.key.gridW, input.key.cityIndex);
    const R = rng(seed), notes = [], LT = {};
    let lt0 = now2();
    const lap = (k) => {
      const t = now2();
      LT[k] = +(t - lt0).toFixed(1);
      lt0 = t;
    };
    const E0 = input.elevation, land0 = Float32Array.from(input.land), kind0 = input.waterKind;
    const X = (i) => -half + i * cell;
    const pbil = (F, x, y) => {
      let fx = (x + half) / cell, fy = (y + half) / cell;
      fx = fx < 0 ? 0 : fx > n - 1.0001 ? n - 1.0001 : fx;
      fy = fy < 0 ? 0 : fy > n - 1.0001 ? n - 1.0001 : fy;
      const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, k = j * n + i;
      return (F[k] * (1 - tx) + F[k + 1] * tx) * (1 - ty) + (F[k + n] * (1 - tx) + F[k + n + 1] * tx) * ty;
    };
    const cellM = (f.cellKm || 18) * 1e3;
    let lo = Infinity, hi = -Infinity, sum = 0, cnt = 0;
    for (let k = 0; k < N; k++) if (land0[k] > 0) {
      lo = Math.min(lo, E0[k]);
      hi = Math.max(hi, E0[k]);
      sum += E0[k];
      cnt++;
    }
    const mean = cnt ? sum / cnt : 0;
    const reg = input.region || {};
    let sigma = reg.sigma > 0 ? reg.sigma : Math.max(12, (hi - lo) * 1.6 + mean * 0.05);
    const wantT = want && want.terrain && want.terrain !== "auto" ? want.terrain : null;
    if (wantT === "plain" || wantT === "river") sigma = Math.min(sigma, 40);
    if (wantT === "hill") sigma = Math.max(sigma, 160);
    if (wantT === "valley" || wantT === "mountain" || wantT === "pass") sigma = Math.max(sigma, 480);
    const Lref = cellM * 4;
    const ampAt = (L) => sigma * Math.pow(L / Lref, LF_HURST);
    const rough = lfStep(70, 380, sigma);
    let gx = reg.gx, gy = reg.gy;
    if (!(Number.isFinite(gx) && Number.isFinite(gy))) {
      gx = (pbil(E0, half * 0.8, 0) - pbil(E0, -half * 0.8, 0)) / (1.6 * half);
      gy = (pbil(E0, 0, half * 0.8) - pbil(E0, 0, -half * 0.8)) / (1.6 * half);
    }
    const gl = Math.hypot(gx, gy), upX = gl > 1e-6 ? gx / gl : 0, upY = gl > 1e-6 ? gy / gl : 0;
    const nzW = noise2(hash32(seed, "W")), nzG = noise2(hash32(seed, "G")), nzK = noise2(hash32(seed, "K")), nzE = noise2(hash32(seed, "edge"));
    const warpA = Math.min(900, half * 0.25);
    const reliefT = Math.max(5, sigma * (0.34 + 0.4 * rough) * Math.pow(half / 2300, 0.45));
    const builtA = Math.min(Math.PI * 2800 * 2800, Math.max(200, input.city.population || 0) / 11e3 * 1e6), builtR = Math.sqrt(builtA / Math.PI);
    const seaSrc = new Uint8Array(N), lakeSrc = new Uint8Array(N);
    let lakeN = 0;
    for (let k = 0; k < N; k++) if (land0[k] <= 0) {
      if (kind0[k] === 2) {
        lakeSrc[k] = 1;
        lakeN++;
      } else seaSrc[k] = 1;
    }
    const lakeLevels = lakeN ? mappedLakeLevels(lakeSrc, E0, n) : null;
    const lakeLevelAt = (x, y) => lakeLevels[Math.min(n - 1, Math.max(0, Math.round((y + half) / cell))) * n + Math.min(n - 1, Math.max(0, Math.round((x + half) / cell)))];
    if (wantT === "estuary" && !seaSrc.some((v) => v)) {
      const a = R() * Math.PI * 2, ox = Math.cos(a), oy = Math.sin(a);
      for (let k = 0; k < N; k++) {
        const x = X(k % n), y = X(k / n | 0), d = x * ox + y * oy - half * (0.45 + 0.1 * R());
        if (d + 260 * nzW(x / 1600, y / 1600) > 0) {
          seaSrc[k] = 1;
          land0[k] = -50;
        }
      }
      notes.push("\u6307\u5B9A\u300C\u6D77\u5CB8\u6CB3\u53E3\u300D\uFF1A\u4E16\u754C\u7A97\u53E3\u91CC\u6CA1\u6709\u6D77\uFF0C\u5728\u4E00\u4FA7\u5047\u5B9A\u4E86\u6D77\u5CB8\u3002");
    }
    const seaD = lfDist(seaSrc, n, n, cell), lakeD = lfDist(lakeSrc, n, n, cell), hasSea = seaSrc.some((v) => v);
    const landSrc = new Uint8Array(N);
    for (let k = 0; k < N; k++) landSrc[k] = seaSrc[k] || lakeSrc[k] ? 0 : 1;
    const inD = lfDist(landSrc, n, n, cell);
    const lakeSize = lakeN ? mappedLakeLevels(lakeSrc, inD, n) : null;
    const lakeSizeAt = (x, y) => lakeSize[Math.min(n - 1, Math.max(0, Math.round((y + half) / cell))) * n + Math.min(n - 1, Math.max(0, Math.round((x + half) / cell)))];
    const passMode = wantT ? wantT === "pass" : input.city.fort?.siteType === "mountain-pass";
    let passU = null;
    if (passMode) {
      let ang = R() * Math.PI, bd = Infinity;
      for (const r of input.roads) for (let i = 2; i < r.pts.length; i += 2) {
        const d = distPtSeg(0, 0, r.pts[i - 2], r.pts[i - 1], r.pts[i], r.pts[i + 1]);
        if (d < bd) {
          bd = d;
          ang = Math.atan2(r.pts[i + 1] - r.pts[i - 1], r.pts[i] - r.pts[i - 2]);
        }
      }
      passU = [Math.cos(ang), Math.sin(ang)];
      notes.push("\u5C71\u53E3\uFF1A\u9053\u8DEF\u5728\u7A97\u53E3\u4E2D\u592E\u7FFB\u8FC7\u4E00\u9053\u5C71\u810A\u7684\u57AD\u53E3\u3002");
    }
    lap("base");
    const rivers = [];
    let rin = input.rivers.filter((r) => r.pts.length >= 6);
    if (wantT === "river" && !rin.length) {
      const a = R() * Math.PI, L = half * 1.7, w = 36 + R() * 40;
      rin = [{ pts: Float32Array.from([-Math.cos(a) * L, -Math.sin(a) * L, w, Math.cos(a) * L * 0.2 + 300 * (R() - 0.5), Math.sin(a) * L * 0.2, w, Math.cos(a) * L, Math.sin(a) * L, w * 1.05]), mouth: false, synthetic: true }];
      notes.push("\u6307\u5B9A\u300C\u6CB3\u5CB8\u300D\uFF1A\u4E16\u754C\u6CB3\u7F51\u6CA1\u6709\u7ECF\u8FC7\u672C\u57CE\uFF0C\u52A0\u4E86\u4E00\u6761\u8FC7\u5883\u6CB3\u3002");
    }
    const riverAnchors = [];
    {
      const wetW = (x, y) => pbil(land0, x, y) <= 0;
      const densify = (src) => {
        const m = src.length / 3, out2 = [];
        const g = (k, o) => src[Math.max(0, Math.min(m - 1, k)) * 3 + o];
        const cr = (a0, a1, a2, a3, t) => 0.5 * (2 * a1 + (-a0 + a2) * t + (2 * a0 - 5 * a1 + 4 * a2 - a3) * t * t + (-a0 + 3 * a1 - 3 * a2 + a3) * t * t * t);
        for (let i = 0; i < m - 1; i++) {
          const L = Math.hypot(g(i + 1, 0) - g(i, 0), g(i + 1, 1) - g(i, 1)), k2 = Math.max(1, Math.ceil(L / 30));
          for (let q = 0; q < k2; q++) {
            const t = q / k2;
            out2.push(cr(g(i - 1, 0), g(i, 0), g(i + 1, 0), g(i + 2, 0), t), cr(g(i - 1, 1), g(i, 1), g(i + 1, 1), g(i + 2, 1), t), g(i, 2) * (1 - t) + g(i + 1, 2) * t);
          }
        }
        out2.push(g(m - 1, 0), g(m - 1, 1), g(m - 1, 2));
        return out2;
      };
      {
        const jump = (f.cellKm || 18) * 1e3 * 4, list = [];
        for (const r of rin) {
          let cur = [];
          for (let k = 0; k < r.pts.length; k += 3) {
            if (cur.length && Math.hypot(r.pts[k] - cur[cur.length - 3], r.pts[k + 1] - cur[cur.length - 2]) > jump) {
              if (cur.length >= 6) list.push({ ...r, pts: cur, mouth: false });
              cur = [];
            }
            cur.push(r.pts[k], r.pts[k + 1], r.pts[k + 2]);
          }
          if (cur.length >= 6) list.push({ ...r, pts: cur });
        }
        const dirEnd = (P2) => {
          const n3 = P2.length, dx = P2[n3 - 3] - P2[n3 - 6], dy = P2[n3 - 2] - P2[n3 - 5], L = Math.hypot(dx, dy) || 1;
          return [dx / L, dy / L];
        };
        const dirStart = (P2) => {
          const dx = P2[3] - P2[0], dy = P2[4] - P2[1], L = Math.hypot(dx, dy) || 1;
          return [dx / L, dy / L];
        };
        let merged = true;
        while (merged) {
          merged = false;
          for (let b = 0; b < list.length && !merged; b++) {
            if (list[b].synthetic) continue;
            const B = list[b].pts, db = dirStart(B);
            let best = -1, bs = -Infinity;
            for (let a = 0; a < list.length; a++) {
              if (a === b || list[a].synthetic) continue;
              const A3 = list[a].pts;
              if (Math.hypot(A3[A3.length - 3] - B[0], A3[A3.length - 2] - B[1]) > 1) continue;
              const da = dirEnd(A3), wa = A3[A3.length - 1], wb = B[2];
              const sc = da[0] * db[0] + da[1] * db[1] + 0.5 * Math.min(wa, wb) / Math.max(wa, wb);
              if (sc > bs) {
                bs = sc;
                best = a;
              }
            }
            if (best < 0) continue;
            const A2 = list[best].pts;
            list[best] = { ...list[best], pts: A2.concat(B.slice(3)), mouth: list[b].mouth };
            list.splice(b, 1);
            merged = true;
          }
        }
        rin = list.map((r) => ({ ...r, pts: Float32Array.from(r.pts) }));
      }
      const pieces = [];
      for (const r of rin) {
        if (r.synthetic) {
          pieces.push(r);
          continue;
        }
        const D = densify(r.pts), m = D.length / 3, wet = new Uint8Array(m);
        for (let i2 = 0; i2 < m; i2++) wet[i2] = wetW(D[i2 * 3], D[i2 * 3 + 1]) ? 1 : 0;
        let i = 0;
        while (i < m) {
          while (i < m && wet[i]) i++;
          if (i >= m) break;
          let j = i;
          while (j < m && !wet[j]) j++;
          const wq = D[Math.min(j, m - 1) * 3 + 2] || 20, ext = Math.round((wq * 2 + 60) / 30);
          const a = i > 0 ? Math.max(0, i - ext) : 0, b = j < m ? Math.min(m, j + ext) : m;
          const seg = D.slice(a * 3, b * 3);
          if (seg.length >= 9 && (j - i) * 30 > 120) pieces.push({ pts: Float32Array.from(seg), mouth: j < m, mouthStart: i > 0, src: r });
          i = j;
        }
      }
      const nearOn = (P2, x, y) => {
        let bd = Infinity, bx = 0, by = 0;
        for (let k = 3; k < P2.length; k += 3) {
          const ax = P2[k - 3], ay = P2[k - 2], cx = P2[k], cy = P2[k + 1], dx = cx - ax, dy = cy - ay, L2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L2)), px = ax + dx * t, py = ay + dy * t, d = Math.hypot(px - x, py - y);
          if (d < bd) {
            bd = d;
            bx = px;
            by = py;
          }
        }
        return [bd, bx, by];
      };
      const wOf = (r) => {
        let w = 0;
        for (let k = 2; k < r.pts.length; k += 3) w = Math.max(w, r.pts[k]);
        return w;
      };
      pieces.sort((a, b) => wOf(b) - wOf(a));
      for (let pi = 1; pi < pieces.length; pi++) {
        const r = pieces[pi];
        for (const end of [r.pts.length - 3, 0]) {
          const P2 = r.pts;
          const x = P2[end], y = P2[end + 1];
          if (Math.abs(x) > half * 1.1 || Math.abs(y) > half * 1.1 || wetW(x, y)) continue;
          for (let qi = 0; qi < pi; qi++) {
            const [d, bx, by] = nearOn(pieces[qi].pts, x, y);
            if (d > Math.max(cell * 2.5, wOf(pieces[qi]) * 3 + 60)) continue;
            const Q = Float32Array.from(P2);
            Q[end] = bx;
            Q[end + 1] = by;
            r.pts = Q;
            if (end) {
              r.conf = true;
              r.confTo = qi;
            } else r.confStart = true;
            riverAnchors.push([bx, by]);
            break;
          }
        }
      }
      for (const [index, reach] of pieces.entries()) for (const upstream of [true, false]) {
        if (upstream ? reach.confStart || reach.mouthStart : reach.conf || reach.mouth) continue;
        const P2 = reach.pts, end = upstream ? 0 : P2.length - 3, sign = upstream ? 3 : -3;
        const x = P2[end], y = P2[end + 1], w = P2[end + 2];
        if (Math.max(Math.abs(x), Math.abs(y)) >= half || wetW(x, y)) continue;
        let at2 = end + sign;
        while (at2 + sign >= 0 && at2 + sign < P2.length && Math.hypot(P2[at2] - x, P2[at2 + 1] - y) < cell * 3) at2 += sign;
        const norm = Math.hypot(P2[at2] - x, P2[at2 + 1] - y);
        if (norm < 1) continue;
        const dx = (x - P2[at2]) / norm, dy = (y - P2[at2 + 1]) / norm;
        const extension = [], step = Math.max(16, Math.min(50, cell));
        for (let distance4 = step; distance4 <= 4 * half; distance4 += step) {
          let px = x + dx * distance4, py = y + dy * distance4;
          if (wetW(px, py)) {
            const overlap = Math.max(cell * 2, w * 1.5);
            extension.push([px + dx * overlap, py + dy * overlap, w]);
            if (upstream) reach.mouthStart = true;
            else reach.mouth = true;
            break;
          }
          let joined = false;
          for (let j = 0; j < index; j++) {
            const [gap, jx, jy] = nearOn(pieces[j].pts, px, py);
            if (gap > step * 0.75) continue;
            px = jx;
            py = jy;
            riverAnchors.push([px, py]);
            if (upstream) reach.confStart = true;
            else {
              reach.conf = true;
              reach.confTo = j;
            }
            joined = true;
            break;
          }
          extension.push([px, py, w]);
          if (joined || Math.max(Math.abs(px), Math.abs(py)) > half * 1.15 + 2 * w) break;
        }
        reach.pts = Float32Array.from(upstream ? extension.reverse().flat().concat(Array.from(P2)) : Array.from(P2).concat(extension.flat()));
      }
      for (const r of pieces) {
        const P2 = r.pts;
        if (r.mouth) riverAnchors.push([P2[P2.length - 3], P2[P2.length - 2]]);
        if (r.mouthStart) riverAnchors.push([P2[0], P2[1]]);
      }
      rin = pieces;
    }
    const waterD = (x, y) => Math.min(hasSea ? pbil(seaD, x, y) : 1e9, lakeN ? pbil(lakeD, x, y) : 1e9);
    for (const [ri, r] of rin.entries()) {
      const src = r.pts, m = src.length / 3;
      let w = 0;
      for (let i = 0; i < m; i++) w = Math.max(w, src[i * 3 + 2]);
      w = Math.max(6, w);
      const cr = (a0, a1, a2, a3, t) => 0.5 * (2 * a1 + (-a0 + a2) * t + (2 * a0 - 5 * a1 + 4 * a2 - a3) * t * t + (-a0 + 3 * a1 - 3 * a2 + a3) * t * t * t);
      const g = (k, o) => src[Math.max(0, Math.min(m - 1, k)) * 3 + o];
      const dense = [];
      for (let i = 0; i < m - 1; i++) {
        const L = Math.hypot(g(i + 1, 0) - g(i, 0), g(i + 1, 1) - g(i, 1)), k2 = Math.max(1, Math.ceil(L / 40));
        for (let s = 0; s < k2; s++) dense.push(cr(g(i - 1, 0), g(i, 0), g(i + 1, 0), g(i + 2, 0), s / k2), cr(g(i - 1, 1), g(i, 1), g(i + 1, 1), g(i + 2, 1), s / k2));
      }
      dense.push(g(m - 1, 0), g(m - 1, 1));
      let axis = lfResample(dense, 40);
      {
        const am2 = axis.length / 2, acc = new Float64Array(am2);
        for (let i = 1; i < am2; i++) acc[i] = acc[i - 1] + Math.hypot(axis[i * 2] - axis[i * 2 - 2], axis[i * 2 + 1] - axis[i * 2 - 1]);
        const tot = acc[am2 - 1], nzR = noise2(hash32(seed, "axis", ri)), A2 = Math.min(half * 0.2, 260 + w * 5) * (0.8 + 0.3 * rough), lim = half * 1.15;
        const inWin = (k) => Math.abs(axis[k * 2]) < lim && Math.abs(axis[k * 2 + 1]) < lim;
        const out2 = [];
        for (let i = 0; i < am2; i++) {
          const a = Math.max(0, i - 1), b = Math.min(am2 - 1, i + 1), tx = axis[b * 2] - axis[a * 2], ty = axis[b * 2 + 1] - axis[a * 2 + 1], tl = Math.hypot(tx, ty) || 1;
          let taper = 1;
          const tl0 = Math.min(Math.max(600, A2 * 2.2), Math.max(250, tot * 0.3));
          if (inWin(0)) taper = Math.min(taper, acc[i] / tl0);
          if (inWin(am2 - 1)) taper = Math.min(taper, (tot - acc[i]) / tl0);
          for (const [qx, qy] of riverAnchors) taper = Math.min(taper, Math.max(0, Math.hypot(axis[i * 2] - qx, axis[i * 2 + 1] - qy) - w * 2) / tl0);
          const lam = 2600 - 1100 * rough;
          const off = Math.max(0, Math.min(1, taper)) * A2 * (nzR(acc[i] / lam, 1.7) * 1.4 + 0.5 * nzR(acc[i] / (lam * 0.35), 8.1));
          out2.push(axis[i * 2] - ty / tl * off, axis[i * 2 + 1] + tx / tl * off);
        }
        axis = lfResample(out2, 40);
      }
      const am = axis.length / 2;
      const wl = new Float64Array(am);
      for (let i = 0; i < am; i++) {
        const x = axis[i * 2], y = axis[i * 2 + 1], e = pbil(E0, x, y), sd = pbil(seaD, x, y);
        const base = lakeN && pbil(lakeD, x, y) < (hasSea ? sd : 1e9) ? lakeLevelAt(x, y) : 0;
        wl[i] = (sd < cell * 1.5 || pbil(lakeD, x, y) < cell * 1.5) && pbil(land0, x, y) <= 0 ? base : e - 1.2 - w * 0.015;
      }
      for (let i = 1; i < am; i++) wl[i] = Math.min(wl[i], wl[i - 1] - 0.02 * 40 / 100);
      if (r.mouth || r.mouthStart) {
        for (let i = 0; i < am; i++) if (pbil(land0, axis[i * 2], axis[i * 2 + 1]) <= 0) wl[i] = lakeN && pbil(lakeD, axis[i * 2], axis[i * 2 + 1]) < (hasSea ? pbil(seaD, axis[i * 2], axis[i * 2 + 1]) : 1e9) ? lakeLevelAt(axis[i * 2], axis[i * 2 + 1]) : 0;
      }
      for (let i = 1; i < am; i++) wl[i] = Math.min(wl[i], wl[i - 1]);
      if (hasSea) for (let i = 0; i < am; i++) wl[i] = Math.max(wl[i], 0);
      const F = lfAxisField(axis, n, cell, half);
      {
        const Gmax = (4e-4 + 12e-4 * lfStep(90, 15, w)) * (1 - rough) + 0.03 * rough;
        let ia = 0, bd = Infinity;
        for (let i = 0; i < am; i++) {
          const d = Math.hypot(axis[i * 2], axis[i * 2 + 1]);
          if (d < bd) {
            bd = d;
            ia = i;
          }
        }
        if (r.mouth) {
          for (let i = 0; i < am; i++) if (pbil(land0, axis[i * 2], axis[i * 2 + 1]) <= 0) {
            ia = i;
            break;
          }
        }
        for (let i = ia + 1; i < am; i++) wl[i] = Math.max(wl[i], wl[ia] - Gmax * (F.acc[i] - F.acc[ia]));
        for (let i = ia - 1; i >= 0; i--) wl[i] = Math.min(wl[i], wl[ia] + Gmax * (F.acc[ia] - F.acc[i]));
      }
      const confine = rough;
      const fBase = w / 2 + (1 - confine) * (w * 9 + 260) * (0.75 + 0.5 * R()) + confine * Math.max(w * 1.6 + 30, 70 + w * 2.2);
      let s0 = 0, d0 = Infinity;
      for (let i = 0; i < am; i++) {
        const d = Math.hypot(axis[i * 2], axis[i * 2 + 1]);
        if (d < d0) {
          d0 = d;
          s0 = F.acc[i];
        }
      }
      const basin = d0 < 1600 + builtR ? Math.max(160, Math.min(700, Math.sqrt(builtA) * 0.55)) * lfStep(0.08, 0.5, confine) : 0, basinL = basin * 2.2 + 300;
      const nzFl = noise2(hash32(seed, "floor", ri));
      const floorAt = (s) => fBase * (0.78 + 0.42 * nzFl(s / 1700, 3.1) + 0.12 * nzFl(s / 420, 9.7)) + basin * Math.exp(-Math.pow((s - s0) / basinL, 2));
      const floorMax = fBase * 1.32 + basin;
      const tEnd = Math.max(5 * w + 80, 240), clipLim = half * 1.12 + tEnd, inside = [];
      for (let i = 0; i < axis.length; i += 2) if (Math.abs(axis[i]) < clipLim && Math.abs(axis[i + 1]) < clipLim) inside.push(i);
      const i0 = inside.length ? Math.max(0, inside[0] - 2) : 0, i1 = inside.length ? Math.min(axis.length - 2, inside[inside.length - 1] + 2) : axis.length - 2;
      const simAxis = axis.slice(i0, i1 + 2), s00 = F.acc[i0 / 2];
      const urbanR = w <= 46 && d0 < builtR * 0.9 ? builtR : 0;
      const regAt = (x, y) => urbanR ? 0.2 + 0.8 * lfStep(urbanR * 0.75, urbanR * 1.3 + 80, Math.hypot(x, y)) : 1;
      const dampAt = (x, y) => {
        let d = regAt(x, y);
        for (const [qx, qy] of riverAnchors) d = Math.min(d, lfStep(w * 1.5, w * 2 + Math.min(450, Math.max(160, w * 4)), Math.hypot(x - qx, y - qy)));
        if (hasSea || lakeN) d = Math.min(d, lfStep(0, 160 + w * 2, waterD(x, y)));
        return d;
      };
      const sinu = 1.03 + (1 - rough) * (0.1 + 0.4 * R()) * Math.min(1, Math.max(0, (fBase - w) / (w * 5))) * (w > 120 ? 0.45 : w > 60 ? 0.8 : w < 16 ? 0.6 : 1) + rough * 0.04 * R();
      const mc = simAxis.length >= 10 ? meanderChannel(simAxis, w, { belt: (u) => floorAt(u + s00) - w * 0.9, sinu, seed: hash32(seed, "meander", ri), damp: dampAt, tEnd }) : { pts: Array.from(axis), scars: [] };
      const ch = simAxis.length >= 10 ? Array.from(axis.slice(0, i0)).concat(mc.pts, Array.from(axis.slice(i1 + 2))) : mc.pts;
      const bank = 1.4 + confine * 1.6 + Math.min(2, w * 0.012);
      rivers.push({ F, axisPts: axis, wl, w, floorAt, floorMax, bank, mouth: r.mouth, src: r, ch, mc, regAt, line: new LfLine(ch, Math.max(40, w * 1.2)) });
    }
    for (const rv of rivers) {
      const r = rv.src;
      if (!r || !r.conf || r.confTo === void 0 || !rivers[r.confTo]) continue;
      const main = rivers[r.confTo], MP = main.axisPts, am = rv.axisPts.length / 2, ex = rv.axisPts[am * 2 - 2], ey = rv.axisPts[am * 2 - 1], acc = rv.F.acc, tot = acc[am - 1];
      let bi = 0, bd = Infinity;
      for (let i = 0; i < MP.length; i += 2) {
        const d = Math.hypot(MP[i] - ex, MP[i + 1] - ey);
        if (d < bd) {
          bd = d;
          bi = i / 2;
        }
      }
      const diff = rv.wl[am - 1] - main.wl[bi], Gt = (6e-4 + 16e-4 * lfStep(90, 15, rv.w)) * (1 - rough) + 0.04 * rough;
      for (let i = 0; i < am; i++) rv.wl[i] -= diff * Math.exp(-(tot - acc[i]) / 700);
      for (let i = am - 2; i >= 0; i--) rv.wl[i] = Math.min(Math.max(rv.wl[i], rv.wl[i + 1]), rv.wl[am - 1] + Gt * (tot - acc[i]));
    }
    lap("rivers");
    const wlAt = (rv, s) => {
      const A2 = rv.F.acc, m = A2.length;
      if (s <= 0) return rv.wl[0];
      if (s >= A2[m - 1]) return rv.wl[m - 1];
      let a = 0, b = m - 1;
      while (b - a > 1) {
        const c = a + b >> 1;
        if (A2[c] <= s) a = c;
        else b = c;
      }
      const u = (s - A2[a]) / (A2[b] - A2[a] || 1);
      return rv.wl[a] * (1 - u) + rv.wl[b] * u;
    };
    const baseZ = new Float32Array(N), isBase = new Uint8Array(N), floorMask = new Uint8Array(N);
    for (let k = 0; k < N; k++) {
      if (seaSrc[k]) isBase[k] = 2;
      else if (lakeSrc[k]) {
        isBase[k] = 3;
        baseZ[k] = lakeLevels[k];
      }
    }
    for (const rv of rivers) {
      let WLF = new Float32Array(N);
      const band = rv.floorMax * 1.4 + cell * 3, fixW = new Uint8Array(N), act = [];
      for (let k = 0; k < N; k++) {
        const sd = rv.F.sd[k];
        if (sd > 1e8 || Math.abs(sd) > band) continue;
        WLF[k] = wlAt(rv, rv.F.s[k]);
        if (Math.abs(sd) < Math.max(rv.w, cell * 1.5)) fixW[k] = 1;
        else act.push(k);
      }
      for (let t = 0; t < 5; t++) {
        const o = Float32Array.from(WLF);
        for (const k of act) {
          const i = k % n, j = k / n | 0;
          let s2 = 0, w2 = 0;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            const ii = i + di, jj = j + dj;
            if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
            const q = jj * n + ii, sq = rv.F.sd[q];
            if (sq > 1e8 || Math.abs(sq) > band) continue;
            s2 += WLF[q];
            w2++;
          }
          if (w2) o[k] = s2 / w2;
        }
        WLF = o;
      }
      rv.WLF = WLF;
      for (let k = 0; k < N; k++) {
        if (isBase[k] >= 2) continue;
        const sd = rv.F.sd[k];
        if (sd > 1e8 || Math.abs(sd) > band) continue;
        const x = X(k % n), y = X(k / n | 0), d = Math.abs(sd), s = rv.F.s[k], side = sd >= 0 ? 1 : -1;
        const fw = rv.floorAt(s) * (1 + 0.22 * nzE(x / 1400, y / 1400 + side * 3.1) + 0.1 * nzE(x / 420, y / 420 + side * 7.7));
        if (d >= fw) continue;
        const wl = d < rv.w * 2 ? wlAt(rv, s) : WLF[k], fl = wl + rv.bank + 0.4 * nzE(x / 300, y / 300);
        if (!floorMask[k] || fl < baseZ[k]) baseZ[k] = fl;
        floorMask[k] = 1;
        isBase[k] = 1;
      }
    }
    lap("floor");
    const per = [];
    for (let i = 0; i < n - 1; i++) per.push(i);
    for (let j = 0; j < n - 1; j++) per.push(j * n + n - 1);
    for (let i = n - 1; i > 0; i--) per.push((n - 1) * n + i);
    for (let j = n - 1; j > 0; j--) per.push(j * n);
    {
      const src = new Uint8Array(N);
      let any = false;
      for (let k = 0; k < N; k++) if (isBase[k]) {
        src[k] = 1;
        any = true;
      }
      const dBase = lfDist(src, n, n, cell), sp0 = 1100 + 900 * (1 - rough), outs = [];
      let run = sp0 * R();
      for (const k of per) {
        run -= cell;
        if (run > 0) continue;
        run = sp0 * (0.6 + 0.9 * R());
        if (isBase[k] || dBase[k] < 800 || hasSea && rough < 0.25) continue;
        const x = X(k % n), y = X(k / n | 0), ol = Math.hypot(x, y) || 1, down = -(x * upX + y * upY) / ol;
        if (R() > (gl > 5e-4 ? 0.9 * lfStep(-0.4, 0.5, down) : 0.75)) continue;
        if (passU && Math.abs(x * passU[0] + y * passU[1]) < half * 0.55) continue;
        outs.push(k);
      }
      if (passU) for (const sg of [1, -1]) {
        const m = half / Math.max(Math.abs(passU[0]), Math.abs(passU[1])), i = Math.max(0, Math.min(n - 1, Math.round((sg * passU[0] * m + half) / cell))), j = Math.max(0, Math.min(n - 1, Math.round((sg * passU[1] * m + half) / cell)));
        outs.push(j * n + i);
      }
      if (!any && !outs.length) {
        let bk = per[0];
        for (const k of per) if (E0[k] < E0[bk]) bk = k;
        outs.push(bk);
      }
      for (const k of outs) {
        isBase[k] = 4;
        baseZ[k] = E0[k] - 1;
      }
    }
    const U = new Float32Array(N), cost = new Float32Array(N);
    {
      const Lg = Math.max(1e3, half * 0.9), gAmp = 0.55 + 0.3 * rough, softR = 1.4 * builtR + 300;
      for (let k = 0; k < N; k++) {
        const x = X(k % n), y = X(k / n | 0);
        const wx = x + warpA * nzW(x / 2100, y / 2100), wy = y + warpA * nzW(x / 2100 + 41.3, y / 2100 - 17.9);
        const rx = wx * 0.866 - wy * 0.5, ry = wx * 0.5 + wy * 0.866;
        const G = 0.62 * nzG(rx / Lg, ry / Lg) + 0.38 * nzG(rx / (Lg * 0.41) + 13.1, ry / (Lg * 0.41) - 7.7);
        const coast = Math.min(seaD[k], lakeD[k]);
        const att0 = 0.3 + 0.5 * rough * (0.5 + 0.5 * nzG(rx / 900 + 3.3, ry / 900 - 8.1)), att = att0 + (1 - att0) * lfStep(0, 400 + 700 * (1 - rough), coast);
        const soft = passMode ? 1 : 1 - (0.2 + 0.45 * rough) * Math.exp(-(x * x + y * y) / (softR * softR));
        let u = Math.exp(gAmp * 1.6 * G) * att * soft;
        let c = Math.exp(1.3 * (0.45 * nzK(rx / (cell * 22), ry / (cell * 22)) + 0.37 * nzK(rx / (cell * 9) + 5.5, ry / (cell * 9) - 2.2) + 0.18 * nzK(rx / (cell * 3.7) - 8.3, ry / (cell * 3.7) + 4.9)) + 1.1 * gAmp * G);
        if (passU) {
          const a0 = x * passU[0] + y * passU[1], b0 = -x * passU[1] + y * passU[0];
          const tw = lfStep(0, half * 0.3, Math.hypot(x, y)), a = a0 + tw * half * 0.16 * nzG(b0 / 1100 + 9.9, 2.2), b = b0 + tw * half * (0.2 * nzG(a0 / 700 - 4.4, 7.1) + 0.06 * nzG(a0 / 260 + 1.7, 3.3));
          u *= 1 + 1.5 * Math.exp(-Math.pow(a / (half * 0.4), 2));
          c *= 0.35 + 0.65 * Math.max(lfStep(0, half * 0.045 + 50, Math.abs(b)), 1 - lfStep(half * 0.08, half * 0.22, Math.abs(a)));
          c *= 1 + 4 * Math.exp(-Math.pow(a / (half * 0.06 + 40), 2));
        }
        U[k] = u;
        cost[k] = c;
      }
    }
    const start = new Float64Array(N);
    {
      const sref = reliefT / 600;
      let zmin = Infinity;
      for (let k = 0; k < N; k++) if (isBase[k]) zmin = Math.min(zmin, baseZ[k]);
      for (let k = 0; k < N; k++) if (isBase[k]) start[k] = (baseZ[k] - zmin) / sref;
    }
    const tree2 = lfDrainTree(n, cell, cost, isBase, start, upX, upY, 0.6 * Math.min(1, gl / 6e-3));
    const rec = tree2.rec, order = tree2.order, TC = tree2.count;
    const A = new Float64Array(N).fill(cell * cell);
    for (const k of per) if (!isBase[k] && R() < cell / 1800 * Math.min(1, 2400 / half)) A[k] += Math.exp(Math.log(15e4) + R() * Math.log(20));
    for (let t = TC - 1; t >= 0; t--) {
      const k = order[t];
      if (rec[k] >= 0) A[rec[k]] += A[k];
    }
    const theta = 0.45, Smax = 0.07 + 0.72 * Math.pow(rough, 1.2), Z = new Float32Array(N);
    const Ach = (12e3 + 12e4 * (1 - rough)) * Math.pow(half / 2300, 0.6) * channelAreaFactor(input.climate), cK = 0.6 + 0.25 * rough, isCh = new Uint8Array(N);
    for (let k = 0; k < N; k++) if (!isBase[k] && A[k] >= Ach) isCh[k] = 1;
    const capS = new Float32Array(N), Rz = new Float32Array(N), Us = new Float32Array(N), nzH = noise2(hash32(seed, "H"));
    for (let k = 0; k < N; k++) {
      const vary = 1 + 0.24 * nzH(X(k % n) / 330, X(k / n | 0) / 330) + 0.1 * nzH(X(k % n) / 120 + 7.7, X(k / n | 0) / 120 - 3.1);
      Us[k] = U[k] * vary;
      capS[k] = Smax * Math.min(1.5, 0.55 + 0.45 * U[k]) * vary;
      Rz[k] = isBase[k] === 1 ? (0.5 + 1.3 * (0.5 + 0.5 * nzE(X(k % n) / 900, X(k / n | 0) / 900))) * (1 + 5 * rough) : isBase[k] === 2 || isBase[k] === 3 ? 0.4 : 0;
    }
    const Eref = new Float32Array(N);
    for (let k = 0; k < N; k++) Eref[k] = isBase[k] === 2 || isBase[k] === 3 ? Math.max(E0[k], baseZ[k]) : E0[k];
    const Hs = reliefT * (0.5 + 1.5 * rough), heap = lfHeap(N * 17 + 64), hl = new Float32Array(N);
    const DI = [1, -1, 0, 0, 1, 1, -1, -1, 2, 2, -2, -2, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1, 1, -1, 1, -1, 2, -2, 2, -2], DL = DI.map((di, d) => Math.hypot(di, DJ[d]) * cell);
    const build = (ks2) => {
      heap.clear();
      for (let t = 0; t < TC; t++) {
        const k = order[t], r = rec[k];
        hl[k] = 0;
        if (r < 0) Z[k] = baseZ[k];
        else if (isCh[k]) {
          hl[k] = hl[r] + Rz[r] + Math.hypot(k % n - r % n, (k / n | 0) - (r / n | 0)) * cell * Math.min(capS[k], cK * ks2 * Us[k] * Math.pow(A[k] / Ach, -theta));
          Z[k] = Z[r] + hl[k] - hl[r] + Math.max(0, Eref[k] - Eref[r]);
        } else {
          Z[k] = Infinity;
          continue;
        }
        heap.push(k, Z[k]);
      }
      while (heap.size()) {
        const v = heap.topV(), k = heap.pop();
        if (v > Z[k]) continue;
        const i = k % n, j = k / n | 0, g = Math.max(0.3, 1 - 0.7 * hl[k] / Hs), rz = Rz[k], e0 = Eref[k];
        for (let d = 0; d < 16; d++) {
          const ii = i + DI[d], jj = j + DJ[d];
          if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
          const q = jj * n + ii;
          if (isBase[q] && isBase[q] !== 4) continue;
          const dl = rz + DL[d] * Math.min(capS[q], ks2 * Us[q]) * g, tr = Eref[q] - e0, nz2 = v + dl + (tr > 0 ? tr : 0);
          if (nz2 < Z[q]) {
            Z[q] = nz2;
            hl[q] = hl[k] + dl;
            heap.push(q, Z[q]);
          }
        }
      }
    };
    const landK = [];
    for (let k = 0; k < N; k++) if (isBase[k] !== 2 && isBase[k] !== 3) landK.push(k);
    const span = () => {
      const v = Float32Array.from(landK, (k) => hl[k]).sort();
      return v.length ? v[Math.floor(v.length * 0.985)] : 0;
    };
    let ks = reliefT / 500;
    for (let it = 0; it < 4; it++) {
      build(ks);
      const s = span();
      if (!(s > 0) || Math.abs(s / reliefT - 1) < 0.07) break;
      const next = ks * Math.max(0.3, Math.min(3.5, reliefT / s));
      if (next > 4 && ks > 4) break;
      ks = next;
      if (it === 3) build(ks);
    }
    {
      const passes = rough > 0.6 ? 1 : 2;
      for (let p = 0; p < passes; p++) {
        const o = Float32Array.from(Z);
        for (const k of landK) {
          if (isBase[k] || isCh[k]) continue;
          const i = k % n, j = k / n | 0;
          let s2 = 0, w2 = 0;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            const ii = i + di, jj = j + dj;
            if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
            const q = jj * n + ii;
            if (isBase[q] === 2 || isBase[q] === 3) continue;
            const w = (di ? 1 : 2) * (dj ? 1 : 2);
            s2 += Z[q] * w;
            w2 += w;
          }
          o[k] = s2 / w2;
        }
        Z.set(o);
      }
    }
    if (passU) {
      const zc = pbil(Z, 0, 0);
      for (const k of landK) {
        const x = X(k % n), y = X(k / n | 0), wgt = 0.85 * Math.exp(-(x * x + y * y) / (170 * 170));
        Z[k] = Z[k] * (1 - wgt) + (zc + (Z[k] - zc) * 0.25) * wgt;
      }
    }
    const H = new Float32Array(N);
    for (let k = 0; k < N; k++) {
      if (seaSrc[k]) H[k] = Math.max(-25, Math.min(E0[k], -2)) - Math.min(40, inD[k] * 0.02);
      else if (lakeSrc[k]) H[k] = lakeLevels[k] - 2 - Math.min(30, inD[k] * 0.02);
      else H[k] = Z[k];
    }
    if (climateZone(input.climate) === "desert" && !passMode && rough < 0.4) {
      const dunes = noise2(hash32(seed, "sand-belt")), bearing = hash32(seed, "sand-bearing") / 4294967296 * Math.PI;
      const ux = Math.cos(bearing), uy = Math.sin(bearing), crosswind = 130 + 75 * (1 - rough);
      for (let k = 0; k < N; k++) {
        if (isBase[k] || floorMask[k] || isCh[k]) continue;
        const x = X(k % n), y = X(Math.floor(k / n));
        const run = x * ux + y * uy, along = -x * uy + y * ux;
        const sand = lfStep(0.1, 0.45, dunes(x / 850, y / 850)) * lfStep(110, 360, Math.min(seaD[k], lakeD[k]));
        const crest = 0.5 + 0.5 * Math.cos(run / crosswind * 2 * Math.PI + 1.5 * dunes(run / 650, along / 330));
        H[k] += (1 - rough / 0.4) * sand * crest ** 3 * 3.8;
      }
    }
    lap("drainage");
    const creeks = [];
    {
      const pr = input.climate ? input.climate.precipMm : 760, dry3 = Math.max(0.6, Math.min(3, 760 / Math.max(120, pr))) * (pr < 300 ? 2.5 : 1);
      const threshold = (3e5 + 45e4 * (1 - rough)) * dry3 * Math.max(1, (half / 2400) ** 1.6);
      const candidates = [];
      const boundary = (k) => k < n || k >= N - n || k % n === 0 || k % n === n - 1;
      for (const source of per) {
        if (rec[source] < 0 || boundary(rec[source])) continue;
        const path = [source];
        let length = 0, penetration = 0, flow = A[source], k = source;
        while (rec[k] >= 0) {
          const next = rec[k];
          length += cell * Math.hypot(next % n - k % n, (next / n | 0) - (k / n | 0));
          path.push(next);
          k = next;
          if (isBase[k] || boundary(k)) break;
          flow = Math.max(flow, A[k]);
          penetration = Math.max(penetration, half - Math.max(Math.abs(X(k % n)), Math.abs(X(k / n | 0))));
        }
        if (penetration < half * 0.18 || flow < threshold || length < half * 0.55) continue;
        const score = penetration + Math.min(length, 2 * half) * 0.25 + Math.min(half * 0.3, Math.sqrt(flow) * 0.15);
        candidates.push({ path, score, end: isBase[k] || 4 });
      }
      candidates.sort((a, b) => b.score - a.score);
      const occupied = new Uint8Array(N), heads = [];
      const maxCreeks = Math.max(1, Math.min(10, Math.round((2 + half / 850) / Math.sqrt(dry3))));
      const nzC = noise2(hash32(seed, "creek"));
      for (const { path, end } of candidates) {
        if (creeks.length >= maxCreeks) break;
        const h = path[0], hx = X(h % n), hy = X(h / n | 0);
        if (heads.some((k) => Math.hypot(hx - X(k % n), hy - X(k / n | 0)) < half * 0.38)) continue;
        let independentLength = 0;
        for (let i = 1; i < path.length; i++) {
          const a = path[i - 1], b = path[i];
          independentLength += cell * Math.hypot(b % n - a % n, (b / n | 0) - (a / n | 0));
          if (occupied[b]) break;
        }
        if (independentLength < half * 0.5) continue;
        const pts = [];
        for (const k of path) {
          pts.push(X(k % n), X(k / n | 0), 1.2 + 38e-4 * Math.sqrt(threshold + A[k]));
          occupied[k] = 1;
        }
        heads.push(h);
        let P2 = [];
        for (let i = 0; i < pts.length; i += 3) P2.push(pts[i], pts[i + 1]);
        P2 = chaikin(P2, 3);
        const out2 = [], wig = (18 + cell * 1.1) * (1 - 0.65 * rough), ph = creeks.length * 7.31;
        let sAcc = 0;
        for (let i = 0; i < P2.length; i += 2) {
          const a = Math.max(0, i - 2), b = Math.min(P2.length - 2, i + 2), tx = P2[b] - P2[a], ty = P2[b + 1] - P2[a + 1], tl = Math.hypot(tx, ty) || 1;
          if (i) sAcc += Math.hypot(P2[i] - P2[i - 2], P2[i + 1] - P2[i - 1]);
          const e2 = Math.min(i / 2, (P2.length - i) / 2 - 1), fade = Math.min(1, e2 / 6);
          const off = Math.min(wig, Math.max(0, half - Math.max(Math.abs(P2[i]), Math.abs(P2[i + 1]))) * 0.75) * fade * (0.62 * nzC(sAcc / (9 * cell + 120), ph) + 0.38 * nzC(sAcc / (3.2 * cell + 40), ph + 3.7));
          const t = i / (P2.length - 2), wi = Math.min(pts.length / 3 - 1, Math.round(t * (pts.length / 3 - 1)));
          out2.push(P2[i] - ty / tl * off, P2[i + 1] + tx / tl * off, pts[wi * 3 + 2]);
        }
        if (end === 1) {
          const m3 = out2.length, x0 = out2[m3 - 3], y0 = out2[m3 - 2], w0 = out2[m3 - 1];
          let best = null, bq = null;
          for (const rv of rivers) {
            const q = rv.line.near(x0, y0, rv.floorMax * 2.2 + 400);
            if (q && (!bq || q.d < bq.d)) {
              bq = q;
              best = rv;
            }
          }
          if (best) {
            const tg = best.line.at(bq.s + Math.min(bq.d * 0.8, 500)), dx0 = x0 - out2[m3 - 9 < 0 ? 0 : m3 - 9], dy0 = y0 - out2[m3 - 8 < 0 ? 1 : m3 - 8], dl = Math.hypot(dx0, dy0) || 1;
            const L = Math.hypot(tg[0] - x0, tg[1] - y0), cx = x0 + dx0 / dl * L * 0.45, cy = y0 + dy0 / dl * L * 0.45, ex = tg[0] - tg[2] * L * 0.35, ey = tg[1] - tg[3] * L * 0.35, steps2 = Math.max(4, Math.ceil(L / 14));
            for (let t = 1; t <= steps2; t++) {
              const u = t / steps2, a = (1 - u) ** 3, b = 3 * (1 - u) ** 2 * u, c = 3 * (1 - u) * u * u, d = u ** 3, wob = Math.sin(u * Math.PI) * Math.min(14, L * 0.05);
              out2.push(a * x0 + b * cx + c * ex + d * tg[0] + wob * nzC(u * L / 90, w0), a * y0 + b * cy + c * ey + d * tg[1] + wob * nzC(u * L / 90 + 9.1, w0), w0);
            }
          }
        }
        creeks.push({ pts: out2, end });
      }
    }
    lap("creeks");
    const cf = Math.max(3, 2 * half / 1150), nf = Math.round(2 * half / cf) + 1, NF = nf * nf, cfx = 2 * half / (nf - 1);
    const XF = (i) => -half + i * cfx;
    const dem = new Float32Array(NF), lvl = new Float32Array(NF).fill(-1e9), wkind = new Uint8Array(NF);
    const nzF = noise2(hash32(seed, "fine"));
    {
      const fmF = new Float32Array(N);
      for (let k = 0; k < N; k++) fmF[k] = floorMask[k];
      for (let j = 0; j < nf; j++) {
        const y = XF(j), fy = (y + half) / cell;
        for (let i = 0; i < nf; i++) {
          const x = XF(i), fx = (x + half) / cell, k = j * nf + i;
          const fl = pbil(fmF, x, y), rf = Math.min(1.6, 0.35 + 0.65 * pbil(U, x, y));
          const fine = 0.5 * (nzF(x / (cell * 1.9), y / (cell * 1.9)) * ampAt(cell * 2) + 0.6 * nzF(x / (cell * 0.8) + 9.1, y / (cell * 0.8) - 3.3) * ampAt(cell)) * (1 - 0.85 * Math.min(1, fl));
          dem[k] = lfCubic(H, n, fx, fy) + fine * rf;
        }
      }
    }
    if (hasSea || lakeN) {
      const SD = new Float32Array(N);
      for (let k = 0; k < N; k++) {
        const ds = hasSea ? seaD[k] : 1e9, dl = lakeN ? lakeD[k] : 1e9, d = Math.min(ds, dl);
        SD[k] = seaSrc[k] || lakeSrc[k] ? -inD[k] : d;
      }
      let SB = SD;
      for (let t = 0; t < 3; t++) {
        const o = new Float32Array(N);
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
          let s2 = 0, w2 = 0;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            const ii = i + di, jj = j + dj;
            if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
            const w = (di ? 1 : 2) * (dj ? 1 : 2);
            s2 += SB[jj * n + ii] * w;
            w2 += w;
          }
          o[j * n + i] = s2 / w2;
        }
        SB = o;
      }
      const nzC = noise2(hash32(seed, "coast")), flat2 = 1 - lfStep(0.12, 0.55, rough);
      const bigA = 210 + 130 * rough, amp = 95 + 170 * rough, small = 20 + 70 * rough, band = 240 + 200 * rough, shoreK = 4e-3 + 0.02 * rough;
      const mid = 70 + 60 * rough, tiny = 6 + 8 * rough, cove = 150 + 90 * rough;
      const sink = 3 + 42 * rough, sinkL = 220 + 520 * rough, lim = Math.max(band, sinkL) + amp * 1.6 + bigA * 1.3 + small + mid + cove + tiny;
      const coastWiggle = (x, y, s) => {
        const wx = x + 160 * nzC(x / 900 - 4.4, y / 900 + 2.2), wy = y + 160 * nzC(x / 900 + 6.6, y / 900 - 9.9);
        const ridge = 1 - Math.abs(nzC(wx / 1500 + 13.1, wy / 1500 - 5.3));
        return s * (bigA * fbm(nzC, x / 2600 + 31.7, y / 2600 - 12.9, 2) + amp * fbm(nzC, wx / 1100, wy / 1100, 3) + mid * nzC(wx / 420 - 2.9, wy / 420 + 8.4) + small * nzC(x / 230 + 7.7, y / 230 - 3.1) + tiny * nzC(x / 70 + 1.3, y / 70 + 4.1)) - s * cove * Math.pow(Math.max(0, ridge - 0.45) / 0.55, 2);
      };
      for (let j = 0; j < nf; j++) for (let i = 0; i < nf; i++) {
        const x = XF(i), y = XF(j), k = j * nf + i;
        let sd = pbil(SB, x, y);
        if (Math.abs(sd) > lim) continue;
        const lake = lakeN && pbil(lakeD, x, y) < (hasSea ? pbil(seaD, x, y) : 1e9);
        if (lake) {
          const lr = lakeSize ? lakeSizeAt(x, y) : 0;
          sd = (lr < cell * 1.2 ? pbil(SD, x, y) : sd) + coastWiggle(x, y, 0.7 * Math.max(0.06, Math.min(1, lr * 3 / 1200)));
        }
        else sd += coastWiggle(x, y, 1);
        const base = lake ? lakeLevelAt(x, y) : 0;
        let z = dem[k] - (1 - flat2) * sink * (lake ? 0.4 : 1) * (1 - lfStep(-sinkL * 0.2, sinkL, sd));
        if (flat2 > 0) {
          const w = lfStep(0, band, Math.abs(sd)), prof = sd > 0 ? base + 0.5 + sd * shoreK : base - 0.5 + sd * shoreK * 0.5;
          let zf = prof * (1 - w) + dem[k] * w;
          if (sd > 0 && zf < base + 0.3) zf = base + 0.3 + sd * 1e-3;
          else if (sd < 0 && zf > base - 0.3) zf = base - 0.3 + sd * 1e-3;
          z = z * (1 - flat2) + zf * flat2;
        }
        dem[k] = lake && sd <= 0 ? Math.min(z, base - 0.3 + sd * 3e-3) : z;
      }
    }
    lap("fine");
    const seaNear = (x, y) => pbil(seaD, x, y) < 1200 + 600 * rough, lakeNear = (x, y) => pbil(lakeD, x, y) < cell * 1.5;
    for (let j = 0; j < nf; j++) for (let i = 0; i < nf; i++) {
      const k = j * nf + i, x = XF(i), y = XF(j);
      const lakeLevel = lakeN && lakeNear(x, y) ? lakeLevelAt(x, y) : -Infinity;
      if (dem[k] < lakeLevel) {
        lvl[k] = lakeLevel;
        wkind[k] = 2;
      } else if (seaNear(x, y) && dem[k] < 0) {
        lvl[k] = 0;
        wkind[k] = 1;
      }
    }
    const connectMouth = (rv, upstream) => {
      const [x, y, tx, ty] = rv.line.at(upstream ? 0 : rv.line.length);
      if (Math.max(Math.abs(x), Math.abs(y)) >= half) return null;
      const type = lakeN && pbil(lakeD, x, y) < (hasSea ? pbil(seaD, x, y) : Infinity) ? 2 : 1;
      const i = Math.round((x + half) / cfx), j = Math.round((y + half) / cfx);
      if (wkind[j * nf + i] === type) return null;
      const radius = Math.ceil((360 + 260 * rough + 3 * cell) / cfx), dir = upstream ? -1 : 1;
      let best = null, bestScore = Infinity;
      for (let v = Math.max(1, j - radius); v <= Math.min(nf - 2, j + radius); v++) {
        for (let u = Math.max(1, i - radius); u <= Math.min(nf - 2, i + radius); u++) {
          const k = v * nf + u;
          if (wkind[k] !== type || wkind[k - 1] !== type || wkind[k + 1] !== type || wkind[k - nf] !== type || wkind[k + nf] !== type) continue;
          const px = XF(u), py = XF(v), dx = px - x, dy = py - y;
          const length = Math.hypot(dx, dy), score = length - 0.3 * dir * (dx * tx + dy * ty);
          if (length > radius * cfx || score >= bestScore || pbil(land0, px, py) > 0) continue;
          best = { x: px, y: py, length, level: lvl[k] };
          bestScore = score;
        }
      }
      return best;
    };
    const rain = input.climate?.precipMm ?? 760;
    const retainBasins = rain >= 520 && rough <= 0.35 && !passMode;
    const basinGround = retainBasins && rivers.length ? dem.slice() : dem;
    const channels = [], scarsAll = [];
    for (const [ri, rv] of rivers.entries()) {
      const start2 = rv.src.mouthStart ? connectMouth(rv, true) : null;
      const end = rv.mouth ? connectMouth(rv, false) : null;
      const ch = start2 || end ? [...start2 ? [start2.x, start2.y] : [], ...rv.ch, ...end ? [end.x, end.y] : []] : rv.ch;
      const line = start2 || end ? new LfLine(ch, Math.max(40, rv.w * 1.2)) : rv.line;
      const L = line.length, mc = rv.mc;
      const kPass = Math.max(4, Math.round(0.5 * Math.pow(rv.w / Math.max(5, Math.min(40, rv.w * 0.5)), 2)));
      const kap = lfCurv(ch, kPass);
      const nzC = noise2(hash32(seed, "bed", ri));
      const mouthS = (() => {
        if (!rv.mouth) return Infinity;
        if (end) return L;
        for (let i = 0; i < ch.length / 2; i++) if (pbil(land0, ch[i * 2], ch[i * 2 + 1]) <= 0) return line.acc[i];
        return L;
      })();
      const widthAt = (s) => {
        let b = rv.w * Math.exp(0.42 * nzC(s / (rv.w * 16), 0.5) + 0.2 * nzC(s / (rv.w * 5), 4.4) + 0.08 * nzC(s / (rv.w * 1.6), 8.1));
        if (s > mouthS - rv.w * 12) b *= 1 + Math.pow(Math.max(0, (s - (mouthS - rv.w * 12)) / (rv.w * 12)), 2) * 2.2;
        return Math.max(4, b);
      };
      const reach = rv.mouth ? Math.min(rv.w * 3 + 40, rv.w * 1.5 + 110) : Math.min(rv.w * 3 + 40, rv.w * 1.3 + 30);
      const prox = new Uint8Array(N), mark = (P2, r, bit) => {
        const rc = Math.ceil(r / cell) + 1;
        for (let i = 0; i < P2.length; i += 2) {
          const ci = Math.round((P2[i] + half) / cell), cj = Math.round((P2[i + 1] + half) / cell);
          for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) {
            const ii = ci + di, jj = cj + dj;
            if (ii >= 0 && jj >= 0 && ii < n && jj < n) prox[jj * n + ii] |= bit;
          }
        }
      };
      mark(ch, reach + rv.w * 1.2, 1);
      for (const sc of mc.scars) mark(sc, rv.w, 2);
      const scarLines = mc.scars.map((p) => new LfLine(p, Math.max(40, rv.w * 2)));
      const band = rv.floorMax * 1.4 + rv.w * 2;
      for (let j = 0; j < nf; j++) {
        const y = XF(j);
        for (let i = 0; i < nf; i++) {
          const x = XF(i), k = j * nf + i;
          const pc = prox[Math.round((y + half) / cell) * n + Math.round((x + half) / cell)];
          if (!pc) continue;
          if (lvl[k] > -1e8 && dem[k] < lvl[k] && wkind[k] !== 3) continue;
          const sdv = pbil(rv.F.sd, x, y);
          if (Math.abs(sdv) > band && !start2 && !end) continue;
          const q = pc & 1 ? line.near(x, y, reach + rv.w) : null;
          const mouth = q && (start2 && q.s <= start2.length ? start2 : end && q.s >= L - end.length ? end : null);
          if (Math.abs(sdv) > band && !mouth) continue;
          const WL = mouth ? mouth.level : wlAt(rv, pbil(rv.F.s, x, y));
          let z = dem[k], wet = false, floodOK = false;
          if (q) {
            const kq = (kap[q.i] * (1 - q.t) + kap[Math.min(kap.length - 1, q.i + 1)] * q.t) * rv.w, ak = Math.abs(kq), outer = kq === 0 ? 0 : -Math.sign(kq);
            const bankN = 1 + 0.1 * nzC(x / (rv.w * 2.2) + (q.side > 0 ? 3.3 : -5.1), y / (rv.w * 2.2)) + 0.05 * nzC(x / (rv.w * 0.7), y / (rv.w * 0.7) + 17);
            let nearMouth = !!mouth || q.s > mouthS - rv.w * 8;
            if (!nearMouth) {
              for (const [qx, qy] of riverAnchors) if (Math.hypot(x - qx, y - qy) < rv.w * 6 + 60) {
                nearMouth = true;
                break;
              }
            }
            const reg2 = rv.regAt(x, y);
            if (reg2 < 0.6) nearMouth = true;
            const halfWidth = rv.w * 0.5 * (1 - reg2) + widthAt(q.s) / 2 * (1 + 0.3 * Math.min(1, ak * 1.3)) * bankN * reg2;
            const b = Math.max(cfx * 0.75, halfWidth), u = q.d * q.side / b;
            const a = Math.max(-0.5, Math.min(0.5, outer * ak * 0.9)), ue = (u - a) / (1 - a * Math.sign(u - a));
            const depth2 = Math.max(0.8, 0.9 + rv.w * 0.035) * (0.75 + 0.55 * Math.min(1, ak * 1.5) + 0.2 * nzC(q.s / (rv.w * 3), 2.2));
            let bed = Math.abs(ue) < 1 ? WL - depth2 * (1 - ue * ue) : WL + Math.min(rv.bank, (Math.abs(ue) - 1) * b * 0.12 + 0.05);
            if (!nearMouth && Math.sign(u) === -outer && Math.abs(u) < 1.05) {
              const bar = lfStep(0.28, 0.7, ak) * lfStep(0.5 - 0.25 * lfStep(0.4, 0.9, ak), 0.86, Math.abs(u));
              if (bar > 0) bed = Math.max(bed, WL - 0.25 + 0.6 * bar);
            }
            const wide = widthAt(q.s) / rv.w;
            if (!nearMouth && rv.w > 22 && wide > 1.1 && Math.abs(u) < 0.46 && ak < 0.4) {
              const isl = nzC(q.s / (rv.w * 3.2), 11.3) + (wide - 1.1) * 0.9 - 0.5;
              if (isl > 0) bed = Math.max(bed, WL - 0.3 + Math.min(1.6, isl * 9) * (1 - ak / 0.4) * (1 - Math.pow(u / 0.46, 2)));
            }
            if (Math.abs(ue) < 1.6) {
              z = Math.abs(ue) < 1 ? bed : Math.min(z, bed);
              wet = true;
            }
            if (Math.abs(ue) < 2) floodOK = true;
          }
          if (pc & 2 && !wet) for (const sl of scarLines) {
            const o = sl.near(x, y, rv.w * 0.35);
            if (o) z = Math.min(z, WL + 0.45 + 0.7 * (o.d / (rv.w * 0.35)));
          }
          dem[k] = z;
          if (floodOK && z < WL && lvl[k] < WL) {
            lvl[k] = WL;
            wkind[k] = 3;
          }
        }
      }
      channels.push({ pts: ch, w: rv.w, line, widthAt });
      for (const s of mc.scars) scarsAll.push(s);
    }
    lap("channel");
    const worldRoads = (input.roads || []).map((r) => r.pts);
    if (retainBasins) fillLowlandLakes({ dem, basinGround, level: lvl, kind: wkind, n: nf, cell: cfx, urbanRadius: builtR, rain, roads: worldRoads }, lfHeap);
    if (retainBasins && input.wetland?.length === N && input.wetland.some((value) => value >= 0.3)) {
      const pools = formWetlandPools({
        dem,
        ground: basinGround,
        level: lvl,
        kind: wkind,
        n: nf,
        cell: cfx,
        urbanRadius: builtR,
        seed,
        roads: worldRoads,
        wetness: (x, y) => pbil(input.wetland, x, y)
      });
      if (pools.count) notes.push(`\u4E16\u754C\u6E7F\u5730\u5185\u5F62\u6210${pools.count}\u7EC4\u6D45\u6C34\u6D3C\u5730\uFF0C\u5E38\u6C34\u9762\u5408\u8BA1\u7EA6${(pools.area / 1e4).toFixed(1)}\u516C\u9877\u3002`);
    }
    if (retainBasins) naturalizePonds({ dem, level: lvl, kind: wkind, n: nf, cell: cfx, seed });
    lap("basins");
    const isWater = (x, y) => {
      const i = Math.round((x + half) / cfx), j = Math.round((y + half) / cfx);
      if (i < 0 || j < 0 || i >= nf || j >= nf) return false;
      const k = j * nf + i;
      return lvl[k] > -1e8 && dem[k] < lvl[k];
    };
    const creekOut = [], receivingLines = [], creekTips = [];
    for (const c of creeks) {
      let follow = function(ax, ay, bx, by, wa, wb) {
        const distance4 = Math.hypot(bx - ax, by - ay);
        const steps2 = Math.max(1, Math.ceil(distance4 / (cfx * 0.7)));
        for (let j = 1; j <= steps2; j++) {
          const t = j / steps2, x = ax + t * (bx - ax), y = ay + t * (by - ay), width = wa + t * (wb - wa);
          if (isWater(x, y)) {
            pts.push(x, y, width);
            length += distance4 * t;
            return true;
          }
          for (const line of receivingLines) {
            const near = line.near(x, y, Math.max(cfx * 0.8, width * 0.55));
            if (near) {
              const lead = Math.min(Math.max(width * 1.4, near.d), line.length - near.s);
              const [mx, my, tx, ty] = line.at(near.s + lead);
              const handle = Math.min(Math.hypot(mx - ax, my - ay) / 3, lead);
              const ix = (bx - ax) / (distance4 || 1), iy = (by - ay) / (distance4 || 1);
              for (let step = 1; step <= 4; step++) {
                const v = step / 4, u = 1 - v;
                const xx = u * u * u * ax + 3 * u * u * v * (ax + ix * handle) + 3 * u * v * v * (mx - tx * handle) + v * v * v * mx;
                const yy = u * u * u * ay + 3 * u * u * v * (ay + iy * handle) + 3 * u * v * v * (my - ty * handle) + v * v * v * my;
                length += Math.hypot(xx - pts.at(-3), yy - pts.at(-2));
                pts.push(xx, yy, wa + v * (width - wa));
              }
              return true;
            }
          }
        }
        pts.push(bx, by, wb);
        length += distance4;
        return false;
      };
      const P2 = c.pts;
      if (isWater(P2[0], P2[1])) continue;
      const pts = [P2[0], P2[1], P2[2]];
      let length = 0, reached = false;
      for (let i = 3; i < P2.length && !reached; i += 3) reached = follow(P2[i - 3], P2[i - 2], P2[i], P2[i + 1], P2[i - 1], P2[i + 2]);
      if (!reached && c.end === 4) reached = Math.max(Math.abs(pts.at(-3)), Math.abs(pts.at(-2))) >= half - 0.01;
      if (!reached && c.end !== 4) {
        const x = pts.at(-3), y = pts.at(-2), width = pts.at(-1);
        const ii = Math.round((x + half) / cfx), jj = Math.round((y + half) / cfx);
        const radius = Math.ceil((cell * 4 + 160) / cfx);
        let dist = Infinity, mouth = null;
        for (let j = Math.max(0, jj - radius); j <= Math.min(nf - 1, jj + radius); j++) for (let i = Math.max(0, ii - radius); i <= Math.min(nf - 1, ii + radius); i++) {
          const k = j * nf + i;
          if (lvl[k] <= -1e8 || dem[k] >= lvl[k]) continue;
          const d = (XF(i) - x) ** 2 + (XF(j) - y) ** 2;
          if (d < dist) {
            dist = d;
            mouth = [XF(i), XF(j)];
          }
        }
        if (mouth) reached = follow(x, y, mouth[0], mouth[1], width, width);
      }
      if (!reached || length < half * 0.42) continue;
      if (pts.length >= 6 && isWater(pts.at(-3), pts.at(-2))) {
        // 河口伸进水面几米，画出来与湖、海、大河的水接成一片，不在岸线上留一道圆头
        const ex = pts.at(-3), ey = pts.at(-2), w0 = pts.at(-1);
        let dx = ex - pts.at(-6), dy = ey - pts.at(-5);
        const dl = Math.hypot(dx, dy) || 1;
        dx /= dl;
        dy /= dl;
        let tip = null;
        for (let d = 2; d <= 10; d += 2) {
          if (!isWater(ex + dx * d, ey + dy * d)) break;
          tip = d;
        }
        if (tip) creekTips.push(creekOut.length, ex + dx * tip, ey + dy * tip);
      }
      creekOut.push(Float32Array.from(pts));
      const xy = [];
      for (let i = 0; i < pts.length; i += 3) xy.push(pts[i], pts[i + 1]);
      receivingLines.push(new LfLine(xy, Math.max(30, cell * 2)));
    }
    const creekM = new Uint8Array(NF);
    for (const c of creekOut) for (let i = 0; i < c.length; i += 3) {
      const hw = c[i + 2] / 2 + 1.5, rc = Math.ceil(hw / cfx);
      const nx = i + 3 < c.length ? c[i + 3] : c[i], ny = i + 3 < c.length ? c[i + 4] : c[i + 1], L = Math.hypot(nx - c[i], ny - c[i + 1]), st = Math.max(1, Math.ceil(L / cfx));
      for (let t = 0; t < st; t++) {
        const x = c[i] + (nx - c[i]) * t / st, y = c[i + 1] + (ny - c[i + 1]) * t / st, ii0 = Math.round((x + half) / cfx), jj0 = Math.round((y + half) / cfx);
        for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) {
          const ii = ii0 + di, jj = jj0 + dj;
          if (ii >= 0 && jj >= 0 && ii < nf && jj < nf && Math.hypot(di, dj) * cfx <= hw + cfx * 0.5) creekM[jj * nf + ii] = 1;
        }
      }
    }
    const cdF = lfDist(creekM, nf, nf, cfx);
    {
      const seen = new Uint8Array(NF), st = new Int32Array(NF), isSea = (k) => (wkind[k] === 1 || wkind[k] === 2) && lvl[k] > -1e8 && dem[k] < lvl[k];
      for (let k0 = 0; k0 < NF; k0++) {
        if (seen[k0] || !isSea(k0)) continue;
        let top = 0, cntC = 0, edge = false, mappedLake = false;
        const start2 = top;
        st[top++] = k0;
        seen[k0] = 1;
        const comp = [];
        while (top > start2) {
          const k = st[--top], i = k % nf, j = k / nf | 0;
          cntC++;
          if (!mappedLake && wkind[k] === 2) mappedLake = lakeSrc[Math.round(j * cfx / cell) * n + Math.round(i * cfx / cell)] === 1;
          if (comp.length < 4e4) comp.push(k);
          if (i === 0 || j === 0 || i === nf - 1 || j === nf - 1) edge = true;
          if (i > 0 && !seen[k - 1] && isSea(k - 1)) {
            seen[k - 1] = 1;
            st[top++] = k - 1;
          }
          if (i < nf - 1 && !seen[k + 1] && isSea(k + 1)) {
            seen[k + 1] = 1;
            st[top++] = k + 1;
          }
          if (j > 0 && !seen[k - nf] && isSea(k - nf)) {
            seen[k - nf] = 1;
            st[top++] = k - nf;
          }
          if (j < nf - 1 && !seen[k + nf] && isSea(k + nf)) {
            seen[k + nf] = 1;
            st[top++] = k + nf;
          }
        }
        if (!edge && !mappedLake && cntC * cfx * cfx < 3e5 && cntC <= comp.length) for (const k of comp) wkind[k] = 4;
      }
    }
    const shelfIslets = exposeArchipelagoShelf(input, { nf, cf: cfx, dem, kind: wkind, level: lvl, creekDistance: cdF }, inD, channels, seed);
    const coastDress = input.region?.archipelago ? null : dressCoast(input, { nf, cf: cfx, dem, kind: wkind, level: lvl }, channels, seed, builtR, rough);
    if (coastDress?.islets) notes.push(`\u8fd1\u5cb8\u6709${coastDress.islets}\u5ea7\u5c0f\u5c9b\u3001${coastDress.reefs.length / 3}\u5904\u6697\u7901\u6d45\u6ee9\u3002`);
    if (shelfIslets) notes.push(`\u9644\u8FD1\u4E16\u754C\u6D77\u5C9B\u4E0E\u6D45\u6D77\u6C34\u6DF1\u652F\u6301\u683C\u4E0B\u7EC6\u5316\uFF0C\u6CBF\u6D77\u5E95\u6D45\u810A\u5F62\u6210${shelfIslets}\u5904\u79BB\u5CB8\u7901\u5C7F\u3002`);
    roundRiverBends(nf, cfx, dem, lvl, wkind, channels);
    const water3 = new Uint8Array(NF), riverW = new Uint8Array(NF), seaW = new Uint8Array(NF);
    for (let k = 0; k < NF; k++) {
      if (lvl[k] > -1e8 && dem[k] < lvl[k]) {
        water3[k] = 1;
        if (wkind[k] === 3) riverW[k] = 1;
        else if (wkind[k] === 1 || wkind[k] === 2) seaW[k] = 1;
      } else wkind[k] = 0;
    }
    const landF = new Uint8Array(NF);
    for (let k = 0; k < NF; k++) landF[k] = water3[k] ? 0 : 1;
    const dW = lfDist(water3, nf, nf, cfx), dL = lfDist(landF, nf, nf, cfx);
    const wd = new Float32Array(NF);
    for (let k = 0; k < NF; k++) wd[k] = water3[k] ? -dL[k] : dW[k];
    const dR = lfDist(riverW, nf, nf, cfx), rd = new Float32Array(NF);
    for (let k = 0; k < NF; k++) rd[k] = riverW[k] ? -dL[k] : dR[k];
    const dS = lfDist(seaW, nf, nf, cfx);
    const lakeMask = water3.some((v, k) => v && (wkind[k] === 2 || wkind[k] === 4)) ? wkind.map((kind3) => Number(kind3 === 2 || kind3 === 4)) : null;
    const lakeDistance = lakeMask ? lfDist(lakeMask, nf, nf, cfx) : null;
    const depth = new Float32Array(NF);
    for (let k = 0; k < NF; k++) depth[k] = lvl[k] > -1e8 ? lvl[k] - dem[k] : -1e3;
    lap("dist");
    const fbil = (F, x, y) => {
      let fx = (x + half) / cfx, fy = (y + half) / cfx;
      fx = fx < 0 ? 0 : fx > nf - 1.0001 ? nf - 1.0001 : fx;
      fy = fy < 0 ? 0 : fy > nf - 1.0001 ? nf - 1.0001 : fy;
      const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, k = j * nf + i;
      return (F[k] * (1 - tx) + F[k + 1] * tx) * (1 - ty) + (F[k + nf] * (1 - tx) + F[k + nf + 1] * tx) * ty;
    };
    const elev2 = new Float32Array(N), land2 = new Float32Array(N), kind2 = new Uint8Array(N);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, x = X(i), y = X(j);
      let s = 0, c = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        s += fbil(dem, x + di * cell * 0.33, y + dj * cell * 0.33);
        c++;
      }
      elev2[k] = s / c;
      const sd = fbil(dS, x, y);
      land2[k] = Math.max(-100, Math.min(100, sd > 0.5 ? sd / 3 : -50));
      const fk = Math.round((y + half) / cfx) * nf + Math.round((x + half) / cfx);
      kind2[k] = riverW[fk] ? 0 : wkind[fk];
    }
    const riversOut = channels.map((ch) => {
      const P2 = ch.pts, out2 = [];
      for (let i = 0; i < P2.length; i += 2) {
        const x = P2[i], y = P2[i + 1];
        let wv = 0;
        const q = ch.line.near(x, y, 5);
        const s = q ? q.s : 0, tx = q ? q.tx : 1, ty = q ? q.ty : 0;
        for (const sg of [1, -1]) for (let d = 0; d < ch.w * 4; d += Math.max(1, cfx * 0.5)) {
          if (fbil(rd, x - ty * d * sg, y + tx * d * sg) > 0) {
            wv += d;
            break;
          }
        }
        out2.push(x, y, Math.max(3, wv || ch.widthAt(s)));
      }
      return { pts: Float32Array.from(out2), mouth: false, shaped: true };
    });
    let kind = "plain";
    {
      const near = (d) => d < half * 0.55;
      let seaNearC = false;
      for (let k = 0; k < NF; k += 7) if (seaW[k] && wkind[k] === 1 && near(Math.hypot(XF(k % nf), XF(k / nf | 0)))) {
        seaNearC = true;
        break;
      }
      if (seaNearC) kind = "estuary";
      else if (rough > 0.62) kind = channels.length ? "valley" : "mountain";
      else if (channels.length) kind = rough > 0.3 ? "valley" : "river";
      else if (rough > 0.22) kind = "hill";
    }
    if (passMode) kind = "pass";
    let lo2 = Infinity, hi2 = -Infinity;
    for (let k = 0; k < N; k++) if (land2[k] > 0) {
      lo2 = Math.min(lo2, elev2[k]);
      hi2 = Math.max(hi2, elev2[k]);
    }
    const sinus = rivers.filter((rv) => rv.mc.sinu).map((rv) => rv.mc.sinu.toFixed(2));
    notes.push(`\u5730\u5F62\u653E\u5927\uFF1A\u4E16\u754C\u8D77\u4F0F\u91CF\u7EA7 \u03C3\u2248${Math.round(sigma)} m\uFF0C\u7A97\u53E3\u5185\u9AD8\u5DEE ${isFinite(hi2 - lo2) ? Math.round(hi2 - lo2) : 0} m\uFF0C${rough > 0.6 ? "\u5C71\u5730" : rough > 0.25 ? "\u4E18\u9675" : "\u5E73\u539F"}\u578B\u5730\u8C8C\uFF0C\u6C9F\u8C37\u4E0E\u5C71\u6881\u6309\u6C34\u7CFB\u6C47\u6D41\u5851\u51FA${sinus.length ? `\uFF1B\u6CB3\u9053\u5F2F\u66F2\u5EA6 ${sinus.join("\u3001")}` : ""}\uFF1B\u6CB3\u9053\u6309\u6C34\u4F4D\u586B\u6C34\uFF0C\u6CB3\u5BBD\u968F\u6CB3\u5E8A\u800C\u53D8\u3002`);
    const out = {
      ...input,
      elevation: elev2,
      land: land2,
      waterKind: kind2,
      rivers: riversOut,
      fine: { nf, cf: cfx, dem, depth, wd, rd, kind: wkind, cd: cdF, lakeDistance, coast: coastDress },
      hydro: { creeks: creekOut, creekTips: Float32Array.from(creekTips), scars: scarsAll.map((p) => Float32Array.from(p)), channels: channels.map((c) => Float32Array.from(c.pts)) },
      landform: { kind, sigma, rough, notes, timings: LT, ms: +(now2() - T0).toFixed(1) }
    };
    return out;
  }

  // 星球推演 · 城市生成器源码/src/building-traditions.js
  var P = (row, L, court2, detached) => ({ row, L, court: court2, detached });
  var TRADITIONS = {
    // —— 三个基础键：自身也对应真实世界库 ——
    east: {
      label: "\u534E\u5317\u5408\u9662\u574A\u5E02",
      family: "east",
      preferredPlan: "axial",
      params: {}
    },
    west: {
      label: "\u897F\u6B27\u65E5\u8033\u66FC\u8857\u9547",
      family: "west",
      preferredPlan: "radial",
      params: {}
    },
    mideast: {
      label: "\u963F\u62C9\u4F2F\u7EFF\u6D32\u8857\u5DF7",
      family: "mideast",
      preferredPlan: "maze",
      params: {}
    },
    // —— 东亚 ——
    jiangnan: {
      label: "\u6C5F\u5357\u6C34\u4E61\u8857\u6CB3",
      family: "east",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.55,
        radialWeight: 0.15,
        cardinal: 0.35,
        jitter: 0.34,
        blockLen: 132,
        blockDepth: 58,
        branchProb: 0.8,
        continueProb: 0.92,
        deadEndLanes: 0.3,
        lotFront: 9,
        lotDepth: 34,
        coverage: 0.62,
        plans: P(0.55, 0.12, 0.28, 0.05),
        roof: "gable",
        ridgeAcross: 0.7,
        fieldKind: "paddy",
        wStreet: 5,
        wLane: 2.6
      }
    },
    shancheng: {
      label: "\u897F\u5357\u5C71\u57CE\u68AF\u8857",
      family: "east",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.25,
        radialWeight: 0.2,
        cardinal: 0.15,
        jitter: 0.5,
        blockLen: 86,
        blockDepth: 54,
        branchProb: 0.7,
        continueProb: 0.75,
        deadEndLanes: 0.4,
        lotFront: 11,
        lotDepth: 18,
        coverage: 0.58,
        plans: P(0.3, 0.3, 0.25, 0.15),
        roof: "hip",
        ridgeAcross: 0.3,
        fieldKind: "paddy",
        wStreet: 4.6,
        wLane: 2.6
      }
    },
    japanese: {
      label: "\u65E5\u672C\u753A\u5C4B\u57CE\u4E0B\u753A",
      family: "east",
      preferredPlan: "grid",
      params: {
        gridWeight: 0.95,
        radialWeight: 0.05,
        cardinal: 0.55,
        jitter: 0.2,
        blockLen: 120,
        blockDepth: 60,
        branchProb: 0.85,
        continueProb: 0.88,
        deadEndLanes: 0.25,
        lotFront: 7,
        lotDepth: 28,
        coverage: 0.6,
        plans: P(0.62, 0.18, 0.05, 0.15),
        roof: "gable",
        ridgeAcross: 0.15,
        fieldKind: "paddy",
        wStreet: 5.5,
        wLane: 2.8
      }
    },
    korean: {
      label: "\u671D\u9C9C\u97E9\u5C4B\u6751\u843D",
      family: "east",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.3,
        radialWeight: 0.15,
        cardinal: 0.3,
        jitter: 0.42,
        blockLen: 98,
        blockDepth: 78,
        branchProb: 0.75,
        continueProb: 0.78,
        deadEndLanes: 0.35,
        lotFront: 18,
        lotDepth: 24,
        coverage: 0.42,
        plans: P(0.08, 0.45, 0.32, 0.15),
        roof: "hip",
        ridgeAcross: 0.1,
        fieldKind: "paddy",
        wStreet: 5,
        wLane: 3
      }
    },
    steppe: {
      label: "\u8349\u539F\u8425\u9547",
      family: "east",
      preferredPlan: "radial",
      params: {
        gridWeight: 0.3,
        radialWeight: 0.6,
        cardinal: 0.4,
        jitter: 0.45,
        blockLen: 140,
        blockDepth: 110,
        branchProb: 0.5,
        continueProb: 0.7,
        deadEndLanes: 0.1,
        lotFront: 22,
        lotDepth: 22,
        coverage: 0.22,
        plans: P(0.05, 0.05, 0.15, 0.75),
        roof: "hip",
        ridgeAcross: 0,
        fieldKind: "strip",
        wStreet: 9,
        wLane: 5
      }
    },
    // —— 欧洲 ——
    mediterranean: {
      label: "\u5730\u4E2D\u6D77\u7F57\u66FC\u57CE\u9547",
      family: "west",
      preferredPlan: "grid",
      params: {
        gridWeight: 0.8,
        radialWeight: 0.35,
        cardinal: 0.3,
        jitter: 0.3,
        blockLen: 78,
        blockDepth: 62,
        branchProb: 0.8,
        continueProb: 0.82,
        deadEndLanes: 0.2,
        lotFront: 10,
        lotDepth: 20,
        coverage: 0.7,
        plans: P(0.48, 0.12, 0.34, 0.06),
        roof: "hip",
        ridgeAcross: 0.5,
        fieldKind: "orchard",
        wStreet: 5,
        wLane: 2.8
      }
    },
    slavic: {
      label: "\u65AF\u62C9\u592B\u8857\u6751\u4E0E\u6728\u57CE",
      family: "west",
      preferredPlan: "radial",
      params: {
        gridWeight: 0.3,
        radialWeight: 0.8,
        cardinal: 0.05,
        jitter: 0.3,
        blockLen: 120,
        blockDepth: 88,
        branchProb: 0.6,
        continueProb: 0.88,
        deadEndLanes: 0.05,
        lotFront: 16,
        lotDepth: 42,
        coverage: 0.34,
        plans: P(0.12, 0.38, 0.1, 0.4),
        roof: "gable",
        ridgeAcross: 0.85,
        fieldKind: "strip",
        wStreet: 8,
        wLane: 3.6
      }
    },
    celtic: {
      label: "\u51EF\u5C14\u7279\u6563\u5C45\u4E0E\u56F4\u573A",
      family: "west",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.1,
        radialWeight: 0.5,
        cardinal: 0,
        jitter: 0.5,
        blockLen: 110,
        blockDepth: 90,
        branchProb: 0.5,
        continueProb: 0.68,
        deadEndLanes: 0.2,
        lotFront: 18,
        lotDepth: 30,
        coverage: 0.28,
        plans: P(0.2, 0.15, 0.1, 0.55),
        roof: "gable",
        ridgeAcross: 0.2,
        fieldKind: "strip",
        wStreet: 5,
        wLane: 3
      }
    },
    boreal: {
      label: "\u5317\u65B9\u6797\u5730\u519C\u5E84",
      family: "west",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.15,
        radialWeight: 0.3,
        cardinal: 0,
        jitter: 0.45,
        blockLen: 130,
        blockDepth: 100,
        branchProb: 0.5,
        continueProb: 0.75,
        deadEndLanes: 0.25,
        lotFront: 24,
        lotDepth: 30,
        coverage: 0.3,
        plans: P(0.05, 0.25, 0.4, 0.3),
        roof: "gable",
        ridgeAcross: 0.4,
        fieldKind: "strip",
        wStreet: 6,
        wLane: 3.4
      }
    },
    fjord: {
      label: "\u5317\u5883\u5CE1\u6E7E\u6E14\u6E2F",
      family: "west",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.2,
        radialWeight: 0.25,
        cardinal: 0,
        jitter: 0.36,
        blockLen: 125,
        blockDepth: 48,
        branchProb: 0.55,
        continueProb: 0.9,
        deadEndLanes: 0.3,
        lotFront: 9,
        lotDepth: 22,
        coverage: 0.5,
        plans: P(0.5, 0.1, 0.05, 0.35),
        roof: "gable",
        ridgeAcross: 0.8,
        fieldKind: "strip",
        wStreet: 5.5,
        wLane: 3
      }
    },
    arctic: {
      label: "\u5317\u6781\u6D77\u5CB8\u51AC\u5C45",
      family: "west",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.15,
        radialWeight: 0.2,
        cardinal: 0,
        jitter: 0.5,
        blockLen: 100,
        blockDepth: 70,
        branchProb: 0.45,
        continueProb: 0.7,
        deadEndLanes: 0.1,
        lotFront: 14,
        lotDepth: 14,
        coverage: 0.25,
        plans: P(0.1, 0.05, 0, 0.85),
        roof: "flat",
        ridgeAcross: 0,
        fieldKind: "strip",
        wStreet: 6,
        wLane: 4
      }
    },
    // —— 西亚、南亚、印度洋 ——
    iranian: {
      label: "\u4F0A\u6717\u9AD8\u539F\u9662\u5B85",
      family: "mideast",
      preferredPlan: "maze",
      params: {
        gridWeight: 0.25,
        radialWeight: 0.35,
        cardinal: 0.25,
        jitter: 0.48,
        blockLen: 96,
        blockDepth: 86,
        branchProb: 0.65,
        continueProb: 0.72,
        deadEndLanes: 0.75,
        lotFront: 16,
        lotDepth: 20,
        coverage: 0.66,
        plans: P(0.06, 0.1, 0.8, 0.04),
        roof: "flat",
        ridgeAcross: 0,
        fieldKind: "orchard",
        wStreet: 5.4,
        wLane: 2.8
      }
    },
    southasian: {
      label: "\u5357\u4E9A\u8857\u533A\u4E0E\u54C8\u7EF4\u5229",
      family: "mideast",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.45,
        radialWeight: 0.3,
        cardinal: 0.4,
        jitter: 0.38,
        blockLen: 100,
        blockDepth: 70,
        branchProb: 0.75,
        continueProb: 0.75,
        deadEndLanes: 0.55,
        lotFront: 10,
        lotDepth: 22,
        coverage: 0.68,
        plans: P(0.42, 0.1, 0.43, 0.05),
        roof: "flat",
        ridgeAcross: 0,
        fieldKind: "paddy",
        wStreet: 5.6,
        wLane: 2.6
      }
    },
    swahili: {
      label: "\u4E1C\u975E\u6D77\u5CB8\u77F3\u57CE",
      family: "mideast",
      preferredPlan: "maze",
      params: {
        gridWeight: 0.2,
        radialWeight: 0.3,
        cardinal: 0.1,
        jitter: 0.5,
        blockLen: 70,
        blockDepth: 60,
        branchProb: 0.7,
        continueProb: 0.72,
        deadEndLanes: 0.6,
        lotFront: 11,
        lotDepth: 16,
        coverage: 0.74,
        plans: P(0.3, 0.1, 0.5, 0.1),
        roof: "flat",
        ridgeAcross: 0,
        fieldKind: "orchard",
        wStreet: 4,
        wLane: 2.2
      }
    },
    archipelago: {
      label: "\u7FA4\u5C9B\u6EE8\u6C34\u6751\u9547",
      family: "east",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.15,
        radialWeight: 0.2,
        cardinal: 0.05,
        jitter: 0.45,
        blockLen: 115,
        blockDepth: 70,
        branchProb: 0.55,
        continueProb: 0.82,
        deadEndLanes: 0.2,
        lotFront: 15,
        lotDepth: 20,
        coverage: 0.3,
        plans: P(0.08, 0.05, 0.02, 0.85),
        roof: "gable",
        ridgeAcross: 0.6,
        fieldKind: "paddy",
        wStreet: 4.6,
        wLane: 3
      }
    },
    // —— 幻想城市风格 ——
    sylvan: {
      label: "\u7CBE\u7075\u6797\u57CE",
      family: "west",
      preferredPlan: "organic",
      fantasy: "sylvan",
      palette: ["#5f7f52", "#6d8c5a", "#4f6f4c", "#7a9a62", "#587a5e", "#83a26d"],
      params: {
        gridWeight: 0.08,
        radialWeight: 0.4,
        cardinal: 0.05,
        jitter: 0.62,
        blockLen: 150,
        blockDepth: 118,
        branchProb: 0.55,
        continueProb: 0.68,
        deadEndLanes: 0.35,
        lotFront: 20,
        lotDepth: 24,
        coverage: 0.3,
        plans: P(0.04, 0.08, 0.13, 0.75),
        roof: "hip",
        ridgeAcross: 0,
        fieldKind: "strip",
        wStreet: 5,
        wLane: 3
      }
    },
    astral: {
      label: "\u661F\u8F89\u6CD5\u57CE",
      family: "west",
      preferredPlan: "radial",
      fantasy: "astral",
      palette: ["#4b5794", "#5a4a8a", "#3f6a96", "#6a5aa0", "#43508a", "#7a6bb0"],
      params: {
        gridWeight: 0.15,
        radialWeight: 1.25,
        cardinal: 0.2,
        jitter: 0.1,
        blockLen: 112,
        blockDepth: 82,
        branchProb: 0.85,
        continueProb: 0.95,
        deadEndLanes: 0.05,
        lotFront: 14,
        lotDepth: 26,
        coverage: 0.6,
        plans: P(0.3, 0.15, 0.45, 0.1),
        roof: "hip",
        ridgeAcross: 0.2,
        wStreet: 7,
        wLane: 3.6
      }
    },
    dwarven: {
      label: "\u77EE\u4EBA\u77F3\u9636\u5C71\u57CE",
      family: "west",
      preferredPlan: "grid",
      fantasy: "dwarven",
      palette: ["#6b6a68", "#7a7672", "#5c5b5a", "#86817a", "#666260", "#8f8a82"],
      params: {
        gridWeight: 1.25,
        radialWeight: 0.05,
        cardinal: 1,
        jitter: 0.04,
        blockLen: 92,
        blockDepth: 68,
        branchProb: 0.95,
        continueProb: 0.98,
        deadEndLanes: 0.02,
        lotFront: 12,
        lotDepth: 22,
        coverage: 0.84,
        plans: P(0.7, 0.15, 0.15, 0),
        roof: "flat",
        ridgeAcross: 0,
        storeys: [2, 3],
        fieldKind: "strip",
        wStreet: 6,
        wLane: 3.2,
        terraces: true
      }
    }
  };
  var BY_ID = {
    "realistic-00": "east",
    "realistic-01": "west",
    "realistic-02": "mediterranean",
    "realistic-03": "slavic",
    "realistic-04": "steppe",
    "realistic-05": "iranian",
    "realistic-06": "mideast",
    "realistic-07": "southasian",
    "realistic-08": "archipelago",
    "realistic-09": "celtic",
    "realistic-10": "boreal",
    "realistic-11": "swahili",
    "historical-chinese": "east",
    "historical-latin": "mediterranean",
    "historical-gaelic": "celtic",
    "fantasy-astral": "astral",
    "fantasy-elder": "steppe",
    "fantasy-sylvan": "sylvan",
    "realistic-japanese": "japanese",
    "realistic-korean": "korean",
    "fantasy-eastern-dynastic": "east",
    "fantasy-eastern-riverlands": "jiangnan",
    "fantasy-eastern-highlands": "shancheng",
    "fantasy-eastern-steppe": "steppe",
    "fantasy-caravan-sultanates": "mideast",
    "fantasy-island-leagues": "archipelago",
    "fantasy-mountain-citadels": "dwarven",
    "fantasy-northern-fjords": "fjord",
    "fantasy-romance-marches": "mediterranean",
    "fantasy-insular-shires": "west",
    "realistic-new-world-arctic": "arctic",
    "fantasy-new-world-arctic": "arctic"
  };
  var BY_STYLE = [
    "east",
    "west",
    "mediterranean",
    "slavic",
    "steppe",
    "iranian",
    "mideast",
    "southasian",
    "archipelago",
    "celtic",
    "boreal",
    "swahili"
  ];
  var BY_CAT = {
    agrarian: "east",
    maritime: "mediterranean",
    pastoral: "steppe",
    highland: "iranian",
    tribal: "swahili",
    "new-world": "arctic"
  };
  function chooseTradition(lib) {
    if (!lib || typeof lib !== "object") return "east";
    if (typeof lib.id === "string" && BY_ID[lib.id]) return BY_ID[lib.id];
    const s = Number(lib.style);
    if (Number.isInteger(s) && s > 0 && s < BY_STYLE.length) return BY_STYLE[s];
    if (s === 0 && (lib.cat === "agrarian" || lib.cat == null)) return "east";
    if (typeof lib.cat === "string" && BY_CAT[lib.cat]) return BY_CAT[lib.cat];
    return "east";
  }

  // 星球推演 · 城市生成器源码/src/building-materials.js
  var MATERIALS = {
    wood: {
      label: "\u6728\u6784",
      family: "wood",
      structure: "\u6728\u6784\u67B6",
      roof: "\u539F\u5C4B\u9762",
      params: { span: 7.2, eave: 0.85, wall: 0.25, sideGap: 1.4, partyWall: false, storeys: [1, 2], yardWall: "fence", bridgeKind: "wood", maxBridgeSpan: 70, quayKind: "pier" },
      palette: null
    },
    stone: {
      label: "\u77F3\u6784",
      family: "stone",
      structure: "\u77F3\u780C\u627F\u91CD\u5899",
      roof: "\u539F\u5C4B\u9762",
      params: { span: 10.5, eave: 0.25, wall: 0.75, sideGap: 0.15, partyWall: true, storeys: [2, 3], yardWall: "wall", bridgeKind: "stone", maxBridgeSpan: 160, quayKind: "quay" },
      palette: null
    },
    brickTimber: {
      label: "\u7816\u6728\uFF08\u9752\u74E6\uFF09",
      family: "wood",
      structure: "\u6728\u6881\u67B6\u627F\u91CD\u3001\u7816\u780C\u56F4\u62A4\u5899",
      roof: "\u9752\u7070\u677F\u74E6",
      params: { span: 8.4, eave: 0.7, wall: 0.4, sideGap: 0.6, partyWall: false, storeys: [1, 2], yardWall: "wall", bridgeKind: "stone", maxBridgeSpan: 110, quayKind: "quay" },
      palette: ["#4f5458", "#5d6266", "#6b6f71", "#777a7a", "#565b5c", "#838581"]
    },
    earth: {
      label: "\u592F\u571F/\u571F\u576F",
      family: "stone",
      structure: "\u592F\u571F\u6216\u571F\u576F\u539A\u5899",
      roof: "\u8349\u6CE5\u5E73\u9876\u6216\u7070\u74E6",
      params: { span: 8, eave: 0.15, wall: 0.9, sideGap: 0.3, partyWall: true, storeys: [1, 1], yardWall: "wall", bridgeKind: "wood", maxBridgeSpan: 60, quayKind: "pier" },
      palette: ["#a8875f", "#b59468", "#9a7b55", "#c2a274", "#8f7250", "#b08a5c"]
    },
    brick: {
      label: "\u7816\u780C",
      family: "stone",
      structure: "\u70E7\u7816\u627F\u91CD\u5899",
      roof: "\u7EA2\u9676\u74E6",
      params: { span: 9, eave: 0.35, wall: 0.55, sideGap: 0, partyWall: true, storeys: [2, 4], yardWall: "wall", bridgeKind: "stone", maxBridgeSpan: 130, quayKind: "quay" },
      palette: ["#8e4a36", "#9c5640", "#7f4232", "#a8624a", "#864d3b", "#94604c"]
    },
    rubble: {
      label: "\u6BDB\u77F3/\u77F3\u7070\u77F3",
      family: "stone",
      structure: "\u6BDB\u77F3\u6216\u77F3\u7070\u77F3\u780C\u5899",
      roof: "\u77F3\u677F\u6216\u7070\u74E6",
      params: { span: 9.6, eave: 0.3, wall: 0.85, sideGap: 0.8, partyWall: false, storeys: [1, 2], yardWall: "wall", bridgeKind: "stone", maxBridgeSpan: 120, quayKind: "quay" },
      palette: ["#6b6a66", "#7a7872", "#5e5d5a", "#8a877f", "#706c63", "#55565a"]
    },
    log: {
      label: "\u539F\u6728",
      family: "wood",
      structure: "\u4E95\u5E72\u5F0F\u539F\u6728\u5899",
      roof: "\u8349\u76AE\u6216\u6728\u74E6",
      params: { span: 6.4, eave: 0.6, wall: 0.35, sideGap: 2.2, partyWall: false, storeys: [1, 2], yardWall: "fence", bridgeKind: "wood", maxBridgeSpan: 55, quayKind: "pier" },
      palette: ["#5e6a45", "#6e7550", "#6b5a42", "#7a6a4e", "#55603f", "#5a4c3a"]
    },
    bambooThatch: {
      label: "\u7AF9\u6728\u8305\u8986",
      family: "wood",
      structure: "\u7AF9\u6728\u5E72\u680F\u8F7B\u67B6",
      roof: "\u8305\u8349/\u68D5\u6988\u53F6",
      params: { span: 6, eave: 1.1, wall: 0.12, sideGap: 2.6, partyWall: false, storeys: [1, 1], yardWall: "fence", bridgeKind: "wood", maxBridgeSpan: 40, quayKind: "pier" },
      palette: ["#a89058", "#b49a60", "#9a844f", "#c0a66b", "#8e7a4a", "#a28b5e"]
    },
    halfTimber: {
      label: "\u534A\u6728\u6784",
      family: "wood",
      structure: "\u6728\u9AA8\u67B6\u586B\u5145\u62B9\u7070",
      roof: "\u9676\u74E6\u6216\u8305\u8349",
      params: { span: 7.8, eave: 0.55, wall: 0.3, sideGap: 0.2, partyWall: true, storeys: [2, 3], yardWall: "fence", bridgeKind: "stone", maxBridgeSpan: 90, quayKind: "quay" },
      palette: ["#8a5a42", "#7a5038", "#94684c", "#a07a52", "#6f4a36", "#8f7a5a"]
    }
  };
  var CULTURE = {
    east: [["brickTimber", 5], ["wood", 2], ["earth", 2], ["brick", 1]],
    jiangnan: [["brickTimber", 4], ["wood", 3], ["brick", 2], ["bambooThatch", 1]],
    shancheng: [["rubble", 4], ["brickTimber", 3], ["earth", 2], ["wood", 1]],
    japanese: [["wood", 6], ["brickTimber", 1], ["bambooThatch", 1]],
    korean: [["brickTimber", 4], ["wood", 3], ["earth", 1], ["rubble", 1]],
    west: [["halfTimber", 5], ["brick", 2], ["stone", 1], ["wood", 1]],
    mediterranean: [["stone", 4], ["rubble", 3], ["brick", 2]],
    slavic: [["log", 5], ["wood", 2], ["brick", 1]],
    celtic: [["rubble", 5], ["stone", 1], ["wood", 1], ["earth", 1]],
    boreal: [["log", 6], ["wood", 2], ["rubble", 1]],
    fjord: [["wood", 4], ["log", 3], ["rubble", 2]],
    // 北极：以草皮/土、毛石和浮木为主；原木只在有森林时才会明显出现。
    arctic: [["earth", 4], ["rubble", 4], ["wood", 2], ["log", 1]],
    steppe: [["earth", 4], ["wood", 2], ["brickTimber", 1], ["rubble", 1]],
    iranian: [["earth", 5], ["brick", 3], ["rubble", 1]],
    mideast: [["earth", 5], ["stone", 2], ["brick", 1]],
    southasian: [["brick", 4], ["earth", 3], ["stone", 1], ["bambooThatch", 1]],
    swahili: [["rubble", 4], ["earth", 2], ["bambooThatch", 3]],
    archipelago: [["bambooThatch", 6], ["wood", 3]],
    sylvan: [["wood", 5], ["log", 2], ["bambooThatch", 1]],
    astral: [["stone", 5], ["brick", 1]],
    dwarven: [["stone", 4], ["rubble", 3]]
  };
  var FALLBACK = {
    stone: [["stone", 4], ["rubble", 2], ["brick", 1], ["wood", 1]],
    wood: [["wood", 4], ["halfTimber", 1], ["log", 1], ["brickTimber", 1]]
  };
  var TIER_RANK = { site: 0, town: 1, city: 2, metropolis: 3 };
  var MASONRY = /* @__PURE__ */ new Set(["stone", "brick", "brickTimber", "rubble"]);
  var RAW = /* @__PURE__ */ new Set(["log", "bambooThatch", "earth"]);
  function traditionKey(tradition, actualKey) {
    if (actualKey && CULTURE[actualKey]) return actualKey;
    for (const k in TRADITIONS) if (TRADITIONS[k] === tradition) return k;
    return null;
  }
  function centerElevation(elev, gridW) {
    if (!elev || !elev.length) return 0;
    const n = gridW && gridW * gridW === elev.length ? gridW : Math.round(Math.sqrt(elev.length));
    const v = elev[(n >> 1) * n + (n >> 1)];
    return Number.isFinite(v) ? v : 0;
  }
  function seedOf(key, tKey) {
    let h = 2654435769;
    const parts = [key.worldSeed, key.cityIndex, key.year, key.gridW];
    for (const v of parts) h = hash32((h ^ (Number(v) | 0)) >>> 0);
    for (let i = 0; i < (tKey || "").length; i++) h = hash32((h ^ tKey.charCodeAt(i)) >>> 0);
    return h >>> 0;
  }
  function chooseMaterial(input = {}, tradition = {}, actualKey) {
    const tKey = traditionKey(tradition, actualKey);
    const pool = CULTURE[tKey] || FALLBACK[tradition?.family === "stone" ? "stone" : "wood"];
    const city = input.city || {};
    const c = input.climate || {};
    const kop = String(c.koppen || "");
    const t = Number.isFinite(c.tempC) ? c.tempC : 12;
    const p = Number.isFinite(c.precipMm) ? c.precipMm : 700;
    const veg = Number.isFinite(c.veg) ? c.veg : 0.5;
    const key = input.key || {};
    const elev = centerElevation(input.elevation, key.gridW);
    const rank = (TIER_RANK[city.tier] ?? 1) + (city.capital ? 1 : 0);
    const arid = kop[0] === "B" || p < 350;
    const cold = kop[0] === "E" || kop[0] === "D" || t < 4 || !!c.snow;
    const tropical = kop[0] === "A" || t > 22 && p > 1200;
    const treeless = kop[0] === "E" || veg < 0.2;
    const highland = Math.max(0, Math.min(1, (elev - 600) / 1e3));
    const w = pool.map(([m, base]) => {
      const fam = MATERIALS[m]?.family;
      let f = 1;
      if (m === "bambooThatch") {
        if (arid || cold || t < 14) f *= 0.1;
        else if (tropical) f *= 1.6;
      }
      if (m === "log") {
        if (treeless) f *= 0.15;
        else if (cold && veg > 0.5) f *= 1.5;
        if (arid) f *= 0.3;
      }
      if (m === "earth") {
        if (arid) f *= 2;
        if (tropical) f *= 0.6;
      }
      if (fam === "wood") {
        if (veg > 0.6) f *= 1.3;
        else if (veg < 0.25) f *= 0.6;
      }
      if (m === "rubble" || m === "stone") f *= 1 + highland * (veg < 0.35 ? 1.2 : 0.7);
      if (fam === "wood" && highland > 0.5 && veg < 0.35) f *= 0.7;
      if (MASONRY.has(m)) f *= 1 + rank * 0.12;
      if (RAW.has(m)) f *= 1 - rank * 0.08;
      f = Math.max(0.1, Math.min(2.2, f));
      return [m, Math.max(base * f, 0.01)];
    });
    const total = w.reduce((s, [, x]) => s + x, 0);
    let r = seedOf(key, tKey) / 4294967296 * total;
    for (const [m, x] of w) {
      r -= x;
      if (r <= 0) return m;
    }
    return w[w.length - 1][0];
  }

  // 星球推演 · 城市生成器源码/src/styles.js
  var labelsOf = (reg) => Object.fromEntries(Object.entries(reg).map(([k, v]) => [k, v.label]));
  var AXIS_LABEL = {
    culture: labelsOf(TRADITIONS),
    material: labelsOf(MATERIALS),
    terrain: { plain: "\u5E73\u539F", river: "\u6CB3\u5CB8", hill: "\u4E18\u9675", valley: "\u6CB3\u8C37", mountain: "\u5C71\u5730", pass: "\u5C71\u53E3", estuary: "\u6D77\u5CB8\u6CB3\u53E3" },
    kind: { town: "\u5E02\u9547", seat: "\u6CBB\u6240", capital: "\u90FD\u57CE", port: "\u6E2F\u57CE", fort: "\u5821\u5792", pass: "\u5173\u9698" },
    plan: { axial: "\u4E2D\u8F74\u65B9\u57CE", grid: "\u65B9\u683C", organic: "\u4F9D\u5730\u5F62", radial: "\u73AF\u5F62\u653E\u5C04", maze: "\u9662\u843D\u5DF7\u57CE" }
  };
  var CULTURE2 = {
    east: {
      gridWeight: 1.05,
      radialWeight: 0.1,
      cardinal: 0.85,
      jitter: 0.22,
      blockLen: 118,
      blockDepth: 92,
      branchProb: 0.95,
      continueProb: 0.95,
      deadEndLanes: 0.15,
      lotFront: 17,
      lotDepth: 30,
      coverage: 0.5,
      plans: { row: 0.32, L: 0.08, court: 0.5, detached: 0.1 },
      roof: "hip",
      ridgeAcross: 0.08,
      fieldKind: "paddy",
      wStreet: 7,
      wLane: 3.6
    },
    west: {
      gridWeight: 0.35,
      radialWeight: 1,
      cardinal: 0,
      jitter: 0.32,
      blockLen: 92,
      blockDepth: 72,
      branchProb: 0.75,
      continueProb: 0.8,
      deadEndLanes: 0.05,
      lotFront: 8.5,
      lotDepth: 30,
      coverage: 0.55,
      plans: { row: 0.5, L: 0.3, court: 0.04, detached: 0.16 },
      roof: "gable",
      ridgeAcross: 0.45,
      fieldKind: "strip",
      wStreet: 6,
      wLane: 3.2
    },
    mideast: {
      gridWeight: 0.2,
      radialWeight: 0.45,
      cardinal: 0.1,
      jitter: 0.55,
      blockLen: 84,
      blockDepth: 76,
      branchProb: 0.6,
      continueProb: 0.7,
      deadEndLanes: 0.85,
      lotFront: 13,
      lotDepth: 15,
      coverage: 0.72,
      plans: { row: 0.14, L: 0.08, court: 0.73, detached: 0.05 },
      roof: "flat",
      ridgeAcross: 0,
      fieldKind: "orchard",
      wStreet: 4.8,
      wLane: 2.6
    }
  };
  var TERRAIN = {
    plain: { contourWeight: 0.1, shoreWeight: 0.1, arterialWeight: 0.6, maxSlope: 0.2, slopeCost: 1, waterAttract: 0, floodBand: 18, shoreBuffer: 10, densityFalloff: 1, terraces: false },
    valley: { contourWeight: 1.7, shoreWeight: 0.2, arterialWeight: 0.9, maxSlope: 0.17, slopeCost: 7, waterAttract: 0.1, floodBand: 14, shoreBuffer: 8, densityFalloff: 1.4, terraces: true },
    river: { contourWeight: 0.3, shoreWeight: 1.5, arterialWeight: 0.7, maxSlope: 0.2, slopeCost: 2, waterAttract: 0.55, floodBand: 26, shoreBuffer: 10, densityFalloff: 1.15, terraces: false },
    hill: { contourWeight: 1.1, shoreWeight: 0.6, arterialWeight: 0.8, maxSlope: 0.19, slopeCost: 4, waterAttract: 0.25, floodBand: 18, shoreBuffer: 9, densityFalloff: 1.2, terraces: true },
    mountain: { contourWeight: 1.9, shoreWeight: 0.2, arterialWeight: 0.9, maxSlope: 0.2, slopeCost: 8, waterAttract: 0.1, floodBand: 14, shoreBuffer: 8, densityFalloff: 1.4, terraces: true },
    pass: { contourWeight: 1.6, shoreWeight: 0.2, arterialWeight: 1.2, maxSlope: 0.2, slopeCost: 7, waterAttract: 0.05, floodBand: 14, shoreBuffer: 8, densityFalloff: 1.3, terraces: true },
    estuary: { contourWeight: 0.3, shoreWeight: 1.8, arterialWeight: 0.6, maxSlope: 0.2, slopeCost: 2, waterAttract: 0.7, floodBand: 22, shoreBuffer: 9, densityFalloff: 1.1, terraces: false }
  };
  function autoAxes(input, site, want = {}) {
    const manual = (k) => k && k !== "auto";
    const lib = input.city.lib;
    const worldCulture = chooseTradition(lib);
    const W2 = TRADITIONS[worldCulture];
    const actualCulture = manual(want.culture) ? want.culture : worldCulture;
    const T = TRADITIONS[actualCulture];
    const material = chooseMaterial(input, T);
    const M = MATERIALS[material];
    const cultureWhy = manual(want.culture) ? `\u624B\u9009 ${T.label}\uFF08\u4E16\u754C\u5019\u9009\uFF1A\u6587\u5316\u5E93\u300C${lib.label || lib.id}\u300D(style ${lib.style}) \u2192 ${W2.label}\uFF09` : `\u6587\u5316\u5E93\u300C${lib.label || lib.id}\u300D(style ${lib.style}) \u2192 ${W2.label}`;
    const materialWhy = manual(want.material) ? `\u624B\u9009 ${MATERIALS[want.material]?.label || want.material}\uFF08\u81EA\u52A8\u5019\u9009 ${M.label}\uFF1A\u6309${T.label}\u7684\u53D6\u6750\u4E60\u60EF\u3001\u5F53\u5730\u6C14\u5019\u3001\u6D77\u62D4\u548C\u57CE\u5E02\u7B49\u7EA7\u63A8\u65AD\uFF09` : `${M.label}\uFF1A\u6309${T.label}\u7684\u53D6\u6750\u4E60\u60EF\u3001\u5F53\u5730\u6C14\u5019\u3001\u6D77\u62D4\u548C\u57CE\u5E02\u7B49\u7EA7\u63A8\u65AD`;
    let terrain, tw;
    if (site.waterNear < site.builtR + 500) {
      terrain = "estuary";
      tw = `\u6D77\u6E56\u5CB8\u8DDD\u57CE\u5FC3 ${Math.round(site.waterNear)} m`;
    } else if (site.riverNear < site.builtR + 350 && !(site.riverW < 20 && (site.slopeMean > 0.055 || site.relief > 70))) {
      terrain = "river";
      tw = `\u6CB3\u9053\u8DDD\u57CE\u5FC3 ${Math.round(site.riverNear)} m\uFF0C\u5BBD\u7EA6 ${Math.round(site.riverW)} m`;
    } else if (site.slopeMean > 0.055 || site.relief > 70) {
      terrain = "valley";
      tw = `\u5EFA\u6210\u533A\u5761\u5EA6\u5747\u503C ${(site.slopeMean * 100).toFixed(1)}%\uFF0C\u8D77\u4F0F ${Math.round(site.relief)} m`;
    } else {
      terrain = "plain";
      tw = `\u5761\u5EA6\u5747\u503C ${(site.slopeMean * 100).toFixed(1)}%\uFF0C\u65E0\u8FD1\u6C34`;
    }
    return { axes: { culture: worldCulture, material, terrain }, why: { culture: cultureWhy, material: materialWhy, terrain: tw } };
  }
  function resolveAxes(want, auto, input) {
    const manual = (k) => k && k !== "auto";
    const culture = manual(want.culture) ? want.culture : auto.culture;
    const material = manual(want.material) ? want.material : culture === auto.culture || !input ? auto.material : chooseMaterial(input, TRADITIONS[culture]);
    const terrain = manual(want.terrain) ? want.terrain : auto.terrain;
    return { culture, material, terrain };
  }
  var BASE = {
    axes: null,
    seed: 0,
    builtArea: 1e6,
    density: 11e3,
    wArterial: 10,
    wStreet: 6,
    wLane: 3.2,
    blockLen: 95,
    blockDepth: 75,
    jitter: 0.3,
    gridWeight: 0.5,
    radialWeight: 0.5,
    contourWeight: 0.2,
    shoreWeight: 0.2,
    arterialWeight: 0.6,
    cardinal: 0,
    branchProb: 0.8,
    continueProb: 0.8,
    deadEndLanes: 0.1,
    maxSlope: 0.2,
    slopeCost: 1,
    waterAttract: 0,
    floodBand: 18,
    shoreBuffer: 10,
    densityFalloff: 1,
    lotFront: 10,
    lotDepth: 28,
    coverage: 0.55,
    sideGap: 1,
    partyWall: false,
    span: 8,
    eave: 0.5,
    wall: 0.4,
    storeys: [1, 2],
    plans: { row: 0.4, L: 0.2, court: 0.2, detached: 0.2 },
    roof: "gable",
    ridgeAcross: 0.3,
    yardWall: "fence",
    bridgeKind: "wood",
    maxBridgeSpan: 70,
    quayKind: "pier",
    fieldKind: "strip",
    terraces: false
  };
  function resolveParams(axes, input, variant) {
    const T = TRADITIONS[axes.culture], M = MATERIALS[axes.material];
    const p = { ...BASE, ...CULTURE2[T.family], ...T.params, ...M.params, ...TERRAIN[axes.terrain] };
    p.plans = { ...p.plans };
    p.storeys = [...p.storeys];
    p.axes = { culture: T.family, material: M.family, terrain: axes.terrain };
    p.preferredPlan = CULTURE2[axes.culture] ? null : T.preferredPlan || null;
    p.newTradition = !CULTURE2[axes.culture];
    p.palette = T.palette ? T.palette.slice(0, 6) : M.palette ? M.palette.slice(0, 6) : null;
    p.fantasy = T.fantasy || null;
    p.tradition = axes.culture;
    p.materialKey = axes.material;
    axes = p.axes;
    const k = input.key;
    p.seed = hash32(TOWN_SEED_TAG, k.worldSeed, k.gridW, k.cityIndex, k.year, variant);
    if (axes.material === "wood") {
      p.plans.detached += 0.1;
      p.plans.row *= 0.85;
      p.coverage *= 0.86;
      p.lotFront *= 1.08;
      if (axes.culture === "west") p.ridgeAcross = Math.min(0.85, p.ridgeAcross + 0.3);
    } else {
      p.plans.detached *= 0.5;
      p.plans.row *= 1.15;
      p.coverage = Math.min(0.85, p.coverage * 1.14);
      p.lotFront *= 0.94;
      p.maxSlope += 0.03;
      if (axes.culture === "west") p.ridgeAcross *= 0.5;
    }
    if (axes.terrain === "valley") {
      p.blockDepth *= 0.8;
      p.lotDepth *= 0.85;
      p.gridWeight *= 0.4;
      p.radialWeight *= 0.3;
    }
    if (axes.terrain === "river" || axes.terrain === "estuary") {
      p.radialWeight *= 0.6;
    }
    {
      const hc = hash32(p.seed, "character"), f = (k2) => (hc >>> k2 * 5 & 31) / 31;
      p.blockLen *= 0.8 + 0.45 * f(0);
      p.blockDepth *= 0.8 + 0.45 * f(1);
      p.jitter += 0.14 * f(2);
      p.lotFront *= 0.85 + 0.32 * f(3);
      p.coverage = Math.min(0.85, p.coverage * (0.88 + 0.24 * f(4)));
      p.branchProb *= 0.88 + 0.12 * f(5);
    }
    const ind = input.city.era === "industrial";
    p.density = ind ? 15e3 : 11e3;
    if (axes.culture === "mideast") p.density *= 1.25;
    if (axes.material === "stone") p.density *= 1.1;
    const pop = input.city.population;
    p.builtArea = Math.min(Math.PI * 2800 * 2800, pop / p.density * 1e6);
    p.builtArea = Math.max(p.builtArea, 12e4);
    const tierW = { site: 0.75, town: 0.9, city: 1, metropolis: 1.15 }[input.city.tier] || 1;
    p.wArterial = (axes.culture === "east" ? 12 : axes.culture === "mideast" ? 8 : 10) * tierW * (ind ? 1.4 : 1);
    p.wStreet *= ind ? 1.3 : 1;
    p.wLane *= ind ? 1.2 : 1;
    if (ind) {
      p.storeys = [p.storeys[0] + 1, p.storeys[1] + 1];
    }
    return p;
  }
  var TOWN_SEED_TAG = "town-seed-v1";

  // 星球推演 · 城市生成器源码/src/rural.js
  var COVER = { none: 0, field: 1, meadow: 2, forest: 3, garden: 4, marsh: 5, rock: 6, terrace: 7, barren: 8, strand: 9 };
  function rasterPoly(M, bn, bc, half, poly, v) {
    let y0 = Infinity, y1 = -Infinity;
    for (let i = 1; i < poly.length; i += 2) {
      y0 = Math.min(y0, poly[i]);
      y1 = Math.max(y1, poly[i]);
    }
    const j0 = Math.max(0, Math.ceil((y0 + half) / bc)), j1 = Math.min(bn - 1, Math.floor((y1 + half) / bc)), n = poly.length;
    const xs = [];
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
  function rasterLine(M, bn, bc, half, ax, ay, bx, by, r, v) {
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
  function chordConvex(poly, px, py, dx, dy) {
    const n = poly.length, hits = [];
    for (let i = 0, k = n - 2; i < n; k = i, i += 2) {
      const ax = poly[k], ay = poly[k + 1], bx = poly[i], by = poly[i + 1];
      const sa = (ax - px) * -dy + (ay - py) * dx, sb = (bx - px) * -dy + (by - py) * dx;
      if (sa > 0 === sb > 0) continue;
      const t = sa / (sa - sb);
      hits.push(ax + (bx - ax) * t, ay + (by - ay) * t);
    }
    return hits.length >= 4 ? hits.slice(0, 4) : null;
  }
  function countryTrack(site, g, tracks, origin, reach, startGap, blocked, clear, outward) {
    const [x, y] = origin;
    let best = null, bestCost = Infinity;
    const tryJoin = (ax, ay, bx, by, width, shared) => {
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
  function plotOccupancy(blocks) {
    const grid = new Grid(96), stamp = [], near = [], occupied = [];
    let mark = 0;
    const add = (block) => {
      grid.insertBox(occupied.length, ...block.bbox);
      occupied.push(block);
    };
    for (const block of blocks) add(block);
    const overlaps = (poly, bounds = bbox(poly)) => {
      near.length = 0;
      grid.query(...bounds, near, stamp, ++mark);
      return near.some((id) => {
        const block = occupied[id], bb = block.bbox;
        return bounds[0] < bb[2] && bounds[2] > bb[0] && bounds[1] < bb[3] && bounds[3] > bb[1] && blockInteriorsOverlap(poly, block.poly);
      });
    };
    return { add, overlaps };
  }
  function countryside(c) {
    const { site, p, input, g, blocks, M, builtR, docks, fort, trackClear } = c;
    const half = site.half, axes = p.axes, cl = input.climate, seed = hash32(p.seed, "rural");
    const R = rng(seed), notes = [], nzO0 = noise2(hash32(seed, "farmOrient"));
    const { zone, cover: biomeCover, archipelago } = site.landscape;
    const treeless = biomeCover === "ice" || biomeCover === "tundra";
    const moistForest = biomeCover === "temperateRainforest";
    const arid = zone === "desert", dry3 = arid || zone === "steppe", cold = zone === "boreal" || zone === "tundra";
    const humidTropics = [zone, biomeCover].includes("rainforest");
    const rainwood = humidTropics || zone === "monsoon" || biomeCover === "monsoon";
    const forestBiome = rainwood ? 0.4 : zone === "boreal" || cl.biome === 4 || cl.biome === 5 ? 0.25 : 0;
    const habitableOutlyingLand = (x, y) => !arid || site.freshWaterDistance(x, y) < 380;
    const snowLine = cl.snowLineM, treeLine = snowLine - 700;
    const bc = Math.max(5, 2 * half / 1300), bn = Math.ceil(2 * half / bc) + 1, built = new Uint8Array(bn * bn);
    for (const b of blocks) rasterPoly(built, bn, bc, half, b.face || b.poly, 1);
    for (const park of fort?.features || []) if (park.kind === "palacePark")
      rasterPoly(built, bn, bc, half, park.poly, 1);
    for (let e = 0; e < g.ea.length; e++) if (g.alive[e]) rasterLine(built, bn, bc, half, g.x[g.ea[e]], g.y[g.ea[e]], g.x[g.eb[e]], g.y[g.eb[e]], g.ew[e] / 2 + 1.5, 1);
    for (const d of docks) rasterPoly(built, bn, bc, half, d.poly, 1);
    if (fort) for (const s of fort.mask) rasterLine(built, bn, bc, half, s[0], s[1], s[2], s[3], s[4], 1);
    const tracks = [];
    const reserveTrack = (track) => {
      tracks.push(track);
      for (let i = 2; i < track.length; i += 2)
        rasterLine(built, bn, bc, half, track[i - 2], track[i - 1], track[i], track[i + 1], 2.5, 1);
    };
    const villages = [], plotsInUse = plotOccupancy(blocks);
    {
      const spacing = 1050 + 500 * R(), cand = [];
      for (let e = 0; e < g.ea.length; e++) {
        if (!g.alive[e] || g.ebridge[e] || g.ecls[e] > 1) continue;
        const a = g.ea[e], b = g.eb[e], L = Math.hypot(g.x[b] - g.x[a], g.y[b] - g.y[a]);
        for (let s = 0; s < L; s += 60) {
          const x = g.x[a] + (g.x[b] - g.x[a]) * s / L, y = g.y[a] + (g.y[b] - g.y[a]) * s / L;
          cand.push({ x, y, ang: Math.atan2(g.y[b] - g.y[a], g.x[b] - g.x[a]), e });
        }
      }
      const villageMax = Math.max(2, Math.round(2 * half * (2 * half) / 32e5));
      cand.sort((A, B) => hash32(seed, "vc", Math.round(A.x), Math.round(A.y)) - hash32(seed, "vc", Math.round(B.x), Math.round(B.y)));
      for (const q of cand) {
        if (villages.length >= villageMax) break;
        const dm = Math.hypot(q.x - M[0], q.y - M[1]);
        if (dm < builtR * 1.5 + 500 || Math.abs(q.x) > half - 250 || Math.abs(q.y) > half - 250) continue;
        if (villages.some((v) => Math.hypot(v.x - q.x, v.y - q.y) < spacing)) continue;
        if (site.slopeAt(q.x, q.y) > 0.09 || site.wet(q.x, q.y, 40) || site.groundAt(q.x, q.y) > treeLine - 150) continue;
        if (!habitableOutlyingLand(q.x, q.y)) continue;
        villages.push(q);
      }
      for (const v of villages) {
        const ux = Math.cos(v.ang), uy = Math.sin(v.ang), vx = -uy, vy = ux, len = 90 + 130 * R(), dep = 34 + 18 * R(), off = 6;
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
      }
      if (villages.length) notes.push(`\u57CE\u5916\u6CBF\u8DEF\u6709 ${villages.length} \u5904\u6751\u843D\uFF0C\u5404\u81EA\u5E26\u4E00\u5708\u83DC\u56ED\u4E0E\u7530\u5730\u3002`);
    }
    let hamlets = 0;
    {
      const tm = new Uint8Array(bn * bn);
      for (const b of blocks) if (!b.village) rasterPoly(tm, bn, bc, half, b.face || b.poly, 1);
      if (fort) for (const s2 of fort.mask) rasterLine(tm, bn, bc, half, s2[0], s2[1], s2[2], s2[3], s2[4], 1);
      let anyTown = false;
      for (let k = 0; k < tm.length; k += 7) if (tm[k]) {
        anyTown = true;
        break;
      }
      if (anyTown) {
        const dT = lfDist(tm, bn, bn, bc), dBu = lfDist(built, bn, bn, bc);
        const at2 = (F, x, y) => {
          const i = Math.round((x + half) / bc), j = Math.round((y + half) / bc);
          return i < 0 || j < 0 || i >= bn || j >= bn ? 1e9 : F[j * bn + i];
        };
        const RH = rng(hash32(seed, "hamlet")), pop = input.city.population;
        const want = Math.max(3, Math.min(26, Math.round(2 * Math.PI * builtR / 230 * Math.min(1.3, 0.55 + Math.sqrt(pop) / 400))));
        const cand = [];
        const sp2 = Math.max(30, bc * 6);
        for (let y = -half + 200; y < half - 200; y += sp2) for (let x = -half + 200; x < half - 200; x += sp2) {
          const jx = x + (RH() - 0.5) * sp2, jy = y + (RH() - 0.5) * sp2, dt = at2(dT, jx, jy);
          if (dt < 45 || dt > 480) continue;
          cand.push({ x: jx, y: jy, dt, h: hash32(seed, "hc", Math.round(jx), Math.round(jy)) });
        }
        cand.sort((A, B) => A.dt / 480 + (A.h & 1023) / 1023 * 0.9 - (B.dt / 480 + (B.h & 1023) / 1023 * 0.9));
        const centers = [];
        for (const q of cand) {
          if (centers.length >= want) break;
          if (centers.some((c2) => Math.hypot(c2.x - q.x, c2.y - q.y) < 150)) continue;
          if (at2(dBu, q.x, q.y) < 26 || site.wet(q.x, q.y, 30) || site.slopeAt(q.x, q.y) > 0.09) continue;
          if (!habitableOutlyingLand(q.x, q.y)) continue;
          const ae = nearestArterialAngle(g, q.x, q.y, 300), a0 = ae ? ae[0] + (RH() < 0.5 ? 0 : Math.PI / 2) : RH() * Math.PI;
          const nH = 2 + Math.floor(RH() * 4), plots = [];
          for (let t = 0; t < nH * 3 && plots.length < nH; t++) {
            const r = plots.length ? 18 + RH() * 34 : RH() * 8, a = RH() * Math.PI * 2;
            const cx = q.x + Math.cos(a) * r, cy = q.y + Math.sin(a) * r, ang = a0 + (RH() - 0.5) * 0.7 + (RH() < 0.3 ? Math.PI / 2 : 0);
            const w = 15 + RH() * 16, d = 11 + RH() * 10, ux = Math.cos(ang), uy = Math.sin(ang), vx = -uy, vy = ux;
            let pq = [cx - ux * w / 2 - vx * d / 2, cy - uy * w / 2 - vy * d / 2, cx + ux * w / 2 - vx * d / 2, cy + uy * w / 2 - vy * d / 2, cx + ux * w / 2 + vx * d / 2, cy + uy * w / 2 + vy * d / 2, cx - ux * w / 2 + vx * d / 2, cy - uy * w / 2 + vy * d / 2];
            if (area(pq) < 0) pq = [pq[6], pq[7], pq[4], pq[5], pq[2], pq[3], pq[0], pq[1]];
            let ok = site.polyDry(pq, 3, 6);
            for (let k = 0; k < 8 && ok; k += 2) if (at2(dBu, pq[k], pq[k + 1]) < 6 || at2(dT, pq[k], pq[k + 1]) < 30) ok = false;
            if (ok && at2(dBu, cx, cy) < 8) ok = false;
            if (ok) {
              for (const o of plots) if (polysOverlap(pq, o.pq, -4) || Math.hypot(o.cx - cx, o.cy - cy) < (w + d) * 0.45) ok = false;
            }
            if (!ok || plotsInUse.overlaps(pq)) continue;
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
          const track = countryTrack(
            site,
            g,
            tracks,
            [mx, my],
            220,
            22,
            (x, y) => at2(dT, x, y) < 12,
            trackClear
          );
          if (track) reserveTrack(track);
        }
        if (hamlets) notes.push(`\u57CE\u90CA\u6563\u7740 ${hamlets} \u7C07\u5C0F\u805A\u843D\uFF0C\u5176\u4E2D ${tracks.length} \u7C07\u6709\u5C0F\u8DEF\u63A5\u5165\u8DEF\u7F51\u3002`);
      }
    }
    let dB = lfDist(built, bn, bn, bc);
    const bAt = (x, y) => {
      const i = Math.round((x + half) / bc), j = Math.round((y + half) / bc);
      return i < 0 || j < 0 || i >= bn || j >= bn ? 1e9 : dB[j * bn + i];
    };
    const villageD = (x, y) => {
      let d = 1e9;
      for (const v of villages) d = Math.min(d, Math.hypot(v.x - x, v.y - y));
      return d;
    };
    const townM = new Uint8Array(bn * bn);
    for (const b of blocks) if (!b.village) rasterPoly(townM, bn, bc, half, b.face || b.poly, 1);
    if (fort) for (const s2 of fort.mask) rasterLine(townM, bn, bc, half, s2[0], s2[1], s2[2], s2[3], s2[4], 1);
    const dTown = lfDist(townM, bn, bn, bc);
    const tAt = (x, y) => {
      const i = Math.round((x + half) / bc), j = Math.round((y + half) / bc);
      return i < 0 || j < 0 || i >= bn || j >= bn ? 1e9 : dTown[j * bn + i];
    };
    const roadM = new Uint8Array(bn * bn);
    for (let e = 0; e < g.ea.length; e++) if (g.alive[e] && g.ecls[e] <= 1) rasterLine(roadM, bn, bc, half, g.x[g.ea[e]], g.y[g.ea[e]], g.x[g.eb[e]], g.y[g.eb[e]], 3, 1);
    const dRoad = lfDist(roadM, bn, bn, bc);
    const rAt = (x, y) => {
      const i = Math.round((x + half) / bc), j = Math.round((y + half) / bc);
      return i < 0 || j < 0 || i >= bn || j >= bn ? 1e9 : dRoad[j * bn + i];
    };
    const cc = Math.max(12, 2 * half / 620), cn = Math.ceil(2 * half / cc) + 1, cover = new Uint8Array(cn * cn);
    const nzF = noise2(hash32(seed, "forest")), nzA = noise2(hash32(seed, "arable")), nzW = noise2(hash32(seed, "wet"));
    const cultR = Math.max(900, builtR * 2.2 + 900), villR = 650, agri = Math.max(0.1, cl.agri), veg = cl.veg;
    const east = axes.culture === "east", mid = axes.culture === "mideast";
    const fieldSlope = east ? 0.1 : 0.12, terraceSlope = east || p.terraces ? 0.3 : 0;
    const gardenR = mid ? 95 : east ? 65 : 50, nzG = noise2(hash32(seed, "garden"));
    const fz = site.fine;
    const wetland = input.wetland?.some((value) => value >= 0.3) ? input.wetland : null;
    const slopeF = (x, y) => {
      const h = Math.max(20, cc), G = (a, b) => site.groundAt(a, b);
      return Math.hypot(G(x + h, y) - G(x - h, y), G(x, y + h) - G(x, y - h)) / (2 * h);
    };
    let nField = 0, nForest = 0;
    const wildCand = [], wildScore = [];
    for (let j = 0; j < cn; j++) for (let i = 0; i < cn; i++) {
      const x = -half + i * cc, y = -half + j * cc, k = j * cn + i;
      if (site.wet(x, y, 2)) continue;
      const db = bAt(x, y);
      if (wetland && fz && !arid && biomeCover !== "ice") {
        const distance4 = site.fbil(fz.wd, x, y);
        if (distance4 < 53 && site.bil(wetland, x, y) >= 0.3 && slopeF(x, y) < 0.065) {
          const belt = 29 + 12 * nzW(x / 95, y / 95);
          if (distance4 < belt) {
            cover[k] = COVER.marsh;
            continue;
          }
          if (distance4 < belt + 12) {
            cover[k] = COVER.meadow;
            continue;
          }
        }
      }
      if (db < 4) continue;
      const e = site.groundAt(x, y), sl = slopeF(x, y), dp = fz ? site.fbil(fz.depth, x, y) : -1e3, above = dp > -900 ? -dp : 99;
      const dc = Math.min(db, villageD(x, y) * 0.9 + 60);
      const fn = fbm(nzF, x / 1100, y / 1100, 3), an = fbm(nzA, x / 420, y / 420, 2);
      if (biomeCover === "ice" || e > snowLine || sl > 0.75) {
        cover[k] = COVER.rock;
        continue;
      }
      if (treeless || e > treeLine) {
        cover[k] = sl > 0.45 ? COVER.rock : COVER.meadow;
        continue;
      }
      const irrigable = arid ? irrigationReach(site, x, y, sl, an) : 0;
      if (archipelago && fz) {
        const shore = site.fbil(fz.wd, x, y);
        if (shore < 16 + 8 * fn && site.freshWaterDistance(x, y) > shore + 15) {
          cover[k] = rainwood && above < 1 && sl < 0.035 ? COVER.marsh : COVER.strand;
          continue;
        }
      }
      if (arid && irrigable < 0.13) {
        cover[k] = COVER.barren;
        continue;
      }
      const riverEdge = site.maxRiverW && tAt(x, y) < 150 ? site.riverDist(x, y) : Infinity;
      const floodWidth = 26 + 30 * Math.max(0, 1 - above / 3) + 18 * nzW(x / 155, y / 155);
      if (riverEdge < floodWidth) {
        cover[k] = arid && irrigable > 0.65 ? COVER.forest : above < 1.15 && sl < 0.045 && !arid ? COVER.marsh : COVER.meadow;
        continue;
      }
      if (above < 0.9 && sl < 0.03 && nzW(x / 260, y / 260) > -0.15) {
        cover[k] = east && db < cultR ? COVER.field : COVER.marsh;
        continue;
      }
      if (db < gardenR * (0.55 + 0.9 * (nzG(x / 240, y / 240) + 0.5)) && sl < 0.16 || villageD(x, y) < 90 && sl < 0.14) {
        cover[k] = COVER.garden;
        continue;
      }
      const reachF = Math.max(0, (dc - cultR) / cultR);
      const arable = agri * 1.15 + 0.35 + an * 0.45 - reachF * 0.9 - (dry3 && !east ? 0.1 : 0) - (above < 2.2 && !east ? 0.35 : 0);
      const wood = veg * 0.9 - 0.15 + forestBiome + fn * 1.1 + reachF * 0.45 - (arid ? 0.6 : 0) - (cold ? 0.1 : 0) + (above < 3 ? 0.1 : 0);
      if (sl > fieldSlope) {
        if (terraceSlope && sl < terraceSlope && dc < cultR * 0.8 && arable > 0.5 && an > -0.1) cover[k] = COVER.terrace;
        else cover[k] = wood > -0.05 ? COVER.forest : COVER.meadow;
        continue;
      }
      const wx = x + 380 * nzA(x / 1500 + 3.1, y / 1500), wy = y + 380 * nzA(x / 1500, y / 1500 - 7.7);
      const dv = villageD(x, y), dr = rAt(x, y);
      const prox = Math.max(Math.exp(-tAt(x, y) / (500 + builtR * 0.3)), Math.exp(-dv / 480), 0.4 * Math.exp(-dr / 220));
      const fert = Math.min(1.2, agri) * 0.55 + an * 0.35 - (above < 2.2 && !east ? 0.3 : 0) - (dry3 && !east ? 0.12 : 0) - Math.min(1, sl / fieldSlope) * 0.2;
      const patch = fbm(nzF, wx / 900, wy / 900, 4);
      const cultivation = arid ? 0.55 * irrigable : humidTropics ? -0.35 : moistForest ? -0.24 : rainwood ? -0.1 : 0;
      const fieldS = prox * 1.3 + fert - 0.85 - patch * 0.4 + (east ? 0.12 : 0) + cultivation;
      if (fieldS > 0) cover[k] = COVER.field;
      else if (arid) cover[k] = irrigable > 0.6 && (fn > -0.25 || above < 2.5) ? COVER.forest : COVER.meadow;
      else {
        const w2 = patch * 0.9 + nzW(wx / 700, wy / 700) * 0.5 - prox * 1.2;
        cover[k] = COVER.meadow;
        wildCand.push(k);
        wildScore.push(w2);
      }
    }
    if (wildCand.length) {
      const forestShare = { rainforest: 0.9, monsoon: 0.72, savanna: 0.23, steppe: 0.09, mediterranean: 0.32, boreal: 0.7 };
      const fr = biomeCover === "grassland" ? 0.075 : moistForest ? 0.84 : forestShare[biomeCover] ?? forestShare[zone] ?? Math.max(0.3, Math.min(0.72, 0.38 + veg * 0.3 + forestBiome * 0.4));
      const ord = wildCand.map((_, i) => i).sort((a2, b2) => wildScore[b2] - wildScore[a2]);
      for (let q = 0; q < Math.round(ord.length * fr); q++) cover[wildCand[ord[q]]] = COVER.forest;
    }
    for (let k = 0; k < cover.length; k++) {
      if (cover[k] === COVER.field) nField++;
      if (cover[k] === COVER.forest) nForest++;
    }
    for (let pass = 0; pass < 2; pass++) {
      const nxt = cover.slice();
      for (let j = 1; j < cn - 1; j++) for (let i = 1; i < cn - 1; i++) {
        const k = j * cn + i, v = cover[k];
        if (v === 0 || v === COVER.rock || v === COVER.barren || v === COVER.strand) continue;
        const cnt = new Uint8Array(10);
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) cnt[cover[k + dj * cn + di]]++;
        let best = v;
        for (let q = 1; q < cnt.length; q++) if (q !== COVER.rock && cnt[q] > cnt[best]) best = q;
        if (cnt[best] >= 5 && cnt[v] <= 3) nxt[k] = best;
      }
      cover.set(nxt);
    }
    const coverAt = (x, y) => {
      const i = Math.round((x + half) / cc), j = Math.round((y + half) / cc);
      return i < 0 || j < 0 || i >= cn || j >= cn ? 0 : cover[j * cn + i];
    };
    let farms = 0;
    const hamletLinks = tracks.length;
    {
      const spF = east ? 165 : mid ? 240 : 210, fr0 = rng(hash32(seed, "farms"));
      const gi0 = Math.floor(-half / spF), gi1 = Math.ceil(half / spF);
      const okCell = (x, y) => {
        const v = coverAt(x, y);
        return v === COVER.field || v === COVER.garden || v === COVER.meadow || v === COVER.terrace;
      };
      for (let gj = gi0; gj <= gi1; gj++) for (let gi = gi0; gi <= gi1; gi++) {
        const h = hash32(seed, "farm", gi, gj), x = (gi + 0.5 + ((h & 1023) / 1023 - 0.5) * 0.8) * spF, y = (gj + 0.5 + ((h >>> 10 & 1023) / 1023 - 0.5) * 0.8) * spF;
        if (Math.abs(x) > half - 60 || Math.abs(y) > half - 60) continue;
        if (coverAt(x, y) !== COVER.field && coverAt(x, y) !== COVER.terrace) continue;
        const dt = tAt(x, y), dv = villageD(x, y);
        if (dt < 140 || dv < 200) continue;
        const pr = 0.62 * Math.exp(-Math.max(0, Math.min(dt, dv * 1.2) - 250) / 1500);
        if ((h >>> 20) / 4096 > pr) continue;
        if (site.slopeAt(x, y) > 0.08 || site.wet(x, y, 25) || bAt(x, y) < 22) continue;
        const ae = nearestArterialAngle(g, x, y, 260), a = ae ? ae[0] : nzO0(x / 1400, y / 1400) * Math.PI;
        const ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux, fw = (east ? 20 : 24) + 12 * fr0(), fd = (east ? 16 : 18) + 8 * fr0();
        const P2 = (u, v) => [x + ux * u + vx * v, y + uy * u + vy * v];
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
        if (!clear || !site.polyDry(q, 3, 6)) continue;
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
        if (rAt(fx, fy) < 220) {
          const gap = Math.hypot(fx - x, fy - y);
          const blocked = (px, py) => {
            const i = Math.round((px + half) / bc), j = Math.round((py + half) / bc);
            return i < 0 || j < 0 || i >= bn || j >= bn || built[j * bn + i];
          };
          const track = countryTrack(
            site,
            g,
            tracks,
            [fx, fy],
            155,
            8,
            blocked,
            trackClear,
            [(fx - x) / gap, (fy - y) / gap]
          );
          if (track) reserveTrack(track);
        }
        const id = blocks.length;
        blocks.push({ id, poly: Float32Array.from(q), edgeCls: Uint8Array.from(ec), kind: BLOCK_KIND.res, density: 0.12, bbox: bbox(q), area: area(q), face: Float32Array.from(q), village: true, farm: true });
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
            if (cover[k] === COVER.field || cover[k] === COVER.meadow) cover[k] = COVER.garden;
          }
        }
        notes.push(`\u7530\u91CE\u91CC\u6563\u843D\u7740 ${farms} \u6237\u519C\u5BB6\u9662\u843D\uFF0C${tracks.length - hamletLinks} \u6237\u6709\u7530\u95F4\u5C0F\u8DEF\u901A\u5230\u8DEF\u7F51\u3002`);
      }
    }
    const fp = [], foff = [], ftone = [], furrows = [], hedges = [], trees = [], wet = [];
    const S0 = east ? 150 + 60 * R() : mid ? 130 : 240 + 80 * R(), S = S0 * (arid || rainwood ? 0.41 : 0.62), jit = 0.45;
    const gx0 = Math.floor(-half / S) - 2, gx1 = Math.ceil(half / S) + 2;
    const nzS = noise2(hash32(seed, "size"));
    const keepSeed = (x, y, h) => {
      const dc = Math.min(Math.hypot(x - M[0], y - M[1]) - builtR, villageD(x, y));
      const pr = 0.78 - 0.45 * lfStep(300, 2500, dc) + 0.4 * nzS(x / 1500, y / 1500);
      return (h >>> 20) / 4096 < pr;
    };
    const seedPt = (a, b) => {
      const h = hash32(seed, "vor", a, b), x = (a + 0.5 + ((h & 1023) / 1023 - 0.5) * 2 * jit) * S, y = (b + 0.5 + ((h >>> 10 & 1023) / 1023 - 0.5) * 2 * jit) * S;
      return [x, y, h, keepSeed(x, y, h)];
    };
    const enclosed = axes.culture === "west" && (input.city.era === "industrial" || (hash32(seed, "encl") & 3) === 0);
    const nzO = noise2(hash32(seed, "orient"));
    const isArable = (v) => v === COVER.field || v === COVER.terrace;
    const furlongs = [];
    for (let b = gx0; b <= gx1; b++) for (let a = gx0; a <= gx1; a++) {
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
        if (v === COVER.terrace) terr++;
      }
      if (!tot || good / tot < 0.3) continue;
      furlongs.push({ poly, sx, sy, h, terr: terr / Math.max(1, good) > 0.5 });
    }
    const balk = east ? 1.6 : 1.1;
    for (const F of furlongs) {
      const { poly, sx, sy, h } = F, fr = rng(h);
      let ang;
      const ae = nearestArterialAngle(g, sx, sy, 380), sl = slopeF(sx, sy);
      if (arid && sl <= 0.035) {
        const dx = site.freshWaterDistance(sx + 15, sy) - site.freshWaterDistance(sx - 15, sy);
        const dy = site.freshWaterDistance(sx, sy + 15) - site.freshWaterDistance(sx, sy - 15);
        ang = Math.hypot(dx, dy) > 0.1 ? Math.atan2(dy, dx) + Math.PI / 2 : ae ? ae[0] : nzO(sx / 1400, sy / 1400) * Math.PI;
      } else if (F.terr || sl > 0.035) {
        const hh = 12, G = (x, y) => site.groundAt(x, y);
        ang = Math.atan2(G(sx, sy + hh) - G(sx, sy - hh), G(sx + hh, sy) - G(sx - hh, sy)) + Math.PI / 2;
      } else if (ae && fr() < 0.75) ang = ae[0] + (fr() < 0.5 ? 0 : Math.PI / 2);
      else ang = nzO(sx / 1400, sy / 1400) * Math.PI * 1.5 + (fr() < 0.3 ? Math.PI / 2 : 0);
      const ux = Math.cos(ang), uy = Math.sin(ang), vx = -uy, vy = ux;
      let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
      for (let i = 0; i < poly.length; i += 2) {
        const du = (poly[i] - sx) * ux + (poly[i + 1] - sy) * uy, dv = (poly[i] - sx) * vx + (poly[i + 1] - sy) * vy;
        u0 = Math.min(u0, du);
        u1 = Math.max(u1, du);
        v0 = Math.min(v0, dv);
        v1 = Math.max(v1, dv);
      }
      const shrink = [];
      {
        const [cx, cy] = centroidOf(poly);
        for (let i = 0; i < poly.length; i += 2) {
          const dx = poly[i] - cx, dy = poly[i + 1] - cy, L = Math.hypot(dx, dy) || 1, m = Math.min(L * 0.3, east ? 2.2 : 3);
          shrink.push(poly[i] - dx / L * m, poly[i + 1] - dy / L * m);
        }
      }
      const clip = area(shrink) > 0 ? shrink : rev(shrink);
      const base = (h >>> 3) % 5, terrace = F.terr;
      let sw, segL;
      if (arid || rainwood) {
        sw = 13 + 14 * fr();
        segL = 27 + 28 * fr();
      } else if (east) {
        sw = terrace ? 10 + 6 * fr() : 20 + 14 * fr();
        segL = terrace ? 1e9 : 38 + 40 * fr();
      } else if (mid) {
        sw = 26 + 16 * fr();
        segL = 34 + 20 * fr();
      } else if (enclosed) {
        sw = 70 + 50 * fr();
        segL = 1e9;
      } else {
        sw = 12 + 10 * fr();
        segL = 1e9;
      }
      for (let v = v0; v < v1; v += sw) {
        const vw = Math.min(sw, v1 - v);
        if (vw < sw * 0.35) break;
        for (let u = u0; u < u1; u += segL) {
          const ue = Math.min(u1, u + segL), a0 = u + balk / 2, a1 = ue - balk / 2, b0 = v + balk / 2, b1 = v + vw - balk / 2;
          if (a1 - a0 < 8) continue;
          const P2 = (aa, bb2) => [sx + ux * aa + vx * bb2, sy + uy * aa + vy * bb2];
          let rect = [...P2(a0, b0), ...P2(a1, b0), ...P2(a1, b1), ...P2(a0, b1)];
          if (area(rect) < 0) rect = rev(rect);
          let q = clipConvex(rect, clip);
          if (q.length < 6 || Math.abs(area(q)) < 90) continue;
          const okAt = (x, y) => isArable(coverAt(x, y)) && bAt(x, y) > 5 && !site.wet(x, y, 3);
          const test = (poly2) => {
            for (let k = 0, j = poly2.length - 2; k < poly2.length; j = k, k += 2) {
              const x = poly2[j], y = poly2[j + 1], dx = poly2[k] - x, dy = poly2[k + 1] - y;
              const samples = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 7));
              for (let i = 0; i < samples; i++) if (!okAt(x + dx * i / samples, y + dy * i / samples)) return false;
            }
            const [mx, my] = centroidOf(poly2);
            return okAt(mx, my);
          };
          let parts = [q];
          if (!test(q)) {
            parts = [];
            const n2 = Math.max(2, Math.min(8, Math.round((a1 - a0) / Math.max(25, sw * 1.2))));
            for (let s = 0; s < n2; s++) {
              const c0 = a0 + (a1 - a0) * s / n2 + (s ? balk / 2 : 0), c1 = a0 + (a1 - a0) * (s + 1) / n2 - (s < n2 - 1 ? balk / 2 : 0);
              let r2 = [...P2(c0, b0), ...P2(c1, b0), ...P2(c1, b1), ...P2(c0, b1)];
              if (area(r2) < 0) r2 = rev(r2);
              const q2 = clipConvex(r2, clip);
              if (q2.length >= 6 && Math.abs(area(q2)) > 60 && test(q2)) parts.push(q2);
            }
          }
          for (const pp of parts) {
            foff.push(fp.length / 2);
            fp.push(...pp);
            const tone = terrace ? 5 : (base + (fr() < 0.55 ? 0 : 1 + (fr() * 3 | 0))) % 5;
            ftone.push(tone);
            if (tone % 2 === 0 || terrace) {
              const step = terrace ? 3.5 : east ? 4.5 : mid ? 5 : 3.2, [mx, my] = centroidOf(pp);
              for (let off = -vw / 2; off < vw / 2; off += step) {
                const ch = chordConvex(pp, mx + vx * off, my + vy * off, ux, uy);
                if (ch) furrows.push(...ch);
              }
            }
          }
        }
      }
      if (axes.culture === "west" && enclosed) {
        for (let i = 0, k = poly.length - 2; i < poly.length; k = i, i += 2) {
          if (fr() < 0.62) continue;
          const ax = poly[k], ay = poly[k + 1], bx = poly[i], by = poly[i + 1], L = Math.hypot(bx - ax, by - ay);
          let run = null;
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
      if (v === COVER.forest) {
        const edge = fbm(nzF, jx / 1100, jy / 1100, 3);
        if (!rainwood && edge < -0.25 && tn(jx * 0.05, jy * 0.05) < 0) continue;
        const e = site.groundAt(jx, jy), conifer = e > treeLine - 600 || cold;
        const radius = (conifer ? 2.6 : rainwood ? 4.2 : biomeCover === "scrub" ? 1.6 : 3.4) + (rainwood ? 5.3 : biomeCover === "scrub" ? 1.7 : 2.6) * Math.abs(tn(jx * 0.9, jy * 0.9)) * (sp / 14);
        if (bAt(jx, jy) < radius + 1 || site.wet(jx, jy, radius)) continue;
        trees.push(jx, jy, radius);
      } else if (v === COVER.meadow && !treeless && tn(jx * 0.11, jy * 0.13) > (dry3 || biomeCover === "grassland" ? 0.72 : 0.42) && bAt(jx, jy) > 8) trees.push(jx, jy, 3 + 2 * R());
      else if (v === COVER.marsh && R() < 0.5) wet.push(jx, jy, 5 + R() * 8);
    }
    {
      const gs = mid ? 9 : 7;
      for (let y = -half; y < half; y += gs) for (let x = -half; x < half; x += gs) {
        if (coverAt(x, y) !== COVER.garden) continue;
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
        if (coverAt(cx, cy) !== COVER.garden || (hash32(seed, "plot", Math.floor(cx / 36), Math.floor(cy / 36)) & 3) === 0) continue;
        const ae = nearestArterialAngle(g, cx, cy, 300), a = ae ? ae[0] : 0, ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux, hw = gp / 2 - 1.5;
        const q = [cx - ux * hw - vx * hw, cy - uy * hw - vy * hw, cx + ux * hw - vx * hw, cy + uy * hw - vy * hw, cx + ux * hw + vx * hw, cy + uy * hw + vy * hw, cx - ux * hw + vx * hw, cy - uy * hw + vy * hw];
        let ok = true;
        for (let k = 0; k < 8; k += 2) if (bAt(q[k], q[k + 1]) < 4 || site.wet(q[k], q[k + 1], 2) || coverAt(q[k], q[k + 1]) !== COVER.garden) ok = false;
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
      const pondNear = (x, y) => {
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
        if (v === COVER.field || v === COVER.barren || v === COVER.strand || treeless || v === 0) continue;
        if (bAt(x, y) < 6) {
          if (reeds && v === COVER.marsh && w > 6 && w < 19 && reeds() < 0.46) {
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
        if (treeless || v === COVER.barren || v === COVER.strand || bAt(x, y) < 6 || site.wet(x, y, 3) || isArable(v) && R() < 0.6) continue;
        trees.push(x, y, 2.6 + R() * 2.2);
      }
    }
    const counts = {};
    for (const v of cover) counts[v] = (counts[v] || 0) + 1;
    const share = (k) => ((counts[k] || 0) / cover.length * 100).toFixed(0) + "%";
    notes.push(`\u57CE\u5916\u7528\u5730\uFF1A\u8015\u5730 ${share(1)}\u3001\u6797\u5730 ${share(3)}\u3001\u8349\u7538\u7267\u573A ${share(2)}\u3001\u83DC\u56ED\u679C\u56ED ${share(4)}\u3001\u6E7F\u5730 ${share(5)}\u3001\u68AF\u7530 ${share(7)}\u3001\u65F1\u8352\u5730 ${share(8)}\u3001\u6D77\u6EE8\u6EE9\u5730 ${share(9)}\u3002`);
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
      cover: { n: cn, c: cc, v: cover }
    };
  }

  // 星球推演 · 城市生成器源码/src/government.ts
  function politicalSeat(realm, culture) {
    const form = realm?.form;
    const government = realm?.government;
    if (government === "republic" || !government && form === "republic") return "townhall";
    if (government === "theo" || !government && form === "theocracy") return "palace";
    if (government === "city" || form === "cityRepublic" || form === "league") return "townhall";
    if (government === "nomad" || government === "tribal" || !government && (form === "nomadic" || form === "chiefdom" || form === "tribal" || form === "primitive")) return "yamen";
    if (government === "rebel" || form === "duchy" || form === "vassal" || government === "vassal" || /(?:公国|封臣国)$/.test(realm?.formLabel || "")) return "castle";
    if (form === "monarchy" || form === "empire" || government === "feudal" || government === "clan") {
      if (government === "feudal") return "castle";
      return form === "empire" || realm?.imperial || culture === "east" ? "palace" : "castle";
    }
    return null;
  }
  function politicalSeatTitle(role, realm, grade, countryName = "") {
    if (role === "palace") {
      if (realm?.government === "theo" || realm?.form === "theocracy")
        return /哈里发/.test((realm?.formLabel || "") + " " + countryName) ? "\u54C8\u91CC\u53D1\u5BAB" : "\u6559\u6743\u5BAB";
      return grade === 3 ? "\u7687\u57CE" : "\u738B\u57CE";
    }
    if (role === "castle") return realm?.government === "rebel" ? "\u4E49\u519B\u9A7B\u5730" : "\u9886\u4E3B\u57CE\u5821";
    if (role === "townhall") return realm?.government === "city" || realm?.form === "cityRepublic" || realm?.form === "league" ? "\u8BAE\u4E8B\u5385" : "\u5E02\u653F\u5385";
    if (realm?.government === "nomad" || realm?.form === "nomadic") return "\u6C57\u5EF7";
    if (realm?.government === "tribal" || realm?.form === "chiefdom" || realm?.form === "tribal" || realm?.form === "primitive") return "\u914B\u957F\u5385";
    if (realm?.government === "city" || realm?.form === "cityRepublic" || realm?.form === "league") return "\u8BAE\u4E8B\u5385";
    return "\u653F\u6743\u9A7B\u5730";
  }

  // 星球推演 · 城市生成器源码/src/seat-scale.ts
  function positive(value, fallback = 0) {
    return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : fallback;
  }
  function unit(value) {
    return Math.min(1, Math.max(0, value));
  }
  function seatScale(role, realm, population, builtArea) {
    const pop = positive(population);
    const subjects = positive(realm?.pop, pop);
    const largestRealm = positive(realm?.popMax);
    const absolutePopulation = unit(Math.log1p(subjects / 5e3) / Math.log1p(25e6 / 5e3));
    const populationShare = largestRealm > 0 ? unit(subjects / largestRealm) ** 0.42 : absolutePopulation;
    const towns = unit(Math.log1p(positive(realm?.cities, 1)) / Math.log1p(75));
    const territory = unit(Math.log1p(positive(realm?.area) / 2e3) / Math.log1p(45e5 / 2e3));
    const power = 0.47 * absolutePopulation + 0.22 * populationShare + 0.19 * towns + 0.12 * territory;
    const imperial = role !== "townhall" && (realm?.imperial === true || realm?.form === "empire");
    const duchy = ["duchy", "vassal"].includes(realm?.form ?? "") || /(?:公国|封臣国)$/.test(realm?.formLabel ?? "");
    const profile = role === "townhall" ? { base: 3e-3, growth: 9e-3, ceiling: 0.018, cap: 6e4, floor: 420 } : imperial && role === "palace" ? { base: 0.035, growth: 0.072, ceiling: 0.125, cap: 25e5, floor: 900 } : role === "palace" ? { base: 0.018, growth: 0.05, ceiling: 0.083, cap: 14e5, floor: 780 } : imperial ? { base: 0.019, growth: 0.047, ceiling: 0.08, cap: 13e5, floor: 780 } : duchy ? { base: 8e-3, growth: 0.028, ceiling: 0.048, cap: 55e4, floor: 680 } : { base: 0.011, growth: 0.037, ceiling: 0.066, cap: 9e5, floor: 720 };
    const capacity = Math.min(positive(builtArea, 12e3), Math.max(12e3, 140 * pop));
    const ceiling = Math.min(capacity * 0.14, Math.max(profile.floor * 1.35, Math.min(profile.cap, capacity * profile.ceiling)));
    const targetArea = Math.min(ceiling, Math.max(profile.floor, capacity * (profile.base + profile.growth * power)));
    const maxArea = Math.min(ceiling, targetArea * 1.35);
    const minArea = Math.min(targetArea, Math.max(280, targetArea * 0.45));
    return { targetArea, maxArea, minArea, power, imperial };
  }

  // 星球推演 · 城市生成器源码/src/stronghold.ts
  var plans = {
    keep: {
      ratio: 1.1,
      face: 3,
      corners: [[-0.92, -0.91], [0.67, -1], [1, -0.53], [1, 0.84], [-0.8, 1], [-1, 0.47]],
      note: "\u5C0F\u578B\u5821\u5BE8\uFF1A\u4E00\u5EA7\u4E3B\u5854\u4E0E\u7D27\u51D1\u5185\u9662\uFF0C\u5165\u53E3\u987A\u6700\u8FD1\u7684\u53EF\u901A\u884C\u9053\u8DEF\u3002"
    },
    bailey: {
      ratio: 1.35,
      face: 3,
      corners: [[-0.9, -1], [0.71, -0.95], [1, -0.52], [0.91, 0.8], [-0.72, 1], [-1, 0.38]],
      note: "\u5E73\u5730\u56F4\u9662\u5821\uFF1A\u8FDE\u63A5\u4E61\u8DEF\u7684\u5916\u9662\u627F\u63A5\u8FD0\u8F93\uFF0C\u4E3B\u5821\u4E0E\u5B88\u5907\u9662\u5728\u8F83\u6DF1\u5904\u3002"
    },
    terrace: {
      ratio: 1.03,
      face: 4,
      corners: [[-0.85, -0.92], [0.8, -1], [1, -0.52], [1, 0.38], [0.62, 0.94], [-0.62, 0.94], [-1, 0.48], [-1, -0.55]],
      note: "\u524D\u540E\u9662\u5821\uFF1A\u5165\u53E3\u901A\u524D\u9662\uFF0C\u5B88\u5907\u5385\u548C\u4E3B\u5854\u6CBF\u5185\u9662\u8F74\u7EBF\u5E03\u7F6E\uFF0C\u4E24\u7FFC\u8BBE\u7F6E\u8425\u820D\u3002"
    },
    courtyard: {
      ratio: 1.08,
      face: 3,
      corners: [[-0.89, -1], [0.88, -1], [1, -0.59], [1, 0.91], [-0.62, 1], [-1, 0.52]],
      note: "\u56F4\u5ECA\u9662\u5821\uFF1A\u5821\u95E8\u901A\u4E2D\u5EAD\uFF0C\u8425\u820D\u8D34\u56F4\u9662\u4E24\u7FFC\uFF0C\u4E3B\u5854\u7ACB\u5728\u9662\u843D\u6DF1\u5904\u3002"
    },
    ridge: {
      ratio: 0.31,
      face: 5,
      corners: [[-0.63, -1], [0.45, -0.96], [0.87, -0.59], [0.73, 0.04], [1, 0.62], [0.58, 1], [-0.56, 0.94], [-0.97, 0.44], [-0.71, -0.23]],
      note: "\u5761\u810A\u957F\u5821\uFF1A\u6CBF\u5E72\u71E5\u9AD8\u5730\u5C55\u5F00\uFF0C\u4ECE\u5165\u53E3\u6CBF\u72ED\u957F\u5821\u5730\u4F9D\u6B21\u8FDB\u5165\u5916\u9662\u3001\u5B88\u5907\u9662\u4E0E\u4E3B\u5854\u3002"
    },
    // —— 按真实堡垒原型补充的平地形制 ——
    junbao: {
      ratio: 1.12,
      face: 2,
      square: true,
      corners: [[-1, -1], [1, -1], [1, 1], [-1, 1]],
      note: "\u519B\u5821\uFF1A\u65B9\u6B63\u571F\u57CE\uFF0C\u56DB\u89D2\u7B51\u89D2\u53F0\u3001\u5899\u4E0A\u5217\u9A6C\u9762\uFF0C\u5355\u95E8\u5916\u52A0\u74EE\u57CE\uFF1B\u95E8\u5185\u4E01\u5B57\u8857\u901A\u5B88\u5907\u7F72\uFF0C\u8425\u623F\u6210\u6392\uFF0C\u524D\u9662\u7559\u6821\u573A\u3002"
    },
    post: {
      ratio: 1,
      face: 2,
      square: true,
      corners: [[-1, -1], [1, -1], [1, 1], [-1, 1]],
      note: "\u58A9\u5821\uFF1A\u5C0F\u65B9\u56F4\u9662\u8D34\u7740\u4E00\u5EA7\u70FD\u58A9\uFF0C\u5175\u623F\u9760\u5899\uFF0C\u4E00\u95E8\u5BF9\u8DEF\u3002"
    },
    castrum: {
      ratio: 1.42,
      face: 8,
      square: true,
      corners: [[-1, -0.74], [-0.94, -0.9], [-0.74, -1], [0.74, -1], [0.94, -0.9], [1, -0.74], [1, 0.74], [0.94, 0.9], [0.74, 1], [-0.74, 1], [-0.94, 0.9], [-1, 0.74]],
      note: "\u7F57\u9A6C\u5F0F\u8425\u5821\uFF1A\u5706\u89D2\u957F\u65B9\u5F62\uFF08\u7EB8\u724C\u5F62\uFF09\uFF0C\u6B63\u95E8\u5927\u9053\u76F4\u901A\u4E2D\u592E\u7684\u53F8\u4EE4\u90E8\uFF0C\u6A2A\u8857\u5206\u524D\u540E\uFF0C\u4E24\u4FA7\u6210\u5BF9\u7684\u957F\u6761\u8425\u623F\u4E0E\u7CAE\u4ED3\u3002"
    },
    castle: {
      ratio: 1.08,
      face: 2,
      square: true,
      corners: [[-1, -1], [1, -0.94], [1, 1], [-0.96, 1]],
      note: "\u56DB\u8FB9\u5F62\u57CE\u5821\uFF1A\u5E55\u5899\u56DB\u89D2\u7ACB\u5706\u5854\uFF0C\u53CC\u5854\u95E8\u697C\u5B88\u5165\u53E3\uFF0C\u5927\u5385\u3001\u793C\u62DC\u5802\u4E0E\u53A8\u623F\u9A6C\u53A9\u8D34\u5185\u5899\u800C\u5EFA\uFF0C\u4E3B\u5854\u5B88\u4E00\u89D2\u3002"
    },
    qasr: {
      ratio: 1,
      face: 2,
      square: true,
      corners: [[-1, -1], [1, -1], [1, 1], [-1, 1]],
      note: "\u65B9\u5821\uFF08\u5361\u65AF\u5C14\uFF09\uFF1A\u56DB\u89D2\u4E0E\u5899\u4E2D\u7ACB\u534A\u5706\u5854\uFF0C\u5355\u95E8\u5939\u5728\u4E24\u5854\u4E4B\u95F4\uFF1B\u623F\u95F4\u6CBF\u56DB\u5899\u4E00\u5708\u56F4\u4F4F\u4E2D\u5EAD\uFF0C\u5EAD\u4E2D\u6709\u84C4\u6C34\u6C60\u4E0E\u5C0F\u793C\u62DC\u5BA4\u3002"
    },
    motte: {
      ratio: 1.3,
      face: 4,
      corners: [[-0.62, -1], [0.38, -0.96], [0.92, -0.62], [1, 0.1], [0.72, 0.82], [0, 1], [-0.72, 0.84], [-1, 0.22], [-0.95, -0.55]],
      note: "\u571F\u4E18\u5916\u5EAD\u5821\uFF1A\u6728\u6805\u56F4\u51FA\u5375\u5F62\u5916\u5EAD\uFF0C\u540E\u90E8\u5806\u571F\u4E18\uFF0C\u4E18\u9876\u6728\u5854\u53E6\u56F4\u4E00\u5708\u6805\u680F\u3002"
    },
    rock: {
      ratio: 0.89,
      face: 3,
      corners: [[-0.75, -1], [0.44, -0.9], [0.97, -0.56], [0.78, 0.56], [0.15, 1], [-0.57, 0.83], [-1, 0.2], [-0.92, -0.5]],
      note: "\u53F0\u5730\u5821\uFF1A\u56F4\u5899\u5728\u5761\u80A9\u6536\u8F6C\uFF0C\u4E3B\u5854\u9760\u8F83\u7A33\u7684\u9AD8\u5904\uFF0C\u5165\u53E3\u53D6\u53EF\u6B65\u884C\u7684\u5761\u9762\u3002"
    }
  };
  function nearestRoad(roads, x, y) {
    let best = null;
    for (const road of roads) for (let i = 2; i < road.pts.length; i += 2) {
      const ax = road.pts[i - 2], ay = road.pts[i - 1], bx = road.pts[i], by = road.pts[i + 1];
      const t = projSeg(x, y, ax, ay, bx, by);
      const qx = ax + (bx - ax) * t, qy = ay + (by - ay) * t;
      const distance4 = Math.hypot(qx - x, qy - y);
      const cost = distance4 + (road.cls === "trunk" ? 0 : road.cls === "regional" ? 15 : 35);
      if (!best || cost < best.cost) best = { x: qx, y: qy, distance: distance4, cost, ang: Math.atan2(by - ay, bx - ax) };
    }
    return best;
  }
  function dry(site, points, buffer) {
    return site.polyDry(points, buffer, 6);
  }
  function planStronghold(site, CP, M, input, p) {
    const capacity = p.capacity;
    const { power } = seatScale("castle", input.city.realm, capacity, p.builtArea);
    const ground = site.groundAt(M[0], M[1]);
    const target = Math.min(site.half * site.half * 0.42, (1500 + capacity * 31) * (0.78 + 0.58 * power));
    const radius = Math.min(site.half * 0.47, 620), step = Math.max(24, site.cell);
    const gridRadius = Math.floor(radius / step) * step;
    const candidates = [];
    for (let dy = -gridRadius; dy <= gridRadius; dy += step) for (let dx = -gridRadius; dx <= gridRadius; dx += step) {
      const x = M[0] + dx, y = M[1] + dy, d = Math.hypot(dx, dy);
      if (site.cityIsland && !site.cityIsland[site.idx(x, y)]) continue;
      if (d > radius || site.snowAt(x, y) || site.wet(x, y, 9) || site.slopeAt(x, y) > 0.25) continue;
      const road = nearestRoad(input.roads, x, y);
      const h = site.groundAt(x, y), difference = Math.max(-75, Math.min(110, h - ground));
      const score = 0.105 * d + (road?.distance || 0) * 0.09 + site.slopeAt(x, y) * 72 - difference * 0.63;
      candidates.push({ x, y, h, road, score });
    }
    candidates.sort((a, b) => a.score - b.score);
    const buffer = Math.max(2.5, CP.wallW / 2);
    const pointDry = (x, y, b) => !site.wet(x, y, b) && (!site.fine?.cd || site.fbil(site.fine.cd, x, y) > b);
    const fam = p.axes.culture, trad = p.tradition || fam, mat = p.axes.material;
    const timber = mat === "wood" || ["wood", "log", "halfTimber", "bambooThatch"].includes(p.materialKey);
    const levelPlan = fam === "east" ? "junbao" : fam === "mideast" || trad === "iranian" || trad === "southasian" || trad === "swahili" ? "qasr" : trad === "mediterranean" ? "castrum" : timber ? capacity < 900 ? "motte" : "bailey" : capacity < 1e3 ? "castle" : capacity < 2200 ? "castrum" : "bailey";
    const smallPlan = fam === "east" || fam === "mideast" || levelPlan === "qasr" ? "post" : "keep";
    const variants = [levelPlan, smallPlan, "ridge", "rock"];
    let fallback = null, fallbackFraction = 1;
    for (const fraction of [1, 0.78, 0.57, 0.4, 0.27]) {
      let best = null, bestD = null;
      for (const { x, y, h, road, score } of candidates.slice(0, 32)) {
        const relief = p.axes.terrain === "hill" || p.axes.terrain === "mountain" || p.axes.terrain === "valley";
        const natural = road && road.distance > 6 ? Math.atan2(road.y - y, road.x - x) : (road?.ang ?? 0) + Math.PI / 2;
        for (const kind of variants) {
          const plan2 = plans[kind];
          if ((kind === "keep" || kind === "post") && capacity > 1100 && fraction > 0.4 || kind === "ridge" && !relief && p.axes.terrain === "plain") continue;
          const footprint2 = target * fraction, a0 = Math.sqrt(footprint2 * plan2.ratio) / 2, b0 = footprint2 / (4 * a0);
          for (let i = 0; i < 8; i++) {
            const angle = natural + i * Math.PI / 4, ox = Math.cos(angle), oy = Math.sin(angle);
            const W2 = (u, v) => [x + oy * u * a0 + ox * v * b0, y - ox * u * a0 + oy * v * b0];
            const points = plan2.corners.flatMap(([u, v]) => {
              if (kind !== "ridge" && kind !== "rock") return W2(u, v);
              const [px, py] = W2(u, v), drop = Math.max(0, h - site.groundAt(px, py));
              const stay = Math.max(0.78, 1 - drop * 9e-3 - Math.max(0, site.slopeAt(px, py) - 0.22) * 0.35);
              return W2(u * stay, v * stay);
            });
            if (!dry(site, points, buffer)) continue;
            const slope = Math.min(0.26, p.maxSlope);
            let grade = 0, heights = 0, valid = true;
            for (const v of [-0.7, -0.35, 0, 0.35, 0.7]) for (const u of [-0.57, 0, 0.57]) {
              const [px, py] = W2(u, v);
              if (!pointInPoly(px, py, points)) continue;
              if (!pointDry(px, py, buffer) || site.slopeAt(px, py) > slope * 1.5) valid = false;
              grade += site.slopeAt(px, py);
              heights += Math.abs(site.groundAt(px, py) - h);
            }
            if (!valid) continue;
            const lateralProbe = Math.max(2.4, Math.min(270, radius * 0.4) / a0);
            const rearProbe = Math.max(1.65, Math.min(210, radius * 0.34) / b0);
            const [rearX, rearY] = W2(0, -rearProbe), [leftX, leftY] = W2(-lateralProbe, 0), [rightX, rightY] = W2(lateralProbe, 0);
            const sideDrop = h - Math.min(site.groundAt(leftX, leftY), site.groundAt(rightX, rightY));
            const rearDrop = h - site.groundAt(rearX, rearY), rim = Math.max(sideDrop, rearDrop);
            const waterAtFoot = site.wet(leftX, leftY, 7) || site.wet(rightX, rightY, 7) || site.wet(rearX, rearY, 7);
            const desired = capacity < 220 && rim < 12 ? smallPlan : relief && sideDrop > 7 && sideDrop > rearDrop * 1.25 + 3 ? "ridge" : relief && rim > 14 ? "rock" : levelPlan;
            if (kind !== desired && fraction > 0.4 && ((kind === "keep" || kind === "post") && capacity > 500 || kind === "ridge" && sideDrop < 6)) continue;
            const f = plan2.face * 2, n = (f + 2) % points.length;
            const [ax, ay, bx, by] = [points[f], points[f + 1], points[n], points[n + 1]];
            const len = Math.hypot(bx - ax, by - ay);
            if (len < CP.wallW * 2 + 7) continue;
            const gateNormalX = (by - ay) / len, gateNormalY = -(bx - ax) / len;
            const gts = plan2.square ? [0.5] : road ? [Math.min(0.68, Math.max(0.32, projSeg(road.x, road.y, ax, ay, bx, by))), 0.5] : [0.5];
            for (const t of gts) {
              const gx = ax + (bx - ax) * t, gy = ay + (by - ay) * t, reach = Math.max(24, site.cell * 1.45);
              const cx = gx - gateNormalX * (CP.wallW + 9), cy = gy - gateNormalY * (CP.wallW + 9);
              const lx = gx + gateNormalX * reach, ly = gy + gateNormalY * reach;
              if (!pointInPoly(cx, cy, points) || !dry(site, [cx, cy, lx, ly], Math.max(3, p.wArterial * 0.34))) continue;
              const roadX = road?.x ?? lx + gateNormalX * 40, roadY = road?.y ?? ly + gateNormalY * 40;
              const rx = roadX - lx, ry = roadY - ly, length = Math.hypot(rx, ry), lead = Math.max(14, site.cell * 0.75);
              let approach2 = null;
              for (const a of [length > 2 ? Math.atan2(ry, rx) : angle, Math.atan2(gateNormalY, gateNormalX)]) {
                const dx = Math.cos(a), dy = Math.sin(a), ex = lx + dx * lead, ey = ly + dy * lead;
                if (dx * gateNormalX + dy * gateNormalY < 0.1 || !dry(site, [lx, ly, ex, ey], 3) || site.slopeAt(ex, ey) > p.maxSlope) continue;
                approach2 = [ex, ey];
                break;
              }
              if (!approach2) continue;
              const roadPenalty = road ? Math.hypot(road.x - approach2[0], road.y - approach2[1]) * 0.11 : 0;
              const value = score + roadPenalty + grade * 8 + heights * 0.06 + (kind === desired ? 0 : 34) + (1 - (ox * gateNormalX + oy * gateNormalY)) * 8;
              const wantIt = kind === desired;
              if (best && value >= best.value && !(wantIt && (!bestD || value < bestD.value))) continue;
              const inner = insetEdges(points, Array(points.length / 2).fill(CP.wallW / 2 + 2));
              if (!inner || area(inner.inner) < 340 || !dry(site, inner.inner, 0.5)) continue;
              const cand = { value, x, y, kind, capacity, culture: p.axes.culture, note: plan2.note, points, court: inner.inner, gate: {
                x: gx,
                y: gy,
                ox: gateNormalX,
                oy: gateNormalY,
                reach,
                exitX: approach2[0],
                exitY: approach2[1],
                depart: reach + lead,
                fixed: true,
                main: true,
                courtX: cx,
                courtY: cy
              } };
              if (wantIt && (!bestD || value < bestD.value)) bestD = cand;
              if (!best || value < best.value) best = cand;
            }
          }
        }
      }
      // 宁可把合乎当地形制的堡缩小一档，也不退回到别的形制
      if (bestD) return bestD;
      if (best && !fallback) {
        fallback = best;
        fallbackFraction = fraction;
      }
      if (fallback && fraction < fallbackFraction * 0.6) return fallback;
    }
    return fallback;
  }
  function addStrongholdCourt(fort, blocks) {
    const { court: court2, gate, kind, x, y } = fort.stronghold;
    const old = blocks.filter((b) => !pointInPoly((b.bbox[0] + b.bbox[2]) / 2, (b.bbox[1] + b.bbox[3]) / 2, court2));
    blocks.splice(0, blocks.length, ...old);
    for (let i = 0; i < blocks.length; i++) blocks[i].id = i;
    blocks.push({
      id: blocks.length,
      kind: BLOCK_KIND.civic,
      role: "castle",
      stronghold: kind,
      capacity: fort.stronghold.capacity,
      culture: fort.stronghold.culture,
      gatePoint: [gate.x, gate.y],
      gateDepth: Math.hypot(gate.courtX - gate.x, gate.courtY - gate.y),
      poly: Float32Array.from(court2),
      edgeCls: new Uint8Array(court2.length / 2).fill(255),
      front: [gate.ox, gate.oy],
      area: area(court2),
      bbox: bbox(court2),
      density: 1,
      wealth: 0.5
    });
    if (fort.gates.includes(gate)) {
      const entrance = fort.features.find((f) => f.kind === "gatehouse" && Math.hypot(f.x - gate.x, f.y - gate.y) < 0.1);
      if (entrance) {
        entrance.seatGate = true;
        entrance.access = [gate.x + gate.ox * gate.reach, gate.y + gate.oy * gate.reach, gate.x, gate.y, gate.courtX, gate.courtY];
      }
    }
    fort.features.push({ kind: "keep", seatKeep: true, x, y, s: Math.min(22, Math.sqrt(area(court2)) * 0.14), ang: Math.atan2(gate.oy, gate.ox) });
    return { role: "castle", text: "\u4E3B\u5821", x, y, kind: "landmark" };
  }

  // 星球推演 · 城市生成器源码/src/frontage.ts
  function planFrontage(block, minArea, maxArea, site) {
    if (maxArea < minArea || block.area < minArea) return null;
    if (block.area <= maxArea && block.edgeCls.some((c) => c !== 255) && site.polyDry(block.poly, 0.3, 4))
      return { lot: block, remainder: null };
    const p = block.poly, cls = block.edgeCls, n = cls.length;
    const target = Math.min(maxArea * 0.9, block.area * 0.3);
    if (target < minArea) return null;
    let best = null, bestScore = -Infinity;
    const section = (points, classes) => {
      const poly = Float32Array.from(points);
      return { ...block, poly, edgeCls: Uint8Array.from(classes), area: area(poly), bbox: bbox(poly), face: poly };
    };
    for (let i = 0; i < n; i++) {
      const prev = (i + n - 1) % n, next = (i + 1) % n;
      if (cls[i] === 255 && cls[prev] === 255) continue;
      const x = p[2 * i], y = p[2 * i + 1];
      const ax = p[2 * next] - x, ay = p[2 * next + 1] - y, bx = p[2 * prev] - x, by = p[2 * prev + 1] - y;
      const a = Math.hypot(ax, ay), b = Math.hypot(bx, by);
      const sine = (ax * by - ay * bx) / (a * b);
      if (sine < 0.65 || !(a > 10 && b > 10)) continue;
      for (const scale of [1, 0.8]) {
        const size = Math.sqrt(target / sine) * scale;
        const front = Math.min(size, a - 2), depth = Math.min(size * size / front, b - 2, front * 1.5);
        const width = Math.min(size * size / depth, a - 2, depth * 1.5);
        if (width * depth * sine < minArea) continue;
        const qx = x + ax * width / a, qy = y + ay * width / a;
        const ux = x + bx * depth / b, uy = y + by * depth / b;
        const tx = qx + ux - x, ty = qy + uy - y;
        if (!pointInPoly(tx, ty, p)) continue;
        const lot = section([x, y, qx, qy, tx, ty, ux, uy], [cls[i], 255, 255, cls[prev]]);
        if (!site.polyDry(lot.poly, 0.3, 4)) continue;
        const points = [qx, qy], classes = [cls[i]];
        for (let j = next; j !== i; j = (j + 1) % n) {
          points.push(p[2 * j], p[2 * j + 1]);
          classes.push(cls[j]);
        }
        points.push(ux, uy, tx, ty);
        classes.push(255, 255);
        const remainder = section(points, classes);
        remainder.face = block.face;
        if (!isSimple(remainder.poly) || remainder.area < 260 || lot.area > maxArea || Math.abs(remainder.area + lot.area - block.area) > Math.max(0.1, block.area * 1e-5)) continue;
        const score = lot.area / target + sine * 0.15 - Math.min(cls[i], cls[prev]) * 0.025;
        if (score > bestScore) {
          best = { lot, remainder };
          bestScore = score;
        }
        break;
      }
    }
    return best;
  }
  function commitFrontage(blocks, block, plan2) {
    if (!plan2.remainder) return block;
    Object.assign(block, plan2.remainder);
    plan2.lot.id = blocks.length;
    blocks.push(plan2.lot);
    return plan2.lot;
  }

  // 星球推演 · 城市生成器源码/src/seat-site.ts
  function streetGates(ring, g, site, width, primary, court2) {
    const gates = [];
    for (let i = 0; i < ring.length; i += 2) {
      const j = (i + 2) % ring.length, dx = ring[j] - ring[i], dy = ring[j + 1] - ring[i + 1];
      const length = Math.hypot(dx, dy);
      if (length < width * 1.4) continue;
      const x = (ring[i] + ring[j]) / 2, y = (ring[i + 1] + ring[j + 1]) / 2;
      const nx = dy / length, ny = -dx / length;
      if (primary && (Math.hypot(x - primary.x, y - primary.y) < Math.max(26, width * 2.5) || Math.abs(nx * Math.cos(primary.ang) + ny * Math.sin(primary.ang)) > 0.86)) continue;
      const courtX = x - nx * width, courtY = y - ny * width;
      if (!pointInPoly(courtX, courtY, court2 ?? ring)) continue;
      let best = null;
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
  function castleSideGates(block, fort, graph, site, court2) {
    const wall = fort?.walls?.[block.seatWall];
    if (!block.entry || !wall?.closed || wall.kind !== "citadel") return [];
    const primary = fort.features.find((f) => f.seatGate && f.access && Math.hypot(f.access[4] - block.entry[0], f.access[5] - block.entry[1]) < 0.01);
    if (!primary) return [];
    return streetGates(wall.pts.slice(0, -2), graph, site, Math.max(8, primary.s * 0.8), primary, court2);
  }
  function vacantSeat(c, fort, blocks, g) {
    const { site, M, p, builtR } = c;
    const range = Math.max(100, builtR * 1.12), walled = fort && fort.wall !== "open" && fort.wall !== "ring";
    let best;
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
          const poly = Float32Array.of(x + px, y + py, x - px, y - py, ex - px, ey - py, ex + px, ey + py);
          if (!site.polyDry(poly, 2, 3)) continue;
          const ix = x + nx * 4, iy = y + ny * 4;
          if (!site.segDry(rx, ry, ix, iy, 0.8, 2) || fort?.crosses(rx, ry, ix, iy)) continue;
          if (poly.some((q, i) => i % 2 === 0 && (site.slopeAt(q, poly[i + 1]) > p.maxSlope * 1.22 || walled && (fort.inside(q, poly[i + 1]) !== inward || fort.dWall(q, poly[i + 1], fort.wallW + 5) <= fort.wallW / 2 + 3)))) continue;
          const bounds = bbox(poly), [l, b0, r, t0] = bounds;
          if (blocks.some((o) => l < o.bbox[2] && r > o.bbox[0] && b0 < o.bbox[3] && t0 > o.bbox[1] && polysOverlap(poly, o.poly))) continue;
          if (g.edgesNear(l - 16, b0 - 16, r + 16, t0 + 16).some((j) => g.alive[j] && j !== e && distPolySeg(poly, g.x[g.ea[j]], g.y[g.ea[j]], g.x[g.eb[j]], g.y[g.eb[j]]) < g.ew[j] / 2 + 2)) continue;
          const block = { id: blocks.length, poly, face: poly, bbox: bounds, area: area(poly), edgeCls: Uint8Array.of(g.ecls[e], 255, 255, 255), density: 0.6, wealth: 0.85 };
          const approach2 = { score, kind: "gatehouse", seatGate: true, x, y, ang: Math.atan2(-ny, -nx), s: 5, access: [rx, ry, x, y, ix, iy] };
          best = { block, approach: approach2 };
        }
      }
    }
    return best;
  }
  function placeSeat(c, fort, blocks, g, labels) {
    const role = c.CP.seat;
    if (!role) return;
    const enclosed = role === "palace" || role === "castle";
    const walled = fort && fort.wall !== "open" && fort.wall !== "ring";
    const P2 = c.input.city.population, small = P2 < 1e4;
    const { targetArea, maxArea, imperial } = seatScale(enclosed ? role : "townhall", c.input.city.realm, P2, c.p.builtArea);
    const candidates = [];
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
    let compact;
    for (const candidate of candidates) {
      const parcel = planFrontage(candidate.block, 300, parcelLimit, c.site);
      if (!parcel || !c.site.polyDry(parcel.lot.poly, 0.2, 5)) continue;
      const plot = parcel.lot;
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
      block.kind = BLOCK_KIND.civic;
      block.role = role;
      block.imperial = imperial;
      block.front = [Math.cos(gate.ang), Math.sin(gate.ang)];
      block.entry = gate.access.slice(-2);
      if (role === "castle") {
        block.seatWall = F.walls.length - 1;
      }
      block.poly = Float32Array.from(inner);
      block.area = area(inner);
      block.bbox = bbox(inner);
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

  // 星球推演 · 城市生成器源码/src/wall-site.ts
  function creekWater(site, clearance) {
    const segments = [];
    const grid = new Grid(48);
    for (const points of site.input.hydro?.creeks || []) {
      for (let i = 3; i < points.length; i += 3) {
        const ax = points[i - 3], ay = points[i - 2], wa = points[i - 1];
        const bx = points[i], by = points[i + 1], wb = points[i + 2];
        const r = Math.max(wa, wb) / 2 + clearance;
        grid.insertBox(segments.length, Math.min(ax, bx) - r, Math.min(ay, by) - r, Math.max(ax, bx) + r, Math.max(ay, by) + r);
        segments.push({ ax, ay, bx, by, wa: wa / 2, wb: wb / 2 });
      }
    }
    if (!segments.length) return null;
    const marks = new Int32Array(segments.length);
    const hits = [];
    let query = 0;
    return (x, y) => {
      hits.length = 0;
      grid.query(x, y, x, y, hits, marks, ++query);
      return hits.some((i) => {
        const { ax, ay, bx, by, wa, wb } = segments[i];
        const t = projSeg(x, y, ax, ay, bx, by);
        return Math.hypot(ax + (bx - ax) * t - x, ay + (by - ay) * t - y) <= wa + (wb - wa) * t + clearance;
      });
    };
  }
  function alignWallWithCreeks(frame, site, creek, wallW, maxSlope) {
    const clearance = Math.max(1, wallW * 0.22);
    const preferredCrossing = Math.max(28, wallW * 2.5);
    const sides = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const measure = ({ cx, cy, ux, uy, a, b }, u, v) => {
      const half = u ? b : a, n = Math.ceil(2 * half / 3);
      const step = 2 * half / n;
      let creekRun = 0, exposure = 0, largeWater = 0, steep = 0, leading = 0, atStart = true;
      for (let i = 0; i <= n; i++) {
        const t = (u < 0 || v > 0 ? -1 : 1) * (-half + i * step);
        const dx = u ? u * a : t, dy = v ? v * b : t;
        const x = cx + dx * ux - dy * uy, y = cy + dx * uy + dy * ux;
        if (Math.max(Math.abs(x), Math.abs(y)) > site.half * 0.92)
          return { exposure: Infinity, largeWater: Infinity, steep: Infinity, leading: 0, trailing: 0 };
        if (site.wet(x, y, clearance)) largeWater += step;
        if (site.slopeAt(x, y) > maxSlope) steep += step;
        if (creek(x, y)) creekRun += step;
        else {
          if (atStart) leading = creekRun;
          atStart = false;
          exposure += Math.max(0, creekRun - preferredCrossing);
          creekRun = 0;
        }
      }
      exposure += Math.max(0, creekRun - preferredCrossing);
      return { exposure, largeWater, steep, leading: atStart ? creekRun : leading, trailing: creekRun };
    };
    const sum = (tests, field) => tests.reduce((n, t) => n + t[field], 0);
    const cornerCost = (tests, i) => 2 * Math.min(tests[i].trailing, tests[(i + 1) % 4].leading);
    const creekCost = (tests) => sum(tests, "exposure") + tests.reduce((total, _, i) => total + cornerCost(tests, i), 0);
    let current = frame;
    let measurements = sides.map(([u, v]) => measure(current, u, v));
    for (const [side, [u, v]] of sides.entries()) {
      if (measurements[side].exposure + cornerCost(measurements, side) + cornerCost(measurements, (side + 3) % 4) <= 0) continue;
      const { ux, uy, cx, cy, a, b } = current;
      const margin = Math.min(120, 0.24 * Math.min(a, b));
      const baselineWater = sum(measurements, "largeWater"), baselineSlope = sum(measurements, "steep");
      let best = { frame: current, measurements, score: creekCost(measurements) };
      for (let amount = 4; amount <= margin; amount += 4) {
        for (const d of [-amount, amount]) {
          const candidate = {
            ...current,
            cx: cx + (u * ux - v * uy) * d / 2,
            cy: cy + (u * uy + v * ux) * d / 2,
            a: a + Math.abs(u) * d / 2,
            b: b + Math.abs(v) * d / 2
          };
          const test = sides.map(([qx, qy]) => measure(candidate, qx, qy));
          const extraWater = sum(test, "largeWater") - baselineWater, extraSlope = sum(test, "steep") - baselineSlope;
          if (extraWater > wallW + 6 || extraSlope > wallW + 6) continue;
          const score = creekCost(test) + amount * 0.3 + Math.max(0, extraWater) * 2 + Math.max(0, extraSlope);
          if (score < best.score) best = { frame: candidate, measurements: test, score };
        }
        if (amount * 0.3 >= best.score) break;
      }
      current = best.frame;
      measurements = best.measurements;
    }
    return current;
  }
  function wallClearsLakes(frame, site, wallWidth) {
    const fine = site.fine;
    if (!fine?.lakeDistance) return true;
    const { cx, cy, ux, uy, a, b } = frame;
    const clearance = wallWidth / 2 + fine.cf * 0.75;
    for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const half = u ? b : a;
      const count = Math.max(1, Math.ceil(2 * half / Math.max(1, fine.cf * 0.6)));
      for (let i = 0; i <= count; i++) {
        const t = half * (2 * i / count - 1), dx = u ? u * a : t, dy = v ? v * b : t;
        if (site.fbil(fine.lakeDistance, cx + dx * ux - dy * uy, cy + dy * ux + dx * uy) < clearance) return false;
      }
    }
    return true;
  }
  function trimBankCorners(poly, site, wallWidth, creek, maxSlope) {
    const points = [], cuts = [];
    const margin = wallWidth * 1.1 + 1;
    for (let i = 0; i < 8; i += 2) {
      const x = poly[i], y = poly[i + 1];
      let joined = false;
      if (site.wet(x, y, Math.max(1, wallWidth * 0.22))) {
        const j = (i + 6) % 8, k = (i + 2) % 8;
        const al = Math.hypot(poly[j] - x, poly[j + 1] - y), bl = Math.hypot(poly[k] - x, poly[k + 1] - y);
        const az = [(poly[j] - x) / al, (poly[j + 1] - y) / al], bz = [(poly[k] - x) / bl, (poly[k + 1] - y) / bl];
        const cap = Math.min(al, bl) * 0.24, stride = Math.max(3, wallWidth * 0.5);
        const firstBank = (dir) => {
          let d = stride;
          while (d <= cap && site.wet(x + dir[0] * d, y + dir[1] * d, margin)) d += stride;
          return d;
        };
        const a = firstBank(az), b = firstBank(bz);
        for (let pad = 0; Math.max(a, b) + pad <= cap; pad += stride) {
          const ax = x + az[0] * (a + pad), ay = y + az[1] * (a + pad);
          const bx = x + bz[0] * (b + pad), by = y + bz[1] * (b + pad);
          const len = Math.hypot(bx - ax, by - ay), n = Math.ceil(len / 2);
          let dry3 = true;
          for (let q = 0; q <= n; q++) {
            const u = q / n, sx = ax + (bx - ax) * u, sy = ay + (by - ay) * u;
            if (site.wet(sx, sy, margin) || creek?.(sx, sy) || site.slopeAt(sx, sy) > maxSlope) {
              dry3 = false;
              break;
            }
          }
          if (!dry3) continue;
          points.push(ax, ay, bx, by);
          cuts.push({ x: ax, y: ay, nx: (ay - by) / len, ny: (bx - ax) / len });
          joined = true;
          break;
        }
      }
      if (!joined) points.push(x, y);
    }
    return { points, cuts };
  }
  function clipBankStreet(cuts, ax, ay, bx, by, margin) {
    let a = 0, b = 1;
    for (const cut of cuts) {
      const start = (ax - cut.x) * cut.nx + (ay - cut.y) * cut.ny - margin;
      const end = (bx - cut.x) * cut.nx + (by - cut.y) * cut.ny - margin;
      if (start < -1e-6 && end < -1e-6) return null;
      if (start < -1e-6) a = Math.max(a, start / (start - end));
      if (end < -1e-6) b = Math.min(b, start / (start - end));
      if (a >= b) return null;
    }
    return [ax + (bx - ax) * a, ay + (by - ay) * a, ax + (bx - ax) * b, ay + (by - ay) * b];
  }

  // 星球推演 · 城市生成器源码/src/inner-wall-junction.ts
  function joinInnerWallEnd(points, start, fort, site, creek, bridges, width, range, maxSlope) {
    const i = start ? 0 : points.length - 2, j = start ? 2 : i - 2;
    const x = points[i], y = points[i + 1];
    const dx = x - points[j], dy = y - points[j + 1], step = Math.hypot(dx, dy);
    if (!step) return;
    const tx = dx / step, ty = dy / step;
    const choices = [];
    for (const wall of fort.walls) {
      if (wall.kind !== "main") continue;
      const line = wall.pts;
      for (let k = 2; k < line.length; k += 2) {
        const ax = line[k - 2], ay = line[k - 1], bx = line[k], by = line[k + 1];
        const span = Math.hypot(bx - ax, by - ay);
        if (!span || distPtSeg(x, y, ax, ay, bx, by) > range) continue;
        const near = projSeg(x, y, ax, ay, bx, by);
        const straight = segX(x, y, x + tx * range, y + ty * range, ax, ay, bx, by);
        const clearance = (fort.wallW * 2 + width) / span;
        const candidates = [near, Math.max(0, near - clearance), Math.min(1, near + clearance)];
        if (straight) candidates.push(straight[1]);
        for (const t of candidates) {
          const qx = ax + t * (bx - ax), qy = ay + t * (by - ay), vx = qx - x, vy = qy - y;
          const distance4 = Math.hypot(vx, vy), forward = vx * tx + vy * ty;
          if (distance4 < 0.01 || distance4 > range || forward < -distance4 * 0.2) continue;
          choices.push({ x: Math.fround(qx), y: Math.fround(qy), cost: distance4 + (distance4 - forward) * 0.55, wall, index: k });
        }
      }
    }
    choices.sort((a, b) => a.cost - b.cost);
    for (const target of choices) {
      const qx = target.x, qy = target.y;
      if (fort.gates.some((g) => distPtSeg(g.x, g.y, x, y, qx, qy) < fort.wallW * 2 + width / 2)) continue;
      if (fort.features.some((f) => f.banks?.some(([gx, gy]) => distPtSeg(gx, gy, x, y, qx, qy) < fort.wallW + width / 2))) continue;
      if (bridges.some((b) => distSegSeg(x, y, qx, qy, b.a[0], b.a[1], b.b[0], b.b[1]) < (b.width + width) / 2 + 2)) continue;
      let clear = true;
      for (let k2 = 2; k2 < fort.ring.length && clear; k2 += 2) {
        const f = fort.ring, hit = segX(x, y, qx, qy, f[k2 - 2], f[k2 - 1], f[k2], f[k2 + 1]);
        if (hit && hit[0] > 1e-4 && hit[0] < 0.9999) clear = false;
      }
      const n = Math.ceil(Math.hypot(qx - x, qy - y) / 2);
      for (let k2 = 0; k2 <= n && clear; k2++) {
        const px = x + (qx - x) * k2 / n, py = y + (qy - y) * k2 / n;
        clear = !site.wet(px, py, width / 2) && !creek?.(px, py) && site.slopeAt(px, py) <= maxSlope;
      }
      if (!clear) continue;
      const line = target.wall.pts, k = target.index;
      if ((qx !== line[k - 2] || qy !== line[k - 1]) && (qx !== line[k] || qy !== line[k + 1])) {
        const joined = new Float32Array(line.length + 2);
        joined.set(line.subarray(0, k));
        joined.set([qx, qy], k);
        joined.set(line.subarray(k), k + 2);
        target.wall.pts = joined;
      }
      if (start) points.unshift(qx, qy);
      else points.push(qx, qy);
      return;
    }
  }

  // 星球推演 · 城市生成器源码/src/lake-wall.ts
  function cityMask(poly, n, x0, y0, cell) {
    const rows = Array.from({ length: n }, () => []);
    for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
      const ax = poly[j], ay = poly[j + 1], bx = poly[i], by = poly[i + 1];
      const start = Math.max(1, Math.ceil((Math.min(ay, by) - y0) / cell));
      const end = Math.min(n - 1, Math.ceil((Math.max(ay, by) - y0) / cell));
      for (let row = start; row < end; row++) {
        rows[row].push(ax + (bx - ax) * (y0 + row * cell - ay) / (by - ay));
      }
    }
    const mask = new Uint8Array(n * n);
    for (let j = 1; j < n - 1; j++) {
      const cuts = rows[j].sort((a, b) => a - b);
      for (let k = 0; k + 1 < cuts.length; k += 2) {
        const start = Math.max(1, Math.min(n - 1, Math.ceil((cuts[k] - x0) / cell)));
        const end = Math.max(1, Math.min(n - 1, Math.ceil((cuts[k + 1] - x0) / cell)));
        mask.fill(1, j * n + start, j * n + end);
      }
    }
    return mask;
  }
  function routeWallPastLakes(poly, site, reserve, center) {
    const fine = site.fine, field = fine?.lakeDistance;
    if (!fine || !field) return poly;
    const cell = fine.cf, half = site.half;
    const contact = reserve + cell * 0.75;
    const bank = reserve + cell * 3.5;
    const seeds = [];
    for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
      const dx = poly[i] - poly[j], dy = poly[i + 1] - poly[j + 1];
      const steps2 = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (cell * 0.65)));
      for (let k = 0; k < steps2; k++) {
        const x = poly[j] + dx * k / steps2, y = poly[j + 1] + dy * k / steps2;
        if (site.fbil(field, x, y) >= contact) continue;
        seeds.push(Math.round((x + half) / cell), Math.round((y + half) / cell));
      }
    }
    if (!seeds.length) return poly;
    const [left, top, right, bottom] = bbox(poly);
    const padding = bank + Math.max(80, 0.15 * Math.max(right - left, bottom - top));
    const ix0 = Math.max(0, Math.floor((left + half - padding) / cell));
    const iy0 = Math.max(0, Math.floor((top + half - padding) / cell));
    const ix1 = Math.min(fine.nf - 1, Math.ceil((right + half + padding) / cell));
    const iy1 = Math.min(fine.nf - 1, Math.ceil((bottom + half + padding) / cell));
    const width = ix1 - ix0 + 1, height = iy1 - iy0 + 1, n = Math.max(width, height);
    const x0 = ix0 * cell - half, y0 = iy0 * cell - half;
    const mask = cityMask(poly, n, x0, y0, cell);
    const seen = new Uint8Array(n * n), visited = new Int32Array(n * n);
    for (let s = 0; s < seeds.length; s += 2) {
      const start = (seeds[s + 1] - iy0) * n + seeds[s] - ix0;
      if (seen[start]) continue;
      let count = 1, inside = 0, touchesEdge = false;
      seen[start] = 1;
      visited[0] = start;
      for (let q = 0; q < count; q++) {
        const k = visited[q], x = k % n, y = Math.floor(k / n);
        inside += mask[k];
        if (x === 0 || y === 0 || x === width - 1 || y === height - 1) touchesEdge = true;
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const nx = x + ox, ny = y + oy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const next = ny * n + nx;
          if (seen[next] || field[(iy0 + ny) * fine.nf + ix0 + nx] >= bank) continue;
          seen[next] = 1;
          visited[count++] = next;
        }
      }
      const side = Number(!touchesEdge && inside * 2 > count);
      for (let q = 0; q < count; q++) mask[visited[q]] = side;
    }
    let best = null, bestArea = 0, bestContains = false;
    for (const contour of marching(mask, n, 0.5)) {
      if (contour.length < 8) continue;
      const pts = douglas(contour, 1.12).slice(0, -2).map((v, i) => (i % 2 ? y0 : x0) + v * cell);
      if (pts.length < 6) continue;
      const contains = pointInPoly(center[0], center[1], pts), size = Math.abs(area(pts));
      if (!best || contains && !bestContains || contains === bestContains && size > bestArea) {
        best = pts;
        bestArea = size;
        bestContains = contains;
      }
    }
    return best && area(best) < 0 ? reverseRing(best) : best || [];
  }
  function reverseRing(poly) {
    const result = [];
    for (let i = poly.length - 2; i >= 0; i -= 2) result.push(poly[i], poly[i + 1]);
    return result;
  }
  function encloseLakePockets(ring, site, clearance, slopeLimit) {
    const fine = site.fine;
    if (!fine?.lakeDistance || ring.length < 8) return ring;
    const field = fine.lakeDistance, cf = fine.cf;
    const cityArea = Math.abs(area(ring)), circumference = perimeter(ring);
    const pitch = Math.max(cf, clearance, circumference / 460);
    const nearBank = clearance + cf * 6;
    const points = [], original = [];
    for (let i = 0; i < ring.length; i += 2) {
      const j = (i + 2) % ring.length, dx = ring[j] - ring[i], dy = ring[j + 1] - ring[i + 1];
      const steps2 = Math.max(1, Math.ceil(Math.hypot(dx, dy) / pitch));
      for (let k = 0; k < steps2; k++) {
        points.push(ring[i] + dx * k / steps2, ring[i + 1] + dy * k / steps2);
        original.push(k === 0);
      }
    }
    const size = points.length / 2, twice = points.concat(points);
    const lengths = new Float64Array(size * 2), near = new Uint32Array(size * 2 + 1);
    const bank = Array.from({ length: size }, (_, i) => site.fbil(field, points[i * 2], points[i * 2 + 1]) < nearBank);
    if (!bank.some(Boolean)) return ring;
    for (let i = 0; i < size * 2; i++) {
      if (i) lengths[i] = lengths[i - 1] + Math.hypot(twice[2 * i] - twice[2 * i - 2], twice[2 * i + 1] - twice[2 * i - 1]);
      near[i + 1] = near[i] + Number(bank[i % size]);
    }
    const orient = Math.sign(area(ring)), maxLength = circumference * 0.29;
    const candidates = [];
    for (let i = 0; i < size; i++) for (let j = i + 3; j < i + size && lengths[j] - lengths[i] <= maxLength; j++) {
      const arc = lengths[j] - lengths[i];
      if (near[j + 1] - near[i] < 3 || arc < pitch * 6) continue;
      const chord = Math.hypot(twice[2 * j] - twice[2 * i], twice[2 * j + 1] - twice[2 * i + 1]);
      if (chord < cf || chord > arc * 0.56 || chord > Math.sqrt(cityArea) * 0.4) continue;
      candidates.push({ i, j, gain: arc - chord });
    }
    candidates.sort((a, b) => b.gain - a.gain);
    const removed = new Uint8Array(size), used = new Uint8Array(size);
    for (const { i, j } of candidates) {
      if (used[i] || used[j % size]) continue;
      const ax = twice[2 * i], ay = twice[2 * i + 1], dx = twice[2 * j] - ax, dy = twice[2 * j + 1] - ay;
      if (pointInPoly(ax + dx * 0.5, ay + dy * 0.5, ring)) continue;
      const pocket = twice.slice(2 * i, 2 * j + 2), annex = -orient * area(pocket);
      if (annex < 8 * cf * cf || annex > 0.045 * cityArea) continue;
      let safe = true;
      const steps2 = Math.ceil(Math.hypot(dx, dy) / Math.max(1, cf * 0.4));
      for (let k = 0; k <= steps2 && safe; k++) {
        const x = ax + dx * k / steps2, y = ay + dy * k / steps2;
        safe = site.fbil(field, x, y) >= clearance && !site.wet?.(x, y, clearance) && (!fine.cd || site.fbil(fine.cd, x, y) > clearance) && (!site.slopeAt || site.slopeAt(x, y) <= slopeLimit);
      }
      if (!safe) continue;
      for (let k = i; k <= j && safe; k++) {
        const x = twice[k * 2], y = twice[k * 2 + 1];
        safe = !used[k % size] && !site.wet?.(x, y, 0) && (!fine.cd || site.fbil(fine.cd, x, y) > clearance);
      }
      if (!safe) continue;
      for (let k = 0; k < size && safe; k++) {
        const end = (k + 1) % size;
        if (k === i || k === j % size || end === i || end === j % size) continue;
        safe = !segX(ax, ay, ax + dx, ay + dy, points[2 * k], points[2 * k + 1], points[2 * end], points[2 * end + 1], 0);
      }
      if (!safe || !lakePocket(pocket, site, field)) continue;
      for (let k = i; k <= j; k++) {
        used[k % size] = 1;
        if (k !== i && k !== j) removed[k % size] = 1;
      }
    }
    if (!removed.some(Boolean)) return ring;
    const result = points.filter((_, i) => !removed[i >> 1] && (original[i >> 1] || used[i >> 1]));
    return isSimple(result) ? result : ring;
  }
  function lakePocket(pocket, site, field) {
    const { cf, nf, kind } = site.fine;
    const [left, top, right, bottom] = bbox(pocket);
    const x0 = Math.max(0, Math.floor((left + site.half) / cf) - 1), y0 = Math.max(0, Math.floor((top + site.half) / cf) - 1);
    const w = Math.min(nf - 1, Math.ceil((right + site.half) / cf) + 1) - x0 + 1;
    const h = Math.min(nf - 1, Math.ceil((bottom + site.half) / cf) + 1) - y0 + 1;
    const n = Math.max(w, h), mask = cityMask(pocket, n, x0 * cf - site.half, y0 * cf - site.half, cf);
    let total = 0, water3 = 0, seed = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * n + x, f = (y + y0) * nf + x + x0;
      if (!mask[k]) continue;
      if (kind && (kind[f] === 1 || kind[f] === 3)) return false;
      total++;
      mask[k] = Number(field[f] === 0);
      if (mask[k]) {
        water3++;
        seed = k;
      }
    }
    if (water3 < 2 || water3 <= total * 0.25) return false;
    const pending = [seed];
    mask[seed] = 0;
    let connected = 0;
    while (pending.length) {
      const k = pending.pop();
      connected++;
      for (const next of [k - 1, k + 1, k - n, k + n]) if (mask[next]) {
        pending.push(next);
        mask[next] = 0;
      }
    }
    return connected === water3;
  }

  // 星球推演 · 城市生成器源码/src/pass-layout.js
  var PASS_FORMS = {
    single: "\u72ED\u8C37\u5939\u9053\u5173",
    double: "\u524D\u540E\u95E8\u5939\u9053\u5173",
    terraced: "\u4E32\u53F0\u5939\u9053\u5173",
    flank: "\u5355\u4FA7\u5173\u5821",
    bend: "\u5F2F\u9053\u4FA7\u5173\u5821",
    stepped: "\u5BBD\u8C37\u9519\u9662\u5173\u57CE"
  };
  function passForm(type, width, rise, curvature) {
    if (type === "stepped") return "stepped";
    if (type === "flank") return curvature > 9 ? "bend" : "flank";
    if (rise > 5.5) return "terraced";
    return width >= 58 ? "double" : "single";
  }
  var BANK_WEIGHTS = {
    single: [[0.72, 0.79, 0.79, 0.72], [0.72, 0.79, 0.79, 0.72]],
    double: [[1.02, 0.72, 0.72, 1.02], [1.02, 0.72, 0.72, 1.02]],
    terraced: [[0.73, 1.14, 0.74, 0.7], [0.72, 0.76, 1.13, 0.73]],
    stepped: [[1.26, 1.26, 0.8, 0.8], [0.8, 0.8, 1.26, 1.26]]
  };
  function dry2(site, x, y, clearance) {
    return !site.wet(x, y, clearance) && (!site.fine?.cd || site.fbil(site.fine.cd, x, y) > clearance);
  }
  function walkable(site, a, b, width, maxSlope) {
    const intervals = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
    for (let j = 0; j <= intervals; j++) {
      const t = j / intervals, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
      if (!dry2(site, x, y, width) || site.slopeAt(x, y) > maxSlope) return false;
    }
    return true;
  }
  function pickPassAxis(site, input, p, origin) {
    const candidates = [];
    const reach = Math.min(560, site.half * 0.36);
    for (const r of input.roads) {
      const points = r.pts, roadRank = r.cls === "trunk" ? 0 : r.cls === "regional" ? 1 : 2;
      for (let i = 2; i < points.length; i += 2) {
        const ax = points[i - 2], ay = points[i - 1], bx = points[i], by = points[i + 1];
        const length = Math.hypot(bx - ax, by - ay);
        if (length < 1) continue;
        const ux2 = (bx - ax) / length, uy2 = (by - ay) / length;
        const close = projSeg(0, 0, ax, ay, bx, by);
        const step = Math.min(0.5, 28 / length);
        for (let j = -8; j <= 8; j++) {
          const t = close + j * step;
          if (t < 0 || t > 1) continue;
          const x = ax + (bx - ax) * t, y = ay + (by - ay) * t, d = Math.hypot(x, y);
          if (site.cityIsland && !site.cityIsland[site.idx(x, y)]) continue;
          if (d > reach || site.snowAt(x, y) || !dry2(site, x, y, 10) || site.slopeAt(x, y) > p.maxSlope) continue;
          const z = site.groundAt(x, y);
          const along = [site.groundAt(x + ux2 * 130, y + uy2 * 130), site.groundAt(x - ux2 * 130, y - uy2 * 130)];
          const shoulder = Math.min(site.groundAt(x - uy2 * 105, y + ux2 * 105), site.groundAt(x + uy2 * 105, y - ux2 * 105)) - z;
          const score = Math.min(60, z - Math.max(...along)) * 0.42 + Math.min(55, shoulder) * 0.34 - d * 0.045 - site.slopeAt(x, y) * 46 - roadRank * 7;
          candidates.push({ x, y, ux: ux2, uy: uy2, points, score });
        }
      }
    }
    if (candidates.length) {
      candidates.sort((a, b) => b.score - a.score);
      const [best] = candidates, nearby = [best];
      for (const candidate of candidates) {
        if (nearby.some((q) => Math.hypot(q.x - candidate.x, q.y - candidate.y) < 36 && Math.abs(q.ux * candidate.ux + q.uy * candidate.uy) > 0.97)) continue;
        nearby.push(candidate);
        if (nearby.length === 10) break;
      }
      return { ...best, alternatives: nearby.slice(1) };
    }
    let ux = 1, uy = 0, cost = Infinity;
    for (let i = 0; i < 8; i++) {
      const x = Math.cos(i * Math.PI / 8), y = Math.sin(i * Math.PI / 8);
      const q = [1, -1].reduce((n, sign) => {
        const a = origin[0] + sign * x * 56, b = origin[1] + sign * y * 56;
        return n + (dry2(site, a, b, 10) ? site.slopeAt(a, b) : 10);
      }, 0);
      if (q < cost) {
        ux = x;
        uy = y;
        cost = q;
      }
    }
    return { x: origin[0], y: origin[1], ux, uy, points: [] };
  }
  function layoutPass(site, axis, p, wallWidth) {
    for (const candidate of [axis, ...axis.alternatives || []]) {
      const layout = fitPass(site, candidate, p, wallWidth);
      if (layout) return layout;
    }
    return null;
  }
  function fitPass(site, axis, p, wallWidth) {
    const { x, y, ux, uy, points } = axis;
    const W2 = (u, v) => [x + ux * u - uy * v, y + uy * u + ux * v];
    const routeV = (u) => {
      let best = 0, distance4 = Infinity;
      for (let j = 2; j < points.length; j += 2) {
        const ax = points[j - 2] - x, ay = points[j - 1] - y, bx = points[j] - x, by = points[j + 1] - y;
        const a = ax * ux + ay * uy, b = bx * ux + by * uy;
        if (u < a && u < b || u > a && u > b || Math.abs(b - a) < 1) continue;
        const t = (u - a) / (b - a), v = -(ax + (bx - ax) * t) * uy + (ay + (by - ay) * t) * ux;
        if (Math.abs(v) < distance4) {
          best = v;
          distance4 = Math.abs(v);
        }
      }
      return Math.max(-42, Math.min(42, best));
    };
    const localSlope = Math.min(0.25, p.maxSlope * 0.9);
    const probe = Math.max(16, p.wArterial * 0.85);
    const targetRadius = Math.sqrt(p.builtArea);
    const shoulderLimit = Math.max(134, targetRadius * 0.58);
    const shoulder = (u, sign) => {
      const v = routeV(u), z = site.groundAt(...W2(u, v));
      let far = probe;
      for (let d = probe + 8; d <= shoulderLimit; d += 8) {
        const [a, b] = W2(u, v + sign * d);
        if (!dry2(site, a, b, wallWidth * 0.4) || site.slopeAt(a, b) > localSlope || Math.abs(site.groundAt(a, b) - z) > 12 + d * 0.15) break;
        far = d;
      }
      return far;
    };
    const left = Math.min(...[-46, 0, 46].map((u) => shoulder(u, -1)));
    const right = Math.min(...[-46, 0, 46].map((u) => shoulder(u, 1)));
    const type = Math.max(left, right) >= 48 && Math.min(left, right) < Math.max(left, right) * 0.49 ? "flank" : Math.min(left, right) >= 67 ? "stepped" : "strait";
    const halfLength = Math.max(35, targetRadius * (type === "flank" ? 0.48 : 0.55));
    const sample = [-halfLength, -halfLength / 2, 0, halfLength / 2, halfLength];
    const heights = sample.map((u) => site.groundAt(...W2(u, routeV(u))));
    const curve = sample.map(routeV);
    const form = passForm(type, left + right, Math.max(...heights) - Math.min(...heights), Math.max(...curve) - Math.min(...curve));
    const wallMargin = wallWidth * 0.4, lane = p.wStreet / 2 + 1;
    const gateFor = (u, v, du, dv) => {
      const [gx, gy] = W2(u, v), len = Math.hypot(du, dv);
      const ox = (ux * du - uy * dv) / len, oy = (uy * du + ux * dv) / len;
      const reach = Math.max(22, p.wArterial * 2);
      const start = [gx, gy];
      for (const turn of [0, 0.35, -0.35, 0.68, -0.68]) {
        const px = gx + ox * reach, py = gy + oy * reach;
        const exitX = px + 24 * (ox * Math.cos(turn) - oy * Math.sin(turn));
        const exitY = py + 24 * (oy * Math.cos(turn) + ox * Math.sin(turn));
        if (!walkable(site, start, [px, py], lane, p.maxSlope * 1.45) || !walkable(site, [px, py], [exitX, exitY], lane, p.maxSlope * 1.45)) continue;
        return { x: gx, y: gy, ox, oy, reach, exitX, exitY, depart: reach + 24, fixed: true, main: true, secondary: false };
      }
      return null;
    };
    for (const factor of [1, 0.82, 0.64]) {
      const a = halfLength * factor, b = Math.sqrt(p.builtArea) * 0.34 * factor;
      let leftBank, rightBank, gates, street;
      if (type === "flank") {
        const side = right > left ? 1 : -1, front = routeV(0) + side * Math.max(22, p.wStreet * 2.3);
        const rear = front + side * Math.min(b, Math.max(left, right) * 0.77);
        const gateU = -a * 0.12;
        const roadShift = (u) => form === "bend" ? (routeV(u) - routeV(gateU)) * 0.55 : 0;
        const frontBank = form === "bend" ? [W2(-a, front + roadShift(-a)), W2(gateU, front), W2(a * 0.87, front + roadShift(a * 0.87))] : [W2(-a, front), W2(a * 0.87, front)];
        const backBank = [W2(-a * 0.64, rear + roadShift(-a * 0.64)), W2(a * 0.23, rear + side * 6 + roadShift(a * 0.23)), W2(a, rear + roadShift(a))];
        [leftBank, rightBank] = side > 0 ? [frontBank, backBank] : [backBank, frontBank];
        gates = [gateFor(gateU, front, 0, -side)];
        street = [W2(gateU, front), W2(gateU, (front + rear) * 0.5), W2(a * 0.32, rear + roadShift(a * 0.32) - side * (p.wStreet + wallWidth))];
      } else {
        const sections = [-a, -a * 0.42, a * 0.32, a];
        const [leftWeights, rightWeights] = BANK_WEIGHTS[form];
        leftBank = sections.map((u, i) => W2(u, routeV(u) - Math.max(probe, Math.min(shoulder(u, -1), b * leftWeights[i]))));
        rightBank = sections.map((u, i) => W2(u, routeV(u) + Math.max(probe, Math.min(shoulder(u, 1), b * rightWeights[i]))));
        street = sections.map((u, i) => W2(u, routeV(u) + (type === "stepped" ? i === 1 ? -0.24 * Math.min(b, shoulder(u, -1)) : i === 2 ? 0.24 * Math.min(b, shoulder(u, 1)) : 0 : 0)));
        gates = [
          gateFor(-a, routeV(-a), -1, (routeV(-a - 36) - routeV(-a)) / 36),
          gateFor(a, routeV(a), 1, (routeV(a + 36) - routeV(a)) / 36)
        ];
      }
      const poly = [...leftBank, ...rightBank.slice().reverse()].flat();
      if (area(poly) < 0) {
        const pairs = [];
        for (let j = poly.length - 2; j >= 0; j -= 2) pairs.push(poly[j], poly[j + 1]);
        poly.splice(0, poly.length, ...pairs);
      }
      if (gates.some((gate) => !gate) || !isSimple(poly) || area(poly) < 800 || !site.polyDry(poly, wallMargin, 5) || !street.every((pt, i) => !i || walkable(site, street[i - 1], pt, lane, p.maxSlope * 1.5))) continue;
      const drive = insetEdges(poly, Array(poly.length / 2).fill(wallWidth / 2 + p.wStreet / 2 + 5));
      if (!drive || Math.abs(area(drive.inner)) < 300) continue;
      return {
        type,
        form,
        label: PASS_FORMS[form],
        poly,
        gates,
        street,
        drive: drive.inner,
        wings: type === "flank" ? [] : [[leftBank[type === "stepped" ? 1 : 2], -uy, ux, -1], [rightBank[2], -uy, ux, 1]],
        frame: { cx: x, cy: y, ux, uy, a, b }
      };
    }
    return null;
  }
  function planPassStreets(plan2, site, p, g) {
    const road = plan2.drive, width = p.wStreet;
    const append = (line, w, cls) => {
      let nd = -1;
      for (let i = 2; i < line.length; i += 2) {
        const a2 = [line[i - 2], line[i - 1]], b = [line[i], line[i + 1]];
        if (!walkable(site, a2, b, w / 2, p.maxSlope * 1.6)) {
          nd = -1;
          continue;
        }
        if (nd < 0) nd = g.locate(...a2, 1.6);
        nd = g.addSegment(nd, ...b, w, cls, false, 1.6);
      }
    };
    append([...road, road[0], road[1]], width, 1);
    append(plan2.street.flat(), p.wArterial, 0);
    const { cx, cy, ux, uy, a } = plan2.frame;
    const crossCount = Math.min(4, Math.floor(a / 52));
    if (p.capacity >= 1200 && crossCount > 0) {
      const base = p.axes.culture === "east" ? 0 : 0.11;
      for (let k = 0; k < crossCount; k++) {
        const u = a * ((k + 1) / (crossCount + 1) * 2 - 1 + base);
        const hits = [];
        for (let i = 0; i < road.length; i += 2) {
          const j = (i + 2) % road.length, du = (road[j] - road[i]) * ux + (road[j + 1] - road[i + 1]) * uy;
          if (Math.abs(du) < 0.1) continue;
          const t = (u - (road[i] - cx) * ux - (road[i + 1] - cy) * uy) / du;
          if (t < 0 || t >= 1) continue;
          hits.push([road[i] + (road[j] - road[i]) * t, road[i + 1] + (road[j + 1] - road[i + 1]) * t]);
        }
        if (hits.length !== 2 || Math.hypot(hits[0][0] - hits[1][0], hits[0][1] - hits[1][1]) < width * 5) continue;
        if (walkable(site, hits[0], hits[1], width / 2, p.maxSlope * 1.5)) append(hits.flat(), width, 2);
      }
    }
    if (plan2.type === "flank") {
      const start = plan2.street.at(-1);
      let best = null;
      for (let i = 0; i < road.length; i += 2) {
        const j = (i + 2) % road.length, t = projSeg(...start, road[i], road[i + 1], road[j], road[j + 1]);
        const x = road[i] + (road[j] - road[i]) * t, y = road[i + 1] + (road[j + 1] - road[i + 1]) * t;
        const d = Math.hypot(start[0] - x, start[1] - y);
        if (d < 3 || best && d >= best.d || !pointInPoly(x + (start[0] - x) * 0.05, y + (start[1] - y) * 0.05, plan2.poly)) continue;
        if (walkable(site, start, [x, y], width / 2, p.maxSlope * 1.6)) best = { x, y, d };
      }
      if (best) append([...start, best.x, best.y], width, 1);
    }
  }
  function passFrontage(block, minArea, maxArea, site) {
    const p = block.poly;
    let best = null;
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length, x = p[i], y = p[i + 1];
      const dx = p[j] - x, dy = p[j + 1] - y, w = Math.hypot(dx, dy);
      if (block.edgeCls[i / 2] === 255 || w < 14 || w > 90) continue;
      const nx = -dy / w, ny = dx / w;
      for (const depth of [14, 18, 22, 26, 32, 40]) {
        const a = x + nx * depth, b = y + ny * depth;
        const front = clipHalf(p, a, b, -nx, -ny), back = clipHalf(p, a, b, nx, ny);
        const frontArea = area(front), backArea = area(back);
        if (frontArea < minArea || frontArea > maxArea || backArea < 260 || Math.abs(frontArea + backArea - block.area) > 0.1 || !isSimple(front) || !isSimple(back) || !site.polyDry(front, 0.3, 4)) continue;
        const score = frontArea - Math.abs(w - depth) * 3;
        if (best && score <= best.score) continue;
        const parcel = (poly, area2, face) => {
          const edgeCls = Uint8Array.from({ length: poly.length / 2 }, (_, k) => {
            const l = (k + 1) % (poly.length / 2);
            for (let u = 0; u < p.length; u += 2) {
              const v = (u + 2) % p.length;
              if (distPtSeg(poly[k * 2], poly[k * 2 + 1], p[u], p[u + 1], p[v], p[v + 1]) < 0.05 && distPtSeg(poly[l * 2], poly[l * 2 + 1], p[u], p[u + 1], p[v], p[v + 1]) < 0.05) return block.edgeCls[u / 2];
            }
            return 255;
          });
          return { ...block, poly: Float32Array.from(poly), face, edgeCls, area: area2, bbox: bbox(poly) };
        };
        best = {
          score,
          lot: parcel(front, frontArea, Float32Array.from(front)),
          remainder: parcel(back, backArea, block.face)
        };
      }
    }
    return best;
  }

  // 星球推演 · 城市生成器源码/src/river-crossings.ts
  function avenueCrossing(site, a, b, maxSpan, roadWidth) {
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    if (length < 6 || length > maxSpan + 2 * roadWidth + 16) return null;
    const hits = site.riverCrossings(a[0], a[1], b[0], b[1]);
    const hit = hits[0];
    if (!hit || hits.some((h) => Math.hypot(h.x - hit.x, h.y - hit.y) > 3) || Math.abs(dx * hit.ty - dy * hit.tx) < length * 0.5) return null;
    if (!bridgeAvoidsOpenWater(site, ...a, ...b)) return null;
    let wetLength = 0, leftChannel = false;
    const steps2 = Math.ceil(length / 2);
    for (let i = 0; i < steps2; i++) {
      const t = (i + 0.5) / steps2, x = a[0] + t * dx, y = a[1] + t * dy;
      if (site.wet(x, y)) {
        if (leftChannel) return null;
        wetLength += length / steps2;
      } else if (wetLength) leftChannel = true;
    }
    return wetLength > 0 && wetLength <= maxSpan ? { a, b, x: hit.x, y: hit.y, w: wetLength } : null;
  }
  function landingAccess(fort, ax, ay, bx, by) {
    if (!fort || fort.wall === "open" || fort.wall === "ring") return true;
    const dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy);
    for (const gate of fort.gates) {
      if (!gate.depart) continue;
      const gx = ax - gate.x, gy = ay - gate.y, forward = gx * gate.ox + gy * gate.oy;
      if (forward >= -1 && forward < gate.depart && Math.abs(gx * gate.oy - gy * gate.ox) < 3 && Math.abs(dx * gate.oy - dy * gate.ox) > length * 0.15) return false;
    }
    for (const wing3 of fort.wings) for (let i = 2; i < wing3.length; i += 2)
      if (segX(ax, ay, bx, by, wing3[i - 2], wing3[i - 1], wing3[i], wing3[i + 1], 0)) return false;
    let found = true, crossed = false;
    const ring = fort.ring;
    for (let i = 2; i < ring.length; i += 2) {
      const sx = ring[i - 2], sy = ring[i - 1], tx = ring[i] - sx, ty = ring[i + 1] - sy;
      const hit = segX(ax, ay, bx, by, sx, sy, ring[i], ring[i + 1], 0);
      if (!hit) continue;
      const t = hit[0], x = ax + dx * t, y = ay + dy * t;
      if (crossed) return false;
      crossed = true;
      if (fort.gates.some((g) => Math.hypot(g.x - x, g.y - y) <= fort.wallW * (g.waterfront ? 0.25 : 0.35) && Math.abs((dx * g.ox + dy * g.oy) / length) >= 0.65)) continue;
      if (fort.wall === "rect" || fort.gates.some((g) => g.waterfront || Math.hypot(g.x - x, g.y - y) < 65) || !fort.hasMainWall(x, y, fort.wallW * 0.8) || !fort.inside(ax, ay) || fort.inside(bx, by) || (1 - t) * length < fort.wallW * 0.5 + 2 || Math.abs(dx * ty - dy * tx) < length * Math.hypot(tx, ty) * 0.65) return false;
      found = { x, y, ox: dx / length, oy: dy / length, waterfront: true };
    }
    return found;
  }
  function installLandingGate(fort, gate) {
    fort.gates.push(gate);
    fort.features.push({ kind: "gatehouse", x: gate.x, y: gate.y, s: fort.wallW * 1.6, main: false, ang: Math.atan2(gate.oy, gate.ox) });
  }
  function ferryLanding(site, docks, bridges) {
    const piers = docks.flatMap(({ poly, kind }, index) => {
      if (!kind.endsWith("-river")) return [];
      const x = (poly[2] + poly[4]) / 2, y = (poly[3] + poly[5]) / 2;
      const dx = x - (poly[0] + poly[6]) / 2, dy = y - (poly[1] + poly[7]) / 2;
      const length = Math.hypot(dx, dy);
      return length ? [{ x, y, dx: dx / length, dy: dy / length, index }] : [];
    });
    for (let i = 0; i < piers.length; i++) for (let j = i + 1; j < piers.length; j++) {
      const a = piers[i], b = piers[j], dx = b.x - a.x, dy = b.y - a.y, span = Math.hypot(dx, dy);
      if (span < 6 || span > 400 || a.dx * dx + a.dy * dy < span * 0.65 || b.dx * dx + b.dy * dy > -span * 0.65) continue;
      const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      if (bridges.some((bridge) => Math.hypot(bridge.x - cx, bridge.y - cy) < Math.max(150, span * 1.5)) || !site.riverCrossings(a.x, a.y, b.x, b.y).length) continue;
      const samples = Math.ceil(span / 3);
      let openWater = true;
      for (let k = 0; k <= samples; k++) {
        const x = a.x + dx * k / samples, y = a.y + dy * k / samples;
        if (!site.wet(x, y) || site.seaAt(x, y)) {
          openWater = false;
          break;
        }
      }
      if (openWater) return a.index;
    }
    return -1;
  }

  // 星球推演 · 城市生成器源码/src/public-forms.ts
  function marketForm(hu, hv, fill, seed) {
    const ratio = hu / Math.max(1, hv);
    const eligible = fill < 0.72 ? ["corner", "ribbon", "nodes"] : ratio > 2.1 ? ["ribbon", "aisle", "nodes"] : Math.min(hu, hv) < 10 ? ["ribbon", "aisle"] : ["aisle", "rim", "nodes", "ribbon"];
    return eligible[seed % eligible.length];
  }
  function marketStations(form, hu, hv, step) {
    const stations = [];
    const nu = Math.floor(hu * 2 / step), nv = Math.floor(hv * 2 / step);
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const u = (i - nu / 2) * step, v = (j - nv / 2) * step;
      const side = Math.floor(nv * 0.7);
      if (form === "ribbon") {
        if (j !== side) continue;
      } else if (form === "aisle") {
        if (j !== Math.floor(nv * 0.25) && j !== Math.ceil(nv * 0.75)) continue;
      } else if (form === "corner") {
        const gap = (j - nv / 2) * 0.85 - (i - nu / 2) * 0.42;
        if (Math.abs(gap) < 0.9 || gap < 0 && i > nu * 0.7 || gap > 0 && j < nv * 0.62) continue;
      } else if (form === "rim") {
        if (i > 0 && i < nu && j > 0 && j < nv || i === Math.floor(nu / 2) && Math.abs(v) >= hv * 0.5) continue;
      } else if (Math.abs(u) < hu * 0.23 || Math.abs(v) < step * 0.64) continue;
      stations.push([u, v]);
    }
    return stations;
  }
  function courtForm(culture, rise, seed) {
    if (rise > 3.1) return seed % 2 ? "terrace" : "stone";
    const options = culture === "mideast" ? ["cloister", "earth", "orchard"] : culture === "east" ? ["stone", "orchard", "terrace", "earth"] : ["orchard", "stone", "cloister", "earth"];
    return options[seed % options.length];
  }
  var COURT_PIECES = {
    stone: [
      [0.1, 0.9, 0.28, 0.72, "paving"],
      [0.2, 0.29, 0.15, 0.85, "stair"],
      [0.39, 0.48, 0.2, 0.8, "stair"],
      [0.58, 0.67, 0.24, 0.76, "stair"],
      [0.78, 0.87, 0.28, 0.72, "stair"]
    ],
    earth: [
      [0.12, 0.83, 0.1, 0.88, "sand"],
      [0.14, 0.44, 0.13, 0.32, "shelter"],
      [0.5, 0.78, 0.13, 0.29, "shelter"],
      [0.24, 0.78, 0.72, 0.8, "paving"]
    ],
    cloister: [
      [0.13, 0.87, 0.16, 0.84, "paving"],
      [0.25, 0.75, 0.23, 0.77, "lawn"],
      [0.4, 0.6, 0.36, 0.64, "pool"],
      [0.23, 0.77, 0.13, 0.22, "shelter"],
      [0.23, 0.77, 0.78, 0.87, "shelter"]
    ],
    orchard: [
      [0.12, 0.88, 0.14, 0.86, "paving"],
      [0.2, 0.8, 0.22, 0.44, "trees"],
      [0.2, 0.8, 0.56, 0.78, "trees"],
      [0.16, 0.84, 0.84, 0.89, "wall"]
    ],
    terrace: [
      [0.11, 0.83, 0.19, 0.76, "paving"],
      [0.1, 0.43, 0.17, 0.71, "trees"],
      [0.54, 0.9, 0.27, 0.85, "lawn"],
      [0.54, 0.69, 0.58, 0.84, "shelter"],
      [0.14, 0.85, 0.44, 0.51, "paving"],
      [0.4, 0.47, 0.16, 0.44, "wall"]
    ]
  };
  function courtPieces(form) {
    return COURT_PIECES[form];
  }
  function wallStepLevels(line, width, ground, clear) {
    const parts = [];
    const stride = Math.max(9, width * 1.6), stepHeight = Math.max(3.2, width * 0.42);
    const start = line.at(Math.min(stride, line.length / 2));
    let level = ground(start[0], start[1]), previous = -stride * 2;
    for (let s = stride * 1.5; s < line.length - stride; s += stride * 0.5) {
      const [x, y, tx, ty] = line.at(s), z = ground(x, y);
      if (Math.abs(z - level) < stepHeight) continue;
      const [px, py] = line.at(s - stride * 0.5);
      const localRise = Math.abs(z - ground(px, py));
      if (localRise < 0.55 || s - previous < stride * 1.25 || !clear(x, y)) continue;
      const uphill = z > level ? 0 : Math.PI;
      parts.push({ kind: "wallStep", x, y, s: width, ang: Math.atan2(ty, tx) + uphill });
      level = z;
      previous = s;
    }
    return parts;
  }

  // 星球推演 · 城市生成器源码/src/capital-courts.ts
  function planCapitalCourts(poly, front, firstId, imperial, culture, form = 0, gate = null) {
    const ox = -front[1], oy = front[0], dx = -front[0], dy = -front[1];
    const U = (x, y2) => x * ox + y2 * oy, V = (x, y2) => x * dx + y2 * dy;
    const W2 = (u, v2) => [ox * u + dx * v2, oy * u + dy * v2];
    const local = [];
    for (let i = 0; i < poly.length; i += 2) local.push(U(poly[i], poly[i + 1]), V(poly[i], poly[i + 1]));
    const [l, t, r, b] = bbox(local), width = r - l, depth = b - t;
    if (width < 168 || depth < 190 || area(poly) < 32e3) return null;
    const y = (f) => t + depth * f;
    const street = Math.max(4.5, Math.min(8, Math.min(width, depth) * 0.024));
    const avenue = street * (imperial ? 1.8 : 1.5);
    const offset = culture === "east" ? [0, 0, -0.035, 0.035, -0.045][form] : [-0.035, 0.045, -0.055, 0.06, -0.06][form];
    const center = (l + r) / 2 + width * offset;
    const half = width * (culture === "east" ? 0.25 : culture === "mideast" ? 0.27 : 0.285);
    const left = center - half, right = center + half;
    const gateU = gate ? U(...gate) : (l + r) / 2;
    const apron = t + Math.min(18, depth * 0.064);
    const publicCourt2 = y(imperial ? 0.285 : culture === "west" ? 0.25 : 0.24);
    const threshold = y(imperial ? 0.585 : 0.565);
    const innerStreet = threshold + street * 0.9;
    const gardenAt = y(culture === "mideast" ? 0.77 : imperial ? 0.82 : 0.81);
    const parts = [], paving = [], innerGates = [], innerWalls = [];
    const clipped = (x0, y0, x1, y1) => clipConvex(poly, [...W2(x0, y0), ...W2(x1, y0), ...W2(x1, y1), ...W2(x0, y1)]);
    const pave = (x0, y0, x1, y1) => {
      const p = clipped(x0, y0, x1, y1);
      if (p.length >= 6 && area(p) > 1) paving.push(p);
    };
    const h = (a, b2, v2, w = street) => pave(Math.min(a, b2) - w / 2, v2 - w / 2, Math.max(a, b2) + w / 2, v2 + w / 2);
    const v = (u, a, b2, w = street) => pave(u - w / 2, Math.min(a, b2) - w / 2, u + w / 2, Math.max(a, b2) + w / 2);
    const put = (x0, y0, x1, y1, use, side, lane, axis) => {
      const m = street * 0.73;
      const shape = clipped(x0 + m, y0 + m, x1 - m, y1 - m);
      if (shape.length < 6 || area(shape) < 270) return null;
      const [cx, cy] = centroid(shape), cu = U(cx, cy), cv = V(cx, cy);
      const along = axis ?? (side === "front" ? cu : cv);
      const curb = side === "front" ? W2(along, lane) : W2(lane, along);
      const target = side === "front" ? W2(along, cv) : W2(cu, along);
      const edgeFrom = (a, z) => {
        let nearest = Infinity;
        for (let i = 0; i < shape.length; i += 2) {
          const j = (i + 2) % shape.length, hit = segX(...a, ...z, shape[i], shape[i + 1], shape[j], shape[j + 1]);
          if (hit) nearest = Math.min(nearest, hit[0]);
        }
        if (!Number.isFinite(nearest)) return null;
        return [a[0] + (z[0] - a[0]) * nearest, a[1] + (z[1] - a[1]) * nearest];
      };
      const entry = edgeFrom(curb, target);
      if (!entry) return null;
      if (side === "front") v(along, lane, V(...entry), street * 0.81);
      else h(lane, U(...entry), along, street * 0.81);
      const face = side === "front" ? front : side === "left" ? [-ox, -oy] : [ox, oy];
      const part = {
        id: firstId + parts.length,
        poly: Float32Array.from(shape),
        face: Float32Array.from(shape),
        area: area(shape),
        bbox: bbox(shape),
        edgeCls: new Uint8Array(shape.length / 2).fill(1),
        kind: BLOCK_KIND.civic,
        role: use === "palace" ? "palace" : "palace-wing",
        density: 0.7,
        wealth: 0.86,
        front: face,
        estateMember: true,
        estateCulture: culture,
        estateEntry: entry,
        imperial
      };
      if (use === "palace") {
        part.entry = entry;
        part.kitPreferred = form;
      } else part.estateUse = use;
      if (side === "front" && axis !== void 0 && (use === "forecourt" || use === "palace" || use === "residence")) {
        const exit = edgeFrom(W2(along, y1 + street), target);
        if (exit) {
          part.estateExit = exit;
          v(along, V(...exit), y1, street * 0.81);
        }
      }
      parts.push(part);
      return part;
    };
    const palace = put(left, publicCourt2, right, threshold, "palace", "front", publicCourt2, center);
    if (!palace) return null;
    put(left, apron, right, publicCourt2, "forecourt", "front", apron, center);
    const householdAxis = center + half * (culture === "mideast" ? 0.32 : culture === "west" ? -0.21 : 0);
    put(left, innerStreet, right, gardenAt, "residence", "front", innerStreet, householdAxis);
    put(left, gardenAt, right, b, "garden", "front", gardenAt, householdAxis);
    v(gateU, t, apron, avenue);
    h(Math.min(gateU, left), Math.max(gateU, right), apron);
    h(left, right, publicCourt2, avenue);
    const officeEnd = y(imperial ? 0.455 : 0.425);
    v(left, apron, officeEnd);
    v(right, apron, innerStreet);
    h(left, right, innerStreet);
    v(left, innerStreet, gardenAt);
    h(left, right, gardenAt, street * 0.85);
    v(center, threshold, innerStreet, street * 0.81);
    put(l, t, left, publicCourt2, "guard", "right", left);
    put(l, publicCourt2, left, threshold, "office", "right", left, officeEnd);
    put(right, t, r, publicCourt2, imperial ? "guard" : "office", "left", right);
    if (imperial) {
      const dispatch = y(0.425);
      put(right, publicCourt2, r, dispatch, "office", "left", right);
      put(right, dispatch, r, threshold, "service", "left", right);
    } else put(right, publicCourt2, r, threshold, "service", "left", right);
    if (culture === "mideast") {
      put(l, innerStreet, left, b, "garden", "right", left, gardenAt);
    } else {
      put(l, innerStreet, left, gardenAt, "residence", "right", left);
      put(l, gardenAt, left, b, imperial ? "garden" : "residence", "front", gardenAt);
    }
    put(right, innerStreet, r, gardenAt, "service", "left", right);
    put(right, gardenAt, r, b, imperial ? "residence" : "garden", "front", gardenAt);
    for (const part of parts) {
      if (!part.estateUse) continue;
      const [x0, y0] = part.estateEntry, eu = U(x0, y0), ev = V(x0, y0);
      if (ev < innerStreet) continue;
      if (part.estateUse === "service") v(right, innerStreet, ev);
      if (ev > gardenAt && Math.abs(eu - center) > half) h(eu, eu < center ? left : right, gardenAt, street * 0.85);
    }
    const crosses = [];
    for (let i = 0; i < local.length; i += 2) {
      const j = (i + 2) % local.length;
      if (local[i + 1] > threshold === local[j + 1] > threshold) continue;
      crosses.push(local[i] + (local[j] - local[i]) * (threshold - local[i + 1]) / (local[j + 1] - local[i + 1]));
    }
    if (crosses.length >= 2) {
      const start = Math.min(...crosses), end = Math.max(...crosses), wallWidth = imperial ? 2.6 : 2;
      const wall = (a, b2) => {
        if (b2 - a > 1) innerWalls.push({ kind: "palace", closed: false, pts: Float32Array.from([...W2(a, threshold), ...W2(b2, threshold)]), w: wallWidth });
      };
      let last = start;
      for (const [u, privateDoor] of [[center, true], [right, false]]) {
        const s = street * (privateDoor ? 1.28 : 0.98);
        if (u - s < start || u + s > end) continue;
        wall(last, u - s * 0.55);
        const [x, y2] = W2(u, threshold);
        innerGates.push({ kind: "gatehouse", courtGate: privateDoor ? "private" : "service", x, y: y2, s, ang: Math.atan2(dy, dx) });
        last = u + s * 0.55;
      }
      wall(last, end);
    }
    return { parts, paving, palace, innerWalls, innerGates };
  }
  function capitalCourtForm({ terrain, culture }, seed, formal = false) {
    if (culture === "east" && (formal || terrain === "plain")) return (seed & 3) === 0 ? 1 : 0;
    if (["valley", "hill", "mountain", "pass"].includes(terrain)) return 2;
    if (["river", "estuary", "coast", "lake"].includes(terrain)) return seed & 1 ? 3 : 4;
    return seed & 1 ? 1 : 4;
  }

  // 星球推演 · 城市生成器源码/src/fortify.js
  var CITY_KIND_LABEL = { town: "\u5E02\u9547", seat: "\u6CBB\u6240", capital: "\u90FD\u57CE", port: "\u6E2F\u57CE", fort: "\u5821\u5792", pass: "\u5173\u9698" };
  var CITY_PLAN_LABEL = { axial: "\u4E2D\u8F74\u65B9\u57CE", grid: "\u65B9\u683C", organic: "\u4F9D\u5730\u5F62", radial: "\u73AF\u5F62\u653E\u5C04", maze: "\u9662\u843D\u5DF7\u57CE" };
  var WALL_LABEL = { rect: "\u65B9\u57CE", follow: "\u987A\u5730\u5F62\u57CE\u5899", round: "\u5706\u57CE", bastion: "\u68F1\u5821", ring: "\u62C6\u57CE\u4E3A\u73AF\u8DEF", none: "\u4E0D\u7B51\u57CE" };
  function resolveCity(input, want, axes, p, site, R) {
    const c = input.city, L = (!want.culture || want.culture === "auto") && c.lib && c.lib.plan || {}, notes = [];
    const pick = (v, d) => v && v !== "auto" ? v : d;
    let hasSea = false;
    if (site.fine) {
      for (let k = 0; k < site.fine.kind.length; k += 97) if (site.fine.kind[k] === 1) {
        hasSea = true;
        break;
      }
    }
    let kind = want.kind && want.kind !== "auto" ? want.kind : null;
    if (!kind) {
      if (c.capital) kind = "capital";
      else if (c.type === "fort") kind = "fort";
      else if (axes.terrain === "pass" || c.type === "pass") kind = axes.terrain === "plain" || axes.terrain === "river" || axes.terrain === "estuary" ? "fort" : "pass";
      else if (c.tier === "site") kind = "fort";
      else if (/port/.test(c.type || "") && hasSea) kind = "port";
      else if (c.seat) kind = "seat";
      else kind = "town";
    }
    const cul = (p && p.axes || axes).culture;
    const governmentCore = politicalSeat(c.realm, cul);
    const seat = kind === "capital" || c.capital && kind !== "fort" && kind !== "pass" ? governmentCore ?? "yamen" : null;
    let grade = 0;
    if (kind === "capital") {
      const rl = c.realm, popC = c.population;
      if (want.grade > 0) grade = Math.max(1, Math.min(3, want.grade | 0));
      else if (rl) {
        const share = rl.popMax > 0 ? rl.pop / rl.popMax : 0.5, top = rl.rank <= Math.max(1, Math.round(rl.count * 0.15));
        const small = rl.form === "chiefdom" || rl.form === "nomadic" || rl.cities <= 2 || share < 0.1 || popC < 12e3;
        grade = small ? 1 : (rl.form === "empire" || top && share > 0.55) && popC >= 4e4 ? 3 : 2;
        if (rl.form === "cityRepublic" && grade > 2) grade = 2;
      } else grade = popC >= 1e5 ? 3 : popC >= 25e3 ? 2 : 1;
      if (seat === "palace" && (c.realm?.form === "empire" || c.realm?.imperial)) grade = 3;
      else if (c.realm) grade = Math.min(2, grade);
      if (seat) notes.push("\u9996\u90FD\u9A7B\u5730\u968F\u56FD\u5BB6\u653F\u4F53\u9009\u5740\uFF0C\u89C4\u6A21\u7531\u57CE\u5E02\u4EBA\u53E3\u4E0E\u53EF\u7528\u8857\u574A\u51B3\u5B9A\u3002");
    }
    const defPlan = cul === "east" ? "axial" : cul === "mideast" ? "maze" : kind === "capital" && R() < 0.4 ? "radial" : "organic";
    let plan2 = pick(want.plan, pick(L.plan, pick(p && p.preferredPlan, defPlan)));
    let defWall = plan2 === "axial" || plan2 === "grid" ? "rect" : plan2 === "radial" ? "round" : "follow";
    if (cul === "east" && defWall === "rect" && kind !== "capital" && kind !== "pass") {
      const t = axes.terrain, h = R();
      const pRect = t === "plain" ? 0.62 : t === "river" || t === "estuary" ? 0.42 : 0.25, pRound = t === "plain" ? 0.16 : 0.14;
      defWall = h < pRect ? "rect" : h < pRect + pRound ? "round" : "follow";
    }
    let wall = pick(L.wall, defWall);
    const wallFrom = +L.wallFrom > 0 ? +L.wallFrom : cul === "east" ? 1500 : cul === "west" ? 1200 : 2e3;
    if (kind === "town" && c.population < wallFrom && wall !== "none") {
      wall = "none";
      notes.push(`\u4EBA\u53E3 ${c.population} \u4F4E\u4E8E\u7B51\u57CE\u95E8\u69DB ${wallFrom}\uFF1A\u4E0D\u7B51\u57CE\u5899\u3002`);
    }
    if ((kind === "fort" || kind === "pass") && wall === "none") wall = defWall === "round" ? "follow" : defWall;
    if (wall !== "none" && c.era === "industrial") {
      wall = "ring";
      notes.push("\u5DE5\u4E1A\u65F6\u4EE3\uFF1A\u65E7\u57CE\u5899\u62C6\u6210\u73AF\u57CE\u5927\u8857\u3002");
    }
    if (wall === "follow" && !L.wall && cul === "west" && c.population > 4e4 && R() < 0.5) wall = "bastion";
    let hasLake = false;
    if (site.fine) {
      for (let k = 0; k < site.fine.kind.length; k += 97) if (site.fine.kind[k] === 2) {
        hasLake = true;
        break;
      }
    }
    const portCity = /port/.test(c.type || "") && (hasSea || hasLake);
    if (portCity && kind !== "capital" && kind !== "pass" && kind !== "fort" && (wall === "rect" || wall === "round")) {
      wall = "follow";
      notes.push("\u6E2F\u57CE\uFF1A\u57CE\u5899\u987A\u5CB8\u7EBF\u800C\u7B51\uFF0C\u7801\u5934\u5C31\u5728\u57CE\u6839\u4E0B\u3002");
    }
    let moat = L.moat && L.moat !== "auto" ? L.moat : null;
    if (moat === "ditch") moat = "none";
    if (!moat) {
      let wetSrc = hasLake || c.type === "river-city" || input.climate && input.climate.precipMm > 900;
      if (!wetSrc && site.fine && site.fine.rd) {
        for (let k = 0; k < site.fine.rd.length; k += 53) if (site.fine.rd[k] < 0) {
          wetSrc = true;
          break;
        }
      }
      const base = cul === "east" ? 0.85 : cul === "west" ? 0.6 : 0.2;
      const size = kind === "capital" ? 1.25 : kind === "seat" ? 1 : kind === "fort" ? 0.55 : kind === "pass" ? 0 : c.population > 2e4 ? 0.9 : 0.6;
      const relief = axes.terrain === "valley" || axes.terrain === "mountain" || axes.terrain === "hill" ? 0.35 : 1;
      moat = wetSrc && R() < base * size * relief ? "water" : "none";
      if (moat === "none") notes.push(wetSrc ? "\u57CE\u5899\u5916\u672A\u6316\u62A4\u57CE\u6CB3\u3002" : "\u57CE\u5740\u7F3A\u6C34\uFF1A\u57CE\u5899\u5916\u4E0D\u6316\u62A4\u57CE\u6CB3\u3002");
    }
    if (kind === "pass") moat = "none";
    const gates = pick(L.gates, kind === "pass" ? "2" : cul === "east" && kind !== "capital" && R() < 0.3 ? "3" : grade === 3 ? "many" : "4");
    const localCore = pick(L.core, cul === "east" ? "yamen" : cul === "mideast" ? "mosque" : kind === "fort" ? "castle" : "cathedral");
    const ceremonialCore = localCore === "palace" || localCore === "townhall" && governmentCore !== "townhall";
    const core = seat || (ceremonialCore ? cul === "east" ? "yamen" : cul === "mideast" ? "mosque" : "cathedral" : localCore);
    const suburb = pick(L.suburb, kind === "fort" || kind === "pass" ? "none" : "ribbon");
    const orient = pick(L.orient, cul === "east" ? "south" : "terrain");
    if (kind === "pass") {
      plan2 = "organic";
      wall = "follow";
    }
    // 松散政体的城：游牧汗庭不筑城、部落以木栅或不设防、城邦以广场与议事厅为心
    const rl = c.realm, gov = rl?.government, form = rl?.form;
    const regime = kind === "fort" || kind === "pass" ? null : gov === "nomad" || form === "nomadic" ? "nomad" : form === "primitive" ? "primitive" : gov === "tribal" || form === "tribal" || form === "chiefdom" ? "tribal" : gov === "city" || form === "cityRepublic" || form === "league" ? "cityState" : null;
    const manualPlan = want.plan && want.plan !== "auto";
    if (regime === "nomad") {
      wall = "none";
      moat = "none";
      if (!manualPlan) plan2 = "radial";
      notes.push("\u6E38\u7267\u653F\u6743\uFF1A\u4E0D\u7B51\u57CE\u90ED\uFF0C\u6BE1\u5E10\u6309\u90E8\u4F17\u56F4\u7ED5\u6C57\u5EF7\u800C\u5C45\uFF08\u65A1\u8033\u6735\uFF09\uFF0C\u5E10\u95E8\u671D\u5357\uFF0C\u5E10\u5916\u662F\u7F8A\u5708\u4E0E\u9A6C\u6869\u3002");
    } else if (regime === "primitive") {
      wall = "none";
      moat = "none";
      if (!manualPlan) plan2 = "organic";
      notes.push("\u8BF8\u90E8\u805A\u843D\uFF1A\u6CA1\u6709\u57CE\u90ED\u4E0E\u8857\u574A\uFF0C\u8305\u8349\u5706\u5C4B\u548C\u7CAE\u4ED3\u56F4\u7740\u516C\u5171\u573A\u5730\u6563\u5E03\u3002");
    } else if (regime === "tribal") {
      moat = "none";
      if (!manualPlan) plan2 = "organic";
      wall = c.population >= 5e3 && wall !== "none" ? "follow" : "none";
      notes.push(wall === "none" ? "\u90E8\u843D\u8054\u76DF\uFF1A\u9152\u957F\u5385\u524D\u7559\u51FA\u96C6\u4F1A\u573A\uFF0C\u5404\u6C0F\u65CF\u7684\u957F\u5C4B\u4E0E\u5706\u5C4B\u6210\u7EC4\u6563\u5C45\uFF0C\u4E0D\u7B51\u57CE\u5899\u3002" : "\u90E8\u843D\u8054\u76DF\uFF1A\u5927\u805A\u843D\u53EA\u56F4\u4E00\u9053\u6728\u6805\u571F\u5792\uFF0C\u4E0D\u7B51\u7816\u77F3\u57CE\u5899\u3002");
    } else if (regime === "cityState") {
      if (!manualPlan && (plan2 === "axial" || plan2 === "grid")) plan2 = "organic";
      if (wall === "rect" || wall === "none") wall = "follow";
      notes.push("\u57CE\u90A6\uFF1A\u6CA1\u6709\u738B\u5BAB\uFF0C\u8BAE\u4E8B\u5385\u4E0E\u5E02\u573A\u5E7F\u573A\u5C45\u57CE\u5FC3\uFF0C\u8857\u5DF7\u987A\u5730\u5F62\u4E0E\u6C34\u5CB8\u751F\u957F\u3002");
    }
    const big = kind === "capital" ? [1.15, 1.4, 1.7][grade - 1] : kind === "seat" ? 1.1 : 1;
    const wallW = regime === "tribal" ? 2.6 : (cul === "east" ? 9 : cul === "mideast" ? 5 : 4) * big * (kind === "pass" ? 1.2 : 1);
    const towerSp = cul === "east" ? 85 : cul === "mideast" ? 38 : 55;
    const planLight = plan2 === "axial" && (kind !== "capital" || grade === 1) && kind !== "pass";
    const countryName = typeof c.country === "string" ? c.country : c.country?.name;
    const seatTitle = seat && politicalSeatTitle(seat, c.realm, grade, countryName);
    return { kind, plan: plan2, wall, moat, gates, core, seat, seatTitle, republic: governmentCore === "townhall", suburb, orient, wallW, towerSp, notes, cross: false, planLight, portCity, grade, regime, palisade: regime === "tribal" && wall !== "none" };
  }
  function pickStrongSite(site, CP, M, input, p) {
    if (CP.kind === "pass") {
      CP.passAxis = pickPassAxis(site, input, p, M);
      return [CP.passAxis.x, CP.passAxis.y];
    }
    CP.stronghold = planStronghold(site, CP, M, input, p);
    return CP.stronghold ? [CP.stronghold.x, CP.stronghold.y] : M;
  }
  function closeRing(P2) {
    return P2.concat([P2[0], P2[1]]);
  }
  function ringOrient(P2) {
    return area(P2) > 0 ? P2 : rev(P2);
  }
  function offsetRing(P2, d) {
    const m = P2.length / 2, out = [];
    for (let i = 0; i < m; i++) {
      const a = (i - 1 + m) % m, b = (i + 1) % m, tx = P2[b * 2] - P2[a * 2], ty = P2[b * 2 + 1] - P2[a * 2 + 1], tl = Math.hypot(tx, ty) || 1;
      out.push(P2[i * 2] + ty / tl * d, P2[i * 2 + 1] - tx / tl * d);
    }
    return out;
  }
  function offsetOut(P2, d) {
    let O = offsetRing(P2, d);
    const m = P2.length / 2;
    let out = 0, tot = 0;
    for (let i = 0; i < m; i += Math.max(1, m >> 4)) {
      tot++;
      if (!pointInPoly(O[i * 2], O[i * 2 + 1], P2)) out++;
    }
    if (d > 0 === out < tot / 2) O = offsetRing(P2, -d);
    return O;
  }
  function resampleRing(P2, ds) {
    return lfResample(closeRing(P2), ds).slice(0, -2);
  }
  function fitWallRect(site, C0, A, aspect, theta, p, strict, rotFree, slopeK = 1.15, toWater = false, urban = null, wallWidth = 0, refine = false) {
    const half = site.half;
    let best = null;
    const subdivisions = refine ? 2 : 1;
    const R8 = (toWater ? 8 : 4) * subdivisions;
    for (const sc of urban ? [1, 0.8, 0.62, 0.46, 0.32] : [1, 0.85, 0.7]) {
      const a = Math.sqrt(A * sc * aspect) / 2, b = Math.sqrt(A * sc / aspect) / 2;
      const rots = strict ? [0] : rotFree ? [-0.15, -0.07, 0, 0.07, 0.15] : [-0.2, -0.1, 0, 0.1, 0.2];
      const step = Math.min(a, b) * 0.2 / (urban ? Math.sqrt(sc) : 1) / subdivisions;
      for (const dr of rots) {
        const th = theta + dr, ux = Math.cos(th), uy = Math.sin(th), vx = -uy, vy = ux;
        for (let oy = -R8; oy <= R8; oy++) for (let ox = -R8; ox <= R8; ox++) {
          if (refine && ox % 2 === 0 && oy % 2 === 0) continue;
          const cx = C0[0] + ox * step, cy = C0[1] + oy * step;
          if (site.cityIsland && !site.cityIsland[site.idx(cx, cy)]) continue;
          let bad = 0, tot = 0, inW = 0;
          const corners = [0, 0, 0, 0];
          for (let jj = -10; jj <= 10; jj++) for (let ii = -10; ii <= 10; ii++) {
            const x = cx + ux * a * ii / 10.3 + vx * b * jj / 10.3, y = cy + uy * a * ii / 10.3 + vy * b * jj / 10.3;
            tot++;
            const w = site.wet(x, y, 10);
            if (w && site.riverDist(x, y) < 10) inW++;
            if (urban && Math.abs(ii) >= 6 && Math.abs(jj) >= 6) {
              const k = site.idx(x, y);
              if (k >= 0 && urban[k] >= 0.4) corners[Number(ii > 0) + 2 * Number(jj > 0)]++;
            }
            if (Math.abs(x) > half * 0.92 || Math.abs(y) > half * 0.92 || w || site.slopeAt(x, y) > p.maxSlope * slopeK) bad++;
          }
          if (inW / tot > 0.035) continue;
          let pw = 0, pt = 0, tr = 0, prevW = -1;
          const runAt = [];
          for (const [qa, qb] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) for (let t = -1; t <= 1; t += 0.04) {
            const uu = qa ? qa * a : (qb > 0 ? -t : t) * a, vv = qb ? qb * b : (qa > 0 ? t : -t) * b, x = cx + ux * uu + vx * vv, y = cy + uy * uu + vy * vv;
            pt++;
            const w = site.wet(x, y, 6) ? 1 : 0;
            if (w) pw++;
            if (prevW >= 0 && w !== prevW) {
              tr++;
              if (w) runAt.push(pt);
            }
            prevW = w;
          }
          if (tr > 4) continue;
          if (runAt.length === 2) {
            const d = Math.abs(runAt[1] - runAt[0]) / pt;
            if (Math.min(d, 1 - d) < 0.3) continue;
          }
          let gapPen = 0;
          if (toWater) {
            let gap = Infinity;
            for (const [qa, qb] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
              let sum = 0, cnt = 0;
              for (let t = -0.8; t <= 0.81; t += 0.1) {
                const uu = qa ? qa * a : t * a, vv = qb ? qb * b : t * b, x = cx + ux * uu + vx * vv, y = cy + uy * uu + vy * vv, k = site.idx(x, y);
                if (k < 0) continue;
                sum += Math.min(site.shoreD[k], 2e3);
                cnt++;
              }
              if (cnt) gap = Math.min(gap, sum / cnt);
            }
            const wantGap = Math.max(170, Math.min(380, (a + b) * 0.2));
            gapPen = Math.abs(Math.min(gap, 2e3) - wantGap) / 220;
          }
          const badScore = bad / tot + pw / pt * 2;
          if (badScore >= 0.08) continue;
          const cornerGap = urban ? Math.max(0, 0.8 - Math.min(...corners) / 25) + corners.reduce((gap, c) => gap + Math.max(0, 0.8 - c / 25), 0) / 4 : 0;
          const s = cornerGap * 3 + bad / tot + pw / pt * 4 + 0.12 * Math.hypot(ox, oy) / (4 * subdivisions) + Math.abs(dr) * 0.05 + (1 - sc) * 0.6 + gapPen;
          if ((!best || s < best.s) && wallClearsLakes({ cx, cy, ux, uy, a, b }, site, wallWidth))
            best = { s, bad: badScore, cornerGap, cx, cy, ux, uy, a, b, th };
        }
      }
      if (best && best.bad < 0.06 && !best.cornerGap) break;
    }
    if (best || refine || !site.fine?.lakeDistance) return best;
    return fitWallRect(site, C0, A, aspect, theta, p, strict, rotFree, slopeK, toWater, urban, wallWidth, true);
  }
  function hasBridgeableRiver(site, F, p) {
    let hasRiver = false;
    for (const river of site.rivers) {
      let enters = false, bridge = false;
      for (let i = 3; i + 3 < river.length; i += 3) {
        const x = river[i], y = river[i + 1], width = river[i + 2];
        const u = (x - F.cx) * F.ux + (y - F.cy) * F.uy, v = -(x - F.cx) * F.uy + (y - F.cy) * F.ux;
        if (Math.abs(u) + p.blockDepth > F.a || Math.abs(v) + p.blockDepth > F.b) continue;
        enters = true;
        if (width + 10 > p.maxBridgeSpan || site.seaAt(x, y)) continue;
        const dx = river[i + 3] - river[i - 3], dy = river[i + 4] - river[i - 2], len = Math.hypot(dx, dy);
        if (!len) continue;
        const nx = -dy / len * p.maxBridgeSpan / 2, ny = dx / len * p.maxBridgeSpan / 2;
        if (!site.wet(x + nx, y + ny, 2) && !site.wet(x - nx, y - ny, 2) && Math.max(site.slopeAt(x + nx, y + ny), site.slopeAt(x - nx, y - ny)) < p.maxSlope) {
          bridge = true;
          break;
        }
      }
      if (enters && !bridge) return false;
      if (enters) hasRiver = true;
    }
    return hasRiver;
  }
  function rectRing(F) {
    const { cx, cy, ux, uy, a, b } = F, vx = -uy, vy = ux;
    return ringOrient([cx - ux * a - vx * b, cy - uy * a - vy * b, cx + ux * a - vx * b, cy + uy * a - vy * b, cx + ux * a + vx * b, cy + uy * a + vy * b, cx - ux * a + vx * b, cy - uy * a + vy * b]);
  }
  function followRing(site, dist, A, M, p, port, opt = {}) {
    const n = site.n, N = n * n, cell = site.cell, cand = [], reachMax = Math.sqrt(A / Math.PI) * 2.1 + 250;
    const riverOK = (k) => opt.cross && site.riverD[k] < 8 && site.riverWidthAt(site.X(k % n), site.Y(k / n | 0)) < p.maxBridgeSpan;
    for (let k = 0; k < N; k++) {
      const i = k % n, j = k / n | 0;
      if (i < 3 || j < 3 || i > n - 4 || j > n - 4 || !isFinite(dist[k]) || dist[k] > reachMax || site.land[k] <= 0 || site.slope[k] > p.maxSlope * 1.2) continue;
      if (site.riverD[k] < 8 && !riverOK(k)) continue;
      if (opt.clip && !opt.clip(site.X(i), site.Y(j))) continue;
      if (opt.allow && !opt.allow[k]) continue;
      cand.push(k);
    }
    cand.sort((a, b) => dist[a] - dist[b] || a - b);
    const mask = new Float32Array((n + 2) * (n + 2)), m = n + 2;
    let acc = 0;
    for (const k of cand) {
      if (acc >= A) break;
      mask[((k / n | 0) + 1) * m + k % n + 1] = 1;
      acc += cell * cell;
    }
    if (port) {
      const M8 = new Uint8Array(m * m);
      for (let k = 0; k < m * m; k++) M8[k] = mask[k] > 0.5 ? 1 : 0;
      const dIn = lfDist(M8, m, m, cell), band = Math.max(220, Math.sqrt(A / Math.PI) * 0.35);
      for (let j = 3; j < n - 3; j++) for (let i = 3; i < n - 3; i++) {
        const k = j * n + i, km = (j + 1) * m + i + 1;
        if (mask[km] > 0.5 || site.land[k] <= 0 || site.riverD[k] < 0) continue;
        if (opt.clip && !opt.clip(site.X(i), site.Y(j))) continue;
        if (site.shoreD[k] < band && dIn[km] < band + cell && dIn[km] <= site.shoreD[k] * 1.6 + cell * 2) mask[km] = 1;
      }
    }
    {
      const r = Math.max(cell * 1.5, Math.sqrt(A / Math.PI) * 0.2), M8 = new Uint8Array(m * m);
      for (let k = 0; k < m * m; k++) M8[k] = mask[k] > 0.5 ? 1 : 0;
      const dIn = lfDist(M8, m, m, cell), dil = new Uint8Array(m * m);
      for (let k = 0; k < m * m; k++) {
        const i = k % m, j = k / m | 0, x = site.X(0) + (i - 1) * cell, y = site.Y(0) + (j - 1) * cell;
        dil[k] = dIn[k] <= r && i > 1 && j > 1 && i < m - 2 && j < m - 2 && !site.wet(x, y, 4) ? 0 : 1;
      }
      if (!opt.cross) {
        const seen = new Uint8Array(m * m), st = [];
        const barrier = (k) => {
          const i = k % m - 1, j = (k / m | 0) - 1;
          if (i < 0 || j < 0 || i >= n || j >= n) return true;
          const q = j * n + i;
          return site.land[q] <= 0 || site.riverD[q] < cell * 0.6;
        };
        for (let k = 0; k < m * m; k++) if (M8[k] && !barrier(k)) {
          seen[k] = 1;
          st.push(k);
        }
        while (st.length) {
          const k = st.pop();
          for (const q of [k - 1, k + 1, k - m, k + m]) {
            if (q < 0 || q >= m * m || seen[q] || dil[q] || barrier(q)) continue;
            seen[q] = 1;
            st.push(q);
          }
        }
        for (let k = 0; k < m * m; k++) if (!dil[k] && !seen[k] && !M8[k]) dil[k] = 1;
      }
      const dOut = lfDist(dil, m, m, cell);
      for (let k = 0; k < m * m; k++) if (dOut[k] > r) {
        if (opt.clip || opt.allow) {
          const i = k % m, j = k / m | 0;
          if (opt.clip && !opt.clip(site.X(0) + (i - 1) * cell, site.Y(0) + (j - 1) * cell)) continue;
          if (opt.allow) {
            const ii = Math.min(n - 1, Math.max(0, i - 1)), jj = Math.min(n - 1, Math.max(0, j - 1));
            if (!opt.allow[jj * n + ii]) continue;
          }
        }
        mask[k] = 1;
      }
    }
    let F = mask;
    for (let t = 0; t < 2; t++) F = blur(F, m);
    let best = null;
    for (const line of marching(F, m, 0.5)) {
      const pts = [];
      for (let i = 0; i < line.length - 2; i += 2) pts.push(site.X(0) + (line[i] - 1) * cell, site.Y(0) + (line[i + 1] - 1) * cell);
      if (pts.length < 8) continue;
      const A2 = Math.abs(area(pts)), inM = pointInPoly(M[0], M[1], pts);
      if (!best || inM && !best.inM || inM === best.inM && A2 > best.A) best = { pts, A: A2, inM };
    }
    if (best && (!best.inM && best.A < A * 0.25)) best = null;
    if (!best) return null;
    let P2;
    if (opt.smooth) {
      P2 = douglas(closeRing(best.pts), cell * 0.35).slice(0, -2);
      P2 = chaikinClosed(P2, 2);
    } else {
      const tol = Math.max(cell * 0.45, Math.min(32, Math.sqrt(A) * 0.022));
      P2 = douglas(closeRing(best.pts), tol).slice(0, -2);
      for (let it = 0; it < 3 && P2.length > 8; it++) {
        const m2 = P2.length / 2, out2 = [];
        for (let i = 0; i < m2; i++) {
          const a = (i - 1 + m2) % m2, b = (i + 1) % m2, ax = P2[a * 2] - P2[i * 2], ay = P2[a * 2 + 1] - P2[i * 2 + 1], bx = P2[b * 2] - P2[i * 2], by = P2[b * 2 + 1] - P2[i * 2 + 1];
          const c2 = (ax * bx + ay * by) / ((Math.hypot(ax, ay) || 1) * (Math.hypot(bx, by) || 1));
          if (c2 > 0.34) {
            const la = Math.hypot(ax, ay), lb = Math.hypot(bx, by), cut = Math.min(la, lb) * 0.35;
            out2.push(P2[i * 2] + ax / la * cut, P2[i * 2 + 1] + ay / la * cut, P2[i * 2] + bx / lb * cut, P2[i * 2 + 1] + by / lb * cut);
          } else out2.push(P2[i * 2], P2[i * 2 + 1]);
        }
        P2 = out2;
      }
    }
    const corners = P2.slice();
    P2 = resampleRing(P2, 12);
    if (port || !opt.smooth) {
      const mg = opt.margin || 8, fixed = new Uint8Array(P2.length / 2);
      for (let i = 0; i < P2.length; i += 2) {
        const x = P2[i], y = P2[i + 1];
        if (opt.cross && site.riverDist(x, y, 300) < 10) continue;
        if (site.fine?.lakeDistance && site.fbil(site.fine.lakeDistance, x, y) < mg + site.fine.cf) continue;
        if (!site.wet(x, y, mg)) continue;
        let best2 = null;
        for (let r = 4; r <= 260 && !best2; r += 4) for (let a = 0; a < 24; a++) {
          const ang = a / 24 * Math.PI * 2, qx = x + Math.cos(ang) * r, qy = y + Math.sin(ang) * r;
          if (site.wet(qx, qy, mg)) continue;
          const d = Math.hypot(qx - M[0], qy - M[1]);
          if (!best2 || d < best2.d) best2 = { x: qx, y: qy, d };
        }
        if (best2) {
          P2[i] = best2.x;
          P2[i + 1] = best2.y;
          fixed[i / 2] = 1;
        }
      }
      for (let it = 0; it < 2; it++) {
        const m2 = P2.length / 2, Q = P2.slice();
        for (let i = 0; i < m2; i++) {
          if (!fixed[i]) continue;
          const a = (i - 1 + m2) % m2, b = (i + 1) % m2, x = (P2[a * 2] + P2[i * 2] * 2 + P2[b * 2]) / 4, y = (P2[a * 2 + 1] + P2[i * 2 + 1] * 2 + P2[b * 2 + 1]) / 4;
          if (!site.wet(x, y, mg)) {
            Q[i * 2] = x;
            Q[i * 2 + 1] = y;
          }
        }
        P2 = Q;
      }
      if (port) {
        const S = resampleRing(chaikinClosed(P2, 1), 12);
        let ok = true;
        for (let i = 0; i < S.length && ok; i += 2) if (site.wet(S[i], S[i + 1], mg * 0.6) && !(opt.cross && site.riverDist(S[i], S[i + 1], 300) < 10)) ok = false;
        P2 = ok ? S : resampleRing(P2, 12);
      }
    }
    const out = ringOrient(P2);
    out.corners = corners;
    return out;
  }
  function roundRing(site, C, A, R) {
    const el = 1 + 0.5 * R(), rot = R() * Math.PI, r = Math.sqrt(A / Math.PI), P2 = [], k = 48, ph = R() * 6;
    for (let i = 0; i < k; i++) {
      const a = i / k * Math.PI * 2, rr = r * (1 + 0.07 * Math.sin(a * 2 + ph * 0.7) + 0.06 * Math.sin(a * 3 + ph) + 0.035 * Math.sin(a * 5 + ph * 2));
      const ex = Math.cos(a) * rr * Math.sqrt(el), ey = Math.sin(a) * rr / Math.sqrt(el);
      P2.push(C[0] + ex * Math.cos(rot) - ey * Math.sin(rot), C[1] + ex * Math.sin(rot) + ey * Math.cos(rot));
    }
    let bad = 0;
    for (let i = 0; i < P2.length; i += 2) if (site.wet(P2[i], P2[i + 1], 6) || Math.abs(P2[i]) > site.half * 0.92 || Math.abs(P2[i + 1]) > site.half * 0.92) bad++;
    return bad / k < 0.08 ? ringOrient(P2) : null;
  }
  function bastionRing(P2, cell) {
    let S = douglas(closeRing(P2), Math.max(30, Math.sqrt(Math.abs(area(P2))) * 0.06)).slice(0, -2);
    if (S.length < 10) S = P2;
    S = ringOrient(S);
    const m = S.length / 2, out = [];
    for (let i = 0; i < m; i++) {
      const a = (i - 1 + m) % m, b = (i + 1) % m, x = S[i * 2], y = S[i * 2 + 1];
      const ax = S[a * 2] - x, ay = S[a * 2 + 1] - y, bx = S[b * 2] - x, by = S[b * 2 + 1] - y, la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1;
      const s = Math.min(38, la * 0.22, lb * 0.22), ox = -(ax / la + bx / lb), oy = -(ay / la + by / lb), ol = Math.hypot(ox, oy) || 1;
      const flank = s * 0.55;
      out.push(x + ax / la * s, y + ay / la * s);
      out.push(x + ax / la * s * 0.35 + ox / ol * flank, y + ay / la * s * 0.35 + oy / ol * flank);
      out.push(x + ox / ol * s * 1.6, y + oy / ol * s * 1.6);
      out.push(x + bx / lb * s * 0.35 + ox / ol * flank, y + by / lb * s * 0.35 + oy / ol * flank);
      out.push(x + bx / lb * s, y + by / lb * s);
    }
    void cell;
    return ringOrient(out);
  }
  function ridgeWing(site, x0, y0, ang, maxL) {
    const pts = [x0, y0];
    const startElevation = site.groundAt(x0, y0);
    let x = x0, y = y0, a = ang, L = 0, peak = startElevation;
    while (L < maxL) {
      let best = null;
      for (let d = -5; d <= 5; d++) {
        const aa = a + d * 0.12, nx = x + Math.cos(aa) * 30, ny = y + Math.sin(aa) * 30;
        if (Math.abs(nx) > site.half * 0.96 || Math.abs(ny) > site.half * 0.96 || (!site.segDry(x, y, nx, ny, 3, 4) || site.fine?.cd && site.fbil(site.fine.cd, nx, ny) <= 3)) continue;
        const e2 = site.groundAt(nx, ny) - Math.abs(d) * 0.6;
        if (!best || e2 > best.e) best = { e: e2, x: nx, y: ny, a: aa };
      }
      if (!best) break;
      const e = site.groundAt(best.x, best.y);
      if (e < peak - 25) break;
      peak = Math.max(peak, e);
      x = best.x;
      y = best.y;
      a = a * 0.6 + best.a * 0.4;
      L += 30;
      pts.push(x, y);
    }
    return pts.length >= 6 && peak - startElevation >= 4 ? pts : null;
  }
  function clearGateApproach(site, x, y, ox, oy, reach, width) {
    for (let d = -24; d <= reach; d += 3) {
      const px = x + d * ox, py = y + d * oy;
      if (site.wet(px, py, width) || site.fine?.cd && site.fbil(site.fine.cd, px, py) <= width) return false;
    }
    return true;
  }
  function moatWaterLevel(site, x, y) {
    const f = site.fine;
    if (!f) return site.groundAt(x, y);
    const col = Math.round((x + site.half) / f.cf), row = Math.round((y + site.half) / f.cf);
    let nearest = Infinity, level = null;
    for (let j = Math.max(0, row - 1); j <= Math.min(f.nf - 1, row + 1); j++) {
      for (let i = Math.max(0, col - 1); i <= Math.min(f.nf - 1, col + 1); i++) {
        const k = j * f.nf + i, d = Math.hypot(i * f.cf - site.half - x, j * f.cf - site.half - y);
        if (f.depth[k] > 0 && d < nearest) {
          nearest = d;
          level = f.dem[k] + f.depth[k];
        }
      }
    }
    return level;
  }
  function circularRuns(flags, value) {
    const n = flags.length, gap = flags.findIndex((v) => v !== value);
    if (gap < 0) return [{ start: 0, len: n }];
    const runs = [];
    for (let j = 1; j <= n; j++) {
      const i = (gap + j) % n;
      if (flags[i] !== value) continue;
      const last = runs[runs.length - 1];
      if (last && (last.start + last.len) % n === i) last.len++;
      else runs.push({ start: i, len: 1 });
    }
    return runs;
  }
  function planWetMoat(site, poly, wallW, width, setback) {
    const ds = 10, walls = resampleRing(poly, ds), offset = wallW / 2 + setback + width / 2;
    const banks = offsetOut(walls, offset), n = banks.length / 2;
    if (n < 8) return null;
    const point = (i) => [banks[i * 2], banks[i * 2 + 1]];
    const screen = Math.min(330, Math.max(width * 4, n * ds * 0.055));
    const step = Math.max(2, Math.min(6, site.fine?.cf || 4));
    const mouths = new Array(n), front = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const [x, y] = point(i), dx = (x - walls[2 * i]) / offset, dy = (y - walls[2 * i + 1]) / offset;
      for (let d = 0; d <= screen; d += step) {
        const px = x + dx * d, py = y + dy * d;
        if (Math.max(Math.abs(px), Math.abs(py)) >= site.half) break;
        if (!site.wet(px, py, -Math.min(width * 0.18, step))) continue;
        const level = moatWaterLevel(site, px, py);
        if (level === null) continue;
        mouths[i] = { x: px, y: py, level, d };
        front[i] = 1;
        break;
      }
    }
    for (const r of circularRuns(front, 0)) if (r.len < n && r.len * ds < width * 3)
      for (let j = 0; j < r.len; j++) front[(r.start + j) % n] = 1;
    for (const r of circularRuns(front, 1)) if (r.len * ds < Math.min(160, Math.max(60, n * ds * 0.045)))
      for (let j = 0; j < r.len; j++) front[(r.start + j) % n] = 0;
    function viable(pts, closed, firstLevel, lastLevel, slack = 0) {
      let low = Infinity, high = -Infinity, creekLow = Infinity, creekHigh = -Infinity, length = 0;
      for (let i = 2; i < pts.length; i += 2) {
        const x = pts[i - 2], y = pts[i - 1], dx = pts[i] - x, dy = pts[i + 1] - y;
        const span = Math.hypot(dx, dy), steps2 = Math.max(1, Math.ceil(span / step));
        length += span;
        for (let j = 1; j <= steps2; j++) {
          const px = x + dx * j / steps2, py = y + dy * j / steps2;
          if (Math.max(Math.abs(px), Math.abs(py)) + width / 2 >= site.half || pointInPoly(px, py, poly)) return null;
          const z = site.groundAt(px, py);
          if (site.wet(px, py)) {
            if (closed) {
              const h = moatWaterLevel(site, px, py);
              if (h !== null) {
                creekLow = Math.min(creekLow, h);
                creekHigh = Math.max(creekHigh, h);
              }
            }
            continue;
          }
          if (site.fine?.cd && site.fbil(site.fine.cd, px, py) <= 0) {
            creekLow = Math.min(creekLow, z);
            creekHigh = Math.max(creekHigh, z);
            continue;
          }
          if (site.slopeAt(px, py) > 0.14) return null;
          low = Math.min(low, z);
          high = Math.max(high, z);
        }
      }
      if (closed) {
        firstLevel = creekLow;
        lastLevel = creekHigh;
      }
      const lowWater = Math.min(firstLevel, lastLevel), highWater = Math.max(firstLevel, lastLevel);
      if (!Number.isFinite(lowWater) || !Number.isFinite(high) || highWater - lowWater > Math.min(2, length * 15e-4)) return null;
      if (high - lowWater > Math.min(8, Math.max(3, width * 0.24)) + slack || highWater - low > 1 + slack) return null;
      return { pts: Float32Array.from(pts), w: width, water: true, closed };
    }
    if (!front.includes(1)) return viable(closeRing(banks), true);
    const runs = circularRuns(front, 1);
    const result = [];
    for (let i = 0; i < runs.length; i++) {
      const left = runs[i], right = runs[(i + 1) % runs.length];
      const dryStart = (left.start + left.len) % n, dryLen = (right.start - dryStart + n) % n;
      if (dryLen < Math.max(8, n * 0.22)) continue;
      const end = (r, fromEnd) => {
        let best = -1, cost = Infinity;
        for (let j = 0; j < Math.max(1, Math.ceil(r.len / 3)); j++) {
          const k = (r.start + (fromEnd ? r.len - 1 - j : j)) % n, m = mouths[k];
          if (m && j * ds + m.d * 1.4 < cost) {
            best = k;
            cost = j * ds + m.d * 1.4;
          }
        }
        return best;
      };
      const a = end(left, true), b = end(right, false);
      if (a < 0 || b < 0 || a === b) continue;
      const from = mouths[a], to = mouths[b], pts = from.d ? [from.x, from.y] : [];
      for (let j = 0; j <= (b - a + n) % n; j++) pts.push(...point((a + j) % n));
      if (to.d) pts.push(to.x, to.y);
      const ring = [];
      for (let j = 0; j <= (b - a + n) % n; j++) ring.push(...point((a + j) % n));
      const curved = moatMouthCurves(site, ring, from, to, width, ds);
      const plain = viable(pts, false, from.level, to.level), moat = plain && (curved && viable(curved, false, from.level, to.level, 1.5) || plain);
      if (moat) result.push({ moat, dryLen });
    }
    result.sort((a, b) => b.dryLen - a.dryLen);
    return result[0]?.moat || null;
  }
  // 濠口：沿城濠走向顺弯入水，不在岸边拐直角；濠口再伸进水里半个濠宽，和河、湖、海的水面接成一片
  function moatMouthCurves(site, ring, from, to, width, ds) {
    const m = ring.length / 2;
    if (m < 8) return null;
    const P = (i) => [ring[i * 2], ring[i * 2 + 1]];
    const reach = (x, y, ux, uy) => {
      const out = [];
      let wetSeen = false;
      for (let d = 2; d <= width * 0.9; d += 2) {
        const px = x + ux * d, py = y + uy * d;
        if (Math.max(Math.abs(px), Math.abs(py)) + width / 2 >= site.half) break;
        const wet = site.wet(px, py, 0);
        if (wetSeen && !wet) break;
        if (wet) wetSeen = true;
        out.push(px, py);
        if (site.wet(px, py, -width * 0.45)) break;
      }
      const k = out.length;
      return k ? [out[k - 2], out[k - 1]] : null;
    };
    const end = (mouth, idx, step) => {
      const k = Math.min(Math.floor(m / 3), Math.max(2, Math.ceil(width * 1.6 / ds)));
      const [rx, ry] = P(idx), [px0, py0] = P(idx + step * k), [qx, qy] = P(idx + step * (k + 1));
      let mx = rx, my = ry, ux, uy;
      if (mouth.d > width * 0.25) {
        mx = mouth.x;
        my = mouth.y;
        ux = (mx - rx) / mouth.d;
        uy = (my - ry) / mouth.d;
      } else {
        const [sx, sy] = P(idx + step), L = Math.hypot(rx - sx, ry - sy) || 1;
        ux = (rx - sx) / L;
        uy = (ry - sy) / L;
      }
      const tl = Math.hypot(px0 - qx, py0 - qy) || 1, tx = (px0 - qx) / tl, ty = (py0 - qy) / tl;
      const L = Math.hypot(mx - px0, my - py0), h = L * 0.42;
      const c1x = px0 + tx * h, c1y = py0 + ty * h, c2x = mx - ux * h, c2y = my - uy * h;
      const n2 = Math.max(3, Math.ceil(L / (ds * 0.8))), pts = [];
      for (let t = 1; t <= n2; t++) {
        const v = t / n2, w = 1 - v;
        pts.push(w * w * w * px0 + 3 * w * w * v * c1x + 3 * w * v * v * c2x + v * v * v * mx, w * w * w * py0 + 3 * w * w * v * c1y + 3 * w * v * v * c2y + v * v * v * my);
      }
      const tip = reach(mx, my, ux, uy);
      if (tip) pts.push(tip[0], tip[1]);
      return { pts, keep: idx + step * k };
    };
    const A = end(from, 0, 1), B = end(to, m - 1, -1);
    if (A.keep >= B.keep - 1) return null;
    const out = [];
    for (let i = A.pts.length - 2; i >= 0; i -= 2) out.push(A.pts[i], A.pts[i + 1]);
    for (let i = A.keep; i <= B.keep; i++) out.push(...P(i));
    out.push(...B.pts);
    return out;
  }
  function addWetMoat(fort, moat) {
    fort.moats.push(moat);
    const pts = moat.pts;
    for (let i = 2; i < pts.length; i += 2)
      fort.mask.push([pts[i - 2], pts[i - 1], pts[i], pts[i + 1], moat.w / 2 + 4]);
  }
  function splitWallAtWater(fort, site, inCreek) {
    const { line, ring, wallW } = fort, length = line.length;
    const clearance = Math.max(1, wallW * 0.22);
    const at2 = (s) => line.at((s % length + length) % length);
    const wet = (s) => {
      const [x, y] = at2(s);
      return site.wet(x, y, clearance) || inCreek?.(x, y);
    };
    const n = Math.max(3, Math.ceil(length / 2)), step = length / n;
    const flags = Uint8Array.from({ length: n }, (_, i) => Number(wet(i * step)));
    if (!flags.some(Boolean)) {
      fort.walls.push({ pts: Float32Array.from(ring), closed: true, w: wallW, kind: "main" });
      fort.hasMainWall = () => true;
      return;
    }
    const gates = fort.gates.map((g) => line.near(g.x, g.y, 1).s);
    for (const run of circularRuns(flags, 0)) {
      if (run.len * step >= Math.max(22, wallW * 3.2)) continue;
      const start = (run.start - 0.5) * step;
      if (gates.some((s) => (s - start + length) % length <= run.len * step)) continue;
      if (!site.wet(...at2((run.start - 1) * step).slice(0, 2), clearance) || !site.wet(...at2((run.start + run.len) * step).slice(0, 2), clearance)) continue;
      for (let j = 0; j < run.len; j++) flags[(run.start + j) % n] = 1;
    }
    const cut = (i) => {
      let lo = (i - 1) * step, hi = i * step;
      const after = Boolean(flags[i % n]);
      for (let k = 0; k < 8; k++) {
        const mid = (lo + hi) / 2;
        if (wet(mid) === after) hi = mid;
        else lo = mid;
      }
      return (lo + hi) / 2;
    };
    const solid = [];
    for (const run of circularRuns(flags, 0)) {
      const from = cut(run.start), to = cut(run.start + run.len);
      const [ax, ay] = at2(from), [bx, by] = at2(to);
      const pts = [ax, ay];
      for (const shift of [-length, 0, length]) for (let i = 0; i < line.acc.length - 1; i++) {
        const s = line.acc[i] + shift;
        if (s > from && s < to) pts.push(ring[i * 2], ring[i * 2 + 1]);
      }
      pts.push(bx, by);
      fort.walls.push({ pts: Float32Array.from(pts), closed: false, w: wallW, kind: "main" });
      solid.push({ from, length: to - from });
    }
    fort.hasMainWall = (x, y, margin = 0) => {
      const q = line.near(x, y, 1);
      return q && solid.some((run) => {
        const along = (q.s - run.from + length) % length;
        return along >= margin && along <= run.length - margin;
      });
    };
    for (const run of circularRuns(flags, 1)) {
      if (run.len === n) continue;
      const from = cut(run.start), to = cut(run.start + run.len);
      const banks = [from, to].map((s) => {
        const [x2, y2, tx, ty] = at2(s);
        return [x2, y2, Math.atan2(ty, tx)];
      });
      const [x, y] = at2((from + to) / 2), span = to - from;
      const chord = Math.hypot(banks[1][0] - banks[0][0], banks[1][1] - banks[0][1]);
      const crossing = span <= Math.max(34, wallW * 8) && chord > span * 0.94 && (inCreek?.(x, y) || site.riverDist(x, y) < clearance);
      fort.features.push({ kind: crossing ? "watergate" : "shoreEnds", x, y, s: span / 2, banks });
    }
  }
  function buildFort(c) {
    const { site, p, CP, M, dist, R, input, half } = c;
    const stronghold = CP.kind === "fort" ? CP.stronghold : null;
    if (CP.kind === "fort" && !stronghold) {
      CP.wall = "none";
      CP.notes.push("\u5821\u5740\u9644\u8FD1\u672A\u627E\u5230\u80FD\u63A5\u9646\u8DEF\u7684\u5E72\u71E5\u5821\u5730\u3002");
      return null;
    }
    const open = CP.wall === "none";
    if (open && CP.plan !== "axial" && CP.plan !== "grid") return null;
    const pop = input.city.population;
    const Ain = p.builtArea * (CP.suburb === "none" ? 1 : CP.kind === "capital" ? 0.85 : 0.78);
    const inCreek = open || CP.wall === "ring" ? null : creekWater(site, Math.max(1, CP.wallW * 0.22));
    let poly = stronghold?.points || null, frame = null, wall = stronghold ? "follow" : open ? "rect" : CP.wall;
    if (stronghold) {
      CP.plan = "organic";
      CP.moat = "none";
      CP.notes.push(stronghold.note);
    }
    const passPlan = CP.kind === "pass" && layoutPass(site, CP.passAxis || pickPassAxis(site, input, p, M), p, CP.wallW);
    if (passPlan) {
      poly = passPlan.poly;
      frame = passPlan.frame;
    }
    const theta = CP.orient === "south" ? 0 : c.axisAng || 0;
    if (wall === "rect") {
      const aspect = CP.kind === "capital" ? 1.15 : Math.exp((R() - 0.5) * 0.75);
      const grid = CP.plan === "axial" || CP.plan === "grid";
      const fitDeveloped = !open && CP.kind !== "fort" && CP.kind !== "pass" && !(grid && (CP.portCity || CP.crossW));
      const fit = (urban) => fitWallRect(site, M, Ain, aspect, theta, p, CP.orient === "south" && CP.kind !== "pass", CP.kind === "pass", CP.kind === "pass" || CP.kind === "fort" ? 3 : 1.15, !!CP.portCity, urban, CP.wallW);
      if (fitDeveloped) {
        const original = grid && site.rivers.length ? fit(null) : null;
        frame = original && hasBridgeableRiver(site, original, p) ? original : fit(c.urban);
      } else frame = fit(null);
      if (frame && inCreek) {
        const aligned = alignWallWithCreeks(frame, site, inCreek, CP.wallW, p.maxSlope * 1.15);
        if (wallClearsLakes(aligned, site, CP.wallW)) frame = aligned;
      }
      if (frame) frame.outerArea = Math.max(0, Ain - 4 * frame.a * frame.b);
      if (frame) poly = rectRing(frame);
      else {
        wall = "follow";
        CP.notes.push("\u57CE\u5740\u5730\u5F62\u5BB9\u4E0D\u4E0B\u65B9\u57CE\uFF1A\u4F9D\u5C71\u5C31\u52BF\u7B51\u57CE\uFF0C\u8857\u5DF7\u4ECD\u6309\u4E2D\u8F74\u5E03\u5C40\u3002");
        if (CP.plan === "axial" || CP.plan === "grid") CP.plan = "organic";
      }
    }
    if (wall === "round") {
      poly = roundRing(site, M, Ain, R);
      if (!poly) wall = "follow";
    }
    if (!poly && (wall === "follow" || wall === "bastion" || wall === "ring")) {
      poly = followRing(site, dist, Ain, M, p, !!CP.portCity, { cross: CP.cross, smooth: wall === "ring", allow: c.allowMask, margin: CP.wallW / 2 + (CP.portCity ? 10 : 6) });
      if (poly && wall === "bastion") poly = bastionRing(poly, site.cell);
    }
    if (poly && !open && !frame && !stronghold && wall !== "ring") {
      const reserve = CP.wallW / 2 + 5;
      const around2 = routeWallPastLakes(poly, site, reserve, M);
      const routed = wall === "follow" ? encloseLakePockets(around2, site, reserve, p.maxSlope * 1.3) : around2;
      if (routed !== poly) {
        poly = routed.length ? routed : null;
        if (poly && wall === "follow") {
          const tolerance = Math.max(site.cell * 0.45, Math.min(32, Math.sqrt(Ain) * 0.022));
          poly.corners = douglas(closeRing(poly), tolerance).slice(0, -2);
        }
      }
    }
    if (!poly || open && !frame) {
      if (!open) CP.notes.push("\u672A\u80FD\u5708\u51FA\u57CE\u5899\uFF1A\u6309\u65E0\u57CE\u5899\u5904\u7406\u3002");
      CP.wall = "none";
      return null;
    }
    if (open) wall = "open";
    else CP.wall = wall;
    const shore = wall === "rect" && !passPlan ? trimBankCorners(poly, site, CP.wallW, inCreek, p.maxSlope * 1.6) : null;
    if (shore) poly = shore.points;
    const bankCuts = shore?.cuts || [];
    const ring = closeRing(poly), line = new LfLine(ring, 40);
    const fort = {
      wall,
      poly,
      ring,
      line,
      frame,
      bankCuts,
      stronghold,
      kind: CP.kind,
      corners: stronghold ? poly : wall === "follow" && poly.corners ? poly.corners : null,
      wallW: CP.wallW,
      gates: stronghold ? [stronghold.gate] : [],
      towers: [],
      walls: [],
      moats: [],
      wings: [],
      features: [],
      mask: [],
      citadels: [],
      inside: (x, y) => pointInPoly(x, y, poly),
      dWall: (x, y, r = 80) => {
        const q = line.near(x, y, r);
        return q ? q.d : r;
      },
      crosses(ax, ay, bx, by) {
        for (let i = 2; i < ring.length; i += 2)
          if (segX(ax, ay, bx, by, ring[i - 2], ring[i - 1], ring[i], ring[i + 1], 0)) return true;
        for (const wing3 of this.wings) for (let i = 2; i < wing3.length; i += 2)
          if (segX(ax, ay, bx, by, wing3[i - 2], wing3[i - 1], wing3[i], wing3[i + 1], 0)) return true;
        return false;
      }
    };
    if (passPlan) {
      fort.passPlan = passPlan;
      fort.gates.push(...passPlan.gates);
      CP.notes.push(`\u6309\u73B0\u6709\u8FC7\u5883\u8DEF\u548C\u4E24\u4FA7\u5730\u5F62\u751F\u6210${passPlan.label}\u3002`);
    }
    if (frame && !passPlan) {
      const { cx, cy, ux, uy, a, b } = frame, vx = -uy, vy = ux, list = [];
      list.push([0, b, 0, 1], [a, 0, 1, 0], [-a, 0, -1, 0]);
      if (CP.gates !== "3") list.push([0, -b, 0, -1]);
      if (CP.gates === "many" || CP.kind === "capital" && CP.grade >= 2) list.push([a * 0.5, b, 0, 1], [-a * 0.5, b, 0, 1], [a, b * 0.5, 1, 0], [-a, -b * 0.5, -1, 0]);
      if (CP.kind === "capital" && CP.grade >= 3) list.push([a, -b * 0.5, 1, 0], [-a, b * 0.5, -1, 0], [a * 0.62, -b, 0, -1], [-a * 0.62, -b, 0, -1]);
      for (const [gu, gv, nu, nv] of list) {
        const ox = ux * nu + vx * nv, oy = uy * nu + vy * nv;
        const reach = Math.min(125, Math.max(76, Math.min(a, b) * 0.32));
        const span = nu ? b : a, along = nu ? gv : gu;
        for (let step = 0; step <= Math.ceil(span * 0.52 / 8); step++) {
          let placed = false;
          for (const delta of step ? [step * 8, -step * 8] : [0]) {
            if (Math.abs(along + delta) > span - 25) continue;
            const u = gu + (nv ? delta : 0), v = gv + (nu ? delta : 0);
            const x = cx + ux * u + vx * v, y = cy + uy * u + vy * v;
            if (bankCuts.some((c2) => (x - c2.x) * c2.nx + (y - c2.y) * c2.ny < CP.wallW * 2)) continue;
            if (fort.gates.some((gt) => Math.hypot(gt.x - x, gt.y - y) < 55)) continue;
            const width = Math.max(8, p.wArterial * 0.65);
            if (!clearGateApproach(site, x, y, ox, oy, reach, width)) continue;
            const lx = x + ox * reach, ly = y + oy * reach;
            const lead = Math.min(52, Math.max(18, site.cell * 1.25));
            let exit = null;
            for (const turn of [0, 0.38, -0.38, 0.78, -0.78, 1.04, -1.04]) {
              const ax = ox * Math.cos(turn) - oy * Math.sin(turn), ay = ox * Math.sin(turn) + oy * Math.cos(turn);
              const ex = lx + ax * lead, ey = ly + ay * lead;
              if (!site.segDry(lx, ly, ex, ey, p.wArterial / 2 + 1, 3) || site.slopeAt(ex, ey) > p.maxSlope) continue;
              exit = [ex, ey];
              break;
            }
            if (!exit) continue;
            fort.gates.push({
              x,
              y,
              ox,
              oy,
              reach,
              exitX: exit[0],
              exitY: exit[1],
              depart: reach + lead,
              u,
              v,
              nu,
              nv,
              fixed: true,
              secondary: gu !== 0 && gv !== 0,
              main: gu === 0 && gv > 0
            });
            placed = true;
            break;
          }
          if (placed) break;
        }
      }
    }
    if (wall === "ring" || wall === "open") return fort;
    splitWallAtWater(fort, site, inCreek);
    if (CP.moat === "water") {
      const moat = planWetMoat(site, poly, CP.wallW, CP.kind === "capital" ? 30 : 18, 14);
      if (moat) {
        addWetMoat(fort, moat);
        CP.notes.push(moat.closed ? "\u57CE\u6FE0\u6CBF\u4F4E\u5E73\u57CE\u57A3\u5408\u56F4\uFF0C\u7531\u7A7F\u8FC7\u6FE0\u7EBF\u7684\u5929\u7136\u6C34\u9053\u8865\u6C34\u3002" : "\u4E34\u6C34\u4E00\u9762\u501F\u5929\u7136\u5CB8\u7EBF\uFF0C\u9646\u4FA7\u57CE\u6FE0\u4E24\u7AEF\u4E0E\u6C34\u57DF\u76F8\u901A\u3002");
      } else {
        CP.moat = "none";
        CP.notes.push("\u5899\u5916\u7F3A\u5C11\u6C34\u4F4D\u4E0E\u5730\u52BF\u76F8\u5B9C\u7684\u8FDE\u7EED\u6FE0\u7EBF\uFF0C\u672A\u5F00\u6C34\u6FE0\u3002");
      }
    }
    for (let i = 2; i < ring.length; i += 2) fort.mask.push([ring[i - 2], ring[i - 1], ring[i], ring[i + 1], CP.wallW / 2 + 3]);
    if (passPlan) {
      for (const [[x, y], vx, vy, sg] of passPlan.wings) {
        const limit = Math.min(passPlan.type === "strait" ? 920 : 620, Math.sqrt(p.builtArea) * 2.8);
        const w = ridgeWing(site, x, y, Math.atan2(vy * sg, vx * sg), Math.min(limit, half * 0.55));
        if (w) {
          fort.wings.push(Float32Array.from(w));
          fort.walls.push({ pts: Float32Array.from(w), closed: false, w: CP.wallW * 0.8, kind: "wing" });
          for (let i = 2; i < w.length; i += 2) fort.mask.push([w[i - 2], w[i - 1], w[i], w[i + 1], CP.wallW / 2 + 3]);
        }
      }
      if (fort.wings.length) CP.notes.push("\u5173\u5899\u4ECE\u5173\u57CE\u4E24\u4FA7\u987A\u5C71\u810A\u722C\u5347\uFF0C\u6CBF\u7EBF\u8BBE\u6575\u697C\u3002");
    }
    void pop;
    return fort;
  }
  function buildInnerWall(c, fort, g) {
    const { site, p, CP, M, input, dist } = c;
    if (!fort || fort.frame || fort.wall === "ring" || fort.wall === "open" || CP.kind === "fort" || CP.kind === "pass") return null;
    const pop = input.city.population, h = hash32(p.seed, "inner");
    if (!(pop >= 45e3 || pop >= 22e3 && (h & 3) !== 0 || CP.kind === "capital" && pop >= 14e3)) return null;
    const Aout = Math.abs(area(fort.poly)), frac = 0.22 + (h >>> 8 & 255) / 255 * 0.13;
    const wW = Math.max(3, CP.wallW * 0.72), dOff = wW / 2 + 4 + p.wStreet / 2;
    const shoreNear = (x, y) => site.bil(site.shoreD, x, y) < 180;
    const clip = (x, y) => fort.inside(x, y) && (fort.dWall(x, y, 200) > 130 || shoreNear(x, y));
    const initialRing = followRing(site, dist, Aout * frac, M, p, !!CP.portCity, { clip, smooth: true, allow: c.mainMask });
    if (!initialRing) return null;
    const P0 = routeWallPastLakes(initialRing, site, Math.max(16, dOff + p.wStreet / 2 + 5), M);
    if (!P0.length) return null;
    const Ai = Math.abs(area(P0));
    if (Ai < Aout * 0.1 || Ai > Aout * 0.6 || !pointInPoly(M[0], M[1], P0)) return null;
    const RS = ringOrient(resampleRing(P0, 10)), m = RS.length / 2;
    const IN = offsetOut(RS, -dOff), OUT = offsetOut(RS, dOff);
    const wallClear = CP.wallW / 2 + p.wStreet / 2 + 8;
    const ok = new Uint8Array(m);
    for (let i = 0; i < m; i++) {
      const x = RS[i * 2], y = RS[i * 2 + 1], ix = IN[i * 2], iy = IN[i * 2 + 1], ox = OUT[i * 2], oy = OUT[i * 2 + 1];
      ok[i] = !site.wet(x, y, 16) && !site.wet(ix, iy, p.wStreet / 2 + 3) && !site.wet(ox, oy, p.wStreet / 2 + 3) && fort.inside(ox, oy) && fort.dWall(ox, oy, 120) > wallClear && fort.dWall(x, y, 120) > wallClear + dOff && site.slopeAt(x, y) < p.maxSlope * 1.5 ? 1 : 0;
    }
    let i0 = ok.indexOf(0);
    const closed = i0 < 0;
    if (closed) i0 = 0;
    const runs = [];
    let cur = [];
    for (let t = 0; t <= m; t++) {
      const i = (i0 + t) % m;
      if (ok[i] && !(t === m && !closed)) cur.push(i);
      else {
        if (cur.length >= 6) runs.push(cur);
        cur = [];
      }
    }
    if (cur.length >= 6) runs.push(cur);
    if (!runs.length) return null;
    let total = 0;
    for (const r of runs) total += r.length;
    if (total < m * 0.35) return null;
    const pick = (A, idx) => {
      const o = [];
      for (const i of idx) o.push(A[i * 2], A[i * 2 + 1]);
      return o;
    };
    const inner = { wW, dOff, runs: [], lines: [], poly: P0, gates: [] };
    const addRoad = (pts) => {
      let nd = -1;
      for (let q = 2; q < pts.length; q += 2) {
        if (!site.segDry(pts[q - 2], pts[q - 1], pts[q], pts[q + 1], p.wStreet / 2 + 1, 3) || fort.crosses(pts[q - 2], pts[q - 1], pts[q], pts[q + 1])) {
          nd = -1;
          continue;
        }
        if (nd < 0) nd = g.locate(pts[q - 2], pts[q - 1], 2.5);
        nd = g.addSegment(nd, pts[q], pts[q + 1], p.wStreet, 1, false, 2.5);
      }
    };
    const inCreek = closed ? null : creekWater(site, wW / 2);
    const bridgeDecks = [];
    if (!closed) for (let e = 0; e < g.ea.length; e++) {
      if (!g.alive[e] || !g.ebridge[e]) continue;
      const a = g.ea[e], b = g.eb[e];
      bridgeDecks.push({ a: [g.x[a], g.y[a]], b: [g.x[b], g.y[b]], width: g.ew[e] });
    }
    for (const r of runs) {
      const idx = closed ? r.concat([r[0]]) : r;
      const W2 = pick(RS, idx);
      if (!closed) {
        const reach = wallClear + dOff + site.cell * 1.5;
        for (const start of [true, false])
          joinInnerWallEnd(W2, start, fort, site, inCreek, bridgeDecks, wW, reach, p.maxSlope * 1.5);
      }
      inner.runs.push(W2);
      inner.lines.push(new LfLine(W2, 40));
      addRoad(douglas(pick(IN, idx), 2));
      addRoad(douglas(pick(OUT, idx), 2));
      fort.walls.push({ pts: Float32Array.from(W2), closed: false, w: wW, kind: "inner" });
      for (let q = 2; q < W2.length; q += 2) fort.mask.push([W2[q - 2], W2[q - 1], W2[q], W2[q + 1], wW / 2 + 2]);
    }
    inner.dWall = (x, y, r = 60) => {
      let d = r;
      for (const L of inner.lines) {
        const q = L.near(x, y, d);
        if (q && q.d < d) d = q.d;
      }
      return d;
    };
    inner.crosses = (ax, ay, bx, by) => {
      for (const W2 of inner.runs) for (let q = 2; q < W2.length; q += 2) if (segX(ax, ay, bx, by, W2[q - 2], W2[q - 1], W2[q], W2[q + 1], 0)) return true;
      return false;
    };
    CP.notes.push(`\u5185\u57CE\uFF1A\u8001\u57CE\u5899\u4ECD\u7ACB\u5728\u57CE\u91CC\uFF0C\u56F4\u8D77\u7EA6 ${Math.round(Ai / Aout * 100)}% \u7684\u57CE\u533A\uFF1B\u5899\u91CC\u5899\u5916\u5404\u6709\u4E00\u6761\u987A\u57CE\u8857\u3002`);
    return inner;
  }
  function finishInner(c, fort, inner, g, labels) {
    const { CP, site, p } = c;
    const groups = [];
    for (let e = 0; e < g.ea.length; e++) {
      if (!g.alive[e]) continue;
      const ax = g.x[g.ea[e]], ay = g.y[g.ea[e]], bx = g.x[g.eb[e]], by = g.y[g.eb[e]];
      for (const W2 of inner.runs) for (let q = 2; q < W2.length; q += 2) {
        const r = segX(ax, ay, bx, by, W2[q - 2], W2[q - 1], W2[q], W2[q + 1], 0);
        if (!r) continue;
        const x = ax + (bx - ax) * r[0], y = ay + (by - ay) * r[0];
        const crossing = { x, y, ang: Math.atan2(by - ay, bx - ax), main: g.ecls[e] === 0, passageWidth: g.ew[e] };
        const nearby = groups.find(([first]) => Math.hypot(first.x - x, first.y - y) < 10);
        if (nearby) nearby.push(crossing);
        else groups.push([crossing]);
      }
    }
    const gts = groups.map((crossings) => {
      const gate = crossings.reduce((a, b) => b.passageWidth > a.passageWidth ? b : a);
      const passageWidth = Math.max(...crossings.map((crossing) => widthForWallOpening(gate, crossing)));
      return { ...gate, passageWidth };
    });
    for (const gt of gts) fort.features.push({ kind: "gatehouse", ...gt, innerGate: true, s: inner.wW * 2.6 });
    inner.gates = gts;
    const sp = CP.towerSp * 1.5;
    for (const W2 of inner.runs) {
      let acc = sp * 0.5;
      for (let q = 2; q < W2.length; q += 2) {
        const ax = W2[q - 2], ay = W2[q - 1], bx = W2[q], by = W2[q + 1], L = Math.hypot(bx - ax, by - ay);
        for (let s2 = acc; s2 < L; s2 += sp) {
          const x = ax + (bx - ax) * s2 / L, y = ay + (by - ay) * s2 / L;
          if (gts.some((gg) => Math.hypot(gg.x - x, gg.y - y) < 22)) continue;
          fort.towers.push(x, y, inner.wW * 1.1, p.axes.culture === "east" ? 1 : 0, Math.atan2(by - ay, bx - ax));
        }
        acc = (acc - L % sp + sp) % sp || sp;
      }
    }
    let best = null;
    for (const W2 of inner.runs) for (let q = 0; q < W2.length; q += 2) if (!best || W2[q + 1] < best[1]) best = [W2[q], W2[q + 1]];
    if (best) {
      const [cx, cy] = centroidOf(inner.poly), dx = cx - best[0], dy = cy - best[1], L = Math.hypot(dx, dy) || 1;
      labels.push({ text: p.axes.culture === "west" ? "\u8001\u57CE" : "\u5185\u57CE", x: best[0] + dx / L * 45, y: best[1] + dy / L * 45, kind: "landmark" });
    }
    void site;
  }
  function finishFort(c, fort, g) {
    const { CP, site } = c;
    if (!fort || fort.wall === "ring" || fort.wall === "open") return;
    const ring = fort.ring;
    if (!fort.frame && !fort.stronghold) {
      for (let e = 0; e < g.ea.length; e++) {
        if (!g.alive[e] || g.ecls[e] !== 0) continue;
        const ax = g.x[g.ea[e]], ay = g.y[g.ea[e]], bx = g.x[g.eb[e]], by = g.y[g.eb[e]];
        for (let i = 2; i < ring.length; i += 2) {
          const r = segX(ax, ay, bx, by, ring[i - 2], ring[i - 1], ring[i], ring[i + 1], 0);
          if (!r) continue;
          const x = ax + (bx - ax) * r[0], y = ay + (by - ay) * r[0];
          if (!fort.hasMainWall(x, y) || fort.gates.some((gt) => Math.hypot(gt.x - x, gt.y - y) < Math.max(9, CP.wallW * 1.8))) continue;
          const tx = ring[i] - ring[i - 2], ty = ring[i + 1] - ring[i - 1], tl = Math.hypot(tx, ty) || 1;
          let ox = ty / tl, oy = -tx / tl;
          if (fort.inside(x + ox * 8, y + oy * 8)) {
            ox = -ox;
            oy = -oy;
          }
          const along = (bx - ax) * ox + (by - ay) * oy >= 0 ? 1 : -1;
          const passageAngle = Math.atan2((by - ay) * along, (bx - ax) * along);
          fort.gates.push({ x, y, ox, oy, fixed: false, main: false, passageAngle });
        }
      }
    }
    const gateNear = (x, y, r) => fort.gates.some((gt) => Math.hypot(gt.x - x, gt.y - y) < r);
    const towerDry = (x, y) => fort.hasMainWall(x, y, CP.wallW * 1.2) && !site.wet(x, y, CP.wallW * 0.6);
    const P2 = fort.ring, sp = CP.towerSp, east = c.p.axes.culture === "east";
    let acc = sp * 0.5;
    for (let i = 2; i < P2.length; i += 2) {
      const ax = P2[i - 2], ay = P2[i - 1], bx = P2[i], by = P2[i + 1], L = Math.hypot(bx - ax, by - ay);
      const ang = Math.atan2(by - ay, bx - ax);
      if (fort.frame && towerDry(ax, ay)) fort.towers.push(ax, ay, CP.wallW * 1.25, 1, ang);
      for (let s = acc; s < L; s += sp) {
        const x = ax + (bx - ax) * s / L, y = ay + (by - ay) * s / L;
        if (gateNear(x, y, 26) || !towerDry(x, y)) continue;
        fort.towers.push(x, y, CP.wallW * (east ? 0.95 : 1.1), east || fort.wall === "rect" ? 1 : 0, ang);
      }
      acc = (acc - L % sp + sp) % sp || sp;
    }
    for (const w of fort.wings) {
      for (let i = 0; i < w.length; i += 2 * 4) fort.towers.push(w[i], w[i + 1], CP.wallW * 1.1, 1, 0);
    }
    if (fort.corners) for (let i = 0; i < fort.corners.length; i += 2) {
      const q = fort.line.near(fort.corners[i], fort.corners[i + 1], 30);
      if (!q) continue;
      const LP = fort.line.P, qx = LP[q.i * 2] + (LP[q.i * 2 + 2] - LP[q.i * 2]) * q.t, qy = LP[q.i * 2 + 1] + (LP[q.i * 2 + 3] - LP[q.i * 2 + 1]) * q.t;
      if (gateNear(qx, qy, 30) || !towerDry(qx, qy)) continue;
      fort.towers.push(qx, qy, CP.wallW * (east ? 1.25 : 1.35), east ? 1 : 0, Math.atan2(q.ty, q.tx));
    }
    for (const wall of fort.walls) {
      if (wall.kind !== "main" && wall.kind !== "wing") continue;
      const line = new LfLine(wall.pts, 40);
      const clear = (x, y) => !gateNear(x, y, Math.max(15, wall.w * 2.2)) && !site.wet(x, y, wall.w * 0.52);
      fort.features.push(...wallStepLevels(line, wall.w, (x, y) => site.groundAt(x, y), clear));
    }
    for (const gt of fort.gates) {
      const ang = gt.passageAngle ?? Math.atan2(gt.oy, gt.ox);
      fort.features.push({ kind: "gatehouse", x: gt.x, y: gt.y, s: CP.wallW * 2.2, ang, main: !!gt.main });
      if (east && (CP.kind === "seat" || CP.kind === "capital" || CP.kind === "pass" || fort.stronghold?.kind === "junbao")) fort.features.push({ kind: "barbican", x: gt.x + Math.cos(ang) * (CP.wallW * 0.5 + 13), y: gt.y + Math.sin(ang) * (CP.wallW * 0.5 + 13), s: 26, ang });
    }
  }
  function plannedStreets(c, fort, g) {
    const { p, CP, site } = c;
    const F = fort.frame;
    if (!F) return 0;
    const { cx, cy, ux, uy, a, b } = F, vx = -uy, vy = ux;
    const inset = CP.wallW / 2 + 7 + p.wStreet / 2, A = a - inset, B = b - inset;
    const W2 = (u, v) => [cx + ux * u + vx * v, cy + uy * u + vy * v];
    let added = 0;
    const lineUV = (u0, v0, u1, v1, w, cls, minLength = 14) => {
      let [x0, y0] = W2(u0, v0), [x1, y1] = W2(u1, v1);
      if (fort.bankCuts.length) {
        const clipped = clipBankStreet(fort.bankCuts, x0, y0, x1, y1, CP.wallW / 2 + 7 + w / 2);
        if (!clipped) return;
        [x0, y0, x1, y1] = clipped;
      }
      const L = Math.hypot(x1 - x0, y1 - y0), st = Math.max(1, Math.ceil(L / 6));
      let run = null, previousEnd = -1;
      const flush = (ex, ey) => {
        if (run && Math.hypot(ex - run[0], ey - run[1]) > minLength) {
          const start = g.locate(run[0], run[1], 2.5);
          const end = g.addSegment(start, ex, ey, w, cls, false, 2.5);
          if (cls === 0 && previousEnd >= 0 && previousEnd !== start) {
            const a2 = [g.x[previousEnd], g.y[previousEnd]], b2 = [g.x[start], g.y[start]];
            const bridge = avenueCrossing(site, a2, b2, p.maxBridgeSpan, w);
            if (bridge) {
              g.addSegment(previousEnd, ...b2, Math.max(5, w * 0.8), cls, true, 0.1);
              g.nodeKeep[previousEnd] = g.nodeKeep[start] = 1;
              c.bridges.push(bridge);
            }
          }
          previousEnd = end;
          added++;
        } else previousEnd = -1;
        run = null;
      };
      let px = x0, py = y0;
      for (let s = 0; s <= st; s++) {
        const x = x0 + (x1 - x0) * s / st, y = y0 + (y1 - y0) * s / st;
        let ok = !site.wet(x, y, w / 2 + 1.5) && site.slopeAt(x, y) < p.maxSlope * 1.6;
        const cd = site.fine?.cd;
        if (ok && cd && L > 0 && site.fbil(cd, x, y) < w / 2 + 2) {
          const probe = Math.max(20, 3 * site.fine.cf), px2 = (x1 - x0) * probe / L, py2 = (y1 - y0) * probe / L;
          ok = Math.min(site.fbil(cd, x + px2, y + py2), site.fbil(cd, x - px2, y - py2)) > w / 2 + 2;
        }
        if (ok && !run) run = [x, y];
        if (!ok && run) flush(px, py);
        px = x;
        py = y;
      }
      flush(x1, y1);
    };
    const east = p.axes.culture === "east", grid = CP.plan === "grid";
    const gradeK = CP.kind === "capital" ? CP.grade || 2 : 0;
    const wMain = p.wArterial * (gradeK === 3 ? 2 : gradeK === 2 ? 1.6 : gradeK === 1 ? 1.25 : 1.1);
    const ringStreet = fort.bankCuts.length ? insetEdges(fort.poly, Array(fort.poly.length / 2).fill(inset))?.inner : null;
    const uv = (x, y) => [(x - cx) * ux + (y - cy) * uy, (x - cx) * vx + (y - cy) * vy];
    const ringUV = ringStreet ? Array.from({ length: ringStreet.length / 2 }, (_, i) => uv(ringStreet[2 * i], ringStreet[2 * i + 1])) : [[-A, -B], [A, -B], [A, B], [-A, B]];
    for (let i = 0; i < ringUV.length; i++) lineUV(...ringUV[i], ...ringUV[(i + 1) % ringUV.length], p.wStreet, 1);
    let pal = null;
    if ((CP.seat === "palace" || CP.seat === "castle") && !CP.planLight && c.input.city.population >= 1e4) {
      const scale = seatScale(CP.seat, c.input.city.realm, c.input.city.population, Math.min(p.builtArea, 4 * A * B));
      const imperial = scale.imperial && CP.seat === "palace";
      const target = scale.targetArea * (imperial ? 0.74 : 1);
      for (const fraction of [1, 0.8, 0.64, 0.5]) {
        const pa = Math.min(A * 0.4, Math.sqrt(target * fraction * 1.12) / 2);
        const depth = Math.min(B * 0.69, target * fraction / (pa * 2));
        for (const front of [-0.24, -0.36, -0.47]) {
          const pb1 = B * front, pb0 = pb1 - depth;
          if (pb0 < -B) continue;
          const footprint2 = [...W2(-pa, pb0), ...W2(pa, pb0), ...W2(pa, pb1), ...W2(-pa, pb1)];
          if (!site.polyDry(footprint2, CP.wallW / 2, 6)) continue;
          let suitable = true, lastLake = -Infinity, lakeWater = false;
          const lake = CP.seat === "palace" && site.fine?.lakeDistance;
          for (let u = -pa; u <= pa && suitable; u += 18) for (let v = pb0; v <= pb1; v += 18) {
            const [x, y] = W2(u, v);
            if (site.fine?.cd && site.fbil(site.fine.cd, x, y) < 4) {
              suitable = false;
              break;
            }
            if (!site.wet(x, y, 4) && site.slopeAt(x, y) <= p.maxSlope) continue;
            if (!lake || site.fbil(lake, x, y) > Math.max(7, site.fine.cf) || v > pb1 - depth * 0.38) {
              suitable = false;
              break;
            }
            const kind = site.waterKindAt(x, y);
            if (kind === 2 || kind === 4) lakeWater = true;
            lastLake = Math.max(lastLake, v);
          }
          if (!suitable || Number.isFinite(lastLake) && !lakeWater) continue;
          const courtBack = Number.isFinite(lastLake) ? lastLake + Math.max(24, site.fine.cf * 2) : null;
          if (courtBack !== null && (pb1 - courtBack < Math.max(86, depth * 0.31) || !site.segDry(...W2(-pa, courtBack), ...W2(pa, courtBack), 7, 3))) continue;
          pal = fort.palace = { u0: -pa, u1: pa, v0: pb0, v1: pb1, role: CP.seat, courtBack };
          break;
        }
        if (pal) break;
      }
    }
    const northStop = CP.gates === "3" && !grid ? -B * 0.42 : -B;
    lineUV(0, B, 0, pal ? pal.v1 : northStop, wMain, 0);
    lineUV(-A, 0, A, 0, wMain * (grid ? 1 : 0.9), 0);
    if (CP.gates !== "3" && pal) lineUV(0, pal.v0, 0, -B, wMain, 0);
    for (const gt of fort.gates) lineUV(gt.u - gt.nu * inset, gt.v - gt.nv * inset, gt.u, gt.v, wMain, 0, 1);
    if (CP.planLight) {
      const hh = hash32(p.seed, "light");
      if (hh & 1) lineUV(A * (0.45 + (hh >> 3 & 7) / 40), -B, A * (0.45 + (hh >> 3 & 7) / 40), B, p.wStreet, 1);
      if (hh & 2) lineUV(-A, B * (0.4 + (hh >> 6 & 7) / 40), A, B * (0.4 + (hh >> 6 & 7) / 40), p.wStreet, 1);
      if (hh & 4) lineUV(-A * (0.5 + (hh >> 9 & 7) / 40), -B, -A * (0.5 + (hh >> 9 & 7) / 40), B * 0.2, p.wStreet, 1);
      return added;
    }
    const su = grid ? p.blockLen * 0.85 : east ? p.blockLen * 1.55 : p.blockLen * 1.2, sv = grid ? p.blockDepth * 1.05 : east ? p.blockDepth * 1.9 : p.blockDepth * 1.3;
    const skip = (u, v) => pal && u > pal.u0 - 4 && u < pal.u1 + 4 && v < pal.v1 + 4 && v > pal.v0 - 4;
    for (let k = 1; k * su < A - su * 0.35; k++) for (const sg of [1, -1]) {
      const u = k * su * sg;
      if (pal && Math.abs(u) < pal.u1 + 4) {
        lineUV(u, B, u, pal.v1, p.wStreet, 1);
        lineUV(u, pal.v0, u, -B, p.wStreet, 1);
      } else lineUV(u, B, u, -B, p.wStreet, 1);
    }
    for (let k = 1; k * sv < B - sv * 0.35; k++) for (const sg of [1, -1]) {
      const v = k * sv * sg;
      if (skip(0, v)) {
        lineUV(-A, v, pal.u0, v, p.wStreet, 1);
        lineUV(pal.u1, v, A, v, p.wStreet, 1);
      } else lineUV(-A, v, A, v, p.wStreet, 1);
    }
    if (pal) {
      lineUV(pal.u0, pal.v0, pal.u1, pal.v0, p.wStreet, 1);
      lineUV(pal.u0, pal.v0, pal.u0, pal.v1, p.wStreet, 1);
      lineUV(pal.u0, pal.v1, pal.u1, pal.v1, p.wStreet, 1);
      lineUV(pal.u1, pal.v1, pal.u1, pal.v0, p.wStreet, 1);
    }
    if (pal?.role === "palace" && gradeK === 3) {
      const side = Math.max(36, Math.min(155, pal.u1 * 0.36));
      const depth = Math.max(30, Math.min(125, (pal.v1 - pal.v0) * 0.25));
      const iu = pal.u1 + side, iv = Math.min(-14, pal.v1 + depth), north = Math.max(-B, pal.v0 - depth);
      const outline = [...W2(-iu, north), ...W2(iu, north), ...W2(iu, iv), ...W2(-iu, iv)];
      if (iu < A - 24 && site.polyDry(outline, CP.wallW / 2, 6)) {
        const wImp = p.wStreet + 14;
        for (const sg of [1, -1]) lineUV(sg * iu, north, sg * iu, iv, wImp, 1);
        lineUV(-iu, iv, iu, iv, wImp, 1);
        if (north > -B + 6) lineUV(-iu, north, iu, north, wImp, 1);
        fort.imperial = { u0: -iu, u1: iu, v0: north, v1: iv, w: wImp };
        for (let e = 0; e < g.ea.length; e++) {
          if (!g.alive[e]) continue;
          const ma = g.ea[e], mb = g.eb[e];
          let on = 0;
          for (const nd of [ma, mb]) {
            const du = (g.x[nd] - cx) * ux + (g.y[nd] - cy) * uy, dv = (g.x[nd] - cx) * vx + (g.y[nd] - cy) * vy;
            if (Math.abs(Math.abs(du) - iu) < 2 && dv < iv + 2 || Math.abs(dv - iv) < 2 && Math.abs(du) < iu + 2) on++;
          }
          if (on < 2) continue;
          const mx = (g.x[ma] + g.x[mb]) / 2 - cx, my = (g.y[ma] + g.y[mb]) / 2 - cy, mu = mx * ux + my * uy, mv = mx * vx + my * vy;
          if (Math.abs(Math.abs(mu) - iu) < 2 && mv < iv + 2 || Math.abs(mv - iv) < 2 && Math.abs(mu) < iu + 2) g.ew[e] = Math.max(g.ew[e], wImp);
        }
      }
    }
    if (east && !grid) {
      const lane = p.blockDepth * 0.72;
      for (let v = -B + lane; v < B - lane * 0.5; v += lane) {
        if (Math.abs(v) < 8) continue;
        for (let k = -Math.ceil(A / su); k < Math.ceil(A / su); k++) {
          const u0 = Math.max(-A, k * su) + 3, u1 = Math.min(A, (k + 1) * su) - 3;
          if (u1 - u0 < 30 || skip((u0 + u1) / 2, v)) continue;
          const onStreet = Math.abs(v % sv) < 10 || Math.abs(Math.abs(v % sv) - sv) < 10;
          if (onStreet) continue;
          lineUV(u0, v, u1, v, p.wLane, 2);
        }
      }
    }
    return added;
  }
  function wallRingRoad(c, fort, g) {
    const { p, CP, site } = c;
    if (fort.frame) return;
    const d = CP.wallW / 2 + 6 + p.wStreet / 2, P2 = douglas(closeRing(offsetOut(resampleRing(fort.poly, 14), -d)), 2.5).slice(0, -2), m = P2.length / 2;
    let run = null;
    const flush = () => {
      if (run && run.length >= 4) {
        let nd = -1;
        for (let i = 2; i < run.length; i += 2) {
          if (!site.segDry(run[i - 2], run[i - 1], run[i], run[i + 1], p.wStreet / 2 + 1, 3)) {
            nd = -1;
            continue;
          }
          if (nd < 0) nd = g.locate(run[i - 2], run[i - 1], 2.5);
          nd = g.addSegment(nd, run[i], run[i + 1], p.wStreet, 1, false, 2.5);
        }
      }
      run = null;
    };
    for (let i = 0; i <= m; i++) {
      const x = P2[i % m * 2], y = P2[i % m * 2 + 1], ok = !site.wet(x, y, p.wStreet / 2 + 1.5) && site.slopeAt(x, y) < p.maxSlope * 1.5 && fort.inside(x, y);
      if (ok) {
        if (!run) run = [];
        run.push(x, y);
      } else flush();
    }
    flush();
  }
  // 城门标注：有水濠时放到濠外岸，不压在濠水与桥面上
  function gateLabelSpot(fort, gt, base) {
    let reach = base;
    for (const m of fort.moats || []) {
      if (!m.water) continue;
      const P = m.pts, n = P.length / 2, closed = m.closed !== false;
      for (let i = 0; i < (closed ? n : n - 1); i++) {
        const j = (i + 1) % n, ax = P[i * 2], ay = P[i * 2 + 1], bx = P[j * 2], by = P[j * 2 + 1];
        const t = projSeg(gt.x, gt.y, ax, ay, bx, by), qx = ax + (bx - ax) * t, qy = ay + (by - ay) * t;
        const d = Math.hypot(qx - gt.x, qy - gt.y), along = (qx - gt.x) * gt.ox + (qy - gt.y) * gt.oy;
        if (d < 90 && along > d * 0.7) reach = Math.max(reach, along + m.w / 2 + 16);
      }
    }
    return [gt.x + gt.ox * reach, gt.y + gt.oy * reach];
  }
  // 同一面城墙有几座门时按旧城惯例区分：大东门、小东门、东便门
  function gateName(dir, gt, same, fort) {
    if (same.length < 2) return dir + "\u95E8";
    const cx = fort.frame ? fort.frame.cx : same.reduce((s, o) => s + o.x, 0) / same.length, cy = fort.frame ? fort.frame.cy : same.reduce((s, o) => s + o.y, 0) / same.length;
    const off = (o) => Math.abs((o.x - cx) * o.oy - (o.y - cy) * o.ox);
    const order = same.slice().sort((a, b) => off(a) - off(b) || a.x - b.x || a.y - b.y), k = order.indexOf(gt);
    return k === 0 ? "\u5927" + dir + "\u95E8" : k === 1 ? "\u5C0F" + dir + "\u95E8" : dir + "\u4FBF\u95E8" + (k > 2 ? "\u4E8C\u4E09\u56DB\u4E94\u516D".charAt(k - 3) : "");
  }
  function coreBlocks(c, fort, blocks, g) {
    if (fort?.passPlan) return fort.gates.map((gate, i) => ({
      text: gate.waterfront ? "\u7801\u5934\u4FBF\u95E8" : fort.gates.filter((g2) => !g2.waterfront).length === 1 ? "\u5173\u95E8" : i === 0 ? "\u524D\u5173\u95E8" : "\u540E\u5173\u95E8",
      x: gate.x + gate.ox * 24,
      y: gate.y + gate.oy * 24,
      kind: "gate"
    }));
    if (fort?.stronghold) return [addStrongholdCourt(fort, blocks)];
    const { CP, p, M } = c;
    const east = p.axes.culture === "east";
    const cen = (b) => centroidOf(b.poly);
    const nearestBlock = (x, y, filter) => {
      let best = null, bd = Infinity;
      for (const b of blocks) {
        if (b.village || filter && !filter(b)) continue;
        const [bx, by] = cen(b), d = Math.hypot(bx - x, by - y);
        if (d < bd) {
          bd = d;
          best = b;
        }
      }
      return best;
    };
    const out = [];
    let seatPlaced = false;
    if (fort && fort.frame && (fort.palace || east && !CP.seat && CP.core === "yamen")) {
      const { cx, cy, ux, uy, a, b } = fort.frame, vx = -uy, vy = ux, W2 = (u, v) => [cx + ux * u + vx * v, cy + uy * u + vy * v];
      const resBlock = (bb) => bb.kind === BLOCK_KIND.res || bb.kind === BLOCK_KIND.market;
      const pl = fort.palace;
      const courts = pl ? blocks.filter((bb) => {
        if (bb.village) return false;
        for (let i = 0; i < bb.poly.length; i += 2) {
          const dx = bb.poly[i] - cx, dy = bb.poly[i + 1] - cy;
          const u = dx * ux + dy * uy, v = dx * vx + dy * vy;
          if (u < pl.u0 || u > pl.u1 || v < pl.v0 || v > pl.v1) return false;
        }
        return true;
      }) : [];
      if (courts.length) {
        seatPlaced = true;
        const castle = pl.role === "castle";
        const [gx, gy] = W2(0, pl.v1);
        for (const bb of courts) {
          if (pl.courtBack != null) {
            const [x, y] = W2(0, pl.courtBack);
            const ground = clipHalf(Array.from(bb.poly), x, y, vx, vy);
            if (ground.length < 6 || area(ground) < 300) continue;
            bb.poly = bb.face = Float32Array.from(ground);
            bb.area = area(ground);
            bb.bbox = bbox(ground);
            bb.edgeCls = new Uint8Array(ground.length / 2);
          }
          const frontage = [vx, vy];
          const courtForm2 = capitalCourtForm(p.axes, p.seed, true);
          const plan2 = castle ? null : planCapitalCourts(bb.poly, frontage, blocks.length, CP.grade === 3, p.axes.culture, courtForm2, [gx, gy]);
          if (plan2) {
            const id = bb.id, pocket = plan2.parts[0];
            fort.features.push({ kind: "estatePaving", poly: bb.poly, paths: plan2.paving, form: courtForm2 }, ...plan2.innerGates);
            fort.walls.push(...plan2.innerWalls);
            Object.assign(bb, pocket, { id });
            for (const part of plan2.parts.slice(1)) blocks.push({ ...part, id: blocks.length });
            continue;
          }
          bb.kind = BLOCK_KIND.civic;
          bb.role = pl.role;
          bb.imperial = CP.grade === 3;
        }
        const q = [...W2(pl.u0, pl.v0), ...W2(pl.u1, pl.v0), ...W2(pl.u1, pl.v1), ...W2(pl.u0, pl.v1)];
        if (pl.courtBack != null) fort.features.push({
          kind: "palacePark",
          poly: Float32Array.from([...W2(pl.u0, pl.v0), ...W2(pl.u1, pl.v0), ...W2(pl.u1, pl.courtBack), ...W2(pl.u0, pl.courtBack)])
        });
        fort.walls.push({ pts: Float32Array.from(closeRing(ringOrient(q))), closed: true, w: castle ? 6 : 4, kind: castle ? "citadel" : "palace", seatPerimeter: true });
        const gateSize = Math.min(25, (pl.u1 - pl.u0) / 6);
        const access = [...W2(0, pl.v1 + gateSize), gx, gy, ...W2(0, pl.v1 - gateSize)];
        fort.features.push({ kind: "gatehouse", seatGate: true, x: gx, y: gy, s: gateSize, ang: Math.atan2(vy, vx), access });
        const [px, py] = W2(0, (pl.v0 + pl.v1) / 2);
        if (castle) {
          for (let i = 0; i < q.length; i += 2) fort.towers.push(q[i], q[i + 1], 8, 0, Math.atan2(vy, vx));
          fort.features.push({ kind: "keep", seatKeep: true, x: px, y: py, s: Math.min(36, (pl.u1 - pl.u0) * 0.24), ang: Math.atan2(vy, vx) });
        }
        const im = fort.imperial;
        if (im) {
          const qi = [...W2(im.u0, im.v0 + 6), ...W2(im.u1, im.v0 + 6), ...W2(im.u1, im.v1), ...W2(im.u0, im.v1)];
          fort.walls.push({ pts: Float32Array.from(closeRing(ringOrient(qi))), closed: true, w: 4.5, kind: "palace" });
          const ga = Math.atan2(uy, ux);
          for (const [gu, gv, da] of [[0, im.v1, Math.PI / 2], [im.u1, (pl.v1 + im.v0) / 2, 0], [im.u0, (pl.v1 + im.v0) / 2, 0]]) {
            const [gx2, gy2] = W2(gu, gv);
            fort.features.push({ kind: "gatehouse", x: gx2, y: gy2, s: 15, ang: ga + da });
          }
          const inImp = (bb) => {
            const [x, y] = cen(bb), du = (x - cx) * ux + (y - cy) * uy, dv = (x - cx) * vx + (y - cy) * vy;
            return du > im.u0 && du < im.u1 && dv > im.v0 && dv < im.v1;
          };
          const offices = blocks.filter((bb) => !bb.role && !bb.estateMember && bb.kind === BLOCK_KIND.res && inImp(bb));
          const take = (u, v, role, text) => {
            const [tx2, ty2] = W2(u, v);
            let best = null, bd = Infinity;
            for (const bb of offices) {
              if (bb.role) continue;
              const [x2, y2] = cen(bb), d = Math.hypot(x2 - tx2, y2 - ty2);
              if (d < bd) {
                bd = d;
                best = bb;
              }
            }
            if (!best) return;
            best.kind = BLOCK_KIND.civic;
            best.role = role;
            const [x, y] = cen(best);
            out.push({ role, text, x, y, kind: "landmark" });
          };
          const vs = (pl.v1 + im.v1) / 2;
          take(im.u1 * 0.5, vs, "temple", "\u592A\u5E99");
          take(im.u0 * 0.5, vs, "shrine", "\u793E\u7A37\u575B");
          for (const bb of offices) if (!bb.role) {
            bb.kind = BLOCK_KIND.civic;
            bb.role = "yamen";
          }
          const [ix, iy] = W2((im.u0 + pl.u0) / 2, (pl.v0 + pl.v1) / 2);
          out.push({ text: "\u7687\u57CE\u5B98\u7F72", x: ix, y: iy, kind: "landmark" });
        }
      } else if (!CP.seat && input_pop(c) >= 1e4) {
        const [yx, yy] = W2(0, -b * 0.3);
        const ya = nearestBlock(yx, yy, resBlock);
        if (ya) {
          ya.kind = BLOCK_KIND.civic;
          ya.role = "yamen";
          const [x, y] = cen(ya);
          out.push({ role: "yamen", text: CP.kind === "pass" ? "\u5B88\u5907\u7F72" : CP.kind === "capital" ? "\u738B\u5E9C" : "\u8859\u7F72", x, y, kind: "landmark" });
        }
      }
      const [tx, ty] = W2(a * 0.42, -b * 0.05), te = nearestBlock(tx, ty, resBlock);
      if (te && CP.kind !== "pass" && input_pop(c) >= 16e3) {
        te.kind = BLOCK_KIND.civic;
        te.role = "temple";
        const [x, y] = cen(te);
        out.push({ role: "temple", text: "\u6587\u5E99", x, y, kind: "landmark" });
      }
      const [hx, hy] = W2(-a * 0.42, -b * 0.05), ch = nearestBlock(hx, hy, resBlock);
      if (ch && CP.kind !== "pass" && ch !== te && input_pop(c) >= 24e3) {
        ch.kind = BLOCK_KIND.civic;
        ch.role = "shrine";
        const [x, y] = cen(ch);
        out.push({ role: "shrine", text: "\u57CE\u968D\u5E99", x, y, kind: "landmark" });
      }
      const [mx, my] = W2(0, b * 0.55);
      if (CP.kind !== "pass" && input_pop(c) >= 1e4) {
        const mk = nearestBlock(mx, my, (bb) => bb.kind === BLOCK_KIND.res && bb.area >= 600 && bb.area <= 9e3);
        if (mk) {
          for (const bb of blocks) if (bb.kind === BLOCK_KIND.market) bb.kind = BLOCK_KIND.res;
          mk.kind = BLOCK_KIND.market;
        }
      }
      const gateDir = (gt) => {
        const ang = Math.atan2(gt.oy, gt.ox);
        return Math.abs(ang - Math.PI / 2) < 0.6 ? "\u5357" : Math.abs(ang + Math.PI / 2) < 0.6 ? "\u5317" : Math.abs(ang) < 0.6 ? "\u4E1C" : "\u897F";
      };
      const named = fort.gates.filter((gt) => gt.fixed);
      for (const gt of named) {
        const dir = gateDir(gt), [x, y] = gateLabelSpot(fort, gt, 34);
        out.push({ text: CP.kind === "pass" ? "\u5173\u95E8" : gateName(dir, gt, named.filter((o) => gateDir(o) === dir), fort), x, y, kind: "gate" });
      }
    } else if (!CP.seat && fort) {
      const wantCastle = !c.inner && CP.core === "castle" && input_pop(c) >= 1e4;
      if (wantCastle) {
        let best = null;
        for (const bb of blocks) {
          if (bb.village || bb.kind !== BLOCK_KIND.res && bb.kind !== BLOCK_KIND.civic) continue;
          if (fort && fort.wall !== "open" ? !fort.inside(...cen(bb)) : Math.hypot(cen(bb)[0] - M[0], cen(bb)[1] - M[1]) > c.builtR * 0.7) continue;
          if (bb.area < (CP.kind === "fort" ? 900 : 2200) || bb.area > 6e4) continue;
          const cmp = 4 * Math.PI * bb.area / Math.pow(perimeter(Array.from(bb.poly)), 2);
          if (cmp < 0.5) continue;
          const [x, y] = cen(bb), e = c.site.elevAt(x, y) - (fort && fort.wall !== "open" ? fort.dWall(x, y, 200) * 0.05 : 0) - (CP.kind === "fort" ? Math.hypot(x - M[0], y - M[1]) * 0.1 : 0) + Math.min(bb.area, 14e3) / 2500 - Math.max(0, bb.area - 25e3) / 5e3 + cmp * 4;
          if (!best || e > best.e) best = { bb, e, x, y };
        }
        if (best) {
          const wW = CP.wallW * 1.1, bp = Array.from(best.bb.poly);
          const ring0 = insetEdges(bp, new Array(bp.length / 2).fill(wW * 0.5 + 1.5));
          const q = ring0 ? Array.from(ring0.inner) : bp;
          const inner = insetEdges(q, new Array(q.length / 2).fill(wW * 0.5 + 2.5));
          best.bb.kind = BLOCK_KIND.civic;
          best.bb.role = "castle";
          if (inner && Math.abs(area(inner.inner)) > 120) {
            best.bb.poly = Float32Array.from(inner.inner);
            best.bb.area = Math.abs(area(inner.inner));
            best.bb.bbox = bbox(inner.inner);
          } else {
            best.bb.kind = BLOCK_KIND.garden;
            best.bb.role = void 0;
          }
          const F = fort || (c.extraFort = { wall: "castle", walls: [], towers: [], moats: [], features: [], gates: [], mask: [] });
          F.walls.push({ pts: Float32Array.from(closeRing(ringOrient(q))), closed: true, w: wW, kind: "citadel" });
          for (let i = 0; i < q.length; i += 2) F.towers.push(q[i], q[i + 1], CP.wallW * 1.5, 0, 0);
          const kc = centroidOf(q), r = Math.sqrt(Math.abs(area(q)) / Math.PI);
          F.features.push({ kind: "keep", x: kc[0], y: kc[1], s: Math.min(16, r * 0.45), ang: 0 });
          if (CP.moat === "water" && (!fort || fort.wall === "open")) {
            const moat = planWetMoat(c.site, ringOrient(q), wW, 10, 4);
            if (moat) addWetMoat(F, moat);
          }
          best.x = kc[0];
          best.y = kc[1];
          out.push({ role: "castle", text: CP.kind === "fort" ? "\u4E3B\u5821" : p.axes.culture === "mideast" ? "\u536B\u57CE" : "\u57CE\u5821", x: best.x, y: best.y - Math.min(r, 40) - 6, kind: "landmark" });
        }
      }
    }
    if (!c.estate && !seatPlaced) placeSeat(c, fort, blocks, g, out);
    return out;
  }
  function input_pop(c) {
    return c.input.city.population;
  }

  // 星球推演 · 城市生成器源码/src/palace-lake-access.ts
  var distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  var mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  var vertex = (p, i) => [p[i], p[i + 1]];
  function rimDistance(p, ring) {
    let d = Infinity;
    for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) d = Math.min(d, distPtSeg(...p, ...vertex(ring, j), ...vertex(ring, i)));
    return d;
  }
  function trimPublicStreets(g, ring) {
    const [l, t, r, b] = bbox(ring), cuts = [];
    for (const e of g.edgesNear(l, t, r, b)) {
      const a = g.ea[e], b0 = g.eb[e], p = [g.x[a], g.y[a]], q = [g.x[b0], g.y[b0]];
      const hits = [];
      for (let i = 0; i < ring.length; i += 2) {
        const j = (i + 2) % ring.length;
        const h = segX(...p, ...q, ...vertex(ring, i), ...vertex(ring, j));
        if (h && !hits.some((c) => Math.abs(c.t - h[0]) < 1e-6)) hits.push({ t: Math.max(0, Math.min(1, h[0])), side: i });
      }
      hits.sort((a2, b2) => a2.t - b2.t);
      const stations = [0, ...hits.map((h) => h.t).filter((t2) => t2 > 1e-6 && t2 < 1 - 1e-6), 1];
      const interior = stations.slice(1).map((z, i) => {
        const m = mix(p, q, (z + stations[i]) / 2);
        return pointInPoly(...m, ring) && rimDistance(m, ring) > 0.015;
      });
      if (!interior.includes(true)) continue;
      g.removeEdge(e);
      const nodes = stations.map((t2) => {
        if (t2 === 0) return a;
        if (t2 === 1) return b0;
        const pos = mix(p, q, t2);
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
  function parkNavigation(site, ring, fort, blocks) {
    const [l, t, r, b] = bbox(ring), step = Math.max(3, Math.max(r - l, b - t) / 145), n = Math.ceil(Math.max(r - l, b - t) / step) + 1;
    const width = 3.2, margin = width / 2 + 0.12;
    const grounds = blocks.filter((v) => v.assembly && v.bbox[0] < r && v.bbox[2] > l && v.bbox[1] < b && v.bbox[3] > t);
    const roofs = grounds.flatMap((v) => v.assembly.roofs.map((roof2) => ({ poly: roof2.poly, box: bbox(roof2.poly) })));
    const barriers = grounds.flatMap((v) => v.assembly.walls || []);
    for (const wall of fort.walls) if (!wall.closed && wall.kind === "palace") {
      for (let i = 2; i < wall.pts.length; i += 2) barriers.push([wall.pts[i - 2], wall.pts[i - 1], wall.pts[i], wall.pts[i + 1]]);
    }
    const tiles = /* @__PURE__ */ new Map();
    const tileWidth = 32, tilesPerRow = Math.ceil((r - l) / tileWidth) + 2;
    const clear = (p) => {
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
      return !tile.barriers.some(([a, b2, c, d]) => x >= Math.min(a, c) - margin && x <= Math.max(a, c) + margin && y >= Math.min(b2, d) - margin && y <= Math.max(b2, d) + margin && distPtSeg(x, y, a, b2, c, d) < margin);
    };
    const straight = (a, b2) => {
      const pieces = Math.max(1, Math.ceil(distance(a, b2) / 1.4));
      for (let j = 0; j <= pieces; j++) if (!clear(mix(a, b2, j / pieces))) return false;
      return true;
    };
    const xy = (k) => [l + k % n * step, t + Math.floor(k / n) * step];
    const cost = new Float32Array(n * n).fill(Infinity);
    for (let k = 0; k < cost.length; k++) {
      const p = xy(k);
      if (clear(p)) {
        const bank = site.fbil(site.fine.wd, ...p);
        cost[k] = 1 + Math.min(1.6, Math.abs(bank - 10) * 0.012);
      }
    }
    const snap = (p) => {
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
    const canTraverse = (a, b2) => {
      const id = Math.min(a, b2) * cost.length + Math.max(a, b2);
      let pass = passes.get(id);
      if (pass === void 0) {
        pass = straight(xy(a), xy(b2));
        passes.set(id, pass);
      }
      return pass;
    };
    const route = (start, end) => {
      const a = snap(start), z = snap(end);
      if (a < 0 || z < 0) return null;
      const indices = astar(n, cost, a, z, 1, cost.length, canTraverse);
      if (!indices) return null;
      const raw = [start, ...indices.map(xy), end], simple = [start];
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
  function connectPalaceLakeGardens(site, g, fort, blocks, water3) {
    if (!fort || !site.fine) return;
    const gardens = blocks.filter((b) => b.lakesideEntry);
    const lakes = water3.filter((w) => w.kind === 2 || w.kind === 4);
    if (!gardens.length && !lakes.length) return;
    const walls = fort.walls.filter((w) => w.closed && w.kind === "palace").sort((a, b) => Math.abs(area(a.pts)) - Math.abs(area(b.pts)));
    const assigned = /* @__PURE__ */ new Set(), claimedLakes = /* @__PURE__ */ new Set();
    for (const wall of walls) {
      const ring = wall.pts.slice(0, -2);
      const lots = gardens.filter((b) => !assigned.has(b) && pointInPoly(...b.lakesideEntry, ring));
      const [x0, y0, x1, y1] = bbox(ring);
      const enclosed = lakes.filter((w) => !claimedLakes.has(w) && w.pts.some((x, i) => !(i % 2) && x >= x0 && x <= x1 && w.pts[i + 1] >= y0 && w.pts[i + 1] <= y1 && pointInPoly(x, w.pts[i + 1], ring)));
      if (!lots.length && !enclosed.length) continue;
      for (const w of enclosed) claimedLakes.add(w);
      wall.seatPerimeter = true;
      for (const b of lots) assigned.add(b);
      const nav = parkNavigation(site, ring, fort, blocks), crosses = trimPublicStreets(g, ring);
      const inner = (at2, norm, offset) => [at2[0] + norm[0] * offset, at2[1] + norm[1] * offset];
      const gates = fort.features.filter((f) => f.seatGate && f.access && rimDistance([f.x, f.y], ring) < 1);
      const entries = [];
      const roadAt = (p, range) => {
        let limit = range, best = null;
        for (const e of g.edgesNear(p[0] - range, p[1] - range, p[0] + range, p[1] + range)) {
          const a = g.ea[e], b = g.eb[e];
          const t = projSeg(...p, g.x[a], g.y[a], g.x[b], g.y[b]);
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
      const frontages = [];
      for (let i = 0; i < ring.length; i += 2) {
        const a = vertex(ring, i), b = vertex(ring, (i + 2) % ring.length), len = distance(a, b);
        if (len < 24) continue;
        for (const f of [0.5, 0.25, 0.75]) {
          const pos = mix(a, b, f), n = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
          if (!pointInPoly(...inner(pos, n, 1), ring)) {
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
      const palace = blocks.find((b) => b.role === "palace" && b.assembly?.roofs.some((r) => r.use === "audience" && pointInPoly(r.poly[0], r.poly[1], ring)));
      const hall3 = palace?.assembly.roofs.filter((r) => r.use === "audience").sort((a, b) => Math.abs(area(b.poly)) - Math.abs(area(a.poly)))[0];
      const thresholds2 = [];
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
      const hallPath = (sources) => {
        const options = thresholds2.flatMap((p) => sources.map((q) => ({ p, q, d: distance(p, q) }))).sort((a, b) => a.d - b.d);
        for (const o of options.slice(0, 24)) {
          const path = nav.route(o.q, o.p);
          if (path) return path;
        }
        return null;
      };
      let hallJoined = false;
      const network = [];
      const paths = [];
      const addPath = (path) => {
        paths.push(path);
        network.push(...path);
      };
      const accessible = /* @__PURE__ */ new Set();
      const chosen = /* @__PURE__ */ new Set();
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
          const old = gates.find((g2) => g2.x === e.pos[0] && g2.y === e.pos[1]);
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

  // 星球推演 · 城市生成器源码/src/palace-lake-gardens.ts
  var overlaps = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
  function planPalaceLakeGardens(st, blocks) {
    const fort = st.skeleton.fort;
    if (!fort) return;
    const rings2 = fort.walls.filter((w) => w.closed && w.kind === "palace").sort((a, b) => Math.abs(area(a.pts)) - Math.abs(area(b.pts)));
    if (!rings2.length) return;
    const lakes = (st.skeleton.water || []).filter((w) => w.kind === 2 || w.kind === 4);
    if (!lakes.length) return;
    const { site, graph } = st;
    const planted = [];
    for (const ring of rings2) {
      const bounds = bbox(ring.pts);
      const nearby = lakes.filter((l) => overlaps(bounds, bbox(l.pts)) && Array.from(l.pts).some((x, i) => i % 2 === 0 && pointInPoly(x, l.pts[i + 1], ring.pts)));
      if (!nearby.length) continue;
      const occupied = [];
      const reserve = (poly) => occupied.push({ poly, box: bbox(poly) });
      for (const b of blocks) {
        if (!overlaps(bounds, b.bbox)) continue;
        if (b.estateMember || b.role === "palace" || b.role === "palace-wing") {
          for (const r of [...b.assembly?.roofs || [], ...b.assembly?.yards || []]) reserve(r.poly);
        } else reserve(b.poly);
      }
      const gates = fort.features.filter((f) => f.kind === "gatehouse");
      for (const f of fort.features) if (f.kind === "estatePaving") for (const poly of f.paths || []) reserve(poly);
      for (const lake of nearby) {
        const shore = lake.pts, candidates = [];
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
                const corner = (along, inland) => [origin[0] + tx * along + nx * inland, origin[1] + ty * along + ny * inland];
                const poly = [...corner(-w / 2, 0), ...corner(w / 2, 0), ...corner(w / 2, d), ...corner(-w / 2, d)];
                const box2 = bbox(poly), [cx, cy] = corner(0, d / 2);
                if (!poly.every((v, k) => k % 2 || pointInPoly(v, poly[k + 1], ring.pts))) continue;
                if (site.slopeAt(cx, cy) > st.params.maxSlope || !site.polyDry(poly, 1.8, 3) || !site.segDry(...corner(-w / 2, d / 2), ...corner(w / 2, d / 2), 1.8, 3)) continue;
                if (occupied.some((o) => overlaps(box2, o.box) && polysOverlap(poly, o.poly))) continue;
                if (gates.some((g) => distPolySeg(poly, g.x, g.y, g.x, g.y) < g.s + 2)) continue;
                if (wallsNearBlock(st, { bbox: box2 }).some(([a, b, c, z, pad]) => distPolySeg(poly, a, b, c, z) < pad + 1)) continue;
                const road = graph.edgesNear(box2[0] - 24, box2[1] - 24, box2[2] + 24, box2[3] + 24).some((e) => {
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
          let best, priority = -Infinity;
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
          const c = best, poly = Float32Array.from(c.poly);
          const b = {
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
          const layout = originalPalacePlan({ p: st.params, b }, poly, frame, n);
          b.assembly = layout;
          blocks.push(b);
          planted.push(c);
          reserve(poly);
        }
      }
    }
  }
  function plantPalacePark(site, fort, blocks, trees, seed) {
    const parks = fort?.features.filter((f) => f.kind === "palacePark") || [];
    if (!parks.length) return;
    const walks = fort.features.filter((f) => f.kind === "gardenWalk").flatMap((f) => f.paths || []);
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
        if (walks.some((path) => {
          for (let k = 2; k < path.length; k += 2) if (distPtSeg(xx, yy, path[k - 2], path[k - 1], path[k], path[k + 1]) < r + 2.3) return true;
          return false;
        })) continue;
        trees.push(xx, yy, r);
      }
    }
  }

  // 星球推演 · 城市生成器源码/src/institution-kit.ts
  function pathQuad(a, b, w, overlap = 0) {
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    if (length < 0.1) return null;
    const ox = dx / length * overlap, oy = dy / length * overlap, nx = -dy / length * w, ny = dx / length * w;
    return [
      a[0] - ox - nx,
      a[1] - oy - ny,
      b[0] + ox - nx,
      b[1] + oy - ny,
      b[0] + ox + nx,
      b[1] + oy + ny,
      a[0] - ox + nx,
      a[1] - oy + ny
    ];
  }
  var YARDS = { stone: 5, earth: 7, lawn: 2, garden: 6, water: 4 };
  function roofStyle(form, { culture, wood }) {
    const mid = culture === "mideast";
    const main = culture === "east" ? wood ? 3 : 8 : mid ? 12 : wood ? 2 : 10;
    const wing3 = wood ? 3 : culture === "east" ? 0 : mid ? 12 : 1;
    switch (form) {
      case "hall":
        return [mid ? ROOF.flat : ROOF.hip, main];
      case "wing":
        return [mid ? ROOF.flat : ROOF.gable, wing3];
      case "tower":
        return [ROOF.tower, mid ? 12 : wood ? 3 : 15];
      case "dome":
        return [ROOF.dome, mid ? 14 : 11];
      case "flat":
        return [ROOF.flat, mid ? 12 : main];
      case "shed":
        return [mid ? ROOF.flat : ROOF.shed, wing3];
    }
  }
  function scoreKit(variant, frame, terrain) {
    const minW = variant.minWidth ?? 0, minD = variant.minDepth ?? 0;
    const deficit = Math.max(0, minW - frame.W) / Math.max(minW, 1) + Math.max(0, minD - frame.D) / Math.max(minD, 1);
    const aspect = frame.W / frame.D, target = variant.aspect === "wide" ? 1.55 : variant.aspect === "deep" ? 0.68 : 1;
    const formFit = variant.aspect ? 0.14 - Math.min(0.22, Math.abs(Math.log(aspect / target)) * 0.18) : 0;
    return (deficit > 0 ? -1.2 - deficit * 2 : 0) + formFit + (variant.terrain?.includes(terrain) ? 0.29 : 0);
  }
  function narrowInstitution(variant, frame, footprint2, appearance) {
    const wide = frame.W > frame.D, long = Math.max(frame.W, frame.D), short = Math.min(frame.W, frame.D);
    const context = { ...appearance, width: 64, depth: 56 };
    const plans2 = [];
    const surfaces = [];
    variant.build({
      roof(l, t, r, b, form, height = 2) {
        const w = (r - l) * context.width, d = (b - t) * context.depth;
        plans2.push({ form, height, at: wide ? (l + r) / 2 : (t + b) / 2, length: Math.max(w, d), depth: Math.min(w, d) });
      },
      court(_l, _t, _r, _b, surface) {
        surfaces.push(surface === "terrace" || surface === "steps" ? "stone" : surface);
      },
      wall() {
      },
      path() {
      }
    }, context);
    const roofs = [], yards = [];
    const rect = (a, b, c, d) => wide ? frame.R(a / long, b / long, c / short, d / short) : frame.R(c / short, d / short, a / long, b / long);
    const fits2 = (q) => q.every((v, i) => i % 2 || pointInPoly(v, q[i + 1], footprint2));
    const yard = (a, b, c, d, kind, surface) => {
      if (b - a < 1 || d - c < 1) return;
      const poly = rect(a, b, c, d);
      if (fits2(poly)) yards.push({ poly, kind, surface: appearance.civicGround ? surface : void 0 });
    };
    const schedule = plans2.sort((a, b) => b.height - a.height || b.length - a.length).slice(0, Math.max(1, Math.floor((long - 4) / 18))).sort((a, b) => a.at - b.at);
    const occupied = [];
    const count = schedule.length, allowance = short - 4.4;
    const slot = (long - 5) / Math.max(1, count), phase = (appearance.seed >>> 15 & 7) / 7 - 0.5;
    for (const [i, plan2] of schedule.entries()) {
      const round = plan2.form === "tower" || plan2.form === "dome", hall3 = plan2.form === "hall";
      const minDepth = round ? 5.2 : hall3 ? 6.4 : plan2.form === "shed" ? 3.5 : 5;
      const d = Math.min(allowance, Math.max(minDepth, Math.min(plan2.depth, hall3 ? 13 : 10)));
      if (d < minDepth) continue;
      const span = round ? d * Math.min(1.4, Math.max(1, plan2.length / Math.max(1, plan2.depth))) : Math.min(d * 3.8, hall3 ? 34 : 24, Math.max(hall3 ? 15 : 8, plan2.length));
      const length = Math.min(slot - 4, span), center = 2.5 + slot * (i + 0.5) + phase * Math.min(4, (slot - length) * 0.4);
      const near = short - 3.4, far = Math.max(1, near - d);
      const start = center - length / 2, end = center + length / 2;
      const poly = rect(start, end, far, near);
      if (!fits2(poly)) continue;
      const [kind, tone] = roofStyle(plan2.form, context);
      roofs.push({
        poly: area(poly) > 0 ? poly : [poly[6], poly[7], poly[4], poly[5], poly[2], poly[3], poly[0], poly[1]],
        kind,
        tone,
        height: plan2.height,
        axis: wide ? 0 : 1
      });
      occupied.push([start, end]);
      yard(center - 1.25, center + 1.25, near, short - 0.8, YARDS.stone, "walk");
    }
    let since = 0, section = 0;
    for (const [start, end] of [...occupied, [long, long]]) {
      const length = start - since, courts = Math.ceil(length / 35), step = length / courts;
      for (let i = 0; i < courts && step >= 5; i++) {
        const from = since + i * step, inset = Math.max(1.1, (step - 22) * 0.5);
        const surface = surfaces[section++ % surfaces.length] ?? "garden";
        yard(from + inset, from + step - inset, 1.6, short - 3.9, YARDS[surface]);
      }
      since = end;
    }
    yard(1.3, long - 1.3, short - 2.9, short - 0.8, YARDS.stone, "walk");
    if (appearance.estateEntry) {
      const end = wide ? frame.P(0.5, 1 - 1.7 / short) : frame.P(1 - 1.7 / short, 1 - 1.7 / long);
      const q = pathQuad(Array.from(appearance.estateEntry), end, 1.2, 0.28);
      if (q && !roofs.some((r) => polysOverlap(q, r.poly))) yards.push({ poly: q, kind: YARDS.stone, estateLink: true });
    }
    return { roofs, yards, walls: [] };
  }
  function buildInstitutionKit(variant, frame, footprint2, appearance) {
    if (Math.max(frame.W, frame.D) > Math.min(frame.W, frame.D) * 3.2) return narrowInstitution(variant, frame, footprint2, appearance);
    const context = { ...appearance, width: frame.W, depth: frame.D };
    const roofs = [], yards = [], walls = [];
    const rect = (l, t, r, b) => frame.R(l, r, t, b);
    const fits2 = (q) => q.every((v, i) => i % 2 || pointInPoly(v, q[i + 1], footprint2));
    const paths = [];
    const hasRoof = (q) => roofs.some((r) => polysOverlap(q, r.poly));
    const builder = {
      roof(l, t, r, b, form, height = 2, axis = 0) {
        if ((r - l) * frame.W < 1.6 || (b - t) * frame.D < 1.6) return;
        const q = rect(l, t, r, b);
        if (!fits2(q) || hasRoof(q)) return;
        const [kind, tone] = roofStyle(form, context);
        const poly = area(q) > 0 ? q : [q[6], q[7], q[4], q[5], q[2], q[3], q[0], q[1]];
        roofs.push({ poly, kind, tone, height, axis });
      },
      court(l, t, r, b, surface) {
        if (r <= l || b <= t) return;
        const q = rect(l, t, r, b);
        if (!fits2(q)) return;
        const raised = surface === "terrace" || surface === "steps";
        yards.push({ poly: q, kind: raised ? YARDS.stone : YARDS[surface], surface: raised ? surface : void 0 });
      },
      wall(u0, v0, u1, v1) {
        const a = frame.P(u0, v0), b = frame.P(u1, v1);
        if (pointInPoly(a[0], a[1], footprint2) && pointInPoly(b[0], b[1], footprint2))
          walls.push([...a, ...b]);
      },
      path(u0, v0, u1, v1, width = 3) {
        const a = frame.P(u0, v0), b = frame.P(u1, v1);
        const entry = v0 > 0.95;
        const span = appearance.civicGround && entry ? Math.max(width, 3.1) : width;
        const half = Math.min(span, frame.W * 0.14, frame.D * 0.14) / 2;
        const lip = appearance.civicGround ? Math.min(.36, half * .32) : appearance.estateEntry ? .25 : 0;
        const poly = pathQuad(a, b, half, lip);
        if (poly && fits2(poly)) paths.push({ poly, a, b, entry, half });
      }
    };
    if (appearance.mainPalace) builder.court(0.035, 0.055, 0.965, 0.955, "earth");
    variant.build(builder, context);
    if (appearance.mainPalace) {
      for (const roof2 of roofs.filter((r) => r.height >= 4)) {
        const q = roof2.poly, ux = q[2] - q[0], uy = q[3] - q[1], vx = q[6] - q[0], vy = q[7] - q[1];
        const a = Math.hypot(ux, uy), b = Math.hypot(vx, vy);
        for (const [step, kind] of [[2.2, 3], [1.05, YARDS.stone]]) {
          const dx = ux / a * step, dy = uy / a * step, ex = vx / b * step, ey = vy / b * step;
          const base = [
            q[0] - dx - ex,
            q[1] - dy - ey,
            q[2] + dx - ex,
            q[3] + dy - ey,
            q[4] + dx + ex,
            q[5] + dy + ey,
            q[6] - dx + ex,
            q[7] - dy + ey
          ];
          if (fits2(base)) yards.push({ poly: base, kind });
        }
      }
    }
    const clear = paths.filter((p) => !hasRoof(p.poly));
    if (appearance.estateEntry) {
      const from = Array.from(appearance.estateEntry), connected = [];
      const entries = clear.filter((p) => p.entry).sort((x, y) => Math.hypot(x.a[0] - from[0], x.a[1] - from[1]) - Math.hypot(y.a[0] - from[0], y.a[1] - from[1]));
      for (const entry of entries) {
        const link = pathQuad(from, entry.a, entry.half, 0.35);
        if (link && hasRoof(link)) continue;
        if (link) yards.push({ poly: link, kind: YARDS.stone, estateLink: true });
        connected.push(entry);
        break;
      }
      for (let i = 0; i < connected.length; i++) {
        const path = connected[i];
        for (const next of clear) if (!connected.includes(next) && polysOverlap(path.poly, next.poly)) connected.push(next);
      }
      for (const p of connected) yards.push({ poly: p.poly, kind: YARDS.stone });
    } else for (const p of clear) yards.push({ poly: p.poly, kind: YARDS.stone, surface: appearance.civicGround ? "walk" : void 0 });
    if (frame.W >= 31 && frame.D >= 38 && roofs.length) {
      const side = (context.seed & 1) === 0 ? 0.12 : 0.79, rear = (context.seed & 2) === 0 ? 0.18 : 0.6;
      const plot = rect(side, rear, side + 0.09, rear + 0.15);
      if (fits2(plot) && !hasRoof(plot) && !yards.some((y) => polysOverlap(y.poly, plot))) {
        if ((context.seed & 4) === 0) builder.court(side, rear, side + 0.09, rear + 0.15, "garden");
        else builder.roof(side, rear, side + 0.09, rear + 0.15, "shed", 1, 1);
      }
    }
    return { roofs, yards, walls, walks: appearance.civicGround ? paths : void 0 };
  }

  // 星球推演 · 城市生成器源码/src/sacred-kits.ts
  function roof(shape, plot, height, axis) {
    return (p) => p.roof(...plot, shape, height, axis);
  }
  function court(surface, plot) {
    return (p) => p.court(...plot, surface);
  }
  function approach(...points) {
    return (p) => {
      for (let i = 1; i < points.length; i++) p.path(...points[i - 1], ...points[i], 2.2);
    };
  }
  function enclosure(plot, gate = 0.5) {
    const [left, back, right, front] = plot;
    const opening = Math.min(0.1, (right - left) * 0.18);
    return (p) => {
      p.wall(left, front, left, back);
      p.wall(left, back, right, back);
      p.wall(right, back, right, front);
      if (gate - opening > left) p.wall(left, front, gate - opening, front);
      if (gate + opening < right) p.wall(gate + opening, front, right, front);
    };
  }
  function steps(left, right, back, front) {
    return (p) => {
      p.court(left, back, right, front, "steps");
    };
  }
  function kit(name, features, options = {}) {
    return { name, ...options, build(p, ctx) {
      for (const feature of features) feature(p, ctx);
    } };
  }
  var hall = (plot, height = 4, axis = 0) => roof("hall", plot, height, axis);
  var wing = (plot, axis = 1) => roof("wing", plot, 2, axis);
  var tower = (plot, height = 7) => roof("tower", plot, height);
  var dome = (plot, height = 5) => roof("dome", plot, height);
  var flat = (plot, axis = 0) => roof("flat", plot, 2, axis);
  var arcade = (plot, axis = 1) => roof("shed", plot, 1, axis);
  var stone = (plot) => court("stone", plot);
  var earth = (plot) => court("earth", plot);
  var garden = (plot) => court("garden", plot);
  var water = (plot) => court("water", plot);
  var fullEnclosure = enclosure([0.05, 0.06, 0.95, 0.96]);
  var temple = [
    kit("\u5355\u8FDB\u6708\u53F0\u9662", [
      fullEnclosure,
      hall([0.22, 0.17, 0.78, 0.43]),
      stone([0.18, 0.46, 0.82, 0.76]),
      steps(0.37, 0.63, 0.43, 0.52),
      garden([0.12, 0.77, 0.3, 0.88]),
      garden([0.7, 0.77, 0.88, 0.88]),
      approach([0.5, 0.98], [0.5, 0.54])
    ], { aspect: "compact" }),
    kit("\u4E24\u8FDB\u6CEE\u6C60\u8F74\u9662", [
      fullEnclosure,
      hall([0.26, 0.14, 0.74, 0.32]),
      wing([0.12, 0.34, 0.26, 0.57]),
      wing([0.74, 0.34, 0.88, 0.57]),
      stone([0.3, 0.35, 0.7, 0.56]),
      hall([0.35, 0.6, 0.65, 0.7], 2),
      water([0.34, 0.77, 0.66, 0.85]),
      approach([0.5, 0.98], [0.5, 0.92], [0.73, 0.89], [0.73, 0.58], [0.53, 0.53])
    ], { minWidth: 24, minDepth: 42, aspect: "deep" }),
    kit("\u793C\u6BBF\u4E0E\u4E66\u658B\u5E76\u9662", [
      fullEnclosure,
      hall([0.1, 0.17, 0.52, 0.4]),
      wing([0.68, 0.17, 0.87, 0.52]),
      wing([0.63, 0.61, 0.89, 0.74], 0),
      stone([0.12, 0.44, 0.51, 0.81]),
      garden([0.64, 0.41, 0.79, 0.6]),
      approach([0.5, 0.98], [0.54, 0.83], [0.31, 0.67]),
      approach([0.54, 0.83], [0.57, 0.55], [0.71, 0.54])
    ], { minWidth: 36, minDepth: 26, aspect: "wide" }),
    kit("\u4E09\u9762\u4E24\u5E91\u56F4\u9662", [
      fullEnclosure,
      hall([0.28, 0.13, 0.72, 0.33]),
      wing([0.12, 0.24, 0.26, 0.81]),
      wing([0.74, 0.24, 0.88, 0.81]),
      stone([0.29, 0.35, 0.71, 0.82]),
      approach([0.5, 0.98], [0.5, 0.35])
    ], { minWidth: 28, minDepth: 30 }),
    kit("\u53F0\u5730\u9519\u5C42\u793C\u9662", [
      fullEnclosure,
      hall([0.17, 0.12, 0.56, 0.29]),
      wing([0.67, 0.32, 0.87, 0.52], 0),
      stone([0.18, 0.3, 0.53, 0.42]),
      earth([0.34, 0.58, 0.82, 0.82]),
      steps(0.39, 0.6, 0.43, 0.58),
      approach([0.5, 0.98], [0.56, 0.75], [0.49, 0.6], [0.4, 0.33])
    ], { minWidth: 25, minDepth: 32, terrain: ["hill", "mountain", "valley"] })
  ];
  var shrine = [
    kit("\u8D34\u8857\u5355\u7960", [
      hall([0.18, 0.31, 0.78, 0.61], 3),
      stone([0.17, 0.62, 0.79, 0.91]),
      wing([0.11, 0.17, 0.36, 0.28], 0),
      approach([0.5, 0.98], [0.5, 0.62])
    ], { aspect: "compact" }),
    kit("\u620F\u53F0\u5BF9\u6BBF\u9662", [
      fullEnclosure,
      hall([0.23, 0.16, 0.77, 0.37], 3),
      wing([0.36, 0.75, 0.67, 0.88], 0),
      earth([0.19, 0.39, 0.81, 0.73]),
      approach([0.5, 0.98], [0.7, 0.93], [0.74, 0.71], [0.5, 0.44])
    ], { minWidth: 20, minDepth: 26, aspect: "deep" }),
    TownCivicGrounds.shrineCourt,
    kit("\u6CB3\u57E0\u767B\u9636\u5E99\u9662", [
      hall([0.22, 0.14, 0.72, 0.35], 3),
      wing([0.72, 0.43, 0.88, 0.69]),
      stone([0.2, 0.39, 0.71, 0.59]),
      steps(0.28, 0.69, 0.6, 0.85),
      approach([0.56, 0.97], [0.56, 0.85], [0.47, 0.53])
    ], { minWidth: 20, minDepth: 24, terrain: ["coast", "estuary", "river", "island", "lake"] }),
    kit("\u793E\u6811\u4FA7\u7F6E\u56F4\u9662", [
      fullEnclosure,
      hall([0.53, 0.2, 0.85, 0.5], 3),
      garden([0.12, 0.23, 0.43, 0.68]),
      earth([0.47, 0.51, 0.84, 0.82]),
      approach([0.5, 0.98], [0.55, 0.84], [0.64, 0.52])
    ], { minWidth: 19, minDepth: 19, aspect: "wide" })
  ];
  var buddhist = [
    kit("\u4F5B\u5854\u5C45\u524D\u5EAD", [
      fullEnclosure,
      hall([0.23, 0.16, 0.77, 0.34]),
      stone([0.19, 0.37, 0.81, 0.83]),
      tower([0.4, 0.58, 0.6, 0.73], 8),
      approach([0.5, 0.98], [0.72, 0.83], [0.72, 0.47], [0.53, 0.36])
    ]),
    kit("\u53CC\u5854\u5939\u4E3B\u8F74", [
      fullEnclosure,
      hall([0.26, 0.17, 0.74, 0.35]),
      tower([0.15, 0.55, 0.29, 0.72], 8),
      tower([0.71, 0.55, 0.85, 0.72], 8),
      stone([0.33, 0.38, 0.67, 0.84]),
      wing([0.21, 0.85, 0.35, 0.91], 0),
      wing([0.65, 0.85, 0.79, 0.91], 0),
      approach([0.5, 0.98], [0.5, 0.38])
    ], { minWidth: 31, minDepth: 29 }),
    kit("\u4E3B\u6BBF\u4E0E\u5854\u9662\u4FA7\u5E76", [
      fullEnclosure,
      hall([0.14, 0.16, 0.55, 0.42]),
      wing([0.64, 0.13, 0.87, 0.29], 0),
      tower([0.68, 0.4, 0.83, 0.56], 9),
      stone([0.15, 0.46, 0.56, 0.8]),
      garden([0.61, 0.32, 0.88, 0.75]),
      approach([0.5, 0.98], [0.5, 0.81], [0.35, 0.46]),
      approach([0.5, 0.81], [0.57, 0.75], [0.7, 0.65])
    ], { minWidth: 31, minDepth: 23, aspect: "wide" }),
    kit("\u5C71\u5730\u4E09\u8FDB\u4E32\u9662", [
      hall([0.23, 0.1, 0.76, 0.25]),
      wing([0.58, 0.4, 0.84, 0.53], 0),
      wing([0.13, 0.67, 0.39, 0.79], 0),
      stone([0.26, 0.27, 0.57, 0.39]),
      stone([0.4, 0.57, 0.72, 0.74]),
      steps(0.35, 0.55, 0.38, 0.57),
      approach([0.51, 0.98], [0.56, 0.74], [0.45, 0.57], [0.45, 0.28])
    ], { minWidth: 23, minDepth: 41, aspect: "deep", terrain: ["hill", "mountain", "valley"] }),
    kit("\u56DE\u5ECA\u56F4\u4E2D\u5EAD", [
      fullEnclosure,
      hall([0.29, 0.15, 0.71, 0.33]),
      arcade([0.15, 0.32, 0.25, 0.82]),
      arcade([0.75, 0.32, 0.85, 0.82]),
      arcade([0.25, 0.75, 0.39, 0.82], 0),
      arcade([0.61, 0.75, 0.75, 0.82], 0),
      garden([0.33, 0.44, 0.67, 0.66]),
      approach([0.5, 0.98], [0.58, 0.74], [0.7, 0.6], [0.53, 0.36])
    ], { minWidth: 30, minDepth: 29 })
  ];
  var daoist = [
    kit("\u4E09\u5408\u9662\u5355\u6BBF", [
      hall([0.2, 0.18, 0.8, 0.41]),
      wing([0.13, 0.45, 0.27, 0.76]),
      wing([0.73, 0.45, 0.87, 0.76]),
      stone([0.3, 0.44, 0.7, 0.8]),
      approach([0.5, 0.98], [0.5, 0.44])
    ], { aspect: "compact" }),
    kit("\u524D\u540E\u53CC\u6BBF", [
      fullEnclosure,
      hall([0.21, 0.15, 0.73, 0.32]),
      hall([0.34, 0.56, 0.74, 0.73], 3),
      garden([0.25, 0.37, 0.64, 0.52]),
      stone([0.28, 0.77, 0.81, 0.92]),
      approach([0.51, 0.98], [0.27, 0.87], [0.25, 0.56], [0.22, 0.37])
    ], { minWidth: 21, minDepth: 29, aspect: "deep" }),
    kit("\u4E3B\u9662\u4FA7\u63A5\u9759\u9662", [
      fullEnclosure,
      hall([0.14, 0.21, 0.58, 0.42]),
      wing([0.68, 0.13, 0.86, 0.31], 0),
      stone([0.14, 0.46, 0.58, 0.79]),
      garden([0.65, 0.35, 0.87, 0.7]),
      (p) => {
        p.wall(0.61, 0.13, 0.61, 0.75);
      },
      approach([0.5, 0.98], [0.49, 0.85], [0.36, 0.47]),
      approach([0.49, 0.85], [0.74, 0.82], [0.74, 0.74])
    ], { minWidth: 26, minDepth: 20, aspect: "wide" }),
    kit("\u5206\u53F0\u4E32\u8054\u6BBF\u9662", [
      hall([0.2, 0.13, 0.59, 0.28]),
      wing([0.57, 0.49, 0.83, 0.63], 0),
      earth([0.34, 0.7, 0.84, 0.88]),
      stone([0.21, 0.29, 0.55, 0.44]),
      steps(0.33, 0.52, 0.45, 0.68),
      approach([0.53, 0.98], [0.55, 0.81], [0.42, 0.67], [0.43, 0.3])
    ], { minWidth: 21, minDepth: 32, terrain: ["hill", "mountain", "valley"] }),
    kit("\u5D16\u80A9\u6298\u8F74\u6BBF\u9662", [
      enclosure([0.08, 0.08, 0.93, 0.94], 0.25),
      hall([0.53, 0.18, 0.86, 0.42]),
      wing([0.14, 0.2, 0.37, 0.34], 0),
      garden([0.13, 0.38, 0.36, 0.58]),
      stone([0.42, 0.47, 0.85, 0.69]),
      approach([0.25, 0.98], [0.25, 0.75], [0.63, 0.72], [0.68, 0.45])
    ], { minWidth: 27, minDepth: 22, terrain: ["hill", "mountain"] })
  ];
  var cathedral = [
    kit("\u957F\u4E2D\u6BBF\u914D\u897F\u5854", [
      hall([0.35, 0.15, 0.65, 0.67], 5, 1),
      tower([0.4, 0.68, 0.6, 0.79], 8),
      wing([0.22, 0.28, 0.33, 0.56]),
      wing([0.67, 0.28, 0.78, 0.56]),
      stone([0.21, 0.81, 0.79, 0.92]),
      approach([0.5, 0.98], [0.5, 0.8])
    ], { aspect: "deep" }),
    kit("\u53CC\u5854\u9762\u5BF9\u524D\u5EAD", [
      hall([0.32, 0.17, 0.68, 0.52], 5, 1),
      tower([0.22, 0.53, 0.4, 0.7], 9),
      tower([0.6, 0.53, 0.78, 0.7], 9),
      stone([0.19, 0.72, 0.81, 0.91]),
      approach([0.5, 0.99], [0.5, 0.55])
    ], { minWidth: 30, minDepth: 28 }),
    kit("\u5341\u5B57\u7FFC\u5ECA", [
      hall([0.39, 0.13, 0.61, 0.73], 5, 1),
      hall([0.16, 0.38, 0.37, 0.53], 4),
      hall([0.63, 0.38, 0.85, 0.53], 4),
      tower([0.63, 0.63, 0.76, 0.76]),
      stone([0.3, 0.78, 0.69, 0.91]),
      approach([0.5, 0.99], [0.5, 0.75])
    ], { minWidth: 29, minDepth: 27 }),
    kit("\u4FA7\u63A5\u56DE\u5ECA\u9662", [
      hall([0.2, 0.14, 0.43, 0.7], 5, 1),
      tower([0.11, 0.65, 0.19, 0.76]),
      arcade([0.52, 0.26, 0.63, 0.69]),
      arcade([0.81, 0.26, 0.9, 0.69]),
      arcade([0.64, 0.26, 0.8, 0.36], 0),
      garden([0.64, 0.37, 0.8, 0.68]),
      stone([0.18, 0.77, 0.81, 0.91]),
      approach([0.45, 0.98], [0.34, 0.83], [0.33, 0.72]),
      approach([0.34, 0.83], [0.72, 0.79], [0.72, 0.7])
    ], { minWidth: 40, minDepth: 31, aspect: "wide" }),
    kit("\u53F0\u5730\u9636\u524D\u5E7F\u573A", [
      hall([0.27, 0.14, 0.73, 0.48], 5, 1),
      tower([0.13, 0.44, 0.25, 0.6]),
      stone([0.17, 0.68, 0.83, 0.92]),
      steps(0.31, 0.69, 0.52, 0.7),
      garden([0.16, 0.17, 0.24, 0.4]),
      garden([0.76, 0.17, 0.86, 0.43]),
      approach([0.5, 0.98], [0.5, 0.5])
    ], { minWidth: 29, minDepth: 29, terrain: ["hill", "mountain", "valley"] })
  ];
  var church = [
    kit("\u5355\u6BBF\u4E0E\u5C71\u5899\u949F\u67B6", [
      hall([0.27, 0.19, 0.73, 0.64], 3, 1),
      tower([0.28, 0.65, 0.4, 0.72], 4),
      stone([0.28, 0.74, 0.73, 0.9]),
      approach([0.52, 0.98], [0.52, 0.66])
    ], { aspect: "compact" }),
    kit("\u524D\u5854\u77ED\u6BBF", [
      hall([0.23, 0.16, 0.77, 0.49], 3, 1),
      tower([0.4, 0.5, 0.6, 0.68], 6),
      earth([0.17, 0.7, 0.83, 0.93]),
      approach([0.5, 0.98], [0.5, 0.69])
    ], { minWidth: 14, minDepth: 19, aspect: "deep" }),
    kit("\u5DF7\u53E3\u4FA7\u5854\u6BBF", [
      hall([0.31, 0.18, 0.77, 0.65], 3, 1),
      tower([0.14, 0.49, 0.29, 0.68], 6),
      stone([0.19, 0.71, 0.81, 0.9]),
      approach([0.29, 0.98], [0.37, 0.82], [0.58, 0.69])
    ], { minWidth: 16, minDepth: 18 }),
    kit("\u4FA7\u63A5\u5C0F\u793C\u62DC\u5BA4", [
      hall([0.2, 0.14, 0.54, 0.68], 3, 1),
      wing([0.57, 0.31, 0.82, 0.57], 0),
      stone([0.18, 0.72, 0.82, 0.9]),
      approach([0.51, 0.98], [0.48, 0.79], [0.36, 0.7]),
      approach([0.48, 0.79], [0.71, 0.72], [0.71, 0.59])
    ], { minWidth: 18, minDepth: 22, aspect: "wide" }),
    kit("\u5893\u56ED\u4FA7\u95E8\u6559\u5802", [
      enclosure([0.07, 0.08, 0.93, 0.94], 0.74),
      hall([0.15, 0.16, 0.54, 0.61], 3, 1),
      tower([0.16, 0.63, 0.29, 0.76], 6),
      garden([0.61, 0.16, 0.89, 0.58]),
      approach([0.74, 0.98], [0.73, 0.71], [0.55, 0.69], [0.41, 0.63])
    ], { minWidth: 20, minDepth: 22 })
  ];
  var monastery = [
    kit("\u5355\u56DE\u5ECA\u4E2D\u5EAD", [
      fullEnclosure,
      hall([0.28, 0.11, 0.72, 0.31], 3),
      arcade([0.19, 0.33, 0.28, 0.77]),
      arcade([0.72, 0.33, 0.81, 0.77]),
      garden([0.32, 0.36, 0.68, 0.68]),
      arcade([0.29, 0.75, 0.43, 0.82], 0),
      arcade([0.57, 0.75, 0.71, 0.82], 0),
      approach([0.5, 0.98], [0.5, 0.72], [0.31, 0.7], [0.31, 0.33])
    ]),
    kit("\u6559\u52A1\u4E0E\u751F\u6D3B\u53CC\u9662", [
      fullEnclosure,
      hall([0.11, 0.12, 0.49, 0.35], 3),
      wing([0.58, 0.13, 0.86, 0.31], 0),
      arcade([0.12, 0.39, 0.21, 0.75]),
      wing([0.75, 0.37, 0.87, 0.76]),
      stone([0.24, 0.41, 0.44, 0.73]),
      garden([0.58, 0.4, 0.73, 0.73]),
      approach([0.51, 0.98], [0.51, 0.82], [0.35, 0.76], [0.34, 0.37]),
      approach([0.51, 0.82], [0.62, 0.78], [0.62, 0.72])
    ], { minWidth: 35, minDepth: 25, aspect: "wide" }),
    kit("\u987A\u5761\u957F\u6761\u4E32\u9662", [
      hall([0.25, 0.11, 0.68, 0.25], 3),
      wing([0.63, 0.34, 0.85, 0.55]),
      wing([0.15, 0.64, 0.34, 0.82]),
      stone([0.32, 0.28, 0.62, 0.4]),
      garden([0.42, 0.57, 0.8, 0.79]),
      steps(0.41, 0.57, 0.42, 0.56),
      approach([0.5, 0.98], [0.44, 0.86], [0.39, 0.64], [0.46, 0.52], [0.46, 0.27])
    ], { minWidth: 24, minDepth: 38, aspect: "deep", terrain: ["hill", "mountain", "valley"] }),
    kit("\u6559\u5802\u540E\u63A5\u83DC\u56ED", [
      fullEnclosure,
      hall([0.28, 0.46, 0.55, 0.8], 3, 1),
      tower([0.56, 0.73, 0.67, 0.83], 6),
      wing([0.71, 0.44, 0.86, 0.79]),
      garden([0.14, 0.13, 0.83, 0.38]),
      approach([0.48, 0.98], [0.69, 0.88], [0.69, 0.68], [0.61, 0.63], [0.61, 0.42], [0.58, 0.39])
    ], { minWidth: 25, minDepth: 31, aspect: "deep" }),
    kit("\u8F6C\u89D2\u6298\u5ECA\u8D34\u8857\u9662", [
      enclosure([0.08, 0.07, 0.92, 0.94], 0.26),
      hall([0.53, 0.12, 0.85, 0.36], 3),
      arcade([0.22, 0.14, 0.31, 0.6]),
      arcade([0.31, 0.14, 0.49, 0.24], 0),
      garden([0.34, 0.29, 0.52, 0.56]),
      wing([0.7, 0.57, 0.86, 0.81]),
      approach([0.26, 0.98], [0.27, 0.68], [0.57, 0.62], [0.64, 0.39])
    ], { minWidth: 29, minDepth: 27 })
  ];
  var jami = [
    kit("\u6A2A\u5411\u591A\u67F1\u5385", [
      fullEnclosure,
      flat([0.14, 0.13, 0.86, 0.4]),
      stone([0.2, 0.43, 0.8, 0.84]),
      tower([0.12, 0.63, 0.2, 0.75], 9),
      water([0.61, 0.57, 0.7, 0.65]),
      approach([0.5, 0.98], [0.5, 0.43])
    ], { aspect: "wide" }),
    kit("\u4E2D\u592E\u7A79\u9876\u5385", [
      fullEnclosure,
      dome([0.31, 0.12, 0.69, 0.48], 6),
      flat([0.16, 0.19, 0.3, 0.41], 1),
      flat([0.7, 0.19, 0.84, 0.41], 1),
      stone([0.28, 0.51, 0.73, 0.84]),
      tower([0.8, 0.67, 0.9, 0.79], 9),
      approach([0.5, 0.98], [0.5, 0.51])
    ], { minWidth: 25, minDepth: 26, aspect: "compact" }),
    kit("\u56F4\u5ECA\u5927\u5EAD\u9662", [
      fullEnclosure,
      flat([0.21, 0.13, 0.79, 0.31]),
      arcade([0.13, 0.32, 0.22, 0.82]),
      arcade([0.78, 0.32, 0.87, 0.82]),
      arcade([0.23, 0.76, 0.43, 0.84], 0),
      arcade([0.57, 0.76, 0.77, 0.84], 0),
      stone([0.25, 0.34, 0.75, 0.74]),
      water([0.47, 0.52, 0.56, 0.62]),
      tower([0.25, 0.855, 0.34, 0.935], 9),
      approach([0.5, 0.98], [0.51, 0.72], [0.59, 0.68], [0.59, 0.42])
    ], { minWidth: 34, minDepth: 32 }),
    kit("\u5230\u8FBE\u4E0E\u793C\u62DC\u53CC\u9662", [
      fullEnclosure,
      flat([0.22, 0.12, 0.76, 0.3]),
      stone([0.23, 0.32, 0.75, 0.49]),
      flat([0.16, 0.52, 0.37, 0.62]),
      flat([0.62, 0.52, 0.84, 0.62]),
      earth([0.24, 0.66, 0.75, 0.88]),
      tower([0.13, 0.7, 0.22, 0.81], 9),
      approach([0.5, 0.98], [0.5, 0.33])
    ], { minWidth: 29, minDepth: 42, aspect: "deep" }),
    kit("\u4FA7\u5854\u4E34\u524D\u8857\u5E7F\u573A", [
      enclosure([0.07, 0.08, 0.93, 0.94], 0.71),
      flat([0.17, 0.16, 0.7, 0.39]),
      tower([0.77, 0.44, 0.88, 0.58], 10),
      stone([0.15, 0.51, 0.74, 0.88]),
      water([0.29, 0.53, 0.41, 0.63]),
      approach([0.71, 0.98], [0.69, 0.73], [0.53, 0.55], [0.53, 0.42])
    ], { minWidth: 28, minDepth: 26 })
  ];
  var masjid = [
    kit("\u8D34\u5DF7\u793C\u62DC\u5BA4", [
      flat([0.19, 0.25, 0.81, 0.65]),
      stone([0.28, 0.68, 0.74, 0.9]),
      approach([0.5, 0.98], [0.5, 0.66])
    ], { aspect: "compact" }),
    kit("\u7EB5\u6DF1\u7A84\u9662", [
      enclosure([0.12, 0.08, 0.89, 0.96]),
      flat([0.2, 0.16, 0.79, 0.41]),
      stone([0.22, 0.45, 0.76, 0.87]),
      water([0.28, 0.64, 0.42, 0.75]),
      approach([0.51, 0.98], [0.53, 0.43])
    ], { minWidth: 14, minDepth: 22, aspect: "deep" }),
    kit("\u8F6C\u89D2\u4FA7\u95E8\u9662", [
      enclosure([0.08, 0.08, 0.93, 0.95], 0.78),
      flat([0.13, 0.16, 0.65, 0.46]),
      tower([0.7, 0.22, 0.85, 0.37], 6),
      stone([0.17, 0.49, 0.85, 0.81]),
      approach([0.78, 0.98], [0.76, 0.75], [0.46, 0.52])
    ], { minWidth: 16, minDepth: 18 }),
    kit("\u5355\u4FA7\u5ECA\u5EAD", [
      flat([0.2, 0.15, 0.74, 0.42]),
      arcade([0.13, 0.44, 0.29, 0.83]),
      stone([0.32, 0.46, 0.84, 0.86]),
      water([0.68, 0.65, 0.79, 0.76]),
      approach([0.57, 0.98], [0.53, 0.46])
    ], { minWidth: 17, minDepth: 18, aspect: "wide" }),
    kit("\u53F0\u5730\u767B\u9636\u5C0F\u9662", [
      dome([0.38, 0.14, 0.82, 0.45], 4),
      flat([0.16, 0.21, 0.34, 0.39]),
      stone([0.33, 0.48, 0.85, 0.65]),
      steps(0.38, 0.67, 0.65, 0.83),
      approach([0.36, 0.98], [0.51, 0.84], [0.52, 0.47])
    ], { minWidth: 17, minDepth: 22, terrain: ["hill", "mountain", "valley"] })
  ];
  var academy = [
    kit("\u524D\u8BB2\u5802\u540E\u8BFE\u820D", [
      fullEnclosure,
      hall([0.23, 0.55, 0.76, 0.72], 3),
      wing([0.13, 0.16, 0.38, 0.42]),
      wing([0.63, 0.16, 0.87, 0.42]),
      earth([0.25, 0.76, 0.75, 0.91]),
      approach([0.5, 0.98], [0.51, 0.76]),
      approach([0.51, 0.76], [0.8, 0.76], [0.8, 0.48], [0.51, 0.46])
    ]),
    TownCivicGrounds.academyCourts,
    kit("\u4E09\u9762\u8BFE\u820D\u56F4\u5EAD", [
      hall([0.26, 0.16, 0.74, 0.32], 3),
      wing([0.13, 0.32, 0.26, 0.79]),
      wing([0.74, 0.32, 0.87, 0.79]),
      garden([0.31, 0.39, 0.69, 0.73]),
      approach([0.5, 0.98], [0.53, 0.84], [0.71, 0.77], [0.71, 0.37], [0.57, 0.35])
    ], { minWidth: 24, minDepth: 25 }),
    kit("\u4E34\u8857\u95E8\u5385\u8F6C\u5165\u5185\u9662", [
      enclosure([0.07, 0.08, 0.93, 0.95], 0.27),
      hall([0.11, 0.69, 0.4, 0.82], 2),
      hall([0.55, 0.17, 0.86, 0.44], 3),
      wing([0.15, 0.2, 0.31, 0.57]),
      stone([0.45, 0.48, 0.83, 0.74]),
      approach([0.27, 0.98], [0.29, 0.88], [0.48, 0.87], [0.59, 0.58], [0.65, 0.46])
    ], { minWidth: 23, minDepth: 24 }),
    kit("\u53F0\u5730\u5206\u7EA7\u8BFE\u820D", [
      hall([0.19, 0.12, 0.59, 0.29], 3),
      wing([0.64, 0.41, 0.86, 0.6], 0),
      wing([0.14, 0.66, 0.32, 0.84]),
      stone([0.24, 0.31, 0.58, 0.44]),
      steps(0.36, 0.57, 0.45, 0.7),
      approach([0.53, 0.98], [0.56, 0.79], [0.48, 0.69], [0.45, 0.31])
    ], { minWidth: 22, minDepth: 31, terrain: ["hill", "mountain", "valley"] })
  ];
  var madrasa = [
    kit("\u5355\u4E2D\u5EAD\u5C0F\u6559\u5BA4", [
      fullEnclosure,
      flat([0.23, 0.14, 0.78, 0.31]),
      flat([0.15, 0.35, 0.26, 0.78], 1),
      flat([0.74, 0.35, 0.85, 0.78], 1),
      stone([0.29, 0.37, 0.71, 0.83]),
      water([0.58, 0.51, 0.68, 0.62]),
      approach([0.5, 0.98], [0.5, 0.35])
    ]),
    kit("\u5E76\u5217\u53CC\u6559\u5B66\u9662", [
      fullEnclosure,
      flat([0.13, 0.15, 0.44, 0.34]),
      flat([0.56, 0.15, 0.87, 0.34]),
      arcade([0.13, 0.34, 0.2, 0.76]),
      arcade([0.8, 0.34, 0.87, 0.76]),
      stone([0.23, 0.38, 0.44, 0.72]),
      stone([0.56, 0.38, 0.77, 0.72]),
      approach([0.5, 0.98], [0.5, 0.8], [0.34, 0.68], [0.34, 0.36]),
      approach([0.5, 0.8], [0.65, 0.68], [0.65, 0.36])
    ], { minWidth: 29, minDepth: 22, aspect: "wide" }),
    kit("\u6CBF\u8857\u957F\u9662", [
      flat([0.13, 0.12, 0.42, 0.84], 1),
      flat([0.6, 0.17, 0.84, 0.35], 0),
      flat([0.65, 0.6, 0.87, 0.77], 0),
      stone([0.45, 0.38, 0.82, 0.58]),
      approach([0.56, 0.98], [0.54, 0.72], [0.54, 0.47], [0.49, 0.28])
    ], { minWidth: 21, minDepth: 23, aspect: "deep" }),
    kit("\u793C\u62DC\u5802\u4FA7\u63A5\u6559\u5B66\u9662", [
      dome([0.64, 0.15, 0.88, 0.44], 4),
      flat([0.14, 0.13, 0.52, 0.32]),
      arcade([0.15, 0.35, 0.23, 0.72]),
      stone([0.25, 0.36, 0.54, 0.75]),
      approach([0.52, 0.98], [0.61, 0.8], [0.75, 0.66], [0.76, 0.46]),
      approach([0.61, 0.8], [0.41, 0.68], [0.38, 0.35])
    ], { minWidth: 24, minDepth: 24 }),
    kit("\u6559\u5B66\u4E0E\u4F4F\u820D\u4E32\u9662", [
      fullEnclosure,
      flat([0.22, 0.14, 0.72, 0.27]),
      flat([0.16, 0.64, 0.37, 0.84], 1),
      flat([0.63, 0.64, 0.84, 0.84], 1),
      garden([0.24, 0.31, 0.69, 0.5]),
      stone([0.39, 0.65, 0.61, 0.86]),
      arcade([0.2, 0.53, 0.43, 0.6], 0),
      arcade([0.57, 0.53, 0.8, 0.6], 0),
      approach([0.5, 0.98], [0.5, 0.64], [0.55, 0.48], [0.55, 0.3])
    ], { minWidth: 26, minDepth: 34, aspect: "deep" })
  ];
  var faithSanctuary = [
    kit("\u957F\u8F74\u6BBF\u796D", [
      fullEnclosure,
      hall([0.23, 0.14, 0.77, 0.41], 5),
      steps(0.35, 0.65, 0.42, 0.52),
      stone([0.19, 0.53, 0.81, 0.85]),
      wing([0.12, 0.25, 0.22, 0.48]),
      wing([0.78, 0.25, 0.88, 0.48]),
      approach([0.5, 0.98], [0.5, 0.54])
    ], { aspect: "deep" }),
    kit("\u9732\u5929\u575B\u53F0", [
      enclosure([0.08, 0.06, 0.92, 0.95]),
      earth([0.15, 0.16, 0.84, 0.83]),
      stone([0.32, 0.24, 0.68, 0.55]),
      steps(0.42, 0.58, 0.56, 0.74),
      wing([0.16, 0.18, 0.28, 0.36]),
      wing([0.72, 0.18, 0.84, 0.36]),
      approach([0.5, 0.98], [0.5, 0.75])
    ], { minWidth: 17, minDepth: 17, aspect: "compact" }),
    kit("\u5723\u6797\u56F4\u575B", [
      enclosure([0.08, 0.08, 0.92, 0.95], 0.33),
      garden([0.14, 0.18, 0.36, 0.69]),
      garden([0.69, 0.14, 0.86, 0.79]),
      stone([0.45, 0.29, 0.65, 0.5]),
      wing([0.46, 0.17, 0.63, 0.26], 0),
      approach([0.33, 0.98], [0.33, 0.81], [0.54, 0.72], [0.54, 0.51])
    ], { minWidth: 19, minDepth: 20 }),
    kit("\u89C2\u8C61\u53F0\u5EAD", [
      flat([0.33, 0.14, 0.69, 0.37]),
      dome([0.42, 0.39, 0.61, 0.54], 5),
      steps(0.32, 0.71, 0.55, 0.72),
      stone([0.25, 0.74, 0.81, 0.92]),
      tower([0.75, 0.22, 0.87, 0.37]),
      approach([0.53, 0.98], [0.54, 0.73])
    ], { minWidth: 20, minDepth: 24, terrain: ["hill", "mountain", "plateau", "plain"] }),
    TownCivicGrounds.waterCourt
  ];
  var sacredKits = {
    temple,
    shrine,
    buddhist,
    daoist,
    cathedral,
    church,
    monastery,
    jami,
    masjid,
    academy,
    madrasa,
    "faith-sanctuary": faithSanctuary
  };

  // 星球推演 · 城市生成器源码/src/service-kits.ts
  var hall2 = (r, height = 3, axis = 0) => [r, "hall", height, axis];
  var wing2 = (r, axis = 0) => [r, "wing", 2, axis];
  var shed = (r, axis = 0) => [r, "shed", 1, axis];
  var stone2 = (r) => [r, "stone"];
  var earth2 = (r) => [r, "earth"];
  var lawn = (r) => [r, "lawn"];
  var garden2 = (r) => [r, "garden"];
  var water2 = (r) => [r, "water"];
  function plan(name, roofs, courts, routes, options = {}) {
    const { walls = [], annex, ...fit } = options;
    return {
      name,
      ...fit,
      build(p, ctx) {
        for (const [bounds, surface] of courts) p.court(...bounds, surface);
        const passageWidth = Math.min(3, Math.min(ctx.width, ctx.depth) * 0.09);
        for (const route of routes) {
          for (let i = 1; i < route.length; i++) p.path(...route[i - 1], ...route[i], passageWidth);
        }
        for (const [bounds, form, height, axis] of roofs) p.roof(...bounds, form, height, axis);
        for (const wall of walls) p.wall(...wall);
        if (annex) {
          const [addition, ground] = annex;
          const [bounds, form, height, axis] = addition;
          const [l, t, r, b] = bounds;
          if (ctx.seed % 3 !== 0 && (r - l) * ctx.width >= 4 && (b - t) * ctx.depth >= 3) {
            p.roof(...bounds, form, height, axis);
          } else {
            const [yard, surface] = ground;
            p.court(...yard, surface);
          }
        }
      }
    };
  }
  var barracks = [
    plan("\u8DEF\u8FB9\u5355\u5217\u8425\u820D", [
      wing2([0.1, 0.16, 0.35, 0.42]),
      wing2([0.4, 0.16, 0.62, 0.42]),
      wing2([0.67, 0.16, 0.9, 0.42])
    ], [earth2([0.13, 0.49, 0.88, 0.85])], [
      [[0.5, 0.98], [0.5, 0.84]]
    ], { annex: [shed([0.75, 0.7, 0.88, 0.83]), stone2([0.73, 0.7, 0.9, 0.85])] }),
    plan("\u4E24\u5217\u5939\u6821\u573A", [
      wing2([0.1, 0.14, 0.29, 0.85], 1),
      wing2([0.71, 0.14, 0.9, 0.85], 1),
      hall2([0.38, 0.11, 0.62, 0.24], 2)
    ], [earth2([0.33, 0.3, 0.67, 0.86])], [
      [[0.5, 0.98], [0.5, 0.83]]
    ], { minWidth: 19, minDepth: 22, aspect: "deep" }),
    plan("\u4E09\u9762\u56F4\u5408\u6821\u573A", [
      hall2([0.14, 0.09, 0.86, 0.26]),
      wing2([0.09, 0.32, 0.25, 0.9], 1),
      wing2([0.75, 0.32, 0.91, 0.9], 1),
      shed([0.26, 0.71, 0.36, 0.84], 1)
    ], [earth2([0.3, 0.31, 0.7, 0.86])], [
      [[0.5, 0.98], [0.5, 0.82]]
    ], { minWidth: 24, minDepth: 24, aspect: "compact", walls: [[0.1, 0.93, 0.37, 0.93], [0.63, 0.93, 0.9, 0.93]] }),
    plan("\u524D\u8425\u820D\u540E\u5907\u54C1\u9662", [
      wing2([0.09, 0.49, 0.35, 0.87], 1),
      wing2([0.65, 0.49, 0.91, 0.87], 1),
      hall2([0.15, 0.1, 0.54, 0.27], 2),
      shed([0.64, 0.11, 0.88, 0.26])
    ], [earth2([0.14, 0.3, 0.86, 0.45]), stone2([0.39, 0.5, 0.6, 0.88])], [
      [[0.5, 0.98], [0.5, 0.41]],
      [[0.5, 0.4], [0.25, 0.4]]
    ], { minWidth: 23, minDepth: 28, aspect: "deep", walls: [[0.13, 0.46, 0.37, 0.46], [0.63, 0.46, 0.88, 0.46]] }),
    plan("\u5C71\u5761\u591A\u53F0\u8425\u820D", [
      wing2([0.11, 0.1, 0.62, 0.26]),
      wing2([0.4, 0.42, 0.89, 0.59]),
      hall2([0.1, 0.71, 0.36, 0.87], 2)
    ], [earth2([0.14, 0.31, 0.86, 0.4]), earth2([0.12, 0.61, 0.83, 0.69]), stone2([0.42, 0.76, 0.72, 0.88])], [
      [[0.5, 0.98], [0.5, 0.78], [0.44, 0.74], [0.44, 0.64], [0.24, 0.64], [0.22, 0.35], [0.46, 0.35]]
    ], { minWidth: 22, minDepth: 31, terrain: ["hill", "mountain", "pass"], walls: [[0.09, 0.41, 0.16, 0.41], [0.3, 0.41, 0.9, 0.41], [0.1, 0.69, 0.37, 0.69], [0.51, 0.69, 0.9, 0.69]] })
  ];
  var arsenal = [
    plan("\u5355\u5E93\u4E0E\u503C\u5B88\u95E8\u623F", [
      hall2([0.15, 0.12, 0.85, 0.43], 3),
      wing2([0.1, 0.73, 0.28, 0.87])
    ], [earth2([0.16, 0.49, 0.84, 0.87])], [
      [[0.5, 0.98], [0.5, 0.75], [0.5, 0.49]]
    ], { annex: [shed([0.72, 0.69, 0.87, 0.82]), stone2([0.71, 0.68, 0.88, 0.83])] }),
    plan("\u53CC\u5E93\u5E76\u5217\u5939\u9A8C\u6536\u5EAD", [
      hall2([0.1, 0.17, 0.34, 0.79], 3, 1),
      hall2([0.66, 0.17, 0.9, 0.79], 3, 1),
      wing2([0.4, 0.12, 0.6, 0.26])
    ], [earth2([0.37, 0.31, 0.63, 0.87])], [
      [[0.5, 0.98], [0.5, 0.84], [0.5, 0.46]]
    ], { minWidth: 21, minDepth: 20, aspect: "deep" }),
    plan("\u524D\u9A8C\u6536\u540E\u5B58\u653E", [
      wing2([0.1, 0.65, 0.27, 0.87], 1),
      wing2([0.73, 0.65, 0.9, 0.87], 1),
      hall2([0.1, 0.1, 0.54, 0.38], 3),
      hall2([0.61, 0.08, 0.9, 0.4], 3, 1)
    ], [stone2([0.3, 0.58, 0.71, 0.89]), earth2([0.13, 0.42, 0.87, 0.56])], [
      [[0.5, 0.98], [0.5, 0.56], [0.59, 0.46], [0.59, 0.41]]
    ], { minWidth: 22, minDepth: 27, walls: [[0.11, 0.55, 0.38, 0.55], [0.64, 0.55, 0.89, 0.55]] }),
    plan("\u8D34\u5899\u5206\u6BB5\u4ED3\u6392", [
      hall2([0.09, 0.1, 0.9, 0.29], 3),
      wing2([0.09, 0.34, 0.28, 0.56], 1),
      wing2([0.09, 0.63, 0.28, 0.86], 1),
      shed([0.77, 0.7, 0.89, 0.86], 1)
    ], [earth2([0.32, 0.36, 0.87, 0.86])], [
      [[0.5, 0.98], [0.5, 0.58], [0.62, 0.43], [0.62, 0.34]]
    ], { minWidth: 19, minDepth: 27, aspect: "deep", walls: [[0.065, 0.095, 0.065, 0.93], [0.07, 0.075, 0.93, 0.075]] }),
    plan("\u4E24\u5957\u72EC\u7ACB\u56F4\u9662", [
      hall2([0.1, 0.12, 0.4, 0.4], 3),
      hall2([0.61, 0.13, 0.89, 0.4], 3),
      wing2([0.1, 0.48, 0.22, 0.73], 1),
      wing2([0.78, 0.48, 0.9, 0.73], 1),
      shed([0.12, 0.77, 0.3, 0.88]),
      shed([0.69, 0.77, 0.87, 0.88])
    ], [earth2([0.23, 0.44, 0.42, 0.74]), stone2([0.57, 0.46, 0.77, 0.73])], [
      [[0.5, 0.98], [0.5, 0.64]],
      [[0.31, 0.64], [0.7, 0.64]]
    ], { minWidth: 30, minDepth: 25, aspect: "wide", walls: [[0.46, 0.1, 0.46, 0.56], [0.54, 0.1, 0.54, 0.56], [0.46, 0.72, 0.46, 0.89], [0.54, 0.72, 0.54, 0.89]] })
  ];
  var granary = [
    plan("\u4E00\u6392\u4ED3\u5ED2\u5411\u8857", [
      hall2([0.1, 0.23, 0.34, 0.58], 2),
      hall2([0.39, 0.23, 0.62, 0.58], 2),
      hall2([0.67, 0.23, 0.9, 0.58], 2)
    ], [earth2([0.14, 0.64, 0.86, 0.87])], [
      [[0.5, 0.98], [0.5, 0.73]],
      [[0.24, 0.72], [0.76, 0.72]]
    ], { annex: [shed([0.74, 0.76, 0.9, 0.88]), stone2([0.73, 0.75, 0.91, 0.89])] }),
    plan("\u53CC\u6392\u5939\u8FD0\u9053", [
      wing2([0.1, 0.16, 0.31, 0.42], 1),
      wing2([0.1, 0.48, 0.31, 0.83], 1),
      wing2([0.67, 0.12, 0.89, 0.39], 1),
      wing2([0.67, 0.44, 0.89, 0.84], 1)
    ], [earth2([0.35, 0.14, 0.63, 0.9])], [
      [[0.5, 0.98], [0.5, 0.21]]
    ], { minWidth: 16, minDepth: 20, aspect: "deep" }),
    plan("\u56F4\u88C5\u5378\u9662", [
      hall2([0.11, 0.09, 0.41, 0.29], 2),
      hall2([0.48, 0.09, 0.89, 0.29], 2),
      wing2([0.09, 0.35, 0.27, 0.83], 1),
      wing2([0.73, 0.36, 0.91, 0.82], 1)
    ], [earth2([0.31, 0.34, 0.69, 0.85])], [
      [[0.5, 0.98], [0.5, 0.81], [0.5, 0.39]]
    ], { minWidth: 22, minDepth: 22, aspect: "compact", walls: [[0.09, 0.92, 0.36, 0.92], [0.64, 0.92, 0.91, 0.92]] }),
    plan("\u5173\u57CE\u8D34\u5899\u5206\u4ED3", [
      hall2([0.08, 0.08, 0.36, 0.26], 2),
      hall2([0.08, 0.33, 0.36, 0.51], 2),
      hall2([0.08, 0.58, 0.36, 0.79], 2),
      shed([0.72, 0.65, 0.9, 0.81])
    ], [stone2([0.4, 0.12, 0.67, 0.87]), earth2([0.69, 0.16, 0.88, 0.57])], [
      [[0.5, 0.98], [0.5, 0.18]],
      [[0.52, 0.47], [0.75, 0.47]]
    ], { minWidth: 17, minDepth: 24, aspect: "deep", terrain: ["pass", "valley"], walls: [[0.06, 0.09, 0.06, 0.9]] }),
    plan("\u53F0\u5730\u5206\u7EA7\u5206\u4ED3", [
      wing2([0.1, 0.12, 0.31, 0.33]),
      hall2([0.58, 0.11, 0.87, 0.32], 2),
      hall2([0.38, 0.55, 0.89, 0.76], 2),
      shed([0.1, 0.79, 0.24, 0.9])
    ], [earth2([0.33, 0.16, 0.56, 0.38]), earth2([0.09, 0.42, 0.89, 0.51]), stone2([0.38, 0.8, 0.87, 0.92])], [
      [[0.54, 0.98], [0.54, 0.9], [0.3, 0.9], [0.3, 0.48], [0.46, 0.47], [0.46, 0.31]]
    ], { minWidth: 24, minDepth: 25, terrain: ["hill", "mountain", "pass"], walls: [[0.09, 0.52, 0.23, 0.52], [0.37, 0.52, 0.91, 0.52]] })
  ];
  var warehouse = [
    plan("\u5355\u5217\u4E34\u8857\u4ED3\u623F", [
      hall2([0.1, 0.21, 0.31, 0.54], 3, 1),
      hall2([0.37, 0.16, 0.62, 0.54], 3, 1),
      hall2([0.68, 0.24, 0.89, 0.54], 3, 1)
    ], [stone2([0.1, 0.58, 0.89, 0.86])], [
      [[0.5, 0.98], [0.5, 0.7]],
      [[0.21, 0.7], [0.8, 0.7]]
    ], { annex: [shed([0.73, 0.79, 0.89, 0.9]), earth2([0.72, 0.78, 0.9, 0.91])] }),
    plan("\u4E24\u7FFC\u56F4\u4E2D\u95F4\u88C5\u5378\u9662", [
      hall2([0.09, 0.18, 0.32, 0.78], 3, 1),
      hall2([0.7, 0.13, 0.91, 0.81], 3, 1),
      shed([0.35, 0.13, 0.63, 0.24])
    ], [earth2([0.35, 0.29, 0.67, 0.88])], [
      [[0.5, 0.98], [0.5, 0.32]]
    ], { minWidth: 20, minDepth: 22, aspect: "compact" }),
    plan("\u8857\u5DF7\u53CC\u95E8\u8D2F\u901A\u4ED3\u573A", [
      hall2([0.11, 0.13, 0.39, 0.75], 3, 1),
      hall2([0.61, 0.25, 0.9, 0.88], 3, 1),
      shed([0.11, 0.79, 0.31, 0.89]),
      shed([0.65, 0.1, 0.87, 0.19])
    ], [stone2([0.42, 0.04, 0.58, 0.97])], [
      [[0.5, 0.98], [0.5, 0.045]]
    ], { minWidth: 19, minDepth: 26, aspect: "deep" }),
    plan("\u6CBF\u5CB8\u5206\u6CCA\u4F4D\u4ED3\u6392", [
      hall2([0.11, 0.26, 0.32, 0.62], 3, 1),
      hall2([0.4, 0.19, 0.61, 0.57], 3, 1),
      hall2([0.69, 0.28, 0.89, 0.63], 3, 1),
      shed([0.72, 0.77, 0.9, 0.88])
    ], [
      stone2([0.1, 0.68, 0.9, 0.91]),
      earth2([0.11, 0.07, 0.88, 0.18]),
      stone2([0.334, 0.17, 0.386, 0.73]),
      stone2([0.623, 0.18, 0.677, 0.74])
    ], [
      [[0.5, 0.98], [0.5, 0.8], [0.36, 0.8], [0.36, 0.13], [0.22, 0.13]],
      [[0.5, 0.8], [0.65, 0.8], [0.65, 0.14], [0.78, 0.14]]
    ], { minWidth: 29, minDepth: 23, aspect: "wide", terrain: ["coast", "river", "estuary", "lake"] }),
    plan("\u6E2F\u540E\u6298\u8F74\u4ED3\u573A", [
      hall2([0.11, 0.1, 0.88, 0.3], 3),
      hall2([0.11, 0.37, 0.37, 0.72], 3, 1),
      shed([0.72, 0.56, 0.88, 0.83], 1),
      wing2([0.12, 0.78, 0.32, 0.91])
    ], [earth2([0.42, 0.33, 0.88, 0.52]), stone2([0.43, 0.54, 0.68, 0.88])], [
      [[0.5, 0.98], [0.5, 0.64], [0.58, 0.45], [0.78, 0.45]]
    ], { minWidth: 22, minDepth: 25, terrain: ["coast", "estuary", "river"] })
  ];
  var guild = [
    plan("\u4E34\u8857\u5927\u5385\u63A5\u540E\u9662", [
      hall2([0.13, 0.64, 0.53, 0.85]),
      wing2([0.12, 0.13, 0.63, 0.29]),
      wing2([0.74, 0.21, 0.88, 0.59], 1)
    ], [stone2([0.21, 0.36, 0.68, 0.59]), garden2([0.13, 0.41, 0.27, 0.56])], [
      [[0.53, 0.98], [0.53, 0.92], [0.65, 0.89], [0.65, 0.56], [0.45, 0.49]]
    ], { annex: [shed([0.73, 0.72, 0.87, 0.88]), garden2([0.71, 0.7, 0.88, 0.88])] }),
    plan("\u6B63\u5385\u4E0E\u5BA2\u9662\u5E76\u5217", [
      hall2([0.12, 0.25, 0.43, 0.6]),
      wing2([0.66, 0.14, 0.89, 0.32]),
      wing2([0.72, 0.43, 0.91, 0.76], 1),
      shed([0.17, 0.11, 0.4, 0.21])
    ], [stone2([0.45, 0.26, 0.68, 0.78]), lawn([0.15, 0.66, 0.4, 0.85])], [
      [[0.5, 0.98], [0.55, 0.69], [0.56, 0.43]]
    ], { minWidth: 20, minDepth: 20, aspect: "wide" }),
    plan("\u7A84\u5DF7\u4E32\u8054\u4E24\u9662", [
      wing2([0.12, 0.12, 0.71, 0.28]),
      hall2([0.28, 0.47, 0.91, 0.59])
    ], [stone2([0.24, 0.67, 0.87, 0.87]), garden2([0.25, 0.32, 0.86, 0.43])], [
      [[0.51, 0.98], [0.51, 0.81], [0.18, 0.78], [0.18, 0.39], [0.33, 0.36]]
    ], { minWidth: 15, minDepth: 25, aspect: "deep" }),
    plan("\u8F6C\u89D2\u6298\u5165\u56F4\u9662", [
      hall2([0.11, 0.14, 0.87, 0.31]),
      wing2([0.1, 0.37, 0.29, 0.8], 1),
      wing2([0.74, 0.4, 0.9, 0.71], 1)
    ], [stone2([0.33, 0.38, 0.7, 0.76]), garden2([0.35, 0.58, 0.49, 0.72])], [
      [[0.53, 0.98], [0.53, 0.92], [0.72, 0.89], [0.69, 0.78], [0.54, 0.67]]
    ], { minWidth: 20, minDepth: 23, walls: [[0.12, 0.85, 0.4, 0.85], [0.79, 0.85, 0.91, 0.85]] }),
    plan("\u5761\u5730\u524D\u5385\u540E\u5BA2\u820D", [
      hall2([0.47, 0.63, 0.84, 0.85]),
      wing2([0.12, 0.14, 0.58, 0.33]),
      wing2([0.7, 0.16, 0.87, 0.36], 1)
    ], [lawn([0.15, 0.44, 0.88, 0.58]), stone2([0.15, 0.66, 0.43, 0.87])], [
      [[0.49, 0.98], [0.49, 0.92], [0.34, 0.89], [0.32, 0.74], [0.32, 0.54], [0.51, 0.5], [0.52, 0.4]]
    ], { minWidth: 22, minDepth: 23, terrain: ["hill", "mountain", "valley"], walls: [[0.09, 0.61, 0.24, 0.61], [0.4, 0.61, 0.9, 0.61]] })
  ];
  var guildhall = [
    plan("\u4E34\u5E7F\u573A\u5927\u4F1A\u5385", [
      hall2([0.14, 0.23, 0.87, 0.55], 4),
      wing2([0.12, 0.09, 0.58, 0.19])
    ], [stone2([0.11, 0.59, 0.89, 0.91])], [
      [[0.5, 0.98], [0.5, 0.63]]
    ], { annex: [shed([0.7, 0.1, 0.86, 0.19]), lawn([0.69, 0.09, 0.87, 0.2])] }),
    plan("\u524D\u8BAE\u4E8B\u540E\u4F5C\u574A", [
      hall2([0.3, 0.57, 0.85, 0.76], 4),
      wing2([0.12, 0.11, 0.48, 0.3]),
      shed([0.54, 0.1, 0.88, 0.28])
    ], [earth2([0.29, 0.35, 0.87, 0.52]), stone2([0.36, 0.8, 0.86, 0.91])], [
      [[0.5, 0.98], [0.5, 0.88], [0.17, 0.88], [0.17, 0.49], [0.54, 0.43]]
    ], { minWidth: 22, minDepth: 25, aspect: "deep" }),
    plan("\u4EA4\u6613\u4E0E\u5907\u8D27\u5E76\u9662", [
      hall2([0.1, 0.2, 0.42, 0.56], 3, 1),
      wing2([0.62, 0.12, 0.89, 0.36]),
      shed([0.74, 0.41, 0.9, 0.66], 1)
    ], [stone2([0.12, 0.62, 0.46, 0.87]), earth2([0.57, 0.44, 0.71, 0.85])], [
      [[0.5, 0.98], [0.5, 0.64]],
      [[0.28, 0.73], [0.66, 0.73]]
    ], { minWidth: 22, minDepth: 22, aspect: "wide" }),
    plan("\u53CC\u4E34\u8857\u5165\u53E3\u89D2\u9662", [
      hall2([0.11, 0.11, 0.55, 0.32], 4),
      wing2([0.7, 0.17, 0.9, 0.44], 1),
      wing2([0.14, 0.39, 0.3, 0.78], 1)
    ], [stone2([0.36, 0.39, 0.83, 0.86]), lawn([0.58, 0.49, 0.77, 0.61])], [
      [[0.5, 0.98], [0.5, 0.71], [0.61, 0.69], [0.94, 0.7]],
      [[0.5, 0.71], [0.5, 0.36]]
    ], { minWidth: 23, minDepth: 21, aspect: "compact" }),
    plan("\u56F4\u56DE\u5ECA\u5C0F\u4F5C\u573A", [
      hall2([0.14, 0.12, 0.86, 0.28], 3),
      shed([0.13, 0.36, 0.24, 0.71], 1),
      shed([0.76, 0.36, 0.87, 0.71], 1),
      wing2([0.14, 0.78, 0.38, 0.89]),
      wing2([0.64, 0.78, 0.86, 0.89])
    ], [earth2([0.29, 0.34, 0.72, 0.75]), stone2([0.4, 0.79, 0.61, 0.91])], [
      [[0.51, 0.98], [0.51, 0.66]]
    ], { minWidth: 24, minDepth: 22, aspect: "compact" })
  ];
  var caravanserai = [
    plan("\u5355\u95E8\u5927\u56F4\u9662", [
      hall2([0.11, 0.1, 0.89, 0.24], 2),
      wing2([0.11, 0.3, 0.25, 0.82], 1),
      wing2([0.75, 0.3, 0.89, 0.82], 1)
    ], [earth2([0.28, 0.28, 0.72, 0.89]), water2([0.33, 0.34, 0.4, 0.41])], [
      [[0.5, 0.98], [0.5, 0.53]]
    ], { walls: [[0.12, 0.88, 0.38, 0.88], [0.62, 0.88, 0.88, 0.88]], annex: [shed([0.61, 0.73, 0.72, 0.83]), stone2([0.6, 0.72, 0.73, 0.84])] }),
    plan("\u524D\u5378\u8D27\u540E\u4F4F\u5BA2\u53CC\u9662", [
      hall2([0.14, 0.09, 0.86, 0.23], 2),
      wing2([0.12, 0.29, 0.28, 0.51], 1),
      wing2([0.72, 0.29, 0.88, 0.51], 1),
      shed([0.13, 0.68, 0.32, 0.86], 1),
      shed([0.69, 0.68, 0.88, 0.86], 1)
    ], [stone2([0.33, 0.28, 0.67, 0.51]), earth2([0.34, 0.61, 0.66, 0.89])], [
      [[0.5, 0.98], [0.5, 0.47]]
    ], { minWidth: 22, minDepth: 29, aspect: "deep", walls: [[0.12, 0.56, 0.37, 0.56], [0.63, 0.56, 0.88, 0.56]] }),
    plan("\u4E24\u7FFC\u9A6C\u53A9\u5939\u5185\u5EAD", [
      wing2([0.09, 0.18, 0.29, 0.83], 1),
      wing2([0.71, 0.18, 0.91, 0.83], 1),
      hall2([0.33, 0.13, 0.66, 0.29], 3)
    ], [earth2([0.34, 0.33, 0.66, 0.88]), water2([0.34, 0.43, 0.39, 0.58]), stone2([0.61, 0.68, 0.67, 0.85])], [
      [[0.5, 0.98], [0.5, 0.42]]
    ], { minWidth: 22, minDepth: 22, aspect: "wide" }),
    plan("\u53CC\u95E8\u7A7F\u884C\u9662", [
      wing2([0.11, 0.13, 0.36, 0.44], 1),
      wing2([0.11, 0.48, 0.36, 0.87], 1),
      wing2([0.66, 0.13, 0.9, 0.54], 1),
      shed([0.67, 0.62, 0.9, 0.87], 1)
    ], [earth2([0.4, 0.04, 0.62, 0.96]), water2([0.59, 0.36, 0.63, 0.44])], [
      [[0.5, 0.98], [0.5, 0.04]]
    ], { minWidth: 23, minDepth: 28, aspect: "deep", walls: [[0.11, 0.91, 0.37, 0.91], [0.64, 0.91, 0.89, 0.91], [0.12, 0.08, 0.36, 0.08], [0.64, 0.08, 0.89, 0.08]] }),
    plan("\u6CBF\u5761\u5206\u53F0\u5BA2\u9662", [
      hall2([0.11, 0.11, 0.57, 0.28], 2),
      wing2([0.71, 0.12, 0.88, 0.38], 1),
      wing2([0.12, 0.64, 0.3, 0.86], 1),
      shed([0.73, 0.65, 0.9, 0.89], 1)
    ], [stone2([0.14, 0.32, 0.67, 0.51]), earth2([0.36, 0.59, 0.69, 0.91]), water2([0.18, 0.36, 0.24, 0.43])], [
      [[0.5, 0.98], [0.5, 0.67], [0.63, 0.62], [0.63, 0.45], [0.41, 0.44]]
    ], { minWidth: 24, minDepth: 27, terrain: ["hill", "valley", "mountain"], walls: [[0.1, 0.55, 0.49, 0.55], [0.73, 0.55, 0.91, 0.55]] })
  ];
  var bath = (r) => [r, "dome", 3, 0];
  var hammam = [
    plan("\u4E34\u8857\u77ED\u8FDB\u6DF1\u6D74\u7EC4", [
      hall2([0.13, 0.43, 0.48, 0.7], 2),
      bath([0.52, 0.2, 0.83, 0.49]),
      [[0.6, 0.54, 0.87, 0.72], "flat", 2]
    ], [stone2([0.17, 0.73, 0.86, 0.89]), water2([0.21, 0.24, 0.37, 0.4])], [
      [[0.5, 0.98], [0.5, 0.78], [0.36, 0.77]]
    ], { aspect: "wide" }),
    plan("\u5165\u53E3\u4E0E\u6D74\u5BA4\u4E32\u5217", [
      wing2([0.12, 0.65, 0.37, 0.85]),
      bath([0.38, 0.34, 0.85, 0.57]),
      bath([0.42, 0.11, 0.72, 0.29]),
      shed([0.12, 0.11, 0.28, 0.39], 1)
    ], [stone2([0.41, 0.63, 0.83, 0.86]), water2([0.16, 0.45, 0.31, 0.56])], [
      [[0.5, 0.98], [0.5, 0.74], [0.48, 0.61], [0.37, 0.61]]
    ], { minWidth: 16, minDepth: 23, aspect: "deep" }),
    plan("\u4E24\u7EC4\u6D74\u5BA4\u5171\u7528\u66F4\u8863\u9662", [
      bath([0.12, 0.23, 0.36, 0.53]),
      bath([0.66, 0.24, 0.89, 0.53]),
      hall2([0.39, 0.12, 0.61, 0.26], 2),
      wing2([0.14, 0.65, 0.36, 0.84], 1),
      wing2([0.67, 0.65, 0.88, 0.83], 1)
    ], [stone2([0.39, 0.3, 0.61, 0.89]), water2([0.46, 0.34, 0.55, 0.45])], [
      [[0.5, 0.98], [0.5, 0.59]],
      [[0.28, 0.59], [0.73, 0.59]]
    ], { minWidth: 22, minDepth: 18, aspect: "wide" }),
    plan("\u6298\u89D2\u5165\u53E3\u4FA7\u63A5\u6D74\u5EAD", [
      hall2([0.1, 0.62, 0.33, 0.83], 2),
      bath([0.17, 0.16, 0.44, 0.39]),
      bath([0.53, 0.17, 0.86, 0.4]),
      wing2([0.72, 0.5, 0.89, 0.72], 1)
    ], [stone2([0.38, 0.48, 0.65, 0.85]), water2([0.5, 0.51, 0.61, 0.63])], [
      [[0.51, 0.98], [0.49, 0.81], [0.38, 0.79], [0.38, 0.53], [0.43, 0.46], [0.67, 0.46]]
    ], { minWidth: 19, minDepth: 21, aspect: "compact" }),
    plan("\u53F0\u5730\u9AD8\u4F4E\u6D74\u5BA4\u7FA4", [
      bath([0.1, 0.12, 0.39, 0.39]),
      bath([0.64, 0.14, 0.88, 0.38]),
      hall2([0.62, 0.63, 0.88, 0.83], 2),
      wing2([0.11, 0.62, 0.29, 0.88], 1)
    ], [stone2([0.36, 0.63, 0.58, 0.89]), stone2([0.12, 0.43, 0.88, 0.52]), water2([0.46, 0.19, 0.58, 0.36])], [
      [[0.49, 0.98], [0.49, 0.68], [0.46, 0.48], [0.33, 0.48]]
    ], { minWidth: 23, minDepth: 25, terrain: ["hill", "valley", "mountain"], walls: [[0.09, 0.57, 0.34, 0.57], [0.59, 0.57, 0.91, 0.57]] })
  ];
  var hospital = [
    plan("\u5355\u5385\u9644\u5C0F\u4F4F\u820D", [
      hall2([0.18, 0.17, 0.84, 0.43]),
      wing2([0.13, 0.52, 0.33, 0.86], 1)
    ], [garden2([0.59, 0.52, 0.87, 0.84]), stone2([0.38, 0.52, 0.57, 0.88])], [
      [[0.49, 0.98], [0.49, 0.49]]
    ], { annex: [shed([0.67, 0.68, 0.84, 0.83]), lawn([0.65, 0.66, 0.85, 0.84])] }),
    plan("\u4E24\u6392\u5BDD\u820D\u5939\u9662", [
      wing2([0.11, 0.24, 0.32, 0.87], 1),
      wing2([0.68, 0.23, 0.89, 0.87], 1),
      hall2([0.33, 0.1, 0.66, 0.25])
    ], [garden2([0.36, 0.31, 0.6, 0.79]), stone2([0.42, 0.8, 0.59, 0.91])], [
      [[0.5, 0.98], [0.5, 0.77]],
      [[0.37, 0.82], [0.63, 0.82]]
    ], { minWidth: 21, minDepth: 19, aspect: "wide" }),
    plan("\u524D\u63A5\u5F85\u540E\u4F4F\u820D", [
      hall2([0.28, 0.65, 0.67, 0.82]),
      wing2([0.12, 0.15, 0.33, 0.45], 1),
      wing2([0.63, 0.17, 0.87, 0.44], 1)
    ], [garden2([0.37, 0.2, 0.59, 0.45]), lawn([0.15, 0.48, 0.87, 0.61])], [
      [[0.51, 0.98], [0.51, 0.88], [0.76, 0.88], [0.76, 0.57], [0.53, 0.53]]
    ], { minWidth: 20, minDepth: 23, aspect: "deep" }),
    plan("\u4E24\u9662\u5206\u63A5\u5F85\u4E0E\u708A\u4E8B", [
      hall2([0.12, 0.55, 0.37, 0.76]),
      wing2([0.13, 0.11, 0.39, 0.3]),
      wing2([0.67, 0.13, 0.89, 0.35], 1),
      shed([0.7, 0.69, 0.88, 0.86], 1)
    ], [stone2([0.39, 0.53, 0.62, 0.87]), earth2([0.55, 0.38, 0.86, 0.58]), garden2([0.15, 0.34, 0.41, 0.51])], [
      [[0.5, 0.98], [0.5, 0.66], [0.51, 0.47], [0.7, 0.47]]
    ], { minWidth: 22, minDepth: 21, walls: [[0.51, 0.31, 0.51, 0.42], [0.51, 0.52, 0.51, 0.64]] }),
    plan("\u987A\u5761\u4E32\u8054\u9662\u820D", [
      wing2([0.13, 0.11, 0.66, 0.27]),
      wing2([0.59, 0.43, 0.88, 0.62]),
      hall2([0.13, 0.69, 0.39, 0.85], 3)
    ], [garden2([0.12, 0.32, 0.67, 0.39]), garden2([0.12, 0.44, 0.54, 0.6]), stone2([0.44, 0.69, 0.87, 0.88])], [
      [[0.5, 0.98], [0.5, 0.76], [0.46, 0.66], [0.37, 0.6], [0.37, 0.55], [0.56, 0.38], [0.5, 0.32]]
    ], { minWidth: 24, minDepth: 28, terrain: ["hill", "mountain", "valley"], walls: [[0.09, 0.65, 0.25, 0.65], [0.51, 0.65, 0.89, 0.65], [0.1, 0.41, 0.43, 0.41], [0.63, 0.41, 0.9, 0.41]] })
  ];
  var serviceKits = {
    barracks,
    arsenal,
    granary,
    warehouse,
    guild,
    guildhall,
    caravanserai,
    hammam,
    hospital
  };

  // 星球推演 · 城市生成器源码/src/seat-kits.ts
  var civicSeatKits = {
    yamen: [
      { name: "\u4E34\u8857\u4E00\u8FDB\u5C0F\u7F72", build(p) {
        p.roof(0.18, 0.13, 0.82, 0.4, "hall", 3);
        p.roof(0.09, 0.47, 0.28, 0.76, "wing", 2, 1);
        p.court(0.28, 0.43, 0.8, 0.88, "stone");
        p.path(0.5, 0.98, 0.5, 0.42);
      } },
      { name: "\u524D\u7F72\u540E\u5B85", aspect: "deep", minDepth: 28, build(p) {
        p.roof(0.22, 0.11, 0.72, 0.29, "wing", 2);
        p.roof(0.16, 0.43, 0.84, 0.6, "hall", 4);
        p.roof(0.09, 0.3, 0.22, 0.39, "shed");
        p.roof(0.77, 0.64, 0.91, 0.87, "wing", 2, 1);
        p.court(0.26, 0.3, 0.77, 0.41, "garden");
        p.court(0.22, 0.63, 0.76, 0.91, "stone");
        p.path(0.5, 0.98, 0.5, 0.61);
      } },
      { name: "\u5DE6\u53F3\u5206\u7F72\u53CC\u9662", aspect: "wide", minWidth: 33, build(p) {
        p.roof(0.1, 0.17, 0.43, 0.36, "hall", 3);
        p.roof(0.55, 0.2, 0.9, 0.39, "hall", 3);
        p.roof(0.2, 0.51, 0.32, 0.72, "wing", 2, 1);
        p.roof(0.74, 0.55, 0.86, 0.76, "wing", 2, 1);
        p.court(0.1, 0.4, 0.41, 0.83, "stone");
        p.court(0.59, 0.43, 0.9, 0.81, "earth");
        p.path(0.5, 0.98, 0.5, 0.35);
        p.path(0.28, 0.84, 0.73, 0.84);
        p.wall(0.49, 0.11, 0.49, 0.32);
      } },
      { name: "\u6CBF\u4FA7\u8857\u6298\u8FDB\u5E9C\u7F72", minWidth: 24, minDepth: 27, build(p) {
        p.roof(0.12, 0.17, 0.64, 0.37, "hall", 4);
        p.roof(0.74, 0.15, 0.89, 0.5, "wing", 2, 1);
        p.roof(0.12, 0.61, 0.26, 0.84, "wing", 2, 1);
        p.court(0.3, 0.43, 0.78, 0.66, "stone");
        p.path(0.65, 0.97, 0.65, 0.58);
        p.path(0.65, 0.58, 0.39, 0.58);
        p.path(0.39, 0.58, 0.39, 0.38);
      } },
      { name: "\u5761\u5730\u5206\u53F0\u7F72\u9662", terrain: ["hill", "mountain", "valley", "pass"], aspect: "deep", minDepth: 34, build(p) {
        p.roof(0.22, 0.15, 0.82, 0.32, "hall", 4);
        p.roof(0.1, 0.52, 0.34, 0.68, "wing", 2);
        p.roof(0.64, 0.63, 0.88, 0.79, "shed", 2);
        p.court(0.18, 0.35, 0.88, 0.49, "stone");
        p.court(0.2, 0.69, 0.61, 0.87, "earth");
        p.path(0.5, 0.97, 0.5, 0.33, 4);
        p.wall(0.1, 0.5, 0.45, 0.5);
        p.wall(0.55, 0.5, 0.9, 0.5);
      } }
    ],
    townhall: [
      { name: "\u5E7F\u573A\u8FB9\u5ECA\u5385", aspect: "wide", build(p) {
        p.roof(0.14, 0.16, 0.85, 0.49, "hall", 4);
        p.roof(0.08, 0.55, 0.27, 0.75, "wing", 2);
        p.court(0.29, 0.52, 0.89, 0.93, "stone");
        p.path(0.5, 0.98, 0.5, 0.51);
      } },
      { name: "\u8857\u89D2\u4E3B\u5385\u4E0E\u4FA7\u5854", aspect: "compact", minWidth: 22, build(p) {
        p.roof(0.12, 0.17, 0.6, 0.56, "hall", 4, 1);
        p.roof(0.66, 0.57, 0.86, 0.78, "tower", 5);
        p.roof(0.65, 0.22, 0.88, 0.42, "wing", 2);
        p.court(0.3, 0.6, 0.64, 0.91, "stone");
        p.path(0.5, 0.97, 0.39, 0.58);
      } },
      { name: "\u5BA1\u8BAE\u5385\u4E0E\u529E\u4E8B\u9662", minWidth: 30, build(p) {
        p.roof(0.09, 0.15, 0.42, 0.66, "hall", 4, 1);
        p.roof(0.59, 0.19, 0.88, 0.36, "wing", 3);
        p.roof(0.74, 0.44, 0.89, 0.65, "wing", 2, 1);
        p.court(0.5, 0.39, 0.72, 0.72, "lawn");
        p.path(0.56, 0.98, 0.56, 0.38);
      } },
      { name: "\u8D2F\u901A\u8857\u5DF7\u53CC\u95E8\u5385", aspect: "deep", minDepth: 29, build(p) {
        p.roof(0.14, 0.26, 0.43, 0.76, "hall", 4, 1);
        p.roof(0.61, 0.18, 0.89, 0.43, "wing", 2);
        p.roof(0.61, 0.55, 0.89, 0.81, "wing", 2);
        p.court(0.46, 0.43, 0.59, 0.69, "stone");
        p.path(0.52, 0.98, 0.52, 0.04, 5);
      } },
      { name: "\u9AD8\u9636\u8BAE\u4E8B\u5385", terrain: ["hill", "valley"], minDepth: 26, build(p) {
        p.roof(0.18, 0.14, 0.81, 0.41, "hall", 5);
        p.roof(0.1, 0.57, 0.3, 0.74, "wing", 2);
        p.court(0.21, 0.45, 0.82, 0.56, "stone");
        p.court(0.32, 0.64, 0.86, 0.91, "earth");
        p.path(0.51, 0.98, 0.51, 0.42, 4);
        p.wall(0.12, 0.59, 0.44, 0.59);
        p.wall(0.57, 0.59, 0.88, 0.59);
      } }
    ]
  };
  var seatForms = {
    palace: [
      { name: "\u5355\u8F74\u524D\u671D\u540E\u5BDD", aspect: "deep" },
      { name: "\u53CC\u8F74\u793C\u9662\u4E0E\u653F\u52A1\u9662", aspect: "wide", minWidth: 44 },
      { name: "\u5C42\u53E0\u53F0\u5730\u5BAB\u533A", terrain: ["hill", "valley", "mountain"], minDepth: 38 },
      { name: "\u4E34\u6C34\u504F\u8F74\u5BAB\u82D1", terrain: ["river", "coast", "estuary", "lake"], minWidth: 32 },
      { name: "\u65E7\u57CE\u591A\u9662\u76F8\u63A5", aspect: "compact", minWidth: 34, minDepth: 32 }
    ],
    "palace-wing": [
      { name: "\u5355\u9662\u5BF9\u5802" },
      { name: "\u524D\u540E\u53CC\u9662", aspect: "deep", minDepth: 27 },
      { name: "\u5DE6\u53F3\u5E76\u9662", aspect: "wide", minWidth: 26 },
      { name: "\u5ECA\u63A5\u6298\u89D2\u9662", minWidth: 22 },
      { name: "\u9519\u53F0\u4E32\u9662", terrain: ["hill", "valley", "mountain"], minDepth: 30 }
    ],
    castle: [
      { name: "\u7D27\u51D1\u4E3B\u5854\u5BE8\u9662", aspect: "compact" },
      { name: "\u524D\u5916\u9662\u540E\u5185\u5821", minDepth: 26 },
      { name: "\u5761\u810A\u591A\u9662\u4E32\u8054", aspect: "deep", terrain: ["hill", "mountain", "pass"], minDepth: 32 },
      { name: "\u53F0\u5730\u6298\u7EBF\u4E32\u9662", terrain: ["hill", "valley", "mountain"], minDepth: 29 },
      { name: "\u6C34\u5CB8\u504F\u8F74\u53CC\u5165\u53E3\u5821", aspect: "wide", terrain: ["river", "estuary", "coast"], minWidth: 27 }
    ]
  };
  var wardNames = {
    forecourt: ["\u76F4\u8F74\u957F\u5EAD", "\u4E24\u7FFC\u77ED\u5ECA", "\u6A2A\u5EAD\u63A5\u6BBF", "\u4E8C\u7EA7\u53F0\u524D\u5EAD"],
    office: ["\u6B63\u5802\u52A0\u4E00\u7FFC", "\u53CC\u7FFC\u529E\u4E8B\u9662", "\u6848\u724D\u5E76\u9662", "\u6298\u8FDB\u7F72\u9662"],
    guard: ["\u5355\u4FA7\u8425\u623F", "\u53CC\u8425\u5939\u9662", "\u6298\u89D2\u5206\u8425", "\u524D\u503C\u5B88\u540E\u8425\u820D"],
    residence: ["\u5355\u9662\u5BF9\u5802", "\u4F1A\u5BA2\u4E0E\u8D77\u5C45\u53CC\u9662", "\u4EB2\u65CF\u5E76\u9662", "\u5ECA\u63A5\u53F0\u5730\u5185\u5EF7"],
    service: ["\u4ED3\u5ED2\u56F4\u9662", "\u4ED3\u53A8\u5E76\u9662", "\u7A7F\u884C\u540E\u52E4\u9662", "\u8D34\u5899\u5206\u6BB5\u5E93\u9662"],
    garden: ["\u5BF9\u5F84\u5C0F\u56ED", "\u56DE\u6E38\u6797\u9662", "\u4FA7\u4EAD\u6C34\u5EAD", "\u987A\u5761\u4E32\u56ED"]
  };
  var palaceWingForms = Object.fromEntries(
    Object.entries(wardNames).map(([use, names]) => ["wing-" + use, names.map((name, i) => ({
      name,
      minWidth: i ? 21 : void 0,
      minDepth: i ? 22 : void 0
    }))])
  );

  // 星球推演 · 城市生成器源码/src/castle-grounds.ts
  var PLANS = [
    { axis: 0.54, hall: 0.53, back: 0.24, throat: 0.66, mirror: false },
    { axis: 0.55, hall: 0.62, back: 0.3, throat: 0.63, mirror: true },
    { axis: 0.51, hall: 0.55, back: 0.35, throat: 0.69, mirror: false },
    { axis: 0.59, hall: 0.63, back: 0.24, throat: 0.59, mirror: false },
    { axis: 0.52, hall: 0.58, back: 0.3, throat: 0.67, mirror: true }
  ];
  function strip(a, b, width) {
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    if (length < 0.1) return null;
    const tx = dx / length, ty = dy / length, nx = -ty * width * 0.5, ny = tx * width * 0.5;
    return [
      a[0] - tx * 0.15 + nx,
      a[1] - ty * 0.15 + ny,
      b[0] + tx * 0.15 + nx,
      b[1] + ty * 0.15 + ny,
      b[0] + tx * 0.15 - nx,
      b[1] + ty * 0.15 - ny,
      a[0] - tx * 0.15 - nx,
      a[1] - ty * 0.15 - ny
    ];
  }
  // Courtyard paving and roof access share the gate's connected pavement network.
  function finishCastleWalks(gate, boundary, frame, site, roofs, yards, walls, lanes, sidePassage) {
    const bounds = (poly) => {
      let l = Infinity,
        t = Infinity,
        r = -Infinity,
        b = -Infinity;
      for (let i = 0; i < poly.length; i += 2) {
        l = Math.min(l, poly[i]);
        r = Math.max(r, poly[i]);
        t = Math.min(t, poly[i + 1]);
        b = Math.max(b, poly[i + 1]);
      }
      return [l, t, r, b];
    };
    const overlaps = (a, b, margin = 0) =>
      a[2] + margin >= b[0] && b[2] + margin >= a[0] && a[3] + margin >= b[1] && b[3] + margin >= a[1];
    const obstacle = (poly) => ({ poly, box: bounds(poly) });
    const blocked = roofs
      .map((r) => r.poly)
      .concat(yards.filter((y) => y.kind === 4).map((y) => y.poly))
      .map(obstacle);
    const fences = walls.map(obstacle);
    const safe = (q) => {
      if (!q) return false;
      const box = bounds(q);
      for (let i = 0; i < q.length; i += 2) {
        const j = (i + 2) % q.length;
        if (
          !pointInPoly(q[i], q[i + 1], boundary) ||
          !pointInPoly((q[i] + q[j]) * 0.5, (q[i + 1] + q[j + 1]) * 0.5, boundary)
        )
          return false;
      }
      return (
        !blocked.some((o) => overlaps(box, o.box) && polysOverlap(q, o.poly, 0)) &&
        !fences.some((o) => overlaps(box, o.box, 0.25) && distPolySeg(q, ...o.poly) < 0.25) &&
        (!site || site.polyDry(q, 0.15, 4))
      );
    };
    const mid = (q, i, j) => [(q[i] + q[j]) / 2, (q[i + 1] + q[j + 1]) / 2];
    const stroke = (q) => ({ poly: q, box: bounds(q), a: mid(q, 0, 6), b: mid(q, 2, 4) });
    const distance = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const on = (p, s) => {
      const x = s.b[0] - s.a[0],
        y = s.b[1] - s.a[1];
      const t = Math.max(0, Math.min(1, ((p[0] - s.a[0]) * x + (p[1] - s.a[1]) * y) / (x * x + y * y || 1)));
      return [s.a[0] + x * t, s.a[1] + y * t];
    };
    const touches = (s, t) =>
      overlaps(s.box, t.box, 0.18) &&
      (polysOverlap(s.poly, t.poly, 0) ||
        distPolySeg(s.poly, ...t.a, ...t.b) < 0.18 ||
        distPolySeg(t.poly, ...s.a, ...s.b) < 0.18);
    const available = lanes.filter(safe).map(stroke),
      network = [],
      pending = available.slice();
    // Every retained spur must be reachable from the street-side landing.
    function flood() {
      for (let i = pending.length - 1; i >= 0; i--) {
        const s = pending[i];
        if (distPolySeg(s.poly, ...gate, ...gate) < 0.35 || network.some((t) => touches(s, t))) {
          network.push(s);
          pending.splice(i, 1);
          i = pending.length;
        }
      }
    }
    flood();
    const maxLink = Math.min(105, Math.max(15, Math.sqrt(Math.abs(area(boundary))) * 0.48));
    function connect(stops, width) {
      // The final short leg approaches a facade squarely. Check its entire width.
      const candidates = [];
      for (const [target, door] of stops) {
        const foot = door && distance(target, door) > 0.15 ? strip(target, door, width) : null;
        if (foot && !safe(foot)) continue;
        const ways = network.length ? network : [{ a: gate, b: gate }];
        const nearest = [];
        for (const s of ways) {
          const start = on(target, s),
            d = distance(target, start);
          if (d <= maxLink) nearest.push({ start, target, foot, d });
        }
        nearest.sort((a, b) => a.d - b.d);
        candidates.push(...nearest.slice(0, 5));
      }
      candidates.sort((a, b) => a.d - b.d);
      for (const { start, target, foot, d } of candidates) {
        if (d < 0.25 && network.length) {
          if (foot) network.push(stroke(foot));
          return true;
        }
        const dx = target[0] - start[0],
          dy = target[1] - start[1];
        const along = dx * frame.rx + dy * frame.ry;
        const corners = [
          [start[0] + along * frame.rx, start[1] + along * frame.ry],
          [target[0] - along * frame.rx, target[1] - along * frame.ry]
        ];
        for (const vertices of [[start, target], ...corners.map((c) => [start, c, target])]) {
          const pieces = [];
          for (let i = 1; i < vertices.length; i++) {
            if (distance(vertices[i - 1], vertices[i]) < 0.12) continue;
            pieces.push(strip(vertices[i - 1], vertices[i], width));
          }
          if (!pieces.length || !pieces.every(safe)) continue;
          for (const q of pieces) network.push(stroke(q));
          if (foot) network.push(stroke(foot));
          return true;
        }
      }
      return false;
    }
    // Reconnect curtain walks and internal ward lanes before laying short paths to doors.
    for (const s of available) {
      if (!pending.includes(s)) continue;
      const to = [s.a, s.b, mid(s.poly, 0, 4)].map((p) => [p, null]);
      if (connect(to, 2.4)) flood();
    }
    const priority = ["entrance-porch", "great-hall", "keep", "residence", "chapel", "kitchen", "stable"];
    const rank = (r) => {
      const i = priority.indexOf(r.use);
      return i < 0 ? priority.length : i;
    };
    const unresolved = [];
    function connectRoof(roof, trySides = false) {
      const poly = roof.poly,
        stops = [],
        width = rank(roof) < 3 ? 2.65 : 1.85,
        sign = Math.sign(area(poly));
      const box = bounds(poly);
      if (network.some((s) => overlaps(s.box, box, 0.8) && distPolySeg(poly, ...s.a, ...s.b) < 0.26))
        return true;
      for (let i = 0; i < poly.length; i += 2) {
        const j = (i + 2) % poly.length,
          dx = poly[j] - poly[i],
          dy = poly[j + 1] - poly[i + 1],
          len = Math.hypot(dx, dy);
        if (len < width + 1) continue;
        const x = (dy * sign) / len,
          y = (-dx * sign) / len;
        for (const t of trySides && len > width * 3 ? [0.22, 0.5, 0.78] : [0.5]) {
          const p = [poly[i] + dx * t, poly[i + 1] + dy * t];
          stops.push([
            [p[0] + x * (width * 0.6 + 1), p[1] + y * (width * 0.6 + 1)],
            [p[0] + x * 0.22, p[1] + y * 0.22]
          ]);
        }
      }
      if (connect(stops, width)) return true;
      if (!trySides) return false;
      // In narrow wings the courtyard may be hidden behind a neighbouring roof.
      // Try the clear side of nearby building corners before adding a short approach.
      const w = 1.45,
        pivots = [];
      for (const o of blocked) {
        if (!overlaps(box, o.box, 30)) continue;
        const p = o.poly,
          sign = Math.sign(area(p));
        for (let i = 0; i < p.length; i += 2) {
          const prev = (i + p.length - 2) % p.length,
            next = (i + 2) % p.length;
          const ax = p[i] - p[prev],
            ay = p[i + 1] - p[prev + 1],
            bx = p[next] - p[i],
            by = p[next + 1] - p[i + 1];
          const al = Math.hypot(ax, ay),
            bl = Math.hypot(bx, by);
          if (al && bl)
            pivots.push([
              p[i] + (ay / al + by / bl) * sign * (w * 0.5 + 0.55),
              p[i + 1] - (ax / al + bx / bl) * sign * (w * 0.5 + 0.55)
            ]);
        }
      }
      const turns = [];
      for (const [target, door] of stops) {
        const foot = strip(target, door, w);
        if (!safe(foot)) continue;
        for (const pivot of pivots) {
          const d = distance(pivot, target);
          if (d < 0.8 || d > 34) continue;
          const end = strip(pivot, target, w);
          if (safe(end))
            turns.push({
              pivot,
              end,
              foot,
              d: d + Math.min(...network.map((s) => distance(on(pivot, s), pivot)))
            });
        }
      }
      turns.sort((a, b) => a.d - b.d);
      const tried = new Set();
      for (const turn of turns) {
        if (tried.has(turn.pivot)) continue;
        tried.add(turn.pivot);
        if (connect([[turn.pivot, null]], w)) {
          network.push(stroke(turn.end), stroke(turn.foot));
          return true;
        }
        if (tried.size >= 48) break;
      }
      return false;
    }
    for (const roof of roofs.slice().sort((a, b) => rank(a) - rank(b)))
      if (!connectRoof(roof)) unresolved.push(roof);
    for (const roof of unresolved) connectRoof(roof, true);
    flood();
    // A branch already on the same paved court needs no second strip of stones.
    const courtFloors = yards.filter((y) => y.kind === 5 || y.kind === 7).map((y) => y.poly);
    const designed = new Set(available.map((s) => s.poly));
    const walks = network
      .filter(
        (s) =>
          designed.has(s.poly) ||
          !courtFloors.some((q) => s.poly.every((x, i) => i % 2 || pointInPoly(x, s.poly[i + 1], q)))
      )
      .map((s) => ({ poly: s.poly, kind: 5, surface: "walk" }));
    return {
      roofs,
      yards: [...yards, ...walks],
      walls,
      sidePassage: network.some((s) => s.poly === sidePassage) ? sidePassage : undefined
    };
  }

  // Store the same gate aperture used by the wall painter and the walkable approach.
  function connectCastleGate(layout, block, fort, sideGate, site) {
    const seat = block.entry || block.gatePoint;
    const gates = (fort?.features || []).filter((f) => f.seatGate && f.access);
    const primary =
      seat &&
      gates.find(
        (f) =>
          Math.min(
            Math.hypot(f.access[4] - seat[0], f.access[5] - seat[1]),
            Math.hypot(f.x - seat[0], f.y - seat[1])
          ) < 0.25
      );
    const approaches = [
      primary || (block.seatAccess ? { access: block.seatAccess, s: 6 } : null),
      sideGate
    ].filter(Boolean);
    for (const gate of approaches) {
      const a = gate.access;
      const width = gate.passageWidth || Math.min(4.6, Math.max(2.2, gate.s * 0.36));
      const points = [a.slice(0, 2), a.slice(2, 4), a.slice(4, 6)];
      const approach = [strip(points[0], points[1], width), strip(points[1], points[2], width)].filter(Boolean);
      if (!approach.length || !approach.every((poly) => site.polyDry(poly, 0.15, 4))) continue;
      for (const poly of approach) layout.yards.push({ poly, kind: 5, surface: "walk", streetLink: true });
      if (!Number.isFinite(gate.x)) continue;
      gate.passageWidth = width;
      for (const wall of fort.walls) {
        if (wall.kind !== "citadel" && !block.stronghold) continue;
        for (let i = 2; i < wall.pts.length; i += 2) {
          if (distPtSeg(gate.x, gate.y, wall.pts[i - 2], wall.pts[i - 1], wall.pts[i], wall.pts[i + 1]) > 0.3)
            continue;
          wall.openings ||= [];
          if (!wall.openings.some((g) => g.edge === i / 2 - 1 && Math.hypot(g.x - gate.x, g.y - gate.y) < 0.25))
            wall.openings.push({ edge: i / 2 - 1, x: gate.x, y: gate.y, width });
        }
      }
    }
  }
  function lordSeatPlan(block, poly, F, wood, culture) {
    const roofs = [], yards = [], walls = [], lanes = [];
    const { W: W2, D } = F, variant = block.kitVariant ?? 0;
    const { axis, hall: hall3, back, throat, mirror } = PLANS[variant] ?? PLANS[0];
    const reflect = (u) => mirror ? 1 - u : u;
    const P2 = (u, v) => F.P(reflect(u), v);
    const rect = (l, r, t, b) => F.R(Math.min(reflect(l), reflect(r)), Math.max(reflect(l), reflect(r)), t, b);
    const origin = F.P(0, 0);
    const local = ([x, y]) => [reflect(((x - origin[0]) * F.rx + (y - origin[1]) * F.ry) / W2), ((x - origin[0]) * F.fx + (y - origin[1]) * F.fy) / D];
    const inside = (q) => q.every((x, i) => i % 2 || pointInPoly(x, q[i + 1], poly) && pointInPoly((x + q[(i + 2) % q.length]) * 0.5, (q[i + 1] + q[(i + 3) % q.length]) * 0.5, poly));
    const plot = (q, kind) => {
      if (Math.abs(area(q)) > 1 && inside(q)) yards.push({ poly: q, kind });
    };
    const court2 = (l, r, t, b, kind) => plot(rect(l, r, t, b), kind);
    const walk = (a, b, width) => {
      const q = strip(a, b, width);
      if (!q || !inside(q) || roofs.some((r) => polysOverlap(r.poly, q))) return;
      lanes.push(q);
      return q;
    };
    const mid = culture === "mideast", east = culture === "east";
    const principal = mid ? ROOF.flat : ROOF.hip, range = mid ? ROOF.flat : ROOF.gable;
    const masonry = wood ? 3 : mid ? 12 : 15, accent = east ? 8 : mid ? 12 : 10;
    const put = (q, use, kind, tone, height, axis2 = 0) => {
      if (Math.abs(area(q)) < 4 || !inside(q) || lanes.some((a) => polysOverlap(q, a)) || roofs.some((r) => polysOverlap(q, r.poly))) return false;
      if (area(q) < 0) q = [q[6], q[7], q[4], q[5], q[2], q[3], q[0], q[1]];
      roofs.push({ poly: q, use, kind, tone, height, axis: axis2 });
      return true;
    };
    const roof2 = (u, v, w, d, use, kind, tone, height) => {
      if (Math.min(w, d) < 2) return false;
      return put(F.RM(reflect(u), v, w, d), use, kind, tone, height, d > w ? 1 : 0);
    };
    const gate = block.entry ?? P2(0.5, 0.985);
    const small = Math.min(W2, D) < 54 || W2 * D < 4400;
    const approachWidth = Math.max(1.45, Math.min(7, W2 * 0.056, D * 0.08));
    if (small && Math.min(W2, D) < 14) {
      const wide2 = W2 >= D, long = wide2 ? W2 : D, short = wide2 ? D : W2;
      const [gu, gv] = local(gate), station = wide2 ? gu : gv;
      const side = station < 0.5 ? 1 : -1;
      const run = side > 0 ? (1 - station) * long : station * long;
      const len = Math.min(25, long * 0.67, Math.max(long * 0.34, run - 2.4));
      const depth2 = Math.min(10, short - 0.65, len * 0.75);
      const center = side > 0 ? 0.98 - len / (2 * long) : 0.02 + len / (2 * long);
      const at2 = (s) => wide2 ? P2(s, 0.5) : P2(0.5, s);
      const u = wide2 ? center : 0.5, v = wide2 ? 0.5 : center;
      roof2(u, v, wide2 ? len : depth2, wide2 ? depth2 : len, "great-hall", principal, accent, 4);
      court2(0.015, 0.985, 0.035, 0.965, 7);
      walk(gate, at2(center - side * (len / 2 + 0.22) / long), Math.max(1.35, Math.min(2.3, short * 0.22)));
      return finishCastleWalks(gate, poly, F, block.pathSite, roofs, yards, walls, lanes);
    }
    if (small) {
      const towered = !block.seatAccess && Math.min(W2, D) >= 18;
      const u = towered ? 0.62 : 0.5, v = 0.32;
      const w = Math.min(32, W2 * (towered ? 0.52 : 0.78)), d = Math.min(15, D * 0.29, w * 1.2);
      const threshold = P2(u, v + (d * 0.5 + 0.22) / D);
      court2(0.07, 0.93, v + d / (2 * D), 0.97, 7);
      const join = P2(u, 0.77);
      walk(gate, join, approachWidth);
      walk(join, threshold, approachWidth);
      roof2(u, v, w, d, "great-hall", principal, accent, 5);
      if (towered) {
        const size = Math.min(17, W2 * 0.2, D * 0.24);
        roof2(0.18, 0.3, size, size, "keep", ROOF.tower, masonry, 7);
      }
      if (W2 >= 20 && D >= 21) {
        roof2(0.14, 0.69, Math.min(8, W2 * 0.18), Math.min(17, D * 0.26), "kitchen", range, 2, 2);
        roof2(0.85, 0.74, Math.min(7, W2 * 0.16), Math.min(15, D * 0.21), "guardhouse", range, 3, 2);
        court2(0.68, 0.92, 0.48, 0.57, 6);
      }
      return finishCastleWalks(gate, poly, F, block.pathSite, roofs, yards, walls, lanes);
    }
    const wide = W2 >= 120 && D >= 105, spacious = W2 >= 195 && D >= 150;
    const length = Math.min(W2 * 0.44, spacious ? 83 : 52), depth = Math.min(D * 0.16, Math.max(10, length * 0.31), 26);
    const front = back + depth / (2 * D);
    const porchDepth = Math.min(6.2, depth * 0.29);
    const entrance = P2(hall3, front + (porchDepth + 0.25) / D);
    const bend = P2(axis, throat), inner = P2(hall3, throat), shoulder = 0.21;
    const lip = P2(axis, 0.83);
    walk(gate, lip, approachWidth);
    walk(lip, bend, approachWidth);
    walk(bend, inner, approachWidth);
    walk(inner, entrance, approachWidth);
    court2(0.13, 0.88, front - 5e-3, throat, 5);
    court2(0.14, 0.88, throat, 0.935, 7);
    const serviceApron = P2(0.165, 0.82), serviceJoin = P2(axis, 0.82);
    walk(serviceJoin, serviceApron, Math.min(4, approachWidth));
    walk(serviceApron, P2(0.165, front + 0.06), Math.min(4, approachWidth));
    let sidePassage;
    if (block.sideAccess) {
      const landing = block.sideAccess.slice(4, 6), [u, v] = local(landing);
      const y = Math.max(front + 0.045, Math.min(0.89, v)), target = P2(axis, y);
      sidePassage = walk(landing, target, 4.8);
      if (sidePassage) walk(target, P2(axis, throat), 4.8);
    }
    plot(F.RM(reflect(hall3), back, length + 4, depth + 4), 3);
    roof2(hall3, back, length, depth, "great-hall", principal, accent, 6);
    roof2(hall3, front + porchDepth / (2 * D), Math.min(12, length * 0.22), porchDepth, "entrance-porch", principal, accent, 3);
    const crossW = Math.min(15, W2 * 0.09), crossD = depth + Math.min(15, D * 0.07);
    roof2(hall3 + (length + crossW) / (2 * W2), back - 0.015, crossW, crossD, "solar", principal, 2, 5);
    roof2(hall3 - (length + crossW) / (2 * W2), back + 0.012, crossW * 0.93, depth * 0.82, "pantry", range, 3, 3);
    const stoop = front + porchDepth / D;
    court2(hall3 - Math.min(7.6 / W2, 0.075), hall3 + Math.min(7.6 / W2, 0.075), stoop, stoop + 1.7 / D, 3);
    const keepSize = Math.min(31, W2 * 0.17, D * 0.17);
    const ku = hall3 - (length / 2 + crossW + 1.8 + keepSize / 2) / W2;
    roof2(ku, back - 0.035, keepSize, keepSize, "keep", ROOF.tower, masonry, 8);
    const rearRoof = Math.min(18, D * 0.085), rear = 0.075, ru = Math.min(0.78, hall3 + 0.095);
    court2(0.46, 0.91, 0.035, Math.max(0.13, back - 0.07), 6);
    const resW = Math.min(55, W2 * 0.3);
    roof2(ru, rear, resW, rearRoof, "residence", principal, 2, 4);
    if (wide) {
      const roomD = Math.min(24, D * 0.105), roomW = Math.min(12, W2 * 0.07);
      for (const side of [-1, 1]) {
        const chamberU = ru + side * (resW - roomW) / (2 * W2);
        roof2(chamberU, rear + (roomD + rearRoof) / (2 * D), roomW, roomD, "chamber", range, 2 + (side > 0 ? 1 : 0), 3);
      }
      const rearGarden = rear + (rearRoof * 0.5 + roomD) / D;
      for (const side of [-1, 1]) {
        const u = ru + side * resW * 0.21 / W2;
        plot(F.RM(reflect(u), rear + (rearRoof * 0.5 + roomD * 0.54) / D, resW * 0.22, roomD * 0.58), mid ? 4 : 6);
      }
      if (spacious) {
        for (const side of [-1, 1]) {
          const a = P2(ru + side * roomD * 0.36 / W2, rearGarden + 0.025);
          const b = P2(ru + side * (resW * 0.5 + roomW) / W2, rearGarden + 0.025);
          const q = strip(a, b, 1.8);
          if (q && inside(q) && !roofs.some((r) => polysOverlap(r.poly, q))) walls.push([...a, ...b]);
        }
      }
    }
    const privateLane = back - depth / (2 * D) - 0.013;
    const rearDoor = rear + rearRoof / (2 * D);
    if (privateLane > rearDoor) {
      walk(P2(hall3, privateLane), P2(ru, privateLane), 3.1);
      walk(P2(ru, privateLane), P2(ru, rearDoor), 3.1);
      walk(P2(hall3, privateLane), P2(hall3, back - depth / (2 * D)), 3.1);
    }
    const chapelU = 0.86, chapelV = front + 0.125;
    const chapelD = Math.min(27, D * 0.15), chapelW = Math.min(15, W2 * 0.12);
    roof2(chapelU, chapelV, chapelW, chapelD, "chapel", mid ? ROOF.dome : ROOF.gable, mid ? 14 : 1, 4);
    if (wide) {
      if (!mid) roof2(chapelU, chapelV - chapelD / (2 * D) - 3.9 / D, 7.8, 7.8, "chapel-tower", ROOF.tower, 1, 5);
      else roof2(chapelU, chapelV + (chapelD + 8) / (2 * D), chapelW * 0.95, 8, "prayer-porch", ROOF.flat, 12, 2);
    }
    walk(P2(hall3, chapelV), P2(chapelU - chapelW / (2 * W2), chapelV), 3.2);
    const kitchenW = Math.min(16, W2 * 0.135), kitchenD = Math.min(30, D * 0.15);
    if (wide) {
      const butteryDoor = P2(hall3 - (length / 2 + crossW + 0.3) / W2, back + 0.012);
      const alleyU = 0.165, elbowV = front + 0.018;
      walk(P2(alleyU, front + 0.06), P2(alleyU, elbowV), 3.2);
      walk(P2(alleyU, elbowV), P2(local(butteryDoor)[0] - 0.025, elbowV), 3.2);
      walk(P2(local(butteryDoor)[0] - 0.025, elbowV), P2(local(butteryDoor)[0] - 0.025, back + 0.012), 3.2);
      walk(P2(local(butteryDoor)[0] - 0.025, back + 0.012), butteryDoor, 3.2);
    }
    roof2(0.165 - (kitchenW / 2 + 2.7) / W2, front + 0.12, kitchenW, kitchenD, "kitchen", range, 3, 3);
    roof2(0.165 - (kitchenW / 2 + 2.7) / W2, front + 0.12 + (kitchenD * 0.5 + 6) / D, Math.min(9, W2 * 0.1), 9, "bakehouse", mid ? ROOF.dome : ROOF.hip, 4, 2);
    court2(0.05, shoulder, front + 0.02, throat - 0.025, 7);
    const lodgeW = Math.min(11, W2 * 0.1), lodgeD = Math.min(17, D * 0.115);
    for (const side of [-1, 1]) {
      const ou = axis + side * (approachWidth * 0.5 + 2 + lodgeW * 0.5) / W2;
      if (roof2(ou, 0.838, lodgeW, lodgeD, "guardhouse", range, side > 0 ? 1 : 3, 3)) {
        const threshold = P2(ou - side * lodgeW / (2 * W2), 0.838);
        walk(lip, P2(local(threshold)[0] - side * 0.23 / W2, 0.838), 2.5);
      }
    }
    const attach2 = (l, r, t, b, use, alongDepth, height, offset) => {
      if (r <= l || b <= t) return;
      const long = alongDepth ? D : W2, short = alongDepth ? W2 : D;
      const span = (alongDepth ? b - t : r - l) * long;
      const thickness = Math.min((alongDepth ? r - l : b - t) * short, wide ? 15 : 11);
      if (thickness < 4.1 || span < 7) return;
      const count = Math.max(1, Math.round(span / (use === "stable" ? 36 : 27))), step = span / count;
      for (let i = 0; i < count; i++) {
        const len = Math.min(step - 1.8, (use === "stable" ? 4 : 3.2) * thickness);
        const station = (alongDepth ? t : l) + (i + 0.5) * step / long;
        roof2(
          alongDepth ? (l + r) / 2 : station,
          alongDepth ? station : (t + b) / 2,
          alongDepth ? thickness : len,
          alongDepth ? len : thickness,
          use,
          range,
          (offset + i % 3) % 6,
          height
        );
      }
    };
    attach2(0.065, 0.245, throat + 0.07, 0.89, "guardhouse", true, 3, 1);
    attach2(0.77, 0.91, throat + 0.055, 0.91, "stable", true, 2, 2);
    attach2(0.59, 0.91, 0.9, 0.97, "grooms", false, 2, 3);
    attach2(0.065, 0.34, 0.905, 0.97, "storehouse", false, 2, 1);
    if (wide) {
      attach2(0.22, 0.41, 0.06, 0.145, "household", false, 3, 1);
      attach2(0.81, 0.94, 0.08, 0.2, "chamber", true, 3, 2);
      attach2(0.17, 0.35, front + 0.045, front + 0.16, "buttery", false, 2, 2);
      attach2(0.19, 0.35, throat - 0.085, throat - 0.025, "clerk", false, 3, 1);
      const well = Math.min(8, W2 * 0.045, D * 0.05);
      plot(F.RM(reflect(0.73), 0.8, well + 3, well + 3), 5);
      plot(F.RM(reflect(0.73), 0.8, well, well), 4);
    }
    if (spacious) {
      const galleryTop = front + 0.055, galleryBottom = throat - 0.075;
      attach2(0.36, 0.39, galleryTop, galleryBottom, "gallery", true, 2, 2);
      attach2(0.71, 0.74, galleryTop, galleryBottom, "gallery", true, 2, 3);
      for (const [l, r] of [[0.23, 0.33], [0.76, 0.83]]) {
        court2(l, r, galleryTop + 0.03, chapelV - 0.015, 6);
        court2(l, r, chapelV + 0.026, galleryBottom - 0.015, 6);
      }
      attach2(0.21, 0.37, throat + 0.045, 0.78, "saddlery", false, 2, 4);
      attach2(0.59, 0.77, throat + 0.045, 0.78, "marshal", false, 3, 3);
      for (const [l, r] of [[0.27, 0.385], [0.65, 0.75]]) court2(l, r, 0.855, 0.895, 6);
    }
    const insideWall = insetEdges(poly, Array(poly.length / 2).fill(4.2))?.inner;
    const walkWidth = Math.min(3.8, W2 * 0.04, D * 0.05);
    const walkway = insideWall && insetEdges(insideWall, Array(insideWall.length / 2).fill(walkWidth))?.perVertex;
    if (insideWall && walkway) {
      const n = insideWall.length, sign = Math.sign(area(insideWall));
      for (let i = 0; i < n; i += 2) {
        const j = (i + 2) % n, q = [insideWall[i], insideWall[i + 1], insideWall[j], insideWall[j + 1], walkway[j], walkway[j + 1], walkway[i], walkway[i + 1]];
        if (inside(q) && isSimple(q) && !roofs.some((r) => polysOverlap(q, r.poly))) lanes.push(q);
        const dx = insideWall[j] - insideWall[i], dy = insideWall[j + 1] - insideWall[i + 1], L = Math.hypot(dx, dy);
        const ux = dx / L, uy = dy / L, nx = -uy * sign, ny = ux * sign;
        const at2 = (s, d) => [insideWall[i] + ux * s + nx * d, insideWall[i + 1] + uy * s + ny * d];
        const patch = (l, r, t, b) => [...at2(l, t), ...at2(r, t), ...at2(r, b), ...at2(l, b)];
        const count = Math.floor((L - 7) / (wide ? 39 : 29)), step = (L - 7) / count;
        for (let k = 0; k < count; k++) {
          const s = 3.5 + k * step, e = s + step - 2, m = (s + e) / 2, [u, v] = local(at2(m, 9));
          const depth2 = Math.min(42, 0.15 * Math.min(W2, D), step * 0.93);
          const lot = patch(s, e, walkWidth + 0.65, depth2);
          if (depth2 < 13 || !inside(lot) || lanes.some((a) => polysOverlap(a, lot)) || distPolySeg(lot, ...gate, ...lip) < approachWidth / 2 || roofs.some((r) => polysOverlap(lot, r.poly))) continue;
          const priv = v < front + 0.015, service = !priv && u < axis, garden4 = priv ? k % 3 !== 0 : k % 4 === 1;
          const h = Math.min(12, depth2 * 0.37), backRoof = patch(s + 2, e - (garden4 ? Math.min(14, step * 0.32) : 5), depth2 - h - 1, depth2 - 1);
          const use = priv ? "household" : service ? "storehouse" : "barracks";
          if (!put(backRoof, use, range, (i / 2 + k + variant) % 6, priv ? 3 : 2)) continue;
          plot(lot, priv ? 2 : 7);
          if (garden4) plot(patch(e - step * 0.3, e - 0.8, walkWidth + 2, depth2 - 1), 6);
          else put(patch(e - 8, e - 0.7, walkWidth + 2, depth2 - h - 2), service ? "workshop" : "guardhouse", range, (i + k + 1) % 6, 2, 1);
          walk(at2(m, walkWidth * 0.8), at2(m, depth2 - h - 1), 2.8);
          if (spacious && (k + i / 2) % 3 !== 1) {
            const d0 = depth2 + 3, d1 = d0 + Math.min(46, step * 1.1), [cx, cy] = local(at2(m, (d0 + d1) / 2));
            const outsideCourt = cx < 0.15 || cx > 0.86 || cy < 0.04 || cy > 0.93;
            const close = patch(s + 0.5, e - 1, d0, d1);
            const entryPath = strip(at2(e + 0.5, walkWidth * 0.65), at2(e + 0.5, d0 + 7), 2.5);
            if (outsideCourt && inside(close) && entryPath && inside(entryPath) && !lanes.some((a) => polysOverlap(a, close)) && !roofs.some((r) => polysOverlap(r.poly, close) || polysOverlap(r.poly, entryPath))) {
              const backRange = patch(s + 2, e - 3, d1 - 10, d1 - 1);
              const use2 = priv ? "household" : service ? "workshop" : "barracks";
              if (put(backRange, use2, range, (i + k + 3) % 6, priv ? 3 : 2)) {
                plot(close, priv ? 5 : 7);
                put(patch(s + 2, s + 10, d0 + 3, d1 - 10), priv ? "chamber" : service ? "kiln-house" : "armoury", range, (i + k + 1) % 6, 2, 1);
                if (priv) plot(patch(m - 3, e - 4, d0 + 13, d1 - 13), 6);
                else put(patch(e - 11, e - 2, d0 + 13, d1 - 12), service ? "storehouse" : "guardhouse", range, (i + k + 5) % 6, 2, 1);
                lanes.push(entryPath);
                walk(at2(e + 0.5, d0 + 7), at2(m, d0 + 7), 2.5);
                walk(at2(m, d0 + 7), at2(m, d1 - 10 - 0.2), 2.5);
              }
            }
          }
        }
      }
    }
    if (wide) {
      const y = throat + 0.012, left = axis - Math.max(0.033, 4.5 / W2), right = axis + Math.max(0.033, 4.5 / W2);
      for (const [l, r] of [[0.2, left], [right, 0.8]]) {
        const a = P2(l, y), b = P2(r, y);
        const q = strip(a, b, 1.4);
        if (q && inside(q) && !lanes.some((l2) => polysOverlap(l2, q)) && !roofs.some((r2) => polysOverlap(r2.poly, q))) walls.push([...a, ...b]);
      }
    }
    if (W2 * D > 9600 && Math.min(W2, D) > 55) {
      const bounds = (q) => {
        const box3 = [Infinity, Infinity, -Infinity, -Infinity];
        for (let i = 0; i < q.length; i += 2) {
          box3[0] = Math.min(box3[0], q[i]);
          box3[1] = Math.min(box3[1], q[i + 1]);
          box3[2] = Math.max(box3[2], q[i]);
          box3[3] = Math.max(box3[3], q[i + 1]);
        }
        return box3;
      };
      const obstacle = (poly2) => ({ poly: poly2, box: bounds(poly2) });
      const blocks = [
        ...roofs.map((r) => r.poly),
        ...lanes,
        ...yards.filter((y) => y.kind === 4 || y.kind === 6).map((y) => y.poly),
        rect(0.38, 0.73, front - 0.02, throat + 0.01)
      ].map(obstacle);
      const roofsAndBeds = [...roofs.map((r) => r.poly), ...yards.filter((y) => y.kind === 4 || y.kind === 6).map((y) => y.poly)].map(obstacle);
      const hits = (q, obstacles) => {
        const b = bounds(q);
        return obstacles.some((o) => !(b[0] > o.box[2] || b[2] < o.box[0] || b[1] > o.box[3] || b[3] < o.box[1]) && polysOverlap(q, o.poly));
      };
      const routes = lanes.map((q) => [(q[0] + q[6]) / 2, (q[1] + q[7]) / 2, (q[2] + q[4]) / 2, (q[3] + q[5]) / 2]);
      const nearest = (at2, edge) => {
        const [x, y, u, v] = edge, dx = u - x, dy = v - y;
        const f = Math.max(0, Math.min(1, ((at2[0] - x) * dx + (at2[1] - y) * dy) / (dx * dx + dy * dy || 1)));
        return [x + f * dx, y + f * dy];
      };
      const edges = Array.from({ length: poly.length / 2 }, (_, i) => [poly[2 * i], poly[2 * i + 1], poly[(2 * i + 2) % poly.length], poly[(2 * i + 3) % poly.length]]);
      const box2 = bounds(poly), spacing = Math.max(9, Math.max(box2[2] - box2[0], box2[3] - box2[1]) / 25);
      const limit = Math.min(22, Math.max(5, Math.round(Math.abs(area(poly)) / 5800)));
      const sites = [];
      for (let y = box2[1] + spacing / 2; y < box2[3]; y += spacing) for (let x = box2[0] + spacing / 2; x < box2[2]; x += spacing) {
        if (!pointInPoly(x, y, poly)) continue;
        const [u, v] = local([x, y]);
        if (u > 0.32 && u < 0.78 && v > 0.04 && v < 0.95) continue;
        let depth2 = Infinity, angle = 0;
        for (const edge of edges) {
          const [a, b] = nearest([x, y], edge), d = Math.hypot(x - a, y - b);
          if (d < depth2) {
            depth2 = d;
            angle = Math.atan2(edge[3] - edge[1], edge[2] - edge[0]);
          }
        }
        if (depth2 < 13) continue;
        sites.push({ x, y, u, v, angle, priority: Math.abs(depth2 - Math.min(61, Math.min(W2, D) * 0.25)) });
      }
      sites.sort((a, b) => a.priority - b.priority);
      let count = 0;
      for (const [width, depth2] of [[66, 45], [46, 33], [33, 23], [24, 18]]) {
        for (const s of sites) {
          if (count >= limit) break;
          const ux = Math.cos(s.angle), uy = Math.sin(s.angle);
          const at2 = (u, v) => [s.x + ux * u - uy * v, s.y + uy * u + ux * v];
          const lot = [...at2(-width / 2, -depth2 / 2), ...at2(width / 2, -depth2 / 2), ...at2(width / 2, depth2 / 2), ...at2(-width / 2, depth2 / 2)];
          if (!inside(lot) || hits(lot, blocks) || walls.some(([a, b, c, d]) => distPolySeg(lot, a, b, c, d) < 1)) continue;
          let door2, access, facade = 1, dist = Infinity;
          for (const end of [-1, 1]) {
            const step = at2(0, end * depth2 / 2);
            for (const route of routes) {
              const connection = nearest(step, route), d = Math.hypot(step[0] - connection[0], step[1] - connection[1]);
              if (d > Math.min(57, width * 1.2) || d >= dist || d < 0.3) continue;
              const path = strip(connection, step, 3);
              if (!path || !inside(path) || hits(path, roofsAndBeds) || walls.some(([a, b, c, d2]) => distPolySeg(path, a, b, c, d2) < 0.25)) continue;
              if ((-(connection[0] - step[0]) * uy + (connection[1] - step[1]) * ux) * end < -0.1) continue;
              door2 = step;
              access = path;
              facade = end;
              dist = d;
            }
          }
          if (!door2 || !access) continue;
          const A = (u, v) => at2((u - 0.5) * width, (0.5 - v) * depth2 * facade);
          const Q = (l, r, t, b) => [...A(l, t), ...A(r, t), ...A(r, b), ...A(l, b)];
          const priv = s.v < back + 0.085, work = !priv && s.u < axis, orchard = priv && count % 3 !== 0;
          const use = priv ? "household" : work ? "kitchen-store" : "stable";
          const main = orchard ? Q(0.1, 0.43, 0.69, 0.91) : Q(0.1, 0.89, 0.69, 0.94);
          if (!put(main, use, range, (variant + count + 1) % 6, 3)) continue;
          plot(lot, priv ? 2 : work ? 7 : 5);
          const extra = orchard ? Q(0.5, 0.89, 0.72, 0.9) : Q(0.09, 0.26, 0.23, 0.665);
          if (orchard) plot(extra, 6);
          else put(extra, work ? "workshop" : "grooms", range, (variant + count + 3) % 6, 2, 1);
          if (orchard) {
            plot(Q(0.12, 0.43, 0.11, 0.61), 6);
            plot(Q(0.57, 0.89, 0.11, 0.61), 6);
          } else if (!priv && !work) {
            plot(Q(0.55, 0.91, 0.12, 0.62), 7);
            for (const [a, b] of [[A(0.55, 0.14), A(0.55, 0.61)], [A(0.55, 0.61), A(0.9, 0.61)]]) walls.push([...a, ...b]);
          } else {
            plot(Q(0.55, 0.88, 0.14, 0.52), 6);
            if (width >= 40) put(Q(0.55, 0.88, 0.54, 0.665), "storehouse", range, (count + 3) % 6, 2);
          }
          lanes.push(access);
          walk(door2, A(0.5, orchard ? 0.66 : 0.68), 2.7);
          blocks.push(obstacle(lot), obstacle(access));
          roofsAndBeds.push(obstacle(lot));
          count++;
        }
      }
    }
    return finishCastleWalks(gate, poly, F, block.pathSite, roofs, yards, walls, lanes, sidePassage);
  }

  // 星球推演 · 城市生成器源码/src/assemble-institutions.js
  var kits = { ...sacredKits, ...serviceKits, ...civicSeatKits, ...seatForms, ...palaceWingForms };
  var sanctuaries = /* @__PURE__ */ new Set(["cathedral", "jami", "church", "masjid", "buddhist", "daoist", "monastery", "madrasa"]);
  var faithForms = {
    "rel-sun": 0,
    "rel-lunar": 4,
    "rel-elements": 4,
    "rel-astral": 3,
    "rel-sky": 1,
    "rel-sylvan": 2,
    "rel-oldgods": 2,
    "rel-fire": 1,
    "rel-ancestors": 0
  };
  function streetFront(block) {
    const { poly, edgeCls, front } = block;
    let best = front, rank = -Infinity;
    for (let i = 0; i < edgeCls.length; i++) {
      const cls = edgeCls[i];
      if (cls === 255) continue;
      const j = (i + 1) % edgeCls.length * 2, a = i * 2;
      const dx = poly[j] - poly[a], dy = poly[j + 1] - poly[a + 1], len = Math.hypot(dx, dy);
      if (len < 4) continue;
      const x = dy / len, y = -dx / len;
      const priority = Math.log1p(len) * 0.3 - cls * 0.22 + (front ? (x * front[0] + y * front[1]) * 0.48 : 0);
      if (priority > rank) {
        rank = priority;
        best = [x, y];
      }
    }
    return best || null;
  }
  function validPaths(st, layout) {
    layout.yards = layout.yards.filter((y) => st.site.polyDry(y.poly, 0.15, 4));
    layout.walls = layout.walls.filter(([a, b, c, d]) => st.site.segDry(a, b, c, d, 0.1, 4));
    return layout;
  }
  function labelSeatRooms(blocks, labels, culture) {
    const titles = {
      audience: culture === "mideast" ? "\u671D\u89D0\u5385" : culture === "east" ? "\u671D\u6BBF" : "\u63A5\u89C1\u5385",
      "great-hall": "\u9886\u4E3B\u5927\u5385",
      keep: "\u4E3B\u5854",
      residence: culture === "east" ? "\u5185\u5BDD" : "\u8D77\u5C45\u9662",
      council: culture === "east" ? "\u8BAE\u653F\u5802" : "\u8BAE\u4E8B\u5385",
      archive: "\u6863\u6848\u5E93",
      kitchen: "\u53A8\u623F",
      stable: "\u9A6C\u53A9",
      guardhouse: "\u95E8\u536B\u6240",
      pavilion: "\u56ED\u4EAD",
      chapel: culture === "west" ? "\u5C0F\u793C\u62DC\u5802" : culture === "east" ? "\u5BB6\u7960" : "\u7948\u7977\u5BA4"
    };
    const largest = /* @__PURE__ */ new Map();
    for (const b of blocks) {
      if (!["palace", "palace-wing", "castle"].includes(b.role) || !b.assembly) continue;
      for (const roof2 of b.assembly.roofs) {
        if (!titles[roof2.use]) continue;
        const a = Math.abs(area(roof2.poly)), current = largest.get(roof2.use);
        if (!current || a > current.a) largest.set(roof2.use, { a, poly: roof2.poly });
      }
    }
    for (const use of Object.keys(titles)) {
      const piece = largest.get(use);
      if (!piece) continue;
      const [x, y] = centroidOf(piece.poly);
      labels.push({ kind: "seat-room", text: titles[use], x, y });
    }
  }
  function assembleInstitutions(st, blocks, labels, input) {
    const { params: p } = st, { culture, terrain, material } = p.axes, wood = material === "wood";
    const estateLanes = (st.skeleton?.fort?.features ?? []).filter((f) => f.kind === "estatePaving").flatMap((f) => f.paths.map((poly) => ({ poly, bounds: bbox(poly) })));
    const previous = /* @__PURE__ */ new Map();
    const converted = /* @__PURE__ */ new Set();
    const faith = input.city.naming?.faith?.lib;
    for (const b of blocks) {
      if (b.kind !== BLOCK_KIND.civic || !b.role) continue;
      if (b.stronghold) {
        const ctx2 = { st, p, b, wallSegments: wallsNearBlock(st, b) };
        const clean2 = clearRoads(ctx2, { poly: Array.from(b.poly) })?.poly;
        const layout = clean2 && strongholdPlan(b, clean2, wood);
        if (layout) {
          layout.roofs = layout.roofs.filter((r) => fits(ctx2, clean2, r.poly));
          if (b.stronghold === "castle") {
            const frame = instFrame(ctx2, clean2, b.front);
            const gate = [b.gatePoint[0] - b.front[0] * b.gateDepth, b.gatePoint[1] - b.front[1] * b.gateDepth];
            const lanes = layout.yards.filter(y => y.kind === 5).map(y => y.poly);
            if (frame) Object.assign(layout, finishCastleWalks(gate, clean2, frame, st.site, layout.roofs,
              layout.yards.filter(y => y.kind !== 5), layout.walls, lanes));
            connectCastleGate(layout, b, st.skeleton.fort, null, st.site);
          }
          b.assembly = validPaths(st, layout);
        }
        continue;
      }
      const faithForm = faithForms[faith];
      const key = b.estateUse && b.role === "palace-wing" ? "wing-" + b.estateUse : faithForm !== void 0 && (sanctuaries.has(b.role) || b.role === "shrine" && !b.kitPurpose) ? "faith-sanctuary" : b.role;
      const choices = kits[key];
      if (!choices?.length) continue;
      const civicGround = !b.estateMember && b.role !== "castle" && b.role !== "palace" && b.role !== "palace-wing";
      const needsRoof = TownInstitutionCore.requiresRoof(b.role, b.kitPurpose, faithForm) && !b.estateMember;
      const ctx = { st, p, b, wallSegments: wallsNearBlock(st, b) };
      const clean = clearRoads(ctx, { poly: Array.from(b.poly) })?.poly;
      if (!clean && !needsRoof) continue;
      const front = b.entry || b.estateMember || b.role === "castle" || b.role === "palace" ? b.front : streetFront(b);
      const lanes = b.estateMember ? estateLanes.filter(({ bounds: [l, t, r, z] }) => l < b.bbox[2] && r > b.bbox[0] && t < b.bbox[3] && z > b.bbox[1]) : [];
      const frame = clean && instFrame(ctx, clean, front);
      if (!frame && !needsRoof) continue;
      const narrow = frame && Math.max(frame.W, frame.D) > Math.min(frame.W, frame.D) * 3.2;
      const [x, y] = centroidOf(b.poly), seed = hash32(p.seed, "assembly", key, b.id);
      const nearby = previous.get(key) || [];
      const order = choices.map((kit2, i) => {
        let repetition = 0;
        for (const other of nearby) if (other.i === i) {
          const distance4 = Math.hypot(other.x - x, other.y - y);
          const penalty = narrow && distance4 < 500 ? 0.8 : distance4 < 220 ? 0.54 : distance4 < 440 ? 0.22 : 0.045;
          repetition = Math.max(repetition, penalty);
        }
        const fit = frame ? scoreKit(kit2, frame, terrain) : 0;
        const preferred = key === "faith-sanctuary" ? faithForm : key === "yamen" ? b.kitPurpose === "\u5E02\u8236\u53F8" ? 3 : b.kitPurpose === "\u5173\u7F72" ? 0 : input.city.capital ? 2 : void 0 : b.kitPreferred;
        const bias = i === preferred ? 0.34 : 0;
        return { kit: kit2, i, score: (narrow && fit < 0 ? fit * 0.2 : fit) + bias - repetition + (hash32(seed, i) & 255) / 255 * 0.26 };
      }).sort((a, b2) => b2.score - a.score || a.i - b2.i);
      for (const { kit: kit2, i } of frame ? order : []) {
        const castle = b.role === "castle";
        let sideGate = null, layout;
        if (castle) {
          const seat = { ...b, front, kitVariant: i, pathSite: st.site };
          if (i === 4 && b.entry && b.area >= 16e3 && ["coast", "estuary", "river", "lake"].includes(terrain)) {
            const gates = castleSideGates(b, st.skeleton.fort, st.graph, st.site, clean);
            for (const gate of gates) {
              const trial = lordSeatPlan({ ...seat, sideAccess: gate.access }, clean, frame, wood, culture);
              if (!trial?.sidePassage || !st.site.polyDry(trial.sidePassage, 0.15, 4)) continue;
              layout = trial;
              sideGate = gate;
              break;
            }
          }
          layout ??= lordSeatPlan(seat, clean, frame, wood, culture);
        } else if (b.role === "palace" || b.role === "palace-wing") {
          layout = originalPalacePlan(ctx, clean, frame, i);
        } else layout = buildInstitutionKit(kit2, frame, clean, { culture, wood, terrain, seed: hash32(seed, i), civicGround });
        if (!layout) continue;
        layout.roofs = layout.roofs.filter((r) => fits(ctx, clean, r.poly) && !lanes.some((l) => polysOverlap(r.poly, l.poly)));
        if (!layout.roofs.length && (needsRoof || !layout.yards.some((y2) => y2.kind === 4 || y2.kind === 6 || y2.kind === 7))) continue;
        const name = castle && i === 4 && !sideGate ? "\u504F\u8F74\u5821\u9662" : kit2.name;
        validPaths(st, layout);
        if (castle) connectCastleGate(layout, b, st.skeleton.fort, sideGate, st.site);
        if (civicGround) TownCivicGrounds.finish(layout, frame, q => fits(ctx, clean, q), polysOverlap, pathQuad, ctx, blocks, distPolySeg);
        b.assembly = { key, variant: i, name, ...layout };
        if (!b.assembly.roofs.length && !b.assembly.yards.length) {
          delete b.assembly;
          continue;
        }
        if (sideGate) st.skeleton.fort.features.push(sideGate);
        if (key === "faith-sanctuary") converted.add(b);
        nearby.push({ x, y, i });
        previous.set(key, nearby);
        break;
      }
      if (needsRoof && !b.assembly) {
        const original = Array.from(b.poly);
        const axes = obb(original);
        const matching = (l) => l.kind === "landmark" && l.role === b.role &&
          (pointInPoly(l.x, l.y, original) || Math.hypot(l.x - x, l.y - y) < 1);
        const accepts = (roof) => fits(ctx, original, roof) && !lanes.some((lane) => polysOverlap(roof, lane.poly));
        const fitting = axes && TownInstitutionCore.find(original, front, [-axes.uy, axes.ux], accepts);
        if (!fitting) {
          for (let i = labels.length - 1; i >= 0; i--)
            if (matching(labels[i])) labels.splice(i, 1);
          b.kind = BLOCK_KIND.res;
          delete b.role;
          continue;
        }
        const { polygon, front: compactFront } = fitting;
        const compactFrame = instFrame(ctx, polygon, compactFront);
        const { kit: compactKit, i } = order[0];
        const layout = compactFrame
          ? buildInstitutionKit(compactKit, compactFrame, polygon, { culture, wood, terrain, seed: hash32(seed, i), civicGround })
          : { roofs: [], yards: [], walls: [] };
        layout.roofs = layout.roofs.filter((r) => accepts(r.poly));
        if (!layout.roofs.length) {
          const [kind, tone] = roofStyle("hall", { culture, wood });
          layout.roofs.push({ poly: polygon, kind, tone, height: 2, axis: 0 });
          layout.yards = [];
          layout.walls = [];
        }
        validPaths(st, layout);
        if (civicGround) TownCivicGrounds.finish(layout, compactFrame, q => fits(ctx, original, q), polysOverlap, pathQuad, ctx, blocks, distPolySeg);
        b.assembly = { key, variant: i, name: compactKit.name, parcel: polygon, ...layout };
        const main = layout.roofs.reduce((a, r) => Math.abs(area(r.poly)) > Math.abs(area(a.poly)) ? r : a);
        for (const l of labels) {
          if (matching(l)) [l.x, l.y] = centroidOf(main.poly);
        }
        if (key === "faith-sanctuary") converted.add(b);
        nearby.push({ x, y, i });
        previous.set(key, nearby);
      }
    }
    planPalaceLakeGardens(st, blocks);
    connectPalaceLakeGardens(st.site, st.graph, st.skeleton.fort, blocks, st.skeleton.water);
    labelSeatRooms(blocks, labels, culture);
    if (converted.size && faith) {
      const title = {
        "rel-sun": "\u592A\u9633\u795E\u6BBF",
        "rel-lunar": "\u6708\u795E\u6BBF",
        "rel-elements": "\u5143\u7D20\u795E\u6BBF",
        "rel-astral": "\u661F\u6BBF",
        "rel-sky": "\u796D\u575B",
        "rel-sylvan": "\u5723\u6797",
        "rel-fire": "\u706B\u5E99",
        "rel-ancestors": "\u5B97\u5E99"
      }[faith] || "\u795E\u6BBF";
      for (const l of labels) {
        if (!l.role || l.seat || /庙|殿|祠|坛|林/.test(l.text)) continue;
        if ([...converted].some((b) => b.role === l.role && l.x >= b.bbox[0] && l.x <= b.bbox[2] && l.y >= b.bbox[1] && l.y <= b.bbox[3]))
          l.text = title;
      }
    }
  }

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

  // 星球推演 · 城市生成器源码/src/creek-spans.ts
  var creekWidths = [1.6, 3.2, 6];
  function creekBand(width) {
    return width < 2.4 ? 0 : width < 4.6 ? 1 : 2;
  }
  function footprint(ax, ay, bx, by, radius, half) {
    let lo = Infinity, hi = -Infinity;
    function include(x) {
      lo = Math.min(lo, x);
      hi = Math.max(hi, x);
    }
    function cap(x, y) {
      const off = Math.max(0, Math.abs(y) - half);
      if (off > radius) return;
      const run = Math.sqrt(radius * radius - off * off);
      include(x - run);
      include(x + run);
    }
    cap(ax, ay);
    cap(bx, by);
    const length = Math.hypot(bx - ax, by - ay);
    if (length > 1e-3) {
      const ox = -(by - ay) * radius / length, oy = (bx - ax) * radius / length;
      for (const sign of [-1, 1]) {
        const x0 = ax + sign * ox, y0 = ay + sign * oy;
        if (Math.abs(by - ay) < 1e-5) {
          if (Math.abs(y0) <= half) {
            include(x0);
            include(bx + sign * ox);
          }
          continue;
        }
        const t0 = (-half - y0) / (by - ay), t1 = (half - y0) / (by - ay);
        const from = Math.max(0, Math.min(t0, t1)), to = Math.min(1, Math.max(t0, t1));
        if (from <= to) {
          include(x0 + (bx - ax) * from);
          include(x0 + (bx - ax) * to);
        }
      }
    }
    return { lo, hi };
  }
  function creekBridgeSpans(g, creeks) {
    const spans = /* @__PURE__ */ new Map();
    if (!creeks.length) return spans;
    const candidates = /* @__PURE__ */ new Map();
    const widestRoad = g.ew.reduce((w, v) => Math.max(w, v), 0);
    for (const stream of creeks) for (let i = 3; i < stream.length; i += 3) {
      const ax = stream[i - 3], ay = stream[i - 2], bx = stream[i], by = stream[i + 1];
      const radius = creekWidths[creekBand(stream[i + 2])] / 2;
      const margin = 1, pad = widestRoad / 2 + radius + margin;
      for (const edge of g.edgesNear(Math.min(ax, bx) - pad, Math.min(ay, by) - pad, Math.max(ax, bx) + pad, Math.max(ay, by) + pad)) {
        if (g.ebridge[edge]) continue;
        const a = g.ea[edge], b = g.eb[edge], x = g.x[a], y = g.y[a];
        const dx = g.x[b] - x, dy = g.y[b] - y, len = Math.hypot(dx, dy);
        if (len < 0.01) continue;
        const ux = dx / len, uy = dy / len, half = g.ew[edge] / 2;
        const x0 = (ax - x) * ux + (ay - y) * uy, y0 = (ay - y) * ux - (ax - x) * uy;
        const x1 = (bx - x) * ux + (by - y) * uy, y1 = (by - y) * ux - (bx - x) * uy;
        if (Math.min(y0, y1) > half + radius + margin || Math.max(y0, y1) < -half - radius - margin) continue;
        const deck = footprint(x0, y0, x1, y1, radius + margin, half);
        const lo = Math.max(0, deck.lo / len), hi = Math.min(1, deck.hi / len);
        if (hi - lo < 1e-5) continue;
        const axis = footprint(x0, y0, x1, y1, radius, 0);
        const crosses = axis.hi >= 0 && axis.lo <= len && axis.hi >= axis.lo;
        if (!candidates.has(edge)) candidates.set(edge, []);
        candidates.get(edge).push({ edge, lo, hi, crosses });
      }
    }
    const atNode = /* @__PURE__ */ new Map(), active = /* @__PURE__ */ new Set(), queue2 = [];
    for (const [edge, runs] of candidates) {
      runs.sort((a, b) => a.lo - b.lo);
      const merged = [];
      for (const r of runs) {
        const prev = merged[merged.length - 1];
        if (!prev || r.lo > prev.hi + 1e-5) merged.push(r);
        else {
          prev.hi = Math.max(prev.hi, r.hi);
          prev.crosses ||= r.crosses;
        }
      }
      candidates.set(edge, merged);
      for (const r of merged) {
        for (const node2 of [r.lo === 0 ? g.ea[edge] : -1, r.hi === 1 ? g.eb[edge] : -1]) {
          if (node2 < 0) continue;
          if (!atNode.has(node2)) atNode.set(node2, []);
          atNode.get(node2).push(r);
          if (g.adj[node2].some((other) => g.alive[other] && g.ebridge[other])) r.crosses = true;
        }
        if (r.crosses) {
          active.add(r);
          queue2.push(r);
        }
      }
    }
    for (let i = 0; i < queue2.length; i++) {
      const reach = queue2[i];
      const ends = [reach.lo === 0 ? g.ea[reach.edge] : -1, reach.hi === 1 ? g.eb[reach.edge] : -1];
      for (const node2 of ends) for (const next of atNode.get(node2) || []) {
        if (active.has(next)) continue;
        active.add(next);
        queue2.push(next);
      }
    }
    for (const [edge, runs] of candidates) {
      const covered = runs.filter((r) => active.has(r)).map((r) => [r.lo, r.hi]);
      if (covered.length) spans.set(edge, covered);
    }
    return spans;
  }

  // 星球推演 · 城市生成器源码/src/creek-roads.ts
  function findCrossings(g, creek) {
    const hits = [];
    for (let i = 2; i < creek.P.length; i += 2) {
      const [x, y, bx, by] = creek.P.slice(i - 2, i + 2);
      const dx = bx - x, dy = by - y, length = Math.hypot(dx, dy);
      if (!length) continue;
      for (const edge of g.edgesNear(Math.min(x, bx), Math.min(y, by), Math.max(x, bx), Math.max(y, by))) {
        if (g.ebridge[edge]) continue;
        const a = g.ea[edge], b = g.eb[edge];
        const cross = segX(g.x[a], g.y[a], g.x[b], g.y[b], x, y, bx, by);
        if (!cross) continue;
        const rx = g.x[b] - g.x[a], ry = g.y[b] - g.y[a];
        hits.push({
          edge,
          distance: creek.acc[i / 2 - 1] + cross[1] * length,
          angle: Math.abs(rx * dy - ry * dx) / (Math.hypot(rx, ry) * length)
        });
      }
    }
    hits.sort((a, b) => a.distance - b.distance);
    return hits.filter((h, i) => !i || hits[i - 1].edge !== h.edge || h.distance - hits[i - 1].distance > 0.5);
  }
  function insideCircle(a, b, center, radius) {
    const dx = b[0] - a[0], dy = b[1] - a[1], length2 = dx * dx + dy * dy;
    const x = center[0] - a[0], y = center[1] - a[1];
    const t = (x * dx + y * dy) / length2;
    const reach2 = (radius * radius - (x - t * dx) ** 2 - (y - t * dy) ** 2) / length2;
    if (!(reach2 > 0)) return null;
    const reach = Math.sqrt(reach2), from = Math.max(0, t - reach), to = Math.min(1, t + reach);
    return to - from > 1e-5 ? [from, to] : null;
  }
  function arrangeCrossing(g, site, creek, hits, maxSpan, clear) {
    const first = hits[0].distance, last = hits[hits.length - 1].distance, middle = (first + last) / 2;
    const [x, y] = creek.at(middle), [ax, ay] = creek.at(middle - 12), [bx, by] = creek.at(middle + 12);
    const length = Math.hypot(bx - ax, by - ay);
    if (!length) return;
    const nx = (ay - by) / length, ny = (bx - ax) / length;
    const main = hits.reduce((best, hit) => g.ecls[hit.edge] < g.ecls[best.edge] || g.ecls[hit.edge] === g.ecls[best.edge] && g.ew[hit.edge] > g.ew[best.edge] ? hit : best);
    const width = g.ew[main.edge], radius = (last - first) / 2 + Math.max(20, width * 2.2);
    const center = [x, y], cd = site.fine.cd;
    const creekGap = (a) => site.fbil(cd, a[0], a[1]);
    const dry3 = (a, b, roadWidth) => {
      if (!clear(a, b, roadWidth)) return false;
      const steps2 = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
      for (let i = 0; i <= steps2; i++) {
        const t = i / steps2;
        if (creekGap([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]) < roadWidth / 2) return false;
      }
      return true;
    };
    const queue2 = hits.map((h) => h.edge), visited = /* @__PURE__ */ new Set(), replace = [], approaches = [];
    for (let i = 0; i < queue2.length; i++) {
      const edge = queue2[i];
      if (visited.has(edge)) continue;
      visited.add(edge);
      const a = g.ea[edge], b = g.eb[edge], from = [g.x[a], g.y[a]], to = [g.x[b], g.y[b]];
      const range = insideCircle(from, to, center, radius);
      if (!range) continue;
      const pointAt = (t) => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
      const begin = pointAt(range[0]), end = pointAt(range[1]);
      if (g.ebridge[edge] || !clear(begin, end, g.ew[edge])) return;
      replace.push(edge);
      for (const [node2, cut, trim] of [[a, begin, range[0] > 0], [b, end, range[1] < 1]]) {
        if (trim || g.degree(node2) === 1 && g.nodeKeep[node2]) {
          const bank = (cut[0] - x) * nx + (cut[1] - y) * ny < 0 ? 0 : 1;
          approaches.push({ node: node2, cut, trim, edge, bank });
        } else queue2.push(...g.adj[node2]);
      }
    }
    if (approaches.length < 2) return;
    const banks = [approaches.filter((a) => a.bank === 0), approaches.filter((a) => a.bank === 1)];
    const cutsToConnect = (a) => {
      if (!a.trim) return a.node;
      const node2 = g.addNode(...a.cut);
      g.link(a.node, node2, g.ew[a.edge], g.ecls[a.edge], false);
      return node2;
    };
    if ((!banks[0].length || !banks[1].length) && approaches.length === 2 && dry3(approaches[0].cut, approaches[1].cut, width)) {
      for (const edge of replace) g.removeEdge(edge);
      const [a, b] = approaches.map(cutsToConnect);
      g.addSegment(a, g.x[b], g.y[b], width, g.ecls[main.edge], false, 0.05);
      return;
    }
    const landings = banks.map((bank, i) => {
      if (!bank.length) return null;
      const sign = i === 0 ? -1 : 1;
      const at2 = (d) => [x + sign * nx * d, y + sign * ny * d];
      let distance4 = 2;
      while (distance4 <= radius && creekGap(at2(distance4)) < 1.5) distance4 += 2;
      const foot = at2(distance4), junction = at2(distance4 + width / 2 + 4);
      if (distance4 > radius || !clear(foot, junction, width) || !bank.every((a) => dry3(a.cut, junction, g.ew[a.edge]))) return null;
      return { foot, junction, bank };
    });
    if (banks.some((bank, i) => bank.length && !landings[i])) return;
    const [left, right] = landings;
    if (left && right && (Math.hypot(right.foot[0] - left.foot[0], right.foot[1] - left.foot[1]) > maxSpan || !bridgeAvoidsOpenWater(site, ...left.foot, ...right.foot) || !clear(left.foot, right.foot, width))) return;
    for (const edge of replace) g.removeEdge(edge);
    const ends = landings.map((landing) => {
      if (!landing) return -1;
      const { foot, junction, bank } = landing;
      const meeting = g.locate(...junction, 0.05);
      for (const a of bank) g.addSegment(cutsToConnect(a), g.x[meeting], g.y[meeting], g.ew[a.edge], g.ecls[a.edge], false, 0.05);
      return left && right ? g.addSegment(meeting, ...foot, width, g.ecls[main.edge], false, 0.05) : -1;
    });
    if (left && right) g.addSegment(ends[0], g.x[ends[1]], g.y[ends[1]], width, g.ecls[main.edge], true, 0.05);
  }
  function organizeCreekCrossings(g, site, maxSpan, clear) {
    for (const stream of site.input.hydro?.creeks || []) {
      const points = [];
      for (let i = 0; i < stream.length; i += 3) points.push(stream[i], stream[i + 1]);
      const creek = new LfLine(points);
      const hits = findCrossings(g, creek);
      for (let i = 0; i < hits.length; ) {
        const first = hits[i];
        const spacing = Math.max(36, g.ew[first.edge] * 3, first.angle < 0.55 ? 76 : 0);
        let j = i + 1;
        while (j < hits.length && hits[j].distance - first.distance < spacing) j++;
        const group = hits.slice(i, j).filter((h) => g.alive[h.edge]);
        if (group.length > 1 || group.some((h) => h.angle < 0.55)) arrangeCrossing(g, site, creek, group, maxSpan, clear);
        i = j;
      }
    }
  }

  // 星球推演 · 城市生成器源码/src/wharf-roads.ts
  function connectedNodes(g, start) {
    const nodes = /* @__PURE__ */ new Set([start]), stack = [start];
    while (stack.length) {
      const node2 = stack.pop();
      for (const e of g.adj[node2]) {
        if (!g.alive[e]) continue;
        const next = g.other(e, node2);
        if (!nodes.has(next)) {
          nodes.add(next);
          stack.push(next);
        }
      }
    }
    return nodes;
  }
  function roadConnection(c, connected, x, y, radius) {
    const g = c.g;
    let best = null;
    for (const e of g.edgesNear(x - radius, y - radius, x + radius, y + radius)) {
      const a = g.ea[e], b = g.eb[e];
      if (g.ebridge[e] || !connected.has(a) && !connected.has(b)) continue;
      const t = projSeg(x, y, g.x[a], g.y[a], g.x[b], g.y[b]);
      const rx = g.x[a] + (g.x[b] - g.x[a]) * t, ry = g.y[a] + (g.y[b] - g.y[a]) * t;
      const d = Math.hypot(x - rx, y - ry);
      if (d > radius || best && d >= best.d || !c.site.segDry(rx, ry, x, y, 0, 2) || !c.clearOfMoat(rx, ry, x, y, 2)) continue;
      const access = landingAccess(c.fort, rx, ry, x, y);
      if (access) best = { x: rx, y: ry, d, gate: access };
    }
    return best;
  }
  function attach(c, source, x, y, w) {
    const g = c.g;
    let node2 = g.locate(source.x, source.y, 0.03);
    if (typeof source.gate === "object") {
      node2 = g.addSegment(node2, source.gate.x, source.gate.y, w, 2, false, 0.03);
      installLandingGate(c.fort, source.gate);
    }
    if (Math.hypot(g.x[node2] - x, g.y[node2] - y) > 0.03) node2 = g.addSegment(node2, x, y, w, 2, false, 0.03);
    g.nodeKeep[node2] = 3;
    return node2;
  }
  function connectWharves(c, shore, normals, built, square, quayWidth) {
    const g = c.g, width = c.p.wStreet, offset = quayWidth * 0.5 + 9;
    let connected = connectedNodes(g, c.marketNode);
    const land = (i, d) => [shore[2 * i] - normals[2 * i] * d, shore[2 * i + 1] - normals[2 * i + 1] * d];
    const quays = [];
    for (let first = 0; first < built.length; ) {
      if (!built[first]) {
        first++;
        continue;
      }
      let end = first + 1;
      while (end < built.length && built[end]) end++;
      if (square) {
        let i = first;
        while (i < end) {
          const strip3 = [land(i, offset)];
          for (; i < end; i++) {
            const a = strip3[strip3.length - 1], b = land(i + 1, offset);
            if (!c.site.segDry(a[0], a[1], b[0], b[1], 2, 3) || !c.clearOfMoat(a[0], a[1], b[0], b[1], width / 2) || landingAccess(c.fort, a[0], a[1], b[0], b[1]) !== true) break;
            strip3.push(b);
          }
          i++;
          if (strip3.length < 2) continue;
          let tie = null, centre = 0;
          for (let k = 0; k < strip3.length; k++) {
            const at2 = strip3[k], link = roadConnection(c, connected, at2[0], at2[1], Math.min(tie?.d ?? 360, 360));
            if (link && (!tie || link.d < tie.d)) {
              tie = link;
              centre = k;
            }
          }
          if (!tie) continue;
          const root = attach(c, tie, strip3[centre][0], strip3[centre][1], width);
          for (const step of [-1, 1]) {
            let node2 = root;
            for (let k = centre + step; k >= 0 && k < strip3.length; k += step) {
              node2 = g.addSegment(node2, strip3[k][0], strip3[k][1], width, 1, false, 0.15);
              g.nodeKeep[node2] = 3;
            }
          }
          quays.push({ pts: strip3.flat(), w: width });
          connected = connectedNodes(g, c.marketNode);
        }
      }
      const count = Math.max(1, Math.ceil((end - first) / 15));
      let reached = false;
      for (let zone = 0; zone < count; zone++) {
        const a = first + Math.floor((end - first) * zone / count), b = first + Math.floor((end - first) * (zone + 1) / count);
        const middle = (a + b - 1) / 2;
        let best = null;
        for (let i = a; i < b; i++) {
          for (const inset of [1.5, 2.5, 3]) {
            const left = land(i, inset), right = land(i + 1, inset);
            const x = (left[0] + right[0]) / 2, y = (left[1] + right[1]) / 2;
            const link = roadConnection(c, connected, x, y, square ? 55 : 105);
            if (!link) continue;
            const score = link.d + Math.abs(i - middle) * 0.8;
            if (!best || score < best.score) best = { link, x, y, score };
            break;
          }
        }
        if (!best) continue;
        attach(c, best.link, best.x, best.y, 4.5);
        reached = true;
      }
      if (!reached) built.fill(0, first, end);
      first = end;
    }
    return quays;
  }

  // 星球推演 · 城市生成器源码/src/berth-clearance.ts
  function berthReach(site, x, y, nx, ny) {
    let width = 520;
    for (const angle of [0, -0.35, 0.35]) {
      const c = Math.cos(angle), s = Math.sin(angle);
      const dx = nx * c - ny * s, dy = nx * s + ny * c;
      let far = 0;
      for (let d = 2; d <= width + 4; d += 4) {
        const px = x + dx * d, py = y + dy * d;
        if (Math.max(Math.abs(px), Math.abs(py)) >= site.half) break;
        if (site.wet(px, py)) far = d;
        else if (far || d >= 10) break;
      }
      width = Math.min(width, far);
      if (!width) break;
    }
    return width * 0.2;
  }
  function clearOfBridge(poly, bridges) {
    return bridges.every((b) => distPolySeg(poly, b.a[0], b.a[1], b.b[0], b.b[1]) > b.width / 2 + 12);
  }
  function hullBounds(x, y, tx, ty, length, beam) {
    const ax = tx * length / 2, ay = ty * length / 2;
    const bx = -ty * beam / 2, by = tx * beam / 2;
    return [x - ax - bx, y - ay - by, x + ax - bx, y + ay - by, x + ax + bx, y + ay + by, x - ax + bx, y - ay + by];
  }

  // 星球推演 · 城市生成器源码/src/harbor-basin.ts
  function planBreakwater(h) {
    const last = h.reaches.length - 1, width = h.stone ? 10 : 7;
    const ends = [0, last].sort((a, b) => h.reaches[b] - h.reaches[a]);
    const isSea = (x, y) => h.site.waterKindAt(x, y) === 1 && h.site.riverDist(x, y) > 16;
    for (const end of ends) {
      if (!h.apronBuilt[end === 0 ? 0 : last - 1] || h.alongBank(end) || h.reaches[end] < 55) continue;
      const other = last - end;
      const x = h.line[2 * end], y = h.line[2 * end + 1], nx = h.nrm[2 * end], ny = h.nrm[2 * end + 1];
      const dx = h.line[2 * other] - x, dy = h.line[2 * other + 1] - y, span = Math.hypot(dx, dy);
      if (span < 125) continue;
      const tx = dx / span, ty = dy / span;
      const out = Math.min(h.reaches[end] * 0.95, span * 0.22, 30 + h.bayDepth * 0.9);
      const hook = Math.min(span * 0.26, Math.max(24, out * 1.1));
      const stations = [
        [x, y],
        [x + nx * out * 0.66, y + ny * out * 0.66],
        [x + nx * out * 0.9 + tx * hook * 0.19, y + ny * out * 0.9 + ty * hook * 0.19],
        [x + nx * out + tx * hook * 0.48, y + ny * out + ty * hook * 0.48],
        [x + nx * out + tx * hook, y + ny * out + ty * hook]
      ];
      const mole = [];
      let open = true;
      for (let j = 1; open && j < stations.length; j++) {
        const [ax2, ay2] = stations[j - 1], [bx2, by2] = stations[j];
        const len = Math.hypot(bx2 - ax2, by2 - ay2);
        if (len < 1) {
          open = false;
          break;
        }
        const ux = (bx2 - ax2) / len, uy = (by2 - ay2) / len, ox = -uy * width / 2, oy = ux * width / 2;
        const steps2 = Math.ceil(len / 5);
        for (let k = 1; open && k <= steps2; k++) {
          const s = k / steps2, cx = ax2 + (bx2 - ax2) * s, cy = ay2 + (by2 - ay2) * s;
          if (!isSea(cx, cy) || !h.site.wet(cx + ox, cy + oy) || !h.site.wet(cx - ox, cy - oy)) open = false;
        }
        const q = [
          ax2 + ox - ux,
          ay2 + oy - uy,
          bx2 + ox + ux,
          by2 + oy + uy,
          bx2 - ox + ux,
          by2 - oy + uy,
          ax2 - ox - ux,
          ay2 - oy - uy
        ];
        if (!clearOfBridge(q, h.bridges) || h.docks.some((d) => d.kind === "pier" && satDepth(d.poly, q) > 0)) open = false;
        mole.push({ poly: Float32Array.from(area(q) > 0 ? q : [q[6], q[7], q[4], q[5], q[2], q[3], q[0], q[1]]), kind: "mole" });
      }
      if (!open) continue;
      const light = stations[stations.length - 1];
      const mx = light[0] + tx * 34, my = light[1] + ty * 34;
      const ax = mx - nx * 18, ay = my - ny * 18, bx = mx + nx * 46, by = my + ny * 46;
      if ([...h.docks, ...mole].some((d) => distPolySeg(d.poly, ax, ay, bx, by) < 12)) continue;
      const fairway = [ax - ny * 12, ay + nx * 12, bx - ny * 12, by + nx * 12, bx + ny * 12, by - nx * 12, ax + ny * 12, ay - nx * 12];
      if (!clearOfBridge(fairway, h.bridges)) continue;
      for (let t = -18; open && t <= 46; t += 4) for (const w of [-12, 0, 12]) {
        const cx = mx + nx * t - ny * w, cy = my + ny * t + nx * w;
        if (!isSea(cx, cy) || !h.site.wet(cx, cy, -1)) open = false;
      }
      if (open) return { mole, light, fairway };
    }
    return null;
  }

  // 星球推演 · 城市生成器源码/src/wharf-layout.ts
  function surveyFrontage(line, normals, reaches, g, site) {
    const last = reaches.length - 1;
    const scores = [];
    let bayDepth = 0;
    for (let i = 0; i <= last; i++) {
      const x = line[2 * i], y = line[2 * i + 1], nx = normals[2 * i], ny = normals[2 * i + 1];
      const lx = x - 9 * nx, ly = y - 9 * ny;
      let access = 0;
      for (const edge of g.edgesNear(lx - 100, ly - 100, lx + 100, ly + 100)) {
        if (g.ebridge[edge]) continue;
        const a2 = g.ea[edge], b2 = g.eb[edge];
        const t2 = projSeg(lx, ly, g.x[a2], g.y[a2], g.x[b2], g.y[b2]);
        const rx = g.x[a2] + (g.x[b2] - g.x[a2]) * t2, ry = g.y[a2] + (g.y[b2] - g.y[a2]) * t2;
        const rank = (1 - Math.hypot(rx - lx, ry - ly) / 100) * (g.ecls[edge] <= 1 ? 1 : 0.72);
        if (rank > access && site.segDry(lx, ly, rx, ry, 0, 6)) access = rank;
      }
      const t = projSeg(x, y, line[0], line[1], line[2 * last], line[2 * last + 1]);
      const depth = (line[0] + (line[2 * last] - line[0]) * t - x) * nx + (line[1] + (line[2 * last + 1] - line[1]) * t - y) * ny;
      bayDepth = Math.max(bayDepth, depth);
      const a = 2 * Math.max(0, i - 2), b = 2 * Math.min(last, i + 2);
      const straight = Math.max(0, normals[a] * normals[b] + normals[a + 1] * normals[b + 1]);
      scores.push(1.6 * access + Math.min(1, reaches[i] / 80) + 0.65 * straight + 0.35 * Math.max(-1, Math.min(1, depth / 45)));
    }
    return { scores, bayDepth };
  }
  function planPiers(form, scores, reaches, alongBank, aprons, pop, rng2) {
    const stations = [];
    for (let i = 2; i < scores.length - 2; i++) {
      if (!aprons[i - 1] || !aprons[i] || Math.min(reaches[i - 1], reaches[i], reaches[i + 1]) < (alongBank(i) ? 17 : 12)) continue;
      stations.push({ i, rank: scores[i] + 0.32 * rng2() });
    }
    stations.sort((a, b) => b.rank - a.rank);
    if (form === "landing" || form === "quay") {
      return stations.map((s) => ({ i: s.i, cargo: form === "quay" }));
    }
    const front = (scores.length - 1) * 10;
    const groups = Math.max(1, Math.min(Math.ceil(Math.sqrt(pop) / 34), Math.round(front / 128)));
    const selected = [];
    const primary = [];
    for (const { i } of stations) {
      if (primary.length >= groups) break;
      const separation = alongBank(i) ? 16 : 13;
      if (primary.some((other) => Math.abs(other - i) < separation)) continue;
      primary.push(i);
      selected.push({ i, cargo: true });
    }
    for (const anchor of primary) {
      if (alongBank(anchor) || pop < 6500) continue;
      let nearest;
      for (const station of stations) {
        const gap = Math.abs(station.i - anchor);
        if (gap < 3 || gap > 6 || alongBank(station.i) || selected.some((s) => Math.abs(s.i - station.i) < 3)) continue;
        if (!nearest || station.rank > nearest.rank) nearest = station;
      }
      if (nearest) selected.push({ i: nearest.i, cargo: false });
    }
    return selected;
  }

  // 星球推演 · 城市生成器源码/src/harbor-fleet.ts
  var BOAT_STRIDE = 6;
  var SKIFF = 0;
  var FERRY = 1;
  var FISHING = 2;
  var LIGHTER = 3;
  var COASTER = 4;
  var dimensions = [
    [5.5, 8.5, 0.23],
    [9, 14, 0.32],
    [9, 16, 0.28],
    [13, 23, 0.23],
    [18, 29, 0.27]
  ];
  var fleets = {
    landing: [SKIFF, FERRY, FERRY, SKIFF, FISHING],
    fishing: [FISHING, FISHING, FISHING, SKIFF, FERRY],
    inland: [LIGHTER, FERRY, LIGHTER, FISHING, SKIFF],
    seaport: [COASTER, LIGHTER, FISHING, COASTER, SKIFF, FERRY]
  };
  function withinBerthStrip(h, i, x, y) {
    const n = h.reaches.length;
    let nearest = Infinity, margin = -Infinity;
    for (let k = Math.max(0, i - 4); k < Math.min(n - 1, i + 4); k++) {
      const ax = h.line[2 * k], ay = h.line[2 * k + 1];
      const dx = h.line[2 * k + 2] - ax, dy = h.line[2 * k + 3] - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const ox = x - ax - t * dx, oy = y - ay - t * dy, d2 = ox * ox + oy * oy;
      if (d2 >= nearest) continue;
      nearest = d2;
      const reach = h.reaches[k] + t * (h.reaches[k + 1] - h.reaches[k]);
      margin = reach - Math.sqrt(d2);
    }
    return margin >= 0.35;
  }
  function moor(h, boats, moorings, v, inside) {
    const { x, y, angle, length, beam, kind } = v, tx = Math.cos(angle), ty = Math.sin(angle);
    const hull = hullBounds(x, y, tx, ty, length, beam);
    if (!clearOfBridge(hull, h.bridges) || h.docks.some((d) => satDepth(d.poly, hull) > 0)) return false;
    const berth = hullBounds(x, y, tx, ty, length + 2, beam + 1.2);
    if (moorings.some((other) => satDepth(other, berth) > 0)) return false;
    const sections = Math.ceil(length / 4);
    for (let k = 0; k <= sections; k++) {
      const offset = length * (k / sections - 0.5);
      for (const across of [-beam / 2, 0, beam / 2]) {
        const px = x + tx * offset - ty * across, py = y + ty * offset + tx * across;
        if (!h.site.wet(px, py, -0.35) || !inside(px, py)) return false;
      }
    }
    boats.push(x, y, angle, length, beam, kind);
    moorings.push(berth);
    return true;
  }
  function planHarborFleet(h) {
    const random = rng(hash32(h.seed, "moored-vessels"));
    const boats = [], moorings = [];
    const n = h.reaches.length;
    const limit = Math.min(32, Math.max(1, Math.ceil(Math.sqrt(h.population) / 12)));
    const profile = h.form === "landing" ? fleets.landing : h.waterKind === 1 && h.population >= 8e3 ? fleets.seaport : h.form === "loading" || h.waterKind !== 1 && h.population >= 4600 ? fleets.inland : fleets.fishing;
    function tryMoor(i, pier, side = 1) {
      const nx = h.nrm[i * 2], ny = h.nrm[i * 2 + 1];
      const tx = pier ? nx : -ny, ty = pier ? ny : nx;
      const berthGap = 0.7 + random() * 0.45;
      const begin = random.int(profile.length);
      const tried = /* @__PURE__ */ new Set();
      for (let j = 0; j < profile.length; j++) {
        const kind = profile[(begin + j) % profile.length];
        if (tried.has(kind)) continue;
        tried.add(kind);
        const [minLength, maxLength, ratio] = dimensions[kind];
        const available = pier ? pier.len - Math.max(pier.start, h.apron(i)) - 2.5 : maxLength;
        const top = Math.min(maxLength, available);
        if (top < minLength) continue;
        const length = minLength + random() * (top - minLength);
        const beam = length * ratio * (0.94 + 0.12 * random());
        let x, y;
        if (pier) {
          const room = Math.max(0, available - length);
          const offset = pier.len - 1.25 - length / 2 - random() * room;
          const cross = side * (pier.wp / 2 + beam / 2 + berthGap);
          x = pier.x + nx * offset - ny * cross;
          y = pier.y + ny * offset + nx * cross;
        } else {
          const run = Math.max(1, Math.ceil(length / 20));
          let frontage = i >= run && i + run < n;
          for (let k = i - run; frontage && k < i + run; k++) frontage = !!h.apronBuilt[k];
          if (!frontage) continue;
          const offset = h.apron(i) + beam / 2 + berthGap;
          x = h.line[i * 2] + nx * offset;
          y = h.line[i * 2 + 1] + ny * offset;
        }
        const angle = Math.atan2(ty, tx) + (random() < 0.5 ? 0 : Math.PI);
        if (moor(h, boats, moorings, { x, y, angle, length, beam, kind }, (px, py) => withinBerthStrip(h, i, px, py))) return;
      }
    }
    const berths = [];
    for (const pier of h.berthLocations) {
      if (h.alongBank(pier.i)) continue;
      berths.push({ i: pier.i, pier, side: 1 }, { i: pier.i, pier, side: -1 });
    }
    for (let i = 1; i < n - 1; i++) {
      if (!h.apronBuilt[i - 1] || !h.apronBuilt[i]) continue;
      berths.push({ i });
      i += h.alongBank(i) ? 1 + random.int(3) : 3 + random.int(4);
    }
    for (let k = berths.length - 1; k > 0; k--) {
      const j = random.int(k + 1);
      [berths[k], berths[j]] = [berths[j], berths[k]];
    }
    for (const b of berths) {
      if (boats.length / BOAT_STRIDE >= limit) break;
      tryMoor(b.i, b.pier, b.side);
    }
    return boats;
  }
  function planLandingFleet(site, docks, bridges, seed) {
    const random = rng(hash32(seed, "ferry-landings"));
    const boats = [], moorings = [];
    for (const dock of docks) {
      const q = dock.poly;
      const rx = (q[0] + q[6]) / 2, ry = (q[1] + q[7]) / 2;
      const dx = (q[2] + q[4]) / 2 - rx, dy = (q[3] + q[5]) / 2 - ry;
      const span = Math.hypot(dx, dy);
      if (span < 4) continue;
      const nx = dx / span, ny = dy / span, tx = -ny, ty = nx;
      const width = Math.hypot(q[6] - q[0], q[7] - q[1]);
      const line = [], reaches = [];
      for (let k = -3; k <= 3; k++) {
        const ax = rx + tx * k * 10, ay = ry + ty * k * 10;
        let d = -20;
        while (d < 25 && !site.wet(ax + nx * d, ay + ny * d)) d++;
        const x = ax + nx * d, y = ay + ny * d;
        line.push(x, y);
        reaches.push(d === -20 || d >= 25 ? 0 : berthReach(site, x, y, nx, ny));
      }
      const first = random() < 0.5 ? 1 : -1;
      const kinds = random() < 0.65 ? [FERRY, SKIFF] : [SKIFF, FERRY];
      for (const kind of kinds) {
        const [min, max, ratio] = dimensions[kind], length = min + random() * (max - min);
        const beam = length * ratio;
        const at2 = Math.min(span - 1.1, Math.max(4.8, span * 0.7));
        let moored = false;
        for (const side of [first, -first]) {
          const along = side * (width / 2 + length / 2 + 0.6);
          const x = rx + tx * along + nx * at2, y = ry + ty * along + ny * at2;
          const angle = Math.atan2(-side * ty, -side * tx);
          moored = moor(
            { site, bridges, docks },
            boats,
            moorings,
            { x, y, angle, length, beam, kind },
            (px, py) => withinBerthStrip({ line, reaches }, 3, px, py)
          );
          if (moored) break;
        }
        if (moored) break;
      }
    }
    return boats;
  }

  // 星球推演 · 城市生成器源码/src/harbor.js
  function harborForm(sea, population, length, curve, stone3) {
    if (population < (sea ? 2600 : 4600) || length < 96) return "landing";
    if (sea && population > 2e4 && length > 230 && curve > 15) return "basin";
    if (!stone3 || sea && population >= 12e3) return "piers";
    return population < 14e3 || length < 155 ? "quay" : "loading";
  }
  function buildHarbor(c) {
    const { site, p, M, builtR, input, g } = c, pop = input.city.population, R = rng(hash32(p.seed, "harbor"));
    const rings2 = site.fine ? waterRingsFine(site) : [];
    const fz = site.fine, kindNear = (x, y) => {
      if (!fz) return 0;
      const nf = fz.nf, cf = fz.cf, i02 = Math.round((x + site.half) / cf), j0 = Math.round((y + site.half) / cf);
      let k1 = 0;
      for (let dj = -3; dj <= 3; dj++) for (let di = -3; di <= 3; di++) {
        const i = i02 + di, j = j0 + dj;
        if (i < 0 || j < 0 || i >= nf || j >= nf) continue;
        const kk = fz.kind[j * nf + i];
        if (kk === 1 || kk === 2) return kk;
        if (kk === 3) k1 = 3;
      }
      return k1;
    };
    const wantLake = input.city.type === "lake-port";
    const fortF = c.fort && c.fort.frame && c.fort.wall !== "open" && c.fort.wall !== "ring" ? c.fort : null;
    let ref = M, refGate = null;
    if (fortF) {
      let bestG = null;
      for (const gt of fortF.gates) {
        const ol = Math.hypot(gt.ox, gt.oy) || 1;
        for (let d = 20; d < 700; d += 6) {
          const x = gt.x + gt.ox / ol * d, y = gt.y + gt.oy / ol * d;
          if (site.wet(x, y, 0)) {
            if (!bestG || d < bestG.d) bestG = { d, x, y, gt };
            break;
          }
        }
      }
      if (bestG) {
        ref = [bestG.x, bestG.y];
        refGate = bestG.gt;
      }
    }
    let best = null;
    for (const r of rings2) {
      if (Math.abs(area(r.pts)) < 2e5) continue;
      const P2 = r.pts, m2 = P2.length / 2;
      for (let i = 0; i < m2; i++) {
        const kn = kindNear(P2[i * 2], P2[i * 2 + 1]);
        if (kn !== 1 && kn !== 2 && kn !== 3) continue;
        const d = Math.hypot(P2[i * 2] - ref[0], P2[i * 2 + 1] - ref[1]) + (kn === 3 ? 250 : 0) + (wantLake && kn !== 2 ? 400 : 0);
        if (!best || d < best.d) best = { d, r, i, kn };
      }
    }
    if (!best || best.d > (fortF && refGate ? 300 : builtR * 1.3 + 400)) return null;
    const ring = lfResample(closeRing(Array.from(best.r.pts)), 8);
    if (Math.hypot(ring[0] - ring.at(-2), ring[1] - ring.at(-1)) < 0.01) ring.splice(-2);
    const m = ring.length / 2;
    let i0 = 0, bd = Infinity;
    for (let i = 0; i < m; i++) {
      const d = Math.hypot(ring[i * 2] - ref[0], ring[i * 2 + 1] - ref[1]);
      if (d < bd) {
        bd = d;
        i0 = i;
      }
    }
    const stone3 = p.quayKind === "quay", wq = stone3 ? 9 : 6;
    const shoreLength = fortF ? Math.min(1e3, 140 + Math.sqrt(pop) * 2.3) : Math.min(1600, 160 + Math.sqrt(pop) * 3.2);
    const Lq = harborForm(best.kn === 1, pop, shoreLength, 0, stone3) === "landing" ? 100 : best.kn === 3 ? Math.min(shoreLength, 180 + Math.sqrt(pop) * 1.4) : shoreLength;
    const reach = fortF ? 300 + Math.sqrt(pop) * 1.3 : builtR * 1.15 + 120;
    const fortB = c.fort && c.fort.wall !== "open" && c.fort.wall !== "ring" ? c.fort : null;
    const cityShore = (i) => {
      const x = ring[i * 2], y = ring[i * 2 + 1];
      if (!c.clearOfMoat(x, y, x, y, 15 + p.wStreet / 2)) return false;
      if (fortF) return Math.hypot(x - ref[0], y - ref[1]) < reach;
      if (fortB) return fortB.inside(x, y) || fortB.dWall(x, y, 120) < 75;
      if (!c.urbanAt) return true;
      for (const r of [20, 50, 80]) for (let a2 = 0; a2 < 8; a2++) if (c.urbanAt(x + Math.cos(a2 * 0.785) * r, y + Math.sin(a2 * 0.785) * r) > 0.45) return true;
      return false;
    };
    if (!cityShore(i0)) {
      let bi = -1, bd2 = Infinity;
      for (let i = 0; i < m; i++) {
        const d = Math.hypot(ring[i * 2] - ref[0], ring[i * 2 + 1] - ref[1]);
        if (d < bd2 && d < reach && cityShore(i)) {
          bd2 = d;
          bi = i;
        }
      }
      if (bi < 0) return null;
      i0 = bi;
    }
    let a = i0, b = i0, L = 0;
    while (L < Lq) {
      const na = (a - 1 + m) % m, nb = (b + 1) % m;
      const da = cityShore(na) ? Math.hypot(ring[na * 2] - ref[0], ring[na * 2 + 1] - ref[1]) : Infinity, db = cityShore(nb) ? Math.hypot(ring[nb * 2] - ref[0], ring[nb * 2 + 1] - ref[1]) : Infinity;
      if (da > reach && db > reach) break;
      if (da <= db) {
        L += Math.hypot(ring[na * 2] - ring[a * 2], ring[na * 2 + 1] - ring[a * 2 + 1]);
        a = na;
      } else {
        L += Math.hypot(ring[nb * 2] - ring[b * 2], ring[nb * 2 + 1] - ring[b * 2 + 1]);
        b = nb;
      }
      if ((b - a + m) % m >= m - 2) break;
    }
    const idx = [];
    for (let i = a; ; i = (i + 1) % m) {
      idx.push(i);
      if (i === b) break;
    }
    if (idx.length < 6) return null;
    let line = [];
    for (const i of idx) line.push(ring[i * 2], ring[i * 2 + 1]);
    for (let t = 0; t < 3; t++) {
      const o = line.slice();
      for (let i = 2; i < line.length - 2; i += 2) {
        o[i] = (line[i - 2] + line[i] * 2 + line[i + 2]) / 4;
        o[i + 1] = (line[i - 1] + line[i + 1] * 2 + line[i + 3]) / 4;
      }
      line = o;
    }
    line = lfResample(line, 10);
    const n = line.length / 2;
    const nrm = [];
    for (let i = 0; i < n; i++) {
      const pa = Math.max(0, i - 1), pb = Math.min(n - 1, i + 1), tx = line[pb * 2] - line[pa * 2], ty = line[pb * 2 + 1] - line[pa * 2 + 1], tl = Math.hypot(tx, ty) || 1;
      let nx = -ty / tl, ny = tx / tl;
      const x = line[i * 2], y = line[i * 2 + 1];
      if (!site.wet(x + nx * 10, y + ny * 10) && site.wet(x - nx * 10, y - ny * 10)) {
        nx = -nx;
        ny = -ny;
      }
      nrm.push(nx, ny);
    }
    const reaches = Array.from({ length: n }, (_, i) => berthReach(site, line[2 * i], line[2 * i + 1], nrm[2 * i], nrm[2 * i + 1]));
    const waterKinds = [0, 0, 0, 0], berthKinds = [];
    for (let i = 0; i < n; i++) {
      const distance4 = Math.min(12, reaches[i] * 0.9);
      const kind = site.waterKindAt(line[i * 2] + nrm[i * 2] * distance4, line[i * 2 + 1] + nrm[i * 2 + 1] * distance4);
      berthKinds.push(kind);
      if (kind >= 1 && kind <= 3) waterKinds[kind]++;
    }
    let waterKind = best.kn;
    for (const kind of [1, 2, 3]) if (waterKinds[kind] > waterKinds[waterKind]) waterKind = kind;
    const alongBank = (i) => waterKind === 3 || berthKinds[i] === 3 || reaches[i] <= 40;
    const sea = waterKind === 1;
    const { scores, bayDepth } = surveyFrontage(line, nrm, reaches, g, site);
    let form = harborForm(sea, pop, lfLength(line), bayDepth, stone3);
    const docks = [], lights = [], berthLocations = [], quayParts = [];
    const apronBuilt = new Uint8Array(n - 1);
    const atCreekMouth = (x, y) => site.fine?.cd && site.fbil(site.fine.cd, x, y) < Math.max(7, site.fine.cf);
    const apron = (i) => {
      const busy = Math.max(0, Math.min(1, (scores[i] - 1.3) / 1.65));
      const width = form === "landing" ? 3.2 : wq * (0.6 + 0.28 * busy) + (form === "loading" || form === "basin" ? 4.5 * busy : 0);
      return Math.min(width, reaches[i] * 0.36);
    };
    for (let i = 1; i < n; i++) {
      const ax = line[i * 2 - 2], ay = line[i * 2 - 1], bx = line[i * 2], by = line[i * 2 + 1];
      if (atCreekMouth(ax, ay) || atCreekMouth((ax + bx) / 2, (ay + by) / 2) || atCreekMouth(bx, by)) continue;
      const anx = nrm[i * 2 - 2], any = nrm[i * 2 - 1], bnx = nrm[i * 2], bny = nrm[i * 2 + 1];
      const wa = apron(i - 1), wb = apron(i);
      if (Math.min(wa, wb) < 1 || !site.wet(ax + anx * wa, ay + any * wa) || !site.wet(bx + bnx * wb, by + bny * wb)) continue;
      const q = [ax - anx * 1.5, ay - any * 1.5, bx - bnx * 1.5, by - bny * 1.5, bx + bnx * wb, by + bny * wb, ax + anx * wa, ay + any * wa];
      if (![0.25, 0.5, 0.75].every((t) => site.wet(q[6] + (q[4] - q[6]) * t, q[7] + (q[5] - q[7]) * t)) || !clearOfBridge(q, c.bridges)) continue;
      apronBuilt[i - 1] = 1;
      quayParts[i - 1] = { poly: Float32Array.from(area(q) > 0 ? q : [q[6], q[7], q[4], q[5], q[2], q[3], q[0], q[1]]), kind: "quay" };
    }
    const quays = connectWharves(c, line, nrm, apronBuilt, !!fortF, wq);
    for (let i = 0; i < apronBuilt.length; i++) if (apronBuilt[i]) docks.push(quayParts[i]);
    if (!docks.length) return null;
    const mid = Math.floor(n / 2);
    const pierSpots = planPiers(form, scores, reaches, alongBank, apronBuilt, pop, R);
    for (const { i, cargo } of pierSpots) {
      const x = line[i * 2], y = line[i * 2 + 1], nx = nrm[i * 2], ny = nrm[i * 2 + 1];
      const wp = form === "landing" ? 4 : cargo ? stone3 ? 9.5 : 7 : 4.2;
      if (atCreekMouth(x, y) || !apronBuilt[i - 1] || !apronBuilt[i]) continue;
      let len = 0;
      const want = form === "landing" ? 13 + R() * 8 : alongBank(i) ? 14 + R() * 12 : cargo ? 35 + Math.min(30, Math.sqrt(pop) / 7) + R() * 14 : 16 + R() * 14;
      const start = apron(i), limit = Math.min(want + start, reaches[i - 1], reaches[i], reaches[i + 1]);
      for (let d = start; d <= limit; d += 3) {
        if (!site.wet(x + nx * d - ny * wp / 2, y + ny * d + nx * wp / 2, 1) || !site.wet(x + nx * d + ny * wp / 2, y + ny * d - nx * wp / 2, 1)) break;
        len = d;
      }
      if (len < start + (form === "landing" ? 6 : 10)) continue;
      const foot = form === "landing" ? -1.2 : start;
      const flare = form === "landing" ? 1.7 : 1;
      const bx = x + nx * foot, by = y + ny * foot, ex = x + nx * len, ey = y + ny * len, ox = -ny * wp / 2, oy = nx * wp / 2;
      const q = [bx + ox * flare, by + oy * flare, ex + ox, ey + oy, ex - ox, ey - oy, bx - ox * flare, by - oy * flare];
      if (!clearOfBridge(q, c.bridges) || docks.some((d) => d.kind === "pier" && satDepth(d.poly, q) > 0)) continue;
      berthLocations.push({ i, x, y, nx, ny, start: foot, len, wp });
      docks.push({ poly: Float32Array.from(area(q) > 0 ? q : [q[6], q[7], q[4], q[5], q[2], q[3], q[0], q[1]]), kind: "pier" });
      if (form === "landing" || form === "quay") break;
    }
    let fairway = null;
    if (form === "basin") {
      const basin = planBreakwater({ site, bridges: c.bridges, docks, line, nrm, reaches, apronBuilt, alongBank, stone: stone3, bayDepth });
      if (basin) {
        docks.push(...basin.mole);
        lights.push(...basin.light);
        fairway = basin.fairway;
      }
    }
    if (form === "basin" && !lights.length) form = "piers";
    if (form === "piers" && berthLocations.length < 2) form = "quay";
    const mooringObstacles = fairway ? [...docks, { poly: fairway }] : docks;
    const boats = planHarborFleet({
      site,
      bridges: c.bridges,
      docks: mooringObstacles,
      line,
      nrm,
      reaches,
      apronBuilt,
      apron,
      alongBank,
      berthLocations,
      form,
      waterKind,
      population: pop,
      seed: p.seed
    });
    const labelOffset = Math.min(40, reaches[mid] * 0.85);
    return { docks, boats, lights, waterKind, quays, form, label: [line[mid * 2] + nrm[mid * 2] * labelOffset, line[mid * 2 + 1] + nrm[mid * 2 + 1] * labelOffset] };
  }

  // 星球推演 · 城市生成器源码/src/walled-district.js
  function landOnSide(poly, a, b) {
    const arc = [a.x, a.y];
    for (let j = (a.side + 2) % poly.length; j !== (b.side + 2) % poly.length; j = (j + 2) % poly.length)
      arc.push(poly[j], poly[j + 1]);
    arc.push(b.x, b.y);
    return Math.abs(area(arc));
  }
  function streetAcross(face, g, open, typical) {
    const { poly, nodes, area: size } = face;
    const [x0, y0, x1, y1] = bbox(poly), [cx, cy] = centroid(poly);
    const radius = Math.hypot(x1 - x0, y1 - y0);
    const edges = nodes.map((a, i) => {
      const b = nodes[(i + 1) % nodes.length], edge = g.edgeBetween(a, b);
      const dx = g.x[b] - g.x[a], dy = g.y[b] - g.y[a];
      return { a, b, side: i * 2, dx, dy, length: Math.hypot(dx, dy), joins: edge >= 0 && !g.ebridge[edge] };
    });
    const longest = edges.reduce((a, b) => b.length > a.length ? b : a);
    const axis = Math.atan2(longest.dy, longest.dx);
    let best = null;
    for (let i = 0; i < 8; i++) {
      const angle = axis + i * Math.PI / 8, ux = Math.cos(angle), uy = Math.sin(angle);
      const vx = -uy, vy = ux;
      for (const shift of [0, -0.12, 0.12, -0.24, 0.24]) {
        const x = cx + radius * shift * vx, y = cy + radius * shift * vy;
        const ax = x - radius * ux, ay = y - radius * uy, bx = x + radius * ux, by = y + radius * uy;
        const cuts = [];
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
          if (best && score <= best.score || !open(a.x, a.y, b.x, b.y)) continue;
          best = { a, b, score };
        }
      }
    }
    return best;
  }
  function completeWalledDistrict(wall, g, site, p, segOK) {
    const typical = p.blockLen * p.blockDepth;
    const buffer = p.wStreet / 2 + 1;
    const clear = (ax, ay, bx, by) => {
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
        const poly = nodes.flatMap((n) => [g.x[n], g.y[n]]), size = area(poly);
        if (size < typical * 5 || nodes.some((n) => !pointInPoly(g.x[n], g.y[n], wall.poly))) continue;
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

  // 星球推演 · 城市生成器源码/src/bridgehead-ward.ts
  var at = (p, i) => [p[i], p[i + 1]];
  var node = (g, n) => [g.x[n], g.y[n]];
  var distance2 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  var vertex2 = (p, x, y) => distPolySeg(p, x, y, x, y);
  function windowAround(bounds, pad, maxCells) {
    const [l, t, r, b] = bounds, span = Math.max(r - l, b - t) + 2 * pad, cell = Math.max(3, span / maxCells);
    return { x: l - pad, y: t - pad, cell, n: Math.ceil(span / cell) + 2 };
  }
  function paint(mask, w, p) {
    rasterPoly(mask, w.n, w.cell, 0, Float64Array.from(p, (v, i) => v - (i % 2 ? w.y : w.x)), 1);
  }
  function rings(field, w) {
    return marching(field, w.n, 0.5).map((r) => {
      const contour = douglas(r, 0.8).slice(0, -2);
      return contour.map((v, i) => (i % 2 ? w.y : w.x) + v * w.cell);
    }).filter((r) => r.length >= 8 && isSimple(r));
  }
  var physicalBanks = /* @__PURE__ */ new WeakMap();
  function existingLandRings({ site, fort }) {
    let result = physicalBanks.get(fort);
    if (result) return result;
    const w = windowAround(bbox(fort.poly), 10, 380), dry3 = new Uint8Array(w.n * w.n);
    paint(dry3, w, fort.poly);
    for (let k = 0; k < dry3.length; k++) if (dry3[k] && site.wet(w.x + k % w.n * w.cell, w.y + Math.floor(k / w.n) * w.cell, 1.4)) dry3[k] = 0;
    result = rings(dry3, w);
    physicalBanks.set(fort, result);
    return result;
  }
  function landRoutes(o) {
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
    return (point, e) => {
      const a = g.ea[e], b = g.eb[e], p = node(g, a), q = node(g, b);
      const first = lengths[a] + distance2(p, point), second = lengths[b] + distance2(q, point);
      const result = Math.min(first, second);
      if (result > limit || !o.site.segDry(...first <= second ? p : q, ...point, 0, 6)) return Infinity;
      return result;
    };
  }
  function parcelAnchor(b, ring, site) {
    const inside = (p) => pointInPoly(...p, b.poly) && pointInPoly(...p, ring) && !site.wet(...p, 1);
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
  function residentialQuarter(lots) {
    return lots.length >= 4 && lots.filter((b) => !b.suburb && !b.riverFrontage).length >= 2;
  }
  function quarterCenter(ring, lots, site) {
    const target = centroid(ring);
    const seats = lots.map((b) => ({ b, xy: parcelAnchor(b, ring, site) })).filter((s) => s.xy !== null);
    seats.sort((a, b) => distance2(a.xy, target) - distance2(b.xy, target) || b.b.area - a.b.area);
    return seats[0]?.xy;
  }
  function markQuarter(ring, lots, gates, addedGateCount, reused, center) {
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
  function gateFits(o, e, point, width) {
    const f = gateFeature(o.g, e, point, width), s = f.s, r = f.passageWidth / 2 + s * 0.5, ux = Math.cos(f.ang), uy = Math.sin(f.ang);
    const footprint2 = Float32Array.from([[-s * 0.5, -r], [s * 0.5, -r], [s * 0.5, r], [-s * 0.5, r]].flatMap(([u, v]) => [point[0] + ux * u - uy * v, point[1] + uy * u + ux * v]));
    if (!o.site.polyDry(footprint2, 0.5, 2)) return false;
    const [l, t, rr, b] = bbox(footprint2);
    return !o.blocks.some((lot) => lot.bbox[0] < rr && lot.bbox[2] > l && lot.bbox[1] < b && lot.bbox[3] > t && (pointInPoly(...at(lot.poly, 0), footprint2) || [0, 2, 4, 6].some((i) => distPolySeg(lot.poly, ...at(footprint2, i), ...at(footprint2, (i + 2) % 8)) < 0.25)));
  }
  function gateFeature(g, e, point, wallW) {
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
  function landingGate(o, ring, routes, width) {
    const { g } = o, far = node(g, o.far);
    const outgoing = g.adj[o.far].filter((e) => g.alive[e] && !g.ebridge[e]).sort((a, b) => g.ecls[a] - g.ecls[b]);
    let landing = null;
    for (const e of outgoing) {
      const other = node(g, g.other(e, o.far)), len = distance2(far, other);
      for (const d of [9, 15, 23, 5, 31]) {
        const t = Math.min(0.85, d / Math.max(1, len));
        const point = [far[0] + (other[0] - far[0]) * t, far[1] + (other[1] - far[1]) * t];
        if (!pointInPoly(...point, ring) || !Number.isFinite(routes(point, e)) || !gateFits(o, e, point, width)) continue;
        landing = { e, point };
        break;
      }
      if (landing) break;
    }
    return landing;
  }
  function standingCurtain(fort, site, rim, river) {
    const margin = Math.max(13, fort.wallW + 5), segments = [], ends = [];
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
        if (rim.near(...pt, margin) && river.near(...pt, margin) && site.riverWidthAt(...pt) >= 12 && !ends.some((other) => distance2(pt, other) < margin * 2)) ends.push(pt);
      }
    }
    if (ends.length < 2 || protectedLength < Math.max(65, rim.length * 0.21)) return null;
    const count = Math.max(12, Math.ceil(rim.length / 12)), step = rim.length / count;
    let open = 0, longest = 0, total = 0, wrappedPrefix = 0;
    for (let i = 0; i < count; i++) {
      const [x, y] = rim.at(step * (i + 0.5));
      if (site.wet(x, y, margin) || segments.some((line) => line.near(x, y, margin))) {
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
  function existingQuarter(o, routes, river) {
    const { fort, g, site, candidates } = o, far = node(g, o.far), home = node(g, o.home);
    if (!river || fort.wall !== "follow" || !candidates.some((b) => fort.inside(...centroid(b.poly)))) return null;
    const motherArea = Math.abs(area(fort.poly));
    for (const ring of existingLandRings(o)) {
      if (pointInPoly(...home, ring) || vertex2(ring, ...far) > Math.max(30, o.streetWidth * 3) || Math.abs(area(ring)) > motherArea * 0.76) continue;
      const lots = candidates.filter((b) => pointInPoly(...centroid(b.poly), ring));
      if (!residentialQuarter(lots)) continue;
      const rim = new LfLine([...ring, ring[0], ring[1]]);
      const curtain = standingCurtain(fort, site, rim, river);
      if (!curtain) continue;
      const center = quarterCenter(ring, lots, site);
      if (!center) continue;
      const entries = fort.gates.flatMap((gt) => {
        if (!rim.near(gt.x, gt.y, Math.max(15, fort.wallW + 4))) return [];
        const point = [gt.x, gt.y];
        const edges = g.edgesNear(gt.x - 12, gt.y - 12, gt.x + 12, gt.y + 12).filter((e) => !g.ebridge[e] && distPtSeg(...point, ...node(g, g.ea[e]), ...node(g, g.eb[e])) <= g.ew[e] / 2 + 1);
        if (!edges.length) return [];
        return [{ point, walk: Math.min(...edges.map((e) => routes(point, e))) }];
      }).sort((a, b) => a.walk - b.walk);
      const gates = entries.map((q) => q.point);
      let added = 0;
      if (!entries.length || entries[0].walk > Math.max(35, Math.min(60, o.streetWidth * 3))) {
        const landing = landingGate(o, ring, routes, fort.wallW * 0.74);
        if (!landing) continue;
        const nearGate = fort.features.find((f) => f.kind === "gatehouse" && distance2([f.x, f.y], landing.point) < 8 && distPtSeg(f.x, f.y, ...node(g, g.ea[landing.e]), ...node(g, g.eb[landing.e])) < 2);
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
  function crossingRiver(o, crossing = o.crossing) {
    let channel = null, best = Infinity;
    for (const water3 of o.site.rivers) {
      if (!water3?.length) continue;
      const pts = [];
      let width2 = 0;
      for (let i = 0; i < water3.length; i += 3) {
        pts.push(water3[i], water3[i + 1]);
        width2 = Math.max(width2, water3[i + 2]);
      }
      const line2 = new LfLine(pts), q = line2.near(...crossing, Math.max(width2, 8));
      if (q && q.d < best) {
        channel = { line: line2, width: width2 };
        best = q.d;
      }
    }
    if (!channel) return null;
    const { line, width } = channel;
    const near = (x, y, margin) => {
      const q = line.near(x, y, width / 2 + margin + 5);
      return !!q && q.d <= o.site.riverWidthAt(x, y) / 2 + margin + 3 && o.site.riverDist(x, y) <= margin;
    };
    const tip = (point, radius) => {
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
  function waterfront(line, onBank, margin, focus) {
    const L = line.length, count = Math.max(8, Math.ceil(L / 3)), step = L / count;
    const test = (s) => {
      const [x, y] = line.at((s % L + L) % L);
      return onBank(x, y, margin);
    };
    const flags = Array.from({ length: count }, (_, i) => test((i + 0.5) * step));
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
    const refine = (s, enter) => {
      let l = s - step * 0.5, r = s + step * 0.5;
      for (let k = 0; k < 8; k++) {
        const m = (l + r) / 2;
        if (test(m) === enter) r = m;
        else l = m;
      }
      return (l + r) / 2;
    };
    const start = (refine((last - longest + 1) * step, true) % L + L) % L, endLength = refine((last + 1) * step, false) - refine((last - longest + 1) * step, true);
    const end = start + endLength, point = (s) => line.at(s % L).slice(0, 2);
    const termini = [point(start), point(end)];
    if (distance2(termini[0], termini[1]) < 22) return null;
    return { start, end, termini, covers: (s) => (s - start + L) % L <= end - start };
  }
  function solidCurtains(line, holes, width) {
    const L = line.length, ordered = holes.flatMap(([a, b]) => [-2 * L, -L, 0, L, 2 * L].map((shift) => [a + shift, b + shift])).sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const cut of ordered) {
      const prev = merged[merged.length - 1];
      if (prev && cut[0] <= prev[1]) prev[1] = Math.max(prev[1], cut[1]);
      else merged.push(cut);
    }
    const pieces = [];
    for (let i = 1; i < merged.length; i++) {
      const start = merged[i - 1][1], end = merged[i][0];
      if (start < 0 || start >= L || end - start < 0.01) continue;
      if (end - start < width * 1.4) return null;
      const atS = (s) => line.at((s % L + L) % L).slice(0, 2);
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
  function thresholds(g, line, width, fronts) {
    const list = [];
    for (let i = 2; i < line.P.length; i += 2) {
      const a = at(line.P, i - 2), b = at(line.P, i), len = distance2(a, b);
      for (const e of g.edgesNear(Math.min(a[0], b[0]) - 1, Math.min(a[1], b[1]) - 1, Math.max(a[0], b[0]) + 1, Math.max(a[1], b[1]) + 1)) {
        const p = node(g, g.ea[e]), q = node(g, g.eb[e]), hit = segX(...a, ...b, ...p, ...q);
        if (!hit) continue;
        const pt = [a[0] + (b[0] - a[0]) * hit[0], a[1] + (b[1] - a[1]) * hit[0]];
        const s = line.acc[i / 2 - 1] + len * hit[0];
        if (fronts.some((front) => front.covers(s)) || list.some((h) => distance2(h.point, pt) < 2)) continue;
        const sin = Math.abs((b[0] - a[0]) * (q[1] - p[1]) - (b[1] - a[1]) * (q[0] - p[0])) / (len * distance2(p, q));
        if (sin < 0.28 || g.ebridge[e]) return null;
        list.push({ point: pt, edge: e, s, gap: (g.ew[e] / 2 + width / 2 + 1.2) / sin });
      }
    }
    if (!list.length && !fronts.length || list.length > 10) return null;
    const holes = list.map((h) => [h.s - h.gap, h.s + h.gap]);
    for (const front of fronts) holes.push([front.start, front.end]);
    const pieces = solidCurtains(line, holes, width);
    return pieces ? { line, list, pieces } : null;
  }
  function dryIsland(w, site, closest, maxArea) {
    const n = w.n, mask = new Uint8Array(n * n);
    const xy = (k) => [w.x + k % n * w.cell, w.y + Math.floor(k / n) * w.cell];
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
    const island = rings(Uint8Array.from(mask, (v) => Number(v === 1)), w).find((r) => pointInPoly(...closest, r));
    return { open: false, island };
  }
  function waterEnclosedQuarter(o) {
    const { g, site, fort, candidates } = o, far = node(g, o.far), home = node(g, o.home);
    if (!residentialQuarter(candidates) || !candidates.some((b2) => !fort.inside(...centroid(b2.poly)))) return null;
    const bounds = [
      Math.min(...candidates.map((b2) => b2.bbox[0])),
      Math.min(...candidates.map((b2) => b2.bbox[1])),
      Math.max(...candidates.map((b2) => b2.bbox[2])),
      Math.max(...candidates.map((b2) => b2.bbox[3]))
    ];
    const closest = candidates.map((b2) => centroid(b2.poly)).filter((p) => !site.wet(...p, 1)).sort((a, b2) => distance2(a, far) - distance2(b2, far))[0];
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
    const lots = candidates.filter((b2) => pointInPoly(...centroid(b2.poly), island));
    if (!residentialQuarter(lots) || lots.length < candidates.length * 0.55 || lots.reduce((sum, b2) => sum + b2.area, 0) < Math.abs(area(island)) * 0.115) return null;
    const perimeter2 = new LfLine([...island, island[0], island[1]]);
    const outside = Math.sign(area(island));
    for (let s = 0; s < perimeter2.length; s += Math.min(3, w.cell)) {
      const [x, y, tx, ty] = perimeter2.at(s);
      if (![0.7, 1.4, 2.3].some((scale) => site.wet(x + outside * ty * w.cell * scale, y - outside * tx * w.cell * scale, 0))) return null;
    }
    const [l, t, r, b] = bbox(island), visited = /* @__PURE__ */ new Set(), landings = /* @__PURE__ */ new Map();
    for (const edge of g.edgesNear(l - w.cell, t - w.cell, r + w.cell, b + w.cell)) {
      const a = node(g, g.ea[edge]), z = node(g, g.eb[edge]), inside = pointInPoly(...a, island);
      if (inside === pointInPoly(...z, island)) continue;
      if (!g.ebridge[edge]) {
        if (site.segDry(...a, ...z, 0, 2)) return null;
        continue;
      }
      if (visited.has(edge)) continue;
      const queue2 = [edge], ends = /* @__PURE__ */ new Set();
      let channel = false;
      visited.add(edge);
      for (let i = 0; i < queue2.length; i++) {
        const e = queue2[i];
        channel ||= site.riverCrossings(...node(g, g.ea[e]), ...node(g, g.eb[e])).some((p) => p.w >= 12 && site.waterKindAt(p.x, p.y) === 3);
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
      const inner = [...ends].filter((n2) => pointInPoly(...node(g, n2), island));
      if (!channel || inner.length !== 1 || ends.size !== 2) return null;
      const n = inner[0], deck = g.adj[n].find((e) => g.alive[e] && g.ebridge[e]);
      if (deck === void 0) return null;
      landings.set(n, deck);
    }
    if (!landings.has(o.far) || !landings.size) return null;
    const center = quarterCenter(island, lots, site);
    if (!center) return null;
    const width = Math.max(3.2, Math.min(6, fort.wallW * 0.72)), entries = [];
    for (const [n, deck] of [...landings].sort(([a], [b2]) => Number(b2 === o.far) - Number(a === o.far))) {
      const origin = node(g, n), option = { ...o, far: n }, roads = g.adj[n].filter((e) => g.alive[e] && !g.ebridge[e]);
      const gate = gateFits(o, deck, origin, width) ? { e: deck, point: origin } : roads.length === 1 ? landingGate(option, island, landRoutes(option), width) : null;
      if (!gate) return null;
      entries.push(gate);
    }
    for (const { point, e } of entries) fort.features.push(gateFeature(g, e, point, width));
    return { ...markQuarter(island, lots, entries.map((q) => q.point), entries.length, false, center), waterEnclosed: true };
  }
  function buildBridgeheadWard(o) {
    if (o.candidates.length < 2) return null;
    const routes = landRoutes(o), river = crossingRiver(o);
    const standing = existingQuarter(o, routes, river);
    if (standing) return standing;
    const island = waterEnclosedQuarter(o);
    if (island) return island;
    const { site, g, fort, candidates, blocks } = o, far = node(g, o.far), home = node(g, o.home);
    const targets = candidates.filter((p) => !fort.inside(...centroid(p.poly)));
    if (targets.length < 2) return null;
    const bounds = [
      Math.min(...targets.map((b) => b.bbox[0])),
      Math.min(...targets.map((b) => b.bbox[1])),
      Math.max(...targets.map((b) => b.bbox[2])),
      Math.max(...targets.map((b) => b.bbox[3]))
    ];
    const w = windowAround(bounds, 70, 320), mask = new Uint8Array(w.n * w.n);
    for (const b of targets) paint(mask, w, b.face || b.poly);
    const reach = lfDist(mask, w.n, w.n, w.cell), width = Math.max(3.2, Math.min(6, fort.wallW * 0.72));
    const near = blocks.filter((b) => b.bbox[0] < bounds[2] + 65 && b.bbox[2] > bounds[0] - 65 && b.bbox[1] < bounds[3] + 65 && b.bbox[3] > bounds[1] - 65);
    const passable = new Uint8Array(mask.length), onBank = river?.near;
    for (let k = 0; k < reach.length; k++) {
      if (reach[k] > 49) continue;
      const x = w.x + k % w.n * w.cell, y = w.y + Math.floor(k / w.n) * w.cell;
      const tight = width / 2 + w.cell * 1.5;
      if (site.slopeAt(x, y) > o.maxSlope * 1.55 || fort.inside(x, y)) continue;
      if (site.wet(x, y, tight) && (!onBank?.(x, y, tight) || site.wet(x, y, 1.4))) continue;
      passable[k] = 1;
    }
    const groups = rings(Uint8Array.from(reach, (d, k) => Number(passable[k] && d <= Math.max(10, Math.min(18, o.streetWidth * 1.65)))), w).map((r) => new Set(targets.filter((b) => pointInPoly(...centroid(b.poly), r))));
    const minLots = Math.min(4, targets.length);
    if (!groups.some((group) => group.size >= minLots)) return null;
    for (const pad of [18, 29, 11, 43]) {
      const field = Uint8Array.from(passable, (v, k) => Number(v && reach[k] <= pad));
      const options = rings(field, w).map((ring) => ({ ring, lots: targets.filter((b) => pointInPoly(...centroid(b.poly), ring)) })).filter((q) => q.lots.length >= minLots && groups.some((group) => q.lots.filter((b) => group.has(b)).length >= Math.max(minLots, Math.ceil(q.lots.length * 0.65))) && vertex2(q.ring, ...far) < Math.max(90, Math.min(260, o.builtR * 0.28)) && !pointInPoly(...home, q.ring)).sort((a, b) => b.lots.length - a.lots.length || vertex2(a.ring, ...far) - vertex2(b.ring, ...far));
      for (const { ring, lots } of options) {
        if (!residentialQuarter(lots)) continue;
        if (Math.abs(area(ring)) > Math.abs(area(fort.poly)) * 0.7) continue;
        const line = new LfLine([...ring, ring[0], ring[1]]);
        const margin = width / 2 + w.cell * 1.65 + 1.2;
        const fronts = [], waters = [];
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
          if (!contact || fronts.some((front) => front.covers(contact.s))) continue;
          for (const water3 of site.riverCrossings?.(...a, ...z) || []) {
            if (water3.w < 12) continue;
            const arm = crossingRiver(o, [water3.x, water3.y]), front = arm && waterfront(line, arm.near, margin, contact.s);
            if (!arm || !front || fronts.some((q) => q.covers(front.start) || q.covers(front.end) || front.covers(q.start))) continue;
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
        const entries = hit.list.map((h) => ({ h, walk: routes(h.point, h.edge) })).sort((a, b2) => a.walk - b2.walk);
        const landing = primary && vertex2(ring, ...far) < Math.max(26, o.streetWidth * 3) && (!entries.length || entries[0].walk > 35) ? landingGate(o, ring, routes, width) : null;
        if (!landing && !Number.isFinite(entries[0]?.walk) || !hit.list.every((h) => gateFits(o, h.edge, h.point, width))) continue;
        if (primary && vertex2(ring, ...far) < Math.max(26, o.streetWidth * 3) && !landing && entries[0]?.walk > 60) continue;
        const center = quarterCenter(ring, lots, site);
        if (!center) continue;
        let safe = true;
        for (const pts of hit.pieces) for (let i = 2; i < pts.length && safe; i += 2) {
          const a = at(pts, i - 2), b2 = at(pts, i), l2 = Math.min(a[0], b2[0]) - width, r2 = Math.max(a[0], b2[0]) + width, t2 = Math.min(a[1], b2[1]) - width, z = Math.max(a[1], b2[1]) + width;
          if (!site.segDry(...a, ...b2, width / 2, 2.5)) safe = false;
          if (near.some((q) => q.bbox[0] < r2 && q.bbox[2] > l2 && q.bbox[1] < z && q.bbox[3] > t2 && distPolySeg(q.poly, ...a, ...b2) < width / 2 + 0.7)) safe = false;
          if (fort.mask.some(([x, y, xx, yy, pad2]) => Math.min(x, xx) - pad2 < r2 && Math.max(x, xx) + pad2 > l2 && Math.min(y, yy) - pad2 < z && Math.max(y, yy) + pad2 > t2 && distSegSeg(...a, ...b2, x, y, xx, yy) < pad2 + width / 2)) safe = false;
          if (g.edgesNear(l2 - 14, t2 - 14, r2 + 14, z + 14).some((e) => distSegSeg(...a, ...b2, ...node(g, g.ea[e]), ...node(g, g.eb[e])) < width / 2 + g.ew[e] / 2 + 0.25)) safe = false;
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
          if (fronts.some((front) => front.covers(s)) || hit.list.some((h) => distance2(h.point, [x, y]) < h.gap + width * 1.5) || site.wet(x, y, width * 0.8) || g.edgesNear(x - 14, y - 14, x + 14, y + 14).some((e) => distPtSeg(x, y, ...node(g, g.ea[e]), ...node(g, g.eb[e])) < width * 0.74 + g.ew[e] / 2) || near.some((p) => x > p.bbox[0] - width && x < p.bbox[2] + width && y > p.bbox[1] - width && y < p.bbox[3] + width && vertex2(p.poly, x, y) < width)) continue;
          fort.towers.push(x, y, width * 0.84, Number(o.culture === "east"), Math.atan2(dy, dx));
        }
        const gates = entries.map((q) => q.h.point);
        if (landing) gates.unshift(landing.point);
        return { ...markQuarter(ring, lots, gates, gates.length, false, center), shoreTermini: fronts.flatMap((f) => f.termini) };
      }
    }
    return null;
  }

  // 星球推演 · 城市生成器源码/src/daughter-city.ts
  var centerOf = (b) => [(b.bbox[0] + b.bbox[2]) / 2, (b.bbox[1] + b.bbox[3]) / 2];
  var distance3 = (x, y, p) => Math.hypot(x - p[0], y - p[1]);
  function riverBridges(site, g) {
    const deck = new Uint8Array(g.ea.length), visited = new Uint8Array(g.ea.length), crossings = [];
    for (let start = 0; start < g.ea.length; start++) {
      if (!g.alive[start] || !g.ebridge[start] || visited[start]) continue;
      const queue2 = [start], ends = /* @__PURE__ */ new Set();
      const channels = [];
      let branched = false;
      visited[start] = 1;
      for (let i = 0; i < queue2.length; i++) {
        const edge = queue2[i], a2 = g.ea[edge], b2 = g.eb[edge];
        for (const p of site.riverCrossings(g.x[a2], g.y[a2], g.x[b2], g.y[b2])) {
          if (p.w < 12 || site.waterKindAt(p.x, p.y) !== 3) continue;
          if (!channels.some((q) => Math.hypot(q.x - p.x, q.y - p.y) < 1)) channels.push(p);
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
      const shore = (n) => (g.x[n] - water3.x) * water3.ty - (g.y[n] - water3.y) * water3.tx;
      const left = shore(a), right = shore(b);
      if (left * right < 0 && Math.min(Math.abs(left), Math.abs(right)) >= Math.max(2, water3.w * 0.12))
        crossings.push({ a, b, hit: [water3.x, water3.y] });
    }
    return { crossings, deck };
  }
  function bankNetwork(site, g, deck) {
    const parent = Int32Array.from({ length: g.nodeCount }, (_, i) => i);
    const root = (n) => {
      while (n !== parent[n]) {
        parent[n] = parent[parent[n]];
        n = parent[n];
      }
      return n;
    };
    for (let e = 0; e < g.ea.length; e++) {
      if (!g.alive[e] || deck[e]) continue;
      const a = g.ea[e], b = g.eb[e];
      if (site.riverCrossings(g.x[a], g.y[a], g.x[b], g.y[b]).some((p) => p.w >= 12 && site.waterKindAt(p.x, p.y) === 3)) continue;
      const ca = root(a), cb = root(b);
      if (ca !== cb) parent[cb] = ca;
    }
    return parent.map((_, i) => root(i));
  }
  function parcelBank(block, g, network) {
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
  function shelteredBankFootprint(site, center, vertices, area2, crossing, maxSlope) {
    const [x, y] = center;
    const inland = Math.atan2(y - crossing[1], x - crossing[0]);
    const reach = Math.max(28, Math.min(95, Math.sqrt(area2) * 0.23));
    const fronts = [];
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
  function shelteredLots(site, lots, area2, crossing, maxSlope) {
    const vertices = [];
    const center = [0, 0];
    for (const b of lots) {
      const p = centerOf(b);
      center[0] += p[0] * b.area / area2;
      center[1] += p[1] * b.area / area2;
      for (const coordinate of b.poly) vertices.push(coordinate);
    }
    return shelteredBankFootprint(site, center, vertices, area2, crossing, maxSlope);
  }
  function oppositeBankWards(opts) {
    const { site, g, fort, blocks, marketNode, builtR, kind, urbanComponents } = opts;
    if (!fort || ["open", "ring", "none"].includes(fort.wall) || ["pass", "fort"].includes(kind) || !site.rivers.length || marketNode < 0 || !g.degree(marketNode)) return [];
    const { crossings, deck } = riverBridges(site, g);
    if (!crossings.length) return [];
    const network = bankNetwork(site, g, deck), main = network[marketNode];
    const fromTown = crossings.filter((b) => network[b.a] === main !== (network[b.b] === main));
    if (!fromTown.length) return [];
    const groups = /* @__PURE__ */ new Map(), seats = /* @__PURE__ */ new Set();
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
    const mother = (groups.get(main) || []).filter((b) => fort.inside(...centerOf(b)));
    const parentArea = mother.reduce((s, b) => s + b.area, 0);
    if (mother.length < 5 || !parentArea) return [];
    const indexRow = (p) => urbanComponents?.ids[site.idx(...p)] ?? -1;
    const reach = Math.max(180, Math.min(builtR * 0.78, 900));
    const shoreReach = Math.max(85, Math.min(215, site.cell * 3.6));
    const near = (blocks2, x, y, r) => blocks2.some((b) => x >= b.bbox[0] - r && x <= b.bbox[2] + r && y >= b.bbox[1] - r && y <= b.bbox[3] + r && distPolySeg(b.poly, x, y, x, y) < r);
    const plans2 = [];
    for (const { a, b, hit } of fromTown) {
      const home = network[a] === main ? a : b, far = home === a ? b : a;
      const bank = network[far], native = groups.get(bank);
      if (!native || seats.has(bank) || !near(mother, g.x[home], g.y[home], shoreReach)) continue;
      const fx = g.x[far], fy = g.y[far];
      if (!near(native, fx, fy, shoreReach)) continue;
      const size = native.reduce((sum, b2) => sum + b2.area, 0);
      if (size < 3500 || size > parentArea * 0.69) continue;
      let local = native.filter((b2) => distance3(fx, fy, centerOf(b2)) <= reach);
      const exterior = local.filter((b2) => !fort.inside(...centerOf(b2)));
      const exteriorArea = exterior.reduce((sum, b2) => sum + b2.area, 0);
      const nearbyArea = local.reduce((sum, b2) => sum + b2.area, 0);
      if (fort.wall !== "follow" || exteriorArea > nearbyArea / 2) local = exterior;
      if (local.length < 4 || local.filter((b2) => !b2.suburb && !b2.riverFrontage).length < 2) continue;
      const localArea = local.reduce((sum, b2) => sum + b2.area, 0);
      if (localArea < size * 0.55 || !near(local, fx, fy, shoreReach)) continue;
      const naturalRegions = /* @__PURE__ */ new Map();
      for (const block of local) {
        const id = indexRow(centerOf(block));
        if (id >= 0) naturalRegions.set(id, (naturalRegions.get(id) || 0) + block.area);
      }
      const evidence = urbanComponents && [...naturalRegions].some(([id, m]) => id !== urbanComponents.main && m > localArea * 0.25);
      const enclosedArea = local.reduce((sum, b2) => sum + (fort.inside(...centerOf(b2)) ? b2.area : 0), 0);
      if (enclosedArea > localArea / 2 && (!evidence || size > parentArea * 0.5 || !shelteredLots(site, local, localArea, hit, opts.maxSlope))) continue;
      const meanDistance = local.reduce((sum, b2) => sum + b2.area * distance3(fx, fy, centerOf(b2)), 0) / localArea;
      const score = localArea / size - meanDistance / reach * 0.3 + (evidence ? 0.25 : 0);
      plans2.push({ home, far, crossing: hit, candidates: local, score });
    }
    return plans2.sort((a, b) => b.score - a.score || a.far - b.far);
  }
  function addDaughterCity(opts) {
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

  // 星球推演 · 城市生成器源码/src/natural-bridge-land.ts
  function roadside(site, g, node2, ids) {
    const limit = Math.max(60, Math.min(115, site.cell * 3));
    const visit = [{ n: node2, d: 0 }], best = /* @__PURE__ */ new Map([[node2, 0]]), samples = /* @__PURE__ */ new Map();
    for (let i = 0; i < visit.length; i++) {
      const { n, d } = visit[i];
      if (d !== best.get(n)) continue;
      for (const e of g.adj[n]) {
        if (!g.alive[e] || g.ebridge[e]) continue;
        const m = g.other(e, n), ax = g.x[n], ay = g.y[n], dx = g.x[m] - ax, dy = g.y[m] - ay;
        const length = Math.hypot(dx, dy), end = Math.min(length, limit - d);
        if (!length || end <= 0) continue;
        const nx = dx / length, ny = dy / length;
        if (!site.segDry(ax, ay, ax + end * nx, ay + end * ny, 0, 4)) continue;
        for (let s = 0; s <= end; s += Math.max(4, site.cell * 0.4)) {
          const x = ax + s * nx, y = ay + s * ny;
          for (const offset of [0, site.cell * 0.55, -site.cell * 0.55]) {
            const px = x - ny * offset, py = y + nx * offset, k2 = site.idx(px, py), distance4 = d + s + Math.abs(offset);
            if (k2 < 0 || distance4 >= (samples.get(k2) ?? Infinity) || site.wet(px, py, 1)) continue;
            samples.set(k2, distance4);
          }
        }
        if (d + length < limit && d + length < (best.get(m) ?? Infinity)) {
          best.set(m, d + length);
          visit.push({ n: m, d: d + length });
        }
      }
    }
    const cells = [...samples.keys()].sort((a, b) => samples.get(a) - samples.get(b));
    const k = cells.find((k2) => ids[k2] >= 0);
    return { cells, district: k === void 0 ? -1 : ids[k] };
  }
  function neighboringCells(k, n) {
    const cells = [];
    if (k % n) cells.push(k - 1);
    if (k % n < n - 1) cells.push(k + 1);
    if (k >= n) cells.push(k - n);
    if (k + n < n * n) cells.push(k + n);
    return cells;
  }
  var cellPoint = (site, k) => [site.X(k % site.n), site.Y(Math.floor(k / site.n))];
  function boundedBasin(site, approach2, components, landing, reach, slope) {
    const cell = site.cell, depth = Math.max(12, Math.min(26, cell * 0.85));
    const visited = /* @__PURE__ */ new Set(), ids = components.ids;
    const usable2 = (k, pad) => {
      const [x, y] = cellPoint(site, k);
      return !site.wet(x, y, pad) && site.slopeAt(x, y) <= slope;
    };
    for (const start of approach2.cells) {
      if (visited.has(start) || !usable2(start, depth)) continue;
      const cells = [start];
      visited.add(start);
      let enclosed = true;
      for (let i = 0; i < cells.length; i++) {
        const k = cells[i], [x, y] = cellPoint(site, k);
        if (k % site.n === 0 || k % site.n === site.n - 1 || k < site.n || k >= ids.length - site.n || Math.hypot(x - landing[0], y - landing[1]) >= reach || ids[k] === components.main || cells.length > components.sizes[components.main] * 0.45) {
          enclosed = false;
          break;
        }
        for (const j of neighboringCells(k, site.n)) {
          if (visited.has(j) || !usable2(j, depth)) continue;
          const [xx, yy] = cellPoint(site, j);
          if (!site.segDry(x, y, xx, yy, depth * 0.5, cell * 0.45)) continue;
          visited.add(j);
          cells.push(j);
        }
      }
      if (!enclosed) return [];
      if (cells.length < 5 || cells.length * cell * cell < 5e3) continue;
      const fringe = new Set(cells);
      for (const k of cells) for (const j of neighboringCells(k, site.n)) {
        if (fringe.has(j) || ids[j] === components.main || !usable2(j, 3)) continue;
        const a = cellPoint(site, k), b = cellPoint(site, j);
        if (site.segDry(...a, ...b, 2, cell * 0.4)) fringe.add(j);
      }
      return [...fringe];
    }
    return [];
  }
  function naturalBridgeLand(site, g, components, maxSlope, builtR, worldSpans, oneBank = false) {
    const { ids, main, sizes } = components;
    if (main < 0 || !sizes.length || !worldSpans.length) return null;
    const cell = site.cell, reach = Math.min(500, Math.max(160, builtR * 0.56));
    let mask = null;
    for (const { a, b, hit } of riverBridges(site, g).crossings) {
      if (!worldSpans.some((p) => distPtSeg(...hit, p[0], p[1], p[2], p[3]) < 3)) continue;
      const banks = [roadside(site, g, a, ids), roadside(site, g, b, ids)], home = banks.findIndex((q) => q.district === main);
      if (home < 0) continue;
      const far = banks[1 - home], id = far.district, landing = home === 0 ? b : a, point = [g.x[landing], g.y[landing]];
      if (id === main || id < 0 && !oneBank) continue;
      let cells;
      if (id < 0) {
        cells = boundedBasin(site, far, components, point, reach, maxSlope);
      } else {
        if (sizes[id] > sizes[main] * 0.5 || sizes[id] < 4 || sizes[id] * cell * cell < 3500) continue;
        cells = [];
        for (let k = 0; k < ids.length; k++) if (ids[k] === id) {
          const [x, y] = cellPoint(site, k);
          if (Math.hypot(x - point[0], y - point[1]) <= reach) cells.push(k);
        }
        if (cells.length < sizes[id] * 0.7) continue;
      }
      if (cells.length < 4 || cells.length * cell * cell < 3500) continue;
      const vertices = [], center = [0, 0], used = new Set(cells);
      for (const k of cells) {
        const [x, y] = cellPoint(site, k);
        center[0] += x;
        center[1] += y;
        if (neighboringCells(k, site.n).some((j) => !used.has(j))) vertices.push(x, y);
      }
      center[0] /= cells.length;
      center[1] /= cells.length;
      if (!shelteredBankFootprint(site, center, vertices, cells.length * cell * cell, hit, maxSlope)) continue;
      mask ??= new Uint8Array(ids.length);
      for (const k of cells) mask[k] = 1;
    }
    return mask;
  }

  // 星球推演 · 城市生成器源码/src/climate-settlement.js
  var unit2 = (value) => Math.max(0, Math.min(1, value));
  function settlementCosts(site, builtRadius) {
    const { zone, cover, oasis } = site.landscape;
    const humid = zone === "rainforest" || zone === "monsoon";
    const seasonal = zone === "steppe" || zone === "savanna" || zone === "mediterranean";
    const cold = zone === "tundra" || zone === "boreal" || cover === "alpine" || cover === "ice";
    if (!oasis && !humid && !seasonal && !cold) return null;
    const { n, cell, elev } = site;
    const cost = new Float32Array(n * n);
    const radius = Math.max(1, Math.round(140 / cell));
    const waterReach = Math.max(310, Math.min(720, builtRadius * 0.5));
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (site.land[k] <= 0) continue;
      if (oasis) {
        const fresh = site.freshWaterDistance(site.X(i), site.Y(j));
        cost[k] = -0.34 + 1.4 * unit2((fresh - 85) / waterReach) + 0.18 * unit2((65 - fresh) / 65);
        continue;
      }
      const west = elev[j * n + Math.max(0, i - radius)], east = elev[j * n + Math.min(n - 1, i + radius)];
      const north = elev[Math.max(0, j - radius) * n + i], south = elev[Math.min(n - 1, j + radius) * n + i];
      const relief = elev[k] - Math.min(north, south, west, east);
      const bowl = unit2(((west + east + north + south) * 0.25 - elev[k]) / 3);
      const wetland = site.input.wetland?.[k] || 0;
      const shore = Math.min(site.shoreD[k], site.riverD[k]);
      const drainage = 1 - unit2(relief / 4);
      const flood = drainage * Math.max(wetland, unit2(1 - shore / 160));
      if (cold) {
        const latitude = site.input.frame.latitude || 0;
        const sunnySlope = (north - south) / (cell * radius * 2) * Math.sign(latitude);
        const winterSun = Math.max(-1, Math.min(1, sunnySlope / 0.15));
        const crest = unit2((elev[k] - (west + east + north + south) * 0.25 - 2) / 9);
        const snow = unit2(1 - (site.input.climate.snowLineM - elev[k]) / 180);
        cost[k] = 0.58 * flood + 0.32 * bowl + 0.45 * crest + 0.62 * snow - 0.2 * winterSun;
      } else if (seasonal) {
        const fresh = Math.max(0, site.freshWaterDistance(site.X(i), site.Y(j)));
        const access = unit2(1 - fresh / (waterReach * 1.8));
        const foothill = unit2((site.slope[k] - 0.07) / 0.12);
        const drySeason = zone === "steppe" ? 0.56 : zone === "savanna" ? 0.46 : 0.38;
        cost[k] = -drySeason * access + 0.42 * flood + 0.38 * bowl + 0.28 * foothill;
      } else {
        cost[k] = -0.1 + (zone === "rainforest" ? 1 : 0.85) * (0.86 * flood + 0.5 * bowl);
      }
    }
    return cost;
  }
  function settlementIsland(site, maxSlope) {
    if (!site.landscape.archipelago) return null;
    const { n } = site;
    let anchor = -1, nearest = Infinity;
    for (let k = 0; k < n * n; k++) {
      const x = site.X(k % n), y = site.Y(Math.floor(k / n)), distance4 = Math.hypot(x, y);
      if (distance4 >= nearest || site.land[k] <= 0 || site.slope[k] > maxSlope || site.snowAt(x, y) || site.wet(x, y, 8)) continue;
      nearest = distance4;
      anchor = k;
    }
    if (anchor < 0) return null;
    const mask = new Uint8Array(n * n), queue2 = [anchor];
    mask[anchor] = 1;
    for (let q = 0; q < queue2.length; q++) {
      const k = queue2[q], i = k % n, j = Math.floor(k / n);
      for (const next of [i > 0 ? k - 1 : -1, i + 1 < n ? k + 1 : -1, j > 0 ? k - n : -1, j + 1 < n ? k + n : -1]) {
        if (next < 0 || mask[next] || site.kind[next] === 1) continue;
        const mx = (site.X(i) + site.X(next % n)) * 0.5, my = (site.Y(j) + site.Y(Math.floor(next / n))) * 0.5;
        if (site.waterKindAt(mx, my) === 1) continue;
        mask[next] = 1;
        queue2.push(next);
      }
    }
    return { mask, anchor };
  }

  // 星球推演 · 城市生成器源码/src/capital-estate.ts
  function estateOutline(c, fort, inner, x, y, ux, uy, a, b) {
    const at2 = (u, v) => [x + ux * u - uy * v, y + uy * u + ux * v];
    if (["axial", "grid"].includes(c.CP.plan) && c.site.slopeAt(x, y) < 0.12)
      return [[-a, -b], [a, -b], [a, b], [-a, b]].flatMap(([u, v]) => at2(u, v));
    const { site, p } = c;
    const measure = (u, v) => {
      const [px, py] = at2(u, v), reach = Math.min(a, b) * 0.8;
      const shore = site.fine ? site.fbil(site.fine.wd, px, py) : site.riverDist(px, py, reach);
      const creek = site.fine?.cd ? site.fbil(site.fine.cd, px, py) : Infinity;
      const ridge = Math.min(fort?.dWall(px, py, reach) ?? reach, inner?.dWall(px, py, reach) ?? reach);
      const edge = Math.max(0, 1 - Math.min(shore, creek, ridge) / reach);
      const slope = Math.min(1, site.slopeAt(px, py) / Math.max(0.1, p.maxSlope));
      return Math.min(1, 0.78 * edge + 0.6 * slope);
    };
    const base = p.axes.culture === "west" ? 0.18 : p.axes.culture === "mideast" ? 0.11 : 0.08;
    const fl = base + measure(-a, -b) * 0.29, fr = base + measure(a, -b) * 0.29;
    const rr = base + 0.12 + measure(a, b) * 0.6, rl = base + 0.12 + measure(-a, b) * 0.6;
    return [
      [-a * (1 - fl), -b],
      [a * (1 - fr), -b],
      [a, -b * (1 - fr)],
      [a, b * (1 - rr)],
      [a * (1 - rr), b],
      [-a * (1 - rl), b],
      [-a, b * (1 - rl)],
      [-a, -b * (1 - fl)]
    ].flatMap(([u, v]) => at2(u, v));
  }
  function around(ring, setback) {
    return insetEdges(ring, Array(ring.length / 2).fill(-setback))?.inner;
  }
  function reserveCapitalEstate(c, g, fort, inner) {
    const { CP, input, site, p, M, builtR, urbanAt } = c;
    const role = CP.seat;
    if (role !== "palace" && role !== "castle" || fort?.palace) return null;
    const scale = seatScale(role, input.city.realm, input.city.population, p.builtArea);
    if (scale.targetArea < 4500) return null;
    const potential = seatScale(
      role,
      { ...input.city.realm, pop: 25e6, popMax: 25e6, cities: 75, area: 45e5 },
      input.city.population,
      p.builtArea
    ).targetArea;
    const streetW = p.wStreet, setback = 5 + streetW / 2;
    const wallW = Math.min(11, Math.max(4, CP.wallW * 0.7));
    const walled = fort && fort.wall !== "ring" && fort.wall !== "open";
    const range = Math.max(180, builtR * 0.74), maxGrade = Math.min(0.26, p.maxSlope);
    const centerHeight = site.groundAt(M[0], M[1]);
    const urbanRoads = [];
    for (let e = 0; e < g.ea.length; e++) {
      if (!g.alive[e] || g.ebridge[e] || g.ecls[e] > 1) continue;
      const a = g.ea[e], b = g.eb[e], ax = g.x[a], ay = g.y[a], bx = g.x[b], by = g.y[b];
      const length = Math.hypot(bx - ax, by - ay);
      if (length < 18) continue;
      const x = (ax + bx) / 2, y = (ay + by) / 2;
      if (Math.hypot(x - M[0], y - M[1]) <= range && (!walled || fort.inside(x, y))) urbanRoads.push({ e, ax, ay, bx, by, length });
    }
    let best = null;
    for (const fraction of [1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3]) {
      const size = potential * fraction;
      for (const { e, ax, ay, bx, by, length } of urbanRoads) {
        const tx = (bx - ax) / length, ty = (by - ay) / length;
        for (const sign of [-1, 1]) {
          const ux = tx * sign, uy = ty * sign;
          for (const aspect of [1.24, 0.82, 1.8, 0.62, 2.4]) {
            const a = Math.sqrt(size * aspect) / 2, b = size / (4 * a);
            const gap = g.ew[e] / 2 + setback + 8;
            const offset = b + gap;
            const rx2 = (ax + bx) / 2, ry2 = (ay + by) / 2;
            const x = rx2 - uy * offset, y = ry2 + ux * offset;
            const central = Math.hypot(x - M[0], y - M[1]) / range;
            if (central > 1.15 || urbanAt(x, y) < 0.6 || site.wet(x, y, wallW) || site.slopeAt(x, y) > maxGrade) continue;
            const height = Math.max(-1, Math.min(1, (site.groundAt(x, y) - centerHeight) / 40));
            const score = fraction * 2.8 - central * 2.6 + height * (role === "castle" ? 0.8 : 0.46) - g.ecls[e] * 0.36 - Math.abs(site.slopeAt(x, y)) * 1.9 + (inner && pointInPoly(x, y, inner.poly) ? 0.58 : 0);
            if (best && score <= best.score) continue;
            const core = Math.min(a, b) * 0.65;
            if (g.edgesNear(x - core, y - core, x + core, y + core).some((j) => {
              const from = g.ea[j], to = g.eb[j];
              return distPtSeg(x, y, g.x[from], g.y[from], g.x[to], g.y[to]) < core;
            })) continue;
            const ring = estateOutline(c, fort, inner, x, y, ux, uy, a, b), street2 = around(ring, setback);
            if (!street2) continue;
            const checks = bbox(street2);
            const spacing = 20 + streetW / 2;
            if (g.edgesNear(checks[0] - spacing, checks[1] - spacing, checks[2] + spacing, checks[3] + spacing).some((j) => {
              const ja = g.ea[j], jb = g.eb[j];
              return distPolySeg(street2, g.x[ja], g.y[ja], g.x[jb], g.y[jb]) < (streetW + g.ew[j]) / 2 + 0.5;
            })) continue;
            if (checks.some((n2) => Math.abs(n2) + streetW >= site.half) || !site.polyDry(street2, streetW / 2 + 3, 5)) continue;
            let buildable = true;
            if (walled) for (let i = 0; i < street2.length && buildable; i += 2) {
              const j = (i + 2) % street2.length, dx = street2[j] - street2[i], dy = street2[j + 1] - street2[i + 1];
              const count = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 16));
              for (let k = 0; k < count; k++) {
                const sx3 = street2[i] + dx * k / count, sy3 = street2[i + 1] + dy * k / count;
                if (!fort.inside(sx3, sy3) || fort.dWall(sx3, sy3, CP.wallW + streetW) < (CP.wallW + streetW) / 2) {
                  buildable = false;
                  break;
                }
              }
            }
            const n = Math.max(3, Math.ceil(Math.max(a, b) / 32));
            for (let i = -n; i <= n && buildable; i++) for (let j = -n; j <= n; j++) {
              const u = (a + setback + streetW / 2) * i / n, v = (b + setback + streetW / 2) * j / n;
              const px = x + ux * u - uy * v, py = y + uy * u + ux * v;
              if (!pointInPoly(px, py, street2)) continue;
              if (urbanAt(px, py) < 0.52 || walled && !fort.inside(px, py) || site.wet(px, py, 3) || site.fine?.cd && site.fbil(site.fine.cd, px, py) < 4 || site.slopeAt(px, py) > maxGrade * 1.32) {
                buildable = false;
                break;
              }
            }
            if (!buildable) continue;
            if (inner && street2.some((_, i) => i % 2 === 0 && inner.crosses(
              street2[i],
              street2[i + 1],
              street2[(i + 2) % street2.length],
              street2[(i + 3) % street2.length]
            ))) continue;
            const sx2 = x + uy * (b + setback), sy2 = y - ux * (b + setback);
            if (!site.segDry(rx2, ry2, sx2, sy2, streetW / 2 + 2, 3) || fort?.crosses(rx2, ry2, sx2, sy2) || inner?.crosses(rx2, ry2, sx2, sy2)) continue;
            best = { score, x, y, ux, uy, a, b, ring, street: street2, wallW, e, rx: rx2, ry: ry2, sx: sx2, sy: sy2, scale, role };
          }
        }
      }
      if (best && best.score >= fraction * 2.8 - 0.15) break;
    }
    if (!best) return null;
    const available = area(best.ring);
    const share = Math.min(1, scale.targetArea / potential);
    const footprint2 = Math.min(scale.targetArea, available * share ** 0.75);
    const ratio = Math.sqrt(footprint2 / available);
    if (ratio < 1) {
      const gx = best.x + best.uy * best.b, gy = best.y - best.ux * best.b;
      const reduction = best.b * (1 - ratio);
      best.x += best.uy * reduction;
      best.y -= best.ux * reduction;
      best.a *= ratio;
      best.b *= ratio;
      best.ring = best.ring.map((v, i) => {
        const origin = i % 2 ? gy : gx;
        return origin + (v - origin) * ratio;
      });
      best.street = around(best.ring, setback);
    }
    best.bounds = bbox(best.ring);
    const { street, rx, ry, sx, sy } = best;
    let frontSide = 0, frontDistance = Infinity;
    for (let i = 0; i < street.length; i += 2) {
      const j = (i + 2) % street.length;
      const distance4 = distPtSeg(sx, sy, street[i], street[i + 1], street[j], street[j + 1]);
      if (distance4 < frontDistance) {
        frontSide = i;
        frontDistance = distance4;
      }
    }
    const joint = g.locate(rx, ry, 1.2);
    const front = g.addSegment(joint, sx, sy, streetW, 1, false, 1.2);
    g.nodeKeep[front] = 1;
    let n0 = front;
    for (let i = 2; i <= street.length; i += 2) {
      const j = (frontSide + i) % street.length;
      n0 = g.addSegment(n0, street[j], street[j + 1], streetW, 1, false, 1.2);
      g.nodeKeep[n0] = 1;
    }
    g.addSegment(n0, sx, sy, streetW, 1, false, 1.2);
    return best;
  }
  function estateClear(estate, ax, ay, bx, by, margin = 0) {
    if (!estate) return true;
    const distance4 = margin + estate.wallW / 2;
    const [l, t, r, b] = estate.bounds;
    return Math.min(ax, bx) - distance4 >= r || Math.max(ax, bx) + distance4 <= l || Math.min(ay, by) - distance4 >= b || Math.max(ay, by) + distance4 <= t || distPolySeg(estate.ring, ax, ay, bx, by) >= distance4;
  }
  function buildCapitalEstate(c, fort, blocks, estate) {
    if (!estate) return;
    const { role, ring, wallW, x, y, ux, uy, b, sx, sy, scale } = estate;
    const facing = [uy, -ux];
    const F = fort || (c.extraFort = { wall: "castle", walls: [], towers: [], moats: [], features: [], gates: [], mask: [] });
    F.walls.push({ pts: Float32Array.from([...ring, ring[0], ring[1]]), closed: true, w: wallW, kind: role === "castle" ? "citadel" : "palace" });
    const gateX = x + uy * b, gateY = y - ux * b, angle = Math.atan2(-ux, uy);
    const innerEntry = [gateX - uy * wallW * 2, gateY + ux * wallW * 2];
    F.features.push({
      kind: "gatehouse",
      seatGate: true,
      x: gateX,
      y: gateY,
      s: Math.min(24, wallW * 2.7),
      ang: angle,
      access: [sx, sy, gateX, gateY, ...innerEntry]
    });
    for (let i = 0; i < ring.length; i += 2) F.towers.push(ring[i], ring[i + 1], wallW * 1.35, 0, angle);
    if (role === "castle") F.features.push({ kind: "keep", seatKeep: true, x, y, s: Math.min(50, Math.sqrt(area(ring)) * 0.18), ang: angle });
    const courtyard = insetEdges(ring, Array(ring.length / 2).fill(wallW / 2 + 3)).inner;
    const form = capitalCourtForm(c.p.axes, c.p.seed);
    const courts = role === "palace" ? planCapitalCourts(courtyard, facing, blocks.length, scale.imperial, c.p.axes.culture, form, [gateX, gateY]) : null;
    if (courts) {
      blocks.push(...courts.parts);
      F.features.push({ kind: "estatePaving", poly: courtyard, paths: courts.paving, form }, ...courts.innerGates);
      F.walls.push(...courts.innerWalls);
    } else {
      blocks.push({
        id: blocks.length,
        poly: Float32Array.from(courtyard),
        face: Float32Array.from(ring),
        edgeCls: new Uint8Array(courtyard.length / 2),
        area: area(courtyard),
        bbox: bbox(courtyard),
        kind: BLOCK_KIND.civic,
        role,
        front: facing,
        density: 0.4,
        wealth: 1,
        imperial: scale.imperial,
        entry: innerEntry
      });
    }
  }

  // 星球推演 · 城市生成器源码/src/skeleton.js
  var now = () => typeof performance !== "undefined" ? performance.now() : Date.now();
  function analyse(input, site) {
    site = site || new Site(input);
    const n = site.n, c = site.cell, builtR0 = Math.sqrt(Math.min(Math.PI * 2800 * 2800, input.city.population / 11e3 * 1e6) / Math.PI);
    let waterNear = 1e9, riverNear = 1e9, riverW = 0, lo = Infinity, hi = -Infinity, ss = 0, sn = 0;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, x = site.X(i), y = site.Y(j), d = Math.hypot(x, y);
      if (site.land[k] <= 0) {
        if (d < waterNear) waterNear = d;
        continue;
      }
      const rd = site.riverD[k];
      if (rd < 0 && d < riverNear) {
        riverNear = d;
        riverW = site.riverWidthAt(x, y);
      }
      if (d < builtR0 * 1.2) {
        const e = site.elev[k];
        lo = Math.min(lo, e);
        hi = Math.max(hi, e);
        ss += site.slope[k];
        sn++;
      }
    }
    void c;
    return { site, stats: { waterNear, riverNear, riverW, relief: isFinite(hi - lo) ? hi - lo : 0, slopeMean: sn ? ss / sn : 0, builtR: builtR0 } };
  }
  function moatClearance(moats) {
    const segments = [], grid = new Grid(72);
    for (const moat of moats) {
      if (!moat.water) continue;
      const pts = moat.pts, half = moat.w / 2;
      for (let i = 0; i < (moat.closed === false ? pts.length - 2 : pts.length); i += 2) {
        const j = (i + 2) % pts.length;
        const x = pts[i], y = pts[i + 1], x1 = pts[j], y1 = pts[j + 1];
        grid.insertBox(segments.length, Math.min(x, x1) - half, Math.min(y, y1) - half, Math.max(x, x1) + half, Math.max(y, y1) + half);
        segments.push([x, y, x1, y1, half]);
      }
    }
    const hits = [], stamp = new Int32Array(segments.length);
    let mark = 0;
    return (x, y, x1, y1, pad) => {
      if (!segments.length) return true;
      hits.length = 0;
      grid.query(Math.min(x, x1) - pad, Math.min(y, y1) - pad, Math.max(x, x1) + pad, Math.max(y, y1) + pad, hits, stamp, ++mark);
      return hits.every((i) => {
        const [a, b, c, d, half] = segments[i];
        return distSegSeg(x, y, x1, y1, a, b, c, d) >= half + pad;
      });
    };
  }
  function addMoatCrossings(g, moats, spans) {
    for (const moat of moats) {
      if (!moat.water) continue;
      const pts = moat.pts, count = pts.length / 2;
      const half = moat.w / 2 + 2;
      for (let i = 0; i < (moat.closed === false ? count - 1 : count); i++) {
        const j = (i + 1) % count;
        const x = pts[2 * i], y = pts[2 * i + 1], x1 = pts[2 * j], y1 = pts[2 * j + 1];
        const len = Math.hypot(x1 - x, y1 - y);
        if (len < 1e-6) continue;
        const ux = (x1 - x) / len, uy = (y1 - y) / len;
        const edges = g.edgesNear(Math.min(x, x1) - half, Math.min(y, y1) - half, Math.max(x, x1) + half, Math.max(y, y1) + half);
        for (const e of edges) {
          if (g.ebridge[e]) continue;
          const a = g.ea[e], b = g.eb[e], rx = g.x[a] - x, ry = g.y[a] - y;
          const dx = g.x[b] - g.x[a], dy = g.y[b] - g.y[a];
          let lo = 0, hi = 1;
          const clip = (at2, delta, min, max) => {
            if (Math.abs(delta) < 1e-8) return at2 >= min && at2 <= max;
            const t0 = (min - at2) / delta, t1 = (max - at2) / delta;
            lo = Math.max(lo, Math.min(t0, t1));
            hi = Math.min(hi, Math.max(t0, t1));
            return hi > lo;
          };
          const add = (from, to) => {
            if (to - from < 1e-6) return;
            if (!spans.has(e)) spans.set(e, []);
            spans.get(e).push([from, to]);
          };
          if (clip(rx * ux + ry * uy, dx * ux + dy * uy, 0, len) && clip(-rx * uy + ry * ux, -dx * uy + dy * ux, -half, half)) add(lo, hi);
          if (i === 0 && moat.closed === false) continue;
          const d2 = dx * dx + dy * dy;
          if (d2 < 1e-8) continue;
          const t = -(rx * dx + ry * dy) / d2;
          const gap = half * half - (rx + t * dx) ** 2 - (ry + t * dy) ** 2;
          if (gap > 0) {
            const dt = Math.sqrt(gap / d2);
            add(Math.max(0, t - dt), Math.min(1, t + dt));
          }
        }
      }
    }
  }
  // 斜穿城濠的路改成正交过濠：近城一端先垂直跨过濠水，再沿外岸接回原来的路
  function straightenMoatCrossings(g, moats, fort) {
    for (const m of moats) {
      if (!m.water) continue;
      const P = m.pts, n = P.length / 2, segs = m.closed !== false ? n : n - 1, half = m.w / 2;
      const near = (x, y) => {
        let best = null;
        for (let i = 0; i < segs; i++) {
          const j = (i + 1) % n, ax = P[i * 2], ay = P[i * 2 + 1], bx = P[j * 2], by = P[j * 2 + 1];
          const t = projSeg(x, y, ax, ay, bx, by), qx = ax + (bx - ax) * t, qy = ay + (by - ay) * t, d = Math.hypot(qx - x, qy - y);
          if (!best || d < best.d) best = { d, qx, qy, t, i, tx: bx - ax, ty: by - ay };
        }
        return best;
      };
      const crosses = (ax, ay, bx, by) => {
        for (let i = 0; i < segs; i++) {
          const j = (i + 1) % n;
          if (segX(ax, ay, bx, by, P[i * 2], P[i * 2 + 1], P[j * 2], P[j * 2 + 1], 1e-9)) return true;
        }
        return false;
      };
      const kind = new Int8Array(g.nodeCount);
      const info = [];
      for (let nd = 0; nd < g.nodeCount; nd++) {
        if (!g.degree(nd)) continue;
        const q = near(g.x[nd], g.y[nd]);
        info[nd] = q;
        if (!q || q.d > half + 60) continue;
        const wd = fort?.dWall ? fort.dWall(g.x[nd], g.y[nd], 400) : 400;
        kind[nd] = q.d < half - 1.5 ? 2 : wd < q.d || fort?.inside?.(g.x[nd], g.y[nd]) ? 1 : 3;
      }
      const seen = new Uint8Array(g.nodeCount), jobs = [];
      for (let nd = 0; nd < g.nodeCount; nd++) {
        if (kind[nd] !== 2 || seen[nd]) continue;
        const comp = [nd], edges = new Set(), inner = new Set(), outer = new Set();
        seen[nd] = 1;
        for (let k = 0; k < comp.length; k++) for (const e of g.adj[comp[k]]) {
          if (!g.alive[e]) continue;
          edges.add(e);
          const o = g.other(e, comp[k]);
          if (kind[o] === 2) {
            if (!seen[o]) {
              seen[o] = 1;
              comp.push(o);
            }
          } else if (kind[o] === 1) inner.add(o);
          else outer.add(o);
        }
        jobs.push({ edges: [...edges], inner: [...inner], outer: [...outer], water: comp });
      }
      for (let e = 0; e < g.ea.length; e++) {
        if (!g.alive[e]) continue;
        const a = g.ea[e], b = g.eb[e];
        if (kind[a] === 2 || kind[b] === 2 || !crosses(g.x[a], g.y[a], g.x[b], g.y[b])) continue;
        const ia = kind[a] === 1, ib = kind[b] === 1;
        if (ia === ib) continue;
        jobs.push({ edges: [e], inner: [ia ? a : b], outer: [ia ? b : a], water: [] });
      }
      for (const job of jobs) {
        if (!job.inner.length || !job.outer.length || job.inner.length > 2) continue;
        const I = job.inner[0], q = info[I];
        if (!q) continue;
        const tl = Math.hypot(q.tx, q.ty) || 1, tx = q.tx / tl, ty = q.ty / tl;
        const oblique = (ax, ay, bx, by) => {
          const l = Math.hypot(bx - ax, by - ay) || 1;
          return Math.abs(((bx - ax) * tx + (by - ay) * ty) / l) > 0.34;
        };
        if (job.inner.length === 1 && job.outer.length === 1) {
          const O = job.outer[0];
          const straight = !oblique(g.x[I], g.y[I], g.x[O], g.y[O]) && job.water.every((w2) => distPtSeg(g.x[w2], g.y[w2], g.x[I], g.y[I], g.x[O], g.y[O]) < 3);
          if (straight) continue;
        }
        let w = 0, cls = 2;
        for (const e of job.edges) {
          w = Math.max(w, g.ew[e]);
          cls = Math.min(cls, g.ecls[e]);
        }
        const widthTo = new Map();
        for (const e of job.edges) for (const nd of [g.ea[e], g.eb[e]]) if (kind[nd] !== 2) widthTo.set(nd, [g.ew[e], g.ecls[e]]);
        const ports = [];
        for (const nd of job.inner) {
          const qi = info[nd];
          let nx = qi.qx - g.x[nd], ny = qi.qy - g.y[nd];
          const d = Math.hypot(nx, ny);
          if (d < 0.5 || d > half + 40 || qi.t <= 0.01 || qi.t >= 0.99) {
            ports.length = 0;
            break;
          }
          nx /= d;
          ny /= d;
          const qx = qi.qx + nx * (half + 5), qy = qi.qy + ny * (half + 5);
          if (crosses(qx, qy, qx + nx * 4, qy + ny * 4)) {
            ports.length = 0;
            break;
          }
          ports.push([nd, qx, qy]);
        }
        if (!ports.length) continue;
        const links = job.outer.map((O) => {
          let best = null;
          for (const pt of ports) {
            const d = Math.hypot(pt[1] - g.x[O], pt[2] - g.y[O]);
            if (!crosses(pt[1], pt[2], g.x[O], g.y[O]) && (!best || d < best.d)) best = { pt, d };
          }
          return best && [O, best.pt];
        });
        if (links.some((l) => !l)) continue;
        for (const e of job.edges) g.removeEdge(e);
        const portNode = new Map();
        for (const [nd, qx, qy] of ports) {
          const [pw, pc] = widthTo.get(nd) || [w, cls];
          portNode.set(nd, g.addSegment(nd, qx, qy, Math.max(pw, w * 0.9), Math.min(pc, cls), false, 4));
        }
        for (const [O, pt] of links) {
          const from = portNode.get(pt[0]), [ow, oc] = widthTo.get(O) || [w, cls];
          if (Math.hypot(g.x[from] - g.x[O], g.y[from] - g.y[O]) > 0.5) g.addSegment(from, g.x[O], g.y[O], ow, oc, false, 0.05);
        }
      }
    }
  }
  function spanWaterCrossings(g, creeks, moats) {
    const spans = creekBridgeSpans(g, creeks);
    addMoatCrossings(g, moats, spans);
    for (const [e, runs] of spans) {
      const a = g.ea[e], b = g.eb[e], ax = g.x[a], ay = g.y[a], dx = g.x[b] - ax, dy = g.y[b] - ay;
      runs.sort((u, v) => u[0] - v[0]);
      const merged = [];
      for (const run of runs) {
        const last = merged[merged.length - 1];
        if (last && last[1] >= run[0] - 1e-3) last[1] = Math.max(last[1], run[1]);
        else merged.push(run);
      }
      g.removeEdge(e);
      let node2 = a;
      const nodeAt = (t) => t < 1e-3 ? a : t > 0.999 ? b : g.addNode(ax + dx * t, ay + dy * t);
      for (const [from, to] of merged) {
        const start = nodeAt(from), end = nodeAt(to);
        if (node2 !== start) g.pushEdge(node2, start, g.ew[e], g.ecls[e], false);
        if (start !== end) g.pushEdge(start, end, g.ew[e], g.ecls[e], true);
        node2 = end;
      }
      if (node2 !== b) g.pushEdge(node2, b, g.ew[e], g.ecls[e], false);
    }
  }
  function trimUnlandedBridgeEnds(g) {
    const ends = [];
    for (let n = 0; n < g.nodeCount; n++) {
      if (g.degree(n) === 1 && g.ebridge[g.adj[n][0]]) ends.push(n);
    }
    for (const end of ends) {
      let node = end;
      while (g.degree(node) === 1) {
        const edge = g.adj[node][0];
        if (!g.ebridge[edge] && (g.nodeKeep[node] || g.ecls[edge] === 0)) break;
        const next = g.other(edge, node);
        g.removeEdge(edge);
        node = next;
      }
    }
  }
  function buildSkeleton(input, want, variant) {
    const T = {};
    let t = now();
    const lap = (k) => {
      const t2 = now();
      T[k] = +(t2 - t).toFixed(1);
      t = t2;
    };
    if (!input.fine) input = shapeLand(input, want);
    lap("landform");
    const { site, stats: an } = analyse(input);
    const auto = autoAxes(input, an, want);
    if (input.landform) {
      auto.axes.terrain = input.landform.kind;
      auto.why.terrain = input.landform.notes[input.landform.notes.length - 1];
    }
    const axes = resolveAxes(want, auto.axes, input);
    const p = resolveParams(axes, input, variant);
    const R = rng(p.seed), nz = noise2(hash32(p.seed, "field")), notes = [...input.derived, ...input.landform ? input.landform.notes.slice(0, -1) : []];
    notes.push(`\u6587\u5316\uFF1A${auto.why.culture}`, `\u6750\u6599\uFF1A${auto.why.material}`, `\u5730\u5F62\uFF1A${auto.why.terrain}`);
    lap("site");
    const n = site.n, cell = site.cell, half = site.half, N = n * n;
    const CP = resolveCity(input, want, axes, p, site, rng(hash32(p.seed, "city")));
    const CPauto = resolveCity(input, { ...want, kind: "auto", plan: "auto" }, axes, p, site, rng(hash32(p.seed, "city")));
    planParams(p, CP);
    p.regime = CP.regime || null;
    if (p.regime === "nomad" || p.regime === "primitive" || p.regime === "tribal") {
      // 帐幕与圆屋之间留出畜圈和空场：同样的人口铺得更开
      p.builtArea *= p.regime === "nomad" ? 1.7 : 1.35;
      p.blockLen *= 1.25;
      p.blockDepth *= 1.25;
      p.jitter = Math.max(p.jitter, 0.4);
      p.wArterial *= 0.72;
      p.wStreet *= 0.7;
      p.wLane *= 0.8;
    }
    if (CP.kind === "fort" || CP.kind === "pass") {
      const garrison = input.city.fort;
      p.garrison = Math.max(0, garrison?.guards ?? input.city.population);
      p.capacity = Math.max(p.garrison, garrison?.capacity ?? p.garrison);
      const areaPerGuard = CP.kind === "pass" ? 23 : 38;
      p.builtArea = Math.min(site.half * site.half * 0.5, Math.max(CP.kind === "pass" ? 7800 + p.capacity * 7 : 2300, 2300 + p.capacity * areaPerGuard));
      if (CP.kind === "pass" && p.capacity < 220) {
        p.wArterial = Math.min(p.wArterial, 6);
        p.wStreet = Math.min(p.wStreet, 3.8);
      }
      p.maxSlope *= 1.7;
      p.blockLen *= 0.6;
      p.blockDepth *= 0.6;
    }
    notes.push(`\u7C7B\u578B\uFF1A${CITY_KIND_LABEL[CP.kind]} \xB7 \u5F62\u5236\uFF1A${CITY_PLAN_LABEL[CP.plan]} \xB7 \u57CE\u9632\uFF1A${WALL_LABEL[CP.wall]}${input.city.lib && input.city.lib.plan && (!want.culture || want.culture === "auto") ? "\uFF08\u6309\u6587\u5316\u5E93\u300C" + (input.city.lib.label || input.city.lib.id) + "\u300D\u7684\u57CE\u5E02\u89C4\u5212\uFF09" : ""}`);
    if (CP.kind !== "fort" && CP.kind !== "pass") {
      // 山多平地少的城址：平缓地不够容下城区时，按城址四周的坡度分布放宽可建坡度，街巷随坡、房屋筑在台地上（如阿马尔菲、山城重庆）
      const slopes = [], reach = /port/.test(input.city.type || "") ? half * 0.8 : Math.min(half * 0.85, Math.sqrt(p.builtArea / Math.PI) * 2.6 + 450);
      for (let k = 0; k < N; k++) {
        const i = k % n, j = k / n | 0;
        if (i < 2 || j < 2 || i > n - 3 || j > n - 3 || site.land[k] <= 0 || site.riverD[k] < 6 || site.shoreD[k] < p.shoreBuffer * 0.6) continue;
        const x = site.X(i), y = site.Y(j);
        if (Math.hypot(x, y) > reach || site.snowAt(x, y)) continue;
        slopes.push(site.slope[k]);
      }
      slopes.sort((a, b) => a - b);
      const need = Math.ceil(p.builtArea * 1.6 / (cell * cell));
      const sNeed = slopes.length ? slopes[Math.min(slopes.length - 1, need)] : Infinity;
      if (sNeed > p.maxSlope) {
        const s0 = p.maxSlope;
        p.maxSlope = Math.min(0.55, sNeed * 1.05);
        p.terraces = true;
        p.slopeCost = Math.min(p.slopeCost, 3);
        notes.push(`\u5C71\u57CE\uFF1A\u57CE\u5740\u5E73\u7F13\u5730\u4E0D\u591F\uFF0C\u623F\u5C4B\u987A\u5761\u7B51\u5728\u53F0\u5730\u4E0A\uFF08\u53EF\u5EFA\u5761\u5EA6 ${Math.round(s0 * 100)}% \u2192 ${Math.round(p.maxSlope * 100)}%\uFF09\u3002`);
      }
    }
    const builtR = Math.sqrt(p.builtArea / Math.PI);
    const climateCosts = settlementCosts(site, builtR);
    const island = settlementIsland(site, p.maxSlope);
    site.cityIsland = island?.mask;
    let M = island ? [site.X(island.anchor % n), site.Y(Math.floor(island.anchor / n))] : [0, 0];
    {
      let best = Infinity;
      let hasRiver = false;
      for (let k = 0; k < N; k += 7) if (site.riverD[k] < 0 && site.land[k] > 0) {
        hasRiver = true;
        break;
      }
      const riverCity = hasRiver && !/port/.test(input.city.type || "") && (input.city.type === "river-city" || axes.terrain === "river" || axes.terrain === "estuary") && CP.kind !== "fort" && CP.kind !== "pass";
      const baseRadius = /port/.test(input.city.type || "") ? half * 0.7 : riverCity ? Math.min(half * 0.5, builtR * 1.1 + 700) : Math.min(450, Math.max(150, builtR * 0.5));
      const r = site.landscape.oasis ? Math.max(baseRadius, Math.min(half * 0.55, builtR * 0.7 + 650)) : baseRadius;
      const nearWater = (k) => Math.min(site.shoreD[k], Math.max(0, site.riverD[k]));
      const rWant = 70 + builtR * 0.1;
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const k = j * n + i, x = site.X(i), y = site.Y(j), d = Math.hypot(x, y);
        if (d > r || island && !island.mask[k] || site.land[k] <= 0 || site.riverD[k] < p.floodBand || site.snowAt(x, y)) continue;
        let s = d / r + site.slope[k] * 10 + (climateCosts ? 2.4 * climateCosts[k] : 0);
        if (site.shoreD[k] < p.shoreBuffer * 2) s += 2;
        if (riverCity) s += Math.abs(Math.min(Math.max(0, site.riverD[k]), 4e3) - rWant) / 320;
        else if (axes.terrain === "river" || axes.terrain === "estuary") {
          const w = nearWater(k);
          if (w < 900) s += Math.abs(w - 110) / 400;
        }
        if (/port/.test(input.city.type || "")) s += Math.abs(Math.min(site.shoreD[k], 6e3) - 160) / 450;
        if (s < best) {
          best = s;
          M = [x, y];
        }
      }
    }
    let dryN = 0;
    for (let dy = -300; dy <= 300; dy += 60) for (let dx = -300; dx <= 300; dx += 60) if (!site.wet(M[0] + dx, M[1] + dy, 10)) dryN++;
    if (site.snowAt(M[0], M[1]) || site.wet(M[0], M[1], 30) || site.slopeAt(M[0], M[1]) > p.maxSlope || dryN < 80) {
      let bd = Infinity;
      const roomR = Math.min(450, Math.max(250, builtR * 0.5));
      for (let j = 3; j < n - 3; j += 2) for (let i = 3; i < n - 3; i += 2) {
        const x = site.X(i), y = site.Y(j), k = j * n + i;
        if (island && !island.mask[k] || site.land[k] <= 0 || site.snowAt(x, y) || site.wet(x, y, 40) || site.slope[k] > p.maxSlope * 1.2) continue;
        if (Math.abs(x) > half - roomR || Math.abs(y) > half - roomR) continue;
        let dry3 = 0;
        for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (!site.wet(x + dx * roomR / 4, y + dy * roomR / 4, 5)) dry3++;
        if (dry3 < 61) continue;
        const d = Math.hypot(x, y) + site.slope[k] * 3e3 + (climateCosts ? roomR * 2.4 * climateCosts[k] : 0);
        if (d < bd) {
          bd = d;
          M = [x, y];
        }
      }
      if (bd < Infinity) notes.push("\u57CE\u5FC3\u79FB\u5230\u9644\u8FD1\u96EA\u7EBF\u4EE5\u4E0B\u7684\u5E72\u723D\u7F13\u5730\u3002");
    }
    if (CP.kind !== "fort" && CP.kind !== "pass") {
      // 城心四周要有容得下城区的可建地：陡岸、孤岛或峭壁上的城心挪到最近一片够大的缓地（港城仍尽量靠岸）
      const ok = new Float64Array((n + 1) * (n + 1)), port = /port/.test(input.city.type || "");
      for (let j = 0; j < n; j++) {
        let row = 0;
        for (let i = 0; i < n; i++) {
          const k = j * n + i;
          if (!(island && !island.mask[k]) && site.land[k] > 0 && site.riverD[k] >= Math.max(6, p.floodBand * 0.5) && site.shoreD[k] >= p.shoreBuffer * 0.6 && site.slope[k] <= p.maxSlope && !site.snowAt(site.X(i), site.Y(j))) row++;
          ok[(j + 1) * (n + 1) + i + 1] = ok[j * (n + 1) + i + 1] + row;
        }
      }
      const rr = Math.max(3, Math.round(builtR * 1.15 / cell)), need = p.builtArea * 1.22 / (cell * cell);
      // 可建地按连通片计：河道、海湾或峭壁隔开的地块不算进同一座城
      const okAt = (i, j) => ok[(j + 1) * (n + 1) + i + 1] - ok[j * (n + 1) + i + 1] - ok[(j + 1) * (n + 1) + i] + ok[j * (n + 1) + i] > 0;
      const comp = new Int32Array(N).fill(-1), compN = [];
      for (let k0 = 0; k0 < N; k0++) {
        if (comp[k0] >= 0 || !okAt(k0 % n, k0 / n | 0)) continue;
        const id = compN.length, st = [k0];
        comp[k0] = id;
        let cnt = 0;
        while (st.length) {
          const k = st.pop(), i = k % n, j = k / n | 0;
          cnt++;
          for (const q of [i > 0 ? k - 1 : -1, i + 1 < n ? k + 1 : -1, j > 0 ? k - n : -1, j + 1 < n ? k + n : -1]) if (q >= 0 && comp[q] < 0 && okAt(q % n, q / n | 0)) {
            comp[q] = id;
            st.push(q);
          }
        }
        compN.push(cnt);
      }
      const room = (i, j) => {
        const c0 = comp[j * n + i];
        if (c0 < 0) return 0;
        const i0 = Math.max(0, i - rr), j0 = Math.max(0, j - rr), i1 = Math.min(n, i + rr + 1), j1 = Math.min(n, j + rr + 1);
        return Math.min(compN[c0], ok[j1 * (n + 1) + i1] - ok[j0 * (n + 1) + i1] - ok[j1 * (n + 1) + i0] + ok[j0 * (n + 1) + i0]);
      };
      const mi = Math.max(0, Math.min(n - 1, Math.round((M[0] - site.X(0)) / cell))), mj = Math.max(0, Math.min(n - 1, Math.round((M[1] - site.Y(0)) / cell)));
      let have = 0;
      {
        // 城心所在连通片在城区半径内的可建格数（城心本身落在陡坡或水边时取最近的可建格）
        let c0 = comp[mj * n + mi];
        if (c0 < 0) {
          let bd = Infinity;
          for (let j = Math.max(0, mj - 4); j <= Math.min(n - 1, mj + 4); j++) for (let i = Math.max(0, mi - 4); i <= Math.min(n - 1, mi + 4); i++) {
            const d = (i - mi) ** 2 + (j - mj) ** 2;
            if (comp[j * n + i] >= 0 && d < bd) {
              bd = d;
              c0 = comp[j * n + i];
            }
          }
        }
        if (c0 >= 0) for (let j = Math.max(0, mj - rr); j <= Math.min(n - 1, mj + rr); j++) for (let i = Math.max(0, mi - rr); i <= Math.min(n - 1, mi + rr); i++) if (comp[j * n + i] === c0) have++;
      }
      if (have < need * 0.4) {
        let best = null;
        for (let j = 2; j < n - 2; j++) for (let i = 2; i < n - 2; i++) {
          const k = j * n + i;
          if (comp[k] < 0) continue;
          const x = site.X(i), y = site.Y(j), fill = Math.min(1, room(i, j) / need);
          let sc = fill * 6 - Math.hypot(x - M[0], y - M[1]) / half - site.slope[k] * 4 - (climateCosts ? climateCosts[k] : 0);
          if (port) sc -= Math.max(0, Math.min(site.shoreD[k], 4e3) - builtR - 200) / 900;
          if (!best || sc > best.sc) best = { sc, x, y, fill };
        }
        if (best && best.fill > have / need + 0.25 && Math.hypot(best.x - M[0], best.y - M[1]) > cell * 3) {
          notes.push(`\u57CE\u5FC3\u79FB\u5230\u53EF\u5EFA\u5730\u8F83\u5B8C\u6574\u7684\u4E00\u7247\u7F13\u5730\uFF08\u5411${Math.abs(best.x - M[0]) > Math.abs(best.y - M[1]) ? best.x > M[0] ? "\u4E1C" : "\u897F" : best.y > M[1] ? "\u5357" : "\u5317"}\u632A\u4E86 ${Math.round(Math.hypot(best.x - M[0], best.y - M[1]))} \u7C73\uFF09\u3002`);
          M = [best.x, best.y];
        }
      }
    }
    if (CP.kind === "fort" || CP.kind === "pass") M = pickStrongSite(site, CP, M, input, p);
    const costB = buildCost(site, p, true);
    if (CP.kind !== "fort" && CP.kind !== "pass" && site.rivers.length && (input.city.population > 9e3 || R() < 0.4)) {
      const ws = [], cells = [];
      for (let k = 0; k < N; k++) if (site.riverD[k] < 0 && site.land[k] > 0) {
        const x = site.X(k % n), y = site.Y(k / n | 0);
        if (Math.hypot(x - M[0], y - M[1]) > builtR * 1.5 + 300) continue;
        const w = site.riverWidthAt(x, y);
        ws.push(w);
        cells.push(k);
      }
      ws.sort((a, b) => a - b);
      const wTyp = ws.length ? ws[ws.length >> 1] : Infinity;
      if (wTyp <= p.maxBridgeSpan * 0.8) {
        p.maxBridgeSpan = Math.max(p.maxBridgeSpan, wTyp * 1.6);
        for (const k of cells) costB[k] = 5 + site.riverWidthAt(site.X(k % n), site.Y(k / n | 0)) * 0.06;
        CP.cross = true;
        CP.crossW = wTyp;
      }
    }
    if (!CP.cross && site.rivers.length) {
      for (let k = 0; k < N; k++) if (site.riverD[k] < cell * 0.35 && site.land[k] > 0) costB[k] = Infinity;
    }
    if (site.maxRiverW > 0 && site.maxRiverW <= 46) p.floodBand = Math.min(p.floodBand, 9);
    {
      const nzU = noise2(hash32(p.seed, "urban-shape")), sc = Math.max(260, builtR * 0.95), roadM = new Uint8Array(N);
      for (const r of input.roads) for (let i = 2; i < r.pts.length; i += 2) rasterLine(roadM, n, cell, half, r.pts[i - 2], r.pts[i - 1], r.pts[i], r.pts[i + 1], cell * 0.6, 1);
      const dRoad = lfDist(roadM, n, n, cell), rl = 90 + builtR * 0.14;
      for (let k = 0; k < N; k++) {
        if (island && !island.mask[k]) costB[k] = Infinity;
        if (!isFinite(costB[k])) continue;
        if (climateCosts) costB[k] *= 1 + climateCosts[k];
        const x = site.X(k % n), y = site.Y(k / n | 0);
        costB[k] *= Math.max(0.5, 1 + 0.3 * nzU(x / sc, y / sc) + 0.15 * nzU(x / (sc * 0.42) + 7.1, y / (sc * 0.42) - 3.3) - 0.24 * Math.exp(-dRoad[k] / rl));
      }
    }
    const dist = dijkstra(n, costB, [site.idx(M[0], M[1])].filter((k) => k >= 0));
    {
      const SR = rng(hash32(p.seed, "outline"));
      let a1 = SR() * Math.PI;
      if (input.roads.length) {
        const r0 = input.roads[0].pts;
        let bi = 2, bd = Infinity;
        for (let i = 2; i < r0.length; i += 2) {
          const d = Math.hypot((r0[i] + r0[i - 2]) / 2 - M[0], (r0[i + 1] + r0[i - 1]) / 2 - M[1]);
          if (d < bd) {
            bd = d;
            bi = i;
          }
        }
        a1 = Math.atan2(r0[bi + 1] - r0[bi - 1], r0[bi] - r0[bi - 2]);
      }
      const e1 = 0.07 + 0.13 * SR(), e2 = 0.04 + 0.07 * SR(), e3 = 0.02 + 0.04 * SR(), a2 = SR() * 6.2832, a3 = SR() * 6.2832;
      for (let k = 0; k < N; k++) {
        if (!isFinite(dist[k])) continue;
        const th = Math.atan2(site.Y(k / n | 0) - M[1], site.X(k % n) - M[0]);
        dist[k] *= 1 - e1 * Math.cos(2 * (th - a1)) + e2 * Math.cos(3 * th + a2) + e3 * Math.cos(5 * th + a3);
      }
    }
    const urbanRaw = new Float32Array(N);
    {
      const cand = [];
      for (let k = 0; k < N; k++) {
        const i = k % n, j = k / n | 0;
        if (i < 2 || j < 2 || i > n - 3 || j > n - 3) continue;
        if (site.land[k] <= 0 || site.riverD[k] < Math.max(6, p.floodBand * 0.5) || site.shoreD[k] < p.shoreBuffer * 0.6 || site.slope[k] > p.maxSlope || !isFinite(dist[k])) continue;
        cand.push(k);
      }
      cand.sort((a, b) => dist[a] - dist[b] || a - b);
      const target = p.builtArea * 1.22;
      const reachMax = builtR * 2.1 + 250;
      let acc = 0;
      for (const k of cand) {
        if (acc >= target || dist[k] > reachMax) break;
        urbanRaw[k] = 1;
        acc += cell * cell;
      }
      if (acc < target * 0.8) {
        const f = target / Math.max(acc, target * 0.25);
        p.builtArea = Math.max(Math.min(p.builtArea, 4e4), acc / 1.22);
        p.storeys = [p.storeys[0] + (f > 1.6 ? 1 : 0), p.storeys[1] + (f > 1.25 ? 1 : 0) + (f > 2.2 ? 1 : 0)];
        p.coverage = Math.min(0.85, p.coverage * Math.min(1.3, Math.sqrt(f)));
        notes.push(`\u7528\u5730\uFF1A\u57CE\u5740\u53EF\u5EFA\u5730\u53EA\u6709\u6240\u9700\u7684 ${Math.round(100 / f)}%\uFF0C\u4EBA\u53E3\u6324\u5728\u66F4\u5BC6\u3001\u66F4\u9AD8\u7684\u623F\u5B50\u91CC\u3002`);
      }
    }
    const farComps = [];
    let allowMask = null, mainMask = null, urbanComponents = null;
    {
      const comp = new Int32Array(N).fill(-1), sizes = [], reps = [];
      for (let k0 = 0; k0 < N; k0++) {
        if (!urbanRaw[k0] || comp[k0] >= 0) continue;
        const id = sizes.length, st = [k0];
        comp[k0] = id;
        let cnt2 = 0;
        while (st.length) {
          const k = st.pop();
          cnt2++;
          const i = k % n, j = k / n | 0;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            const ii = i + di, jj = j + dj;
            if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
            const q = jj * n + ii;
            if (urbanRaw[q] && comp[q] < 0) {
              comp[q] = id;
              st.push(q);
            }
          }
        }
        sizes.push(cnt2);
        reps.push(k0);
      }
      const mkk = site.idx(M[0], M[1]);
      let main = mkk >= 0 && comp[mkk] >= 0 ? comp[mkk] : sizes.indexOf(Math.max(...sizes, 0));
      if (main < 0 && sizes.length) main = 0;
      urbanComponents = { ids: comp, main, sizes };
      const tot = sizes.reduce((a, b) => a + b, 0);
      const keepC = new Uint8Array(sizes.length);
      if (main >= 0) keepC[main] = 1;
      for (let c2 = 0; c2 < sizes.length; c2++) {
        if (c2 === main) continue;
        if (CP.cross && sizes[c2] >= tot * 0.1) {
          keepC[c2] = 1;
          let bk = -1, bd = Infinity;
          for (let k = 0; k < N; k++) if (comp[k] === c2) {
            const d = Math.hypot(site.X(k % n) - M[0], site.Y(k / n | 0) - M[1]);
            if (d < bd) {
              bd = d;
              bk = k;
            }
          }
          if (bk >= 0) farComps.push(bk);
        } else if (sizes[c2] < tot * 0.1 || CP.cross) {
          for (let k = 0; k < N; k++) if (comp[k] === c2) urbanRaw[k] = 0;
        }
      }
      const dil = (pred, r) => {
        const src = new Uint8Array(N);
        for (let k = 0; k < N; k++) src[k] = pred(k) ? 1 : 0;
        const d = lfDist(src, n, n, cell), o = new Uint8Array(N);
        for (let k = 0; k < N; k++) o[k] = d[k] <= r ? 1 : 0;
        return o;
      };
      if (main >= 0) mainMask = dil((k) => comp[k] === main && urbanRaw[k], cell * 2.5);
      if (CP.cross) {
        allowMask = dil((k) => urbanRaw[k] > 0, cell * 3);
        for (let k = 0; k < N; k++) if (site.riverD[k] < 8 && site.land[k] > 0) allowMask[k] = 1;
      }
      if (!farComps.length) CP.cross = false;
    }
    const urban = blur(blur(urbanRaw, n), n);
    const urbanAt = (x, y) => site.bil(urban, x, y);
    let axisAng = 0;
    {
      const rv = site.rivers.reduce((a, b) => b.length > (a ? a.length : 0) ? b : a, null);
      if (rv && rv.length >= 6) axisAng = Math.atan2(rv[rv.length - 2] - rv[1], rv[rv.length - 3] - rv[0]);
      else if (input.roads.length) {
        const r0 = input.roads[0].pts;
        axisAng = Math.atan2(r0[r0.length - 1] - r0[1], r0[r0.length - 2] - r0[0]);
      }
      axisAng = (axisAng % (Math.PI / 2) + Math.PI / 2) % (Math.PI / 2);
      if (axisAng > Math.PI / 4) axisAng -= Math.PI / 2;
    }
    const plan0 = CP.plan;
    let fort = buildFort({ site, p, CP, M, dist, R, input, half, axisAng, allowMask, urban });
    if (CP.plan !== plan0) planParams(p, CP);
    for (const t2 of CP.notes) notes.push(t2);
    CP.notes.length = 0;
    const fixedFortApproach = !!(fort?.frame || fort?.stronghold);
    const outerDefenses = fort?.wall === "rect" || fort?.stronghold || fort?.passPlan ? fort.mask.slice() : [];
    if (fort && fort.frame) M = [fort.frame.cx, fort.frame.cy];
    else if (fort && !fort.stronghold && (!fort.inside(M[0], M[1]) || fort.dWall(M[0], M[1], 400) < Math.min(220, builtR * 0.45))) {
      let best = null;
      const bb = bbox(fort.poly);
      for (let y = bb[1]; y < bb[3]; y += cell) for (let x = bb[0]; x < bb[2]; x += cell) {
        const k = site.idx(x, y);
        if (island && !island.mask[k] || !fort.inside(x, y) || site.wet(x, y, 15)) continue;
        const sc = fort.dWall(x, y, 900) - site.slopeAt(x, y) * 900 - Math.hypot(x - M[0], y - M[1]) * 0.08 - (climateCosts ? Math.min(220, builtR * 0.32) * climateCosts[k] : 0);
        if (!best || sc > best.sc) best = { sc, x, y };
      }
      if (best) M = [best.x, best.y];
    }
    if (fort && fort.wall !== "ring" && fort.wall !== "open") {
      for (let k = 0; k < N; k++) {
        const x = site.X(k % n), y = site.Y(k / n | 0);
        urban[k] = fort.inside(x, y) ? 1 : 0;
      }
      urban.set(blur(urban, n));
      for (let k = 0; k < N; k++) if (fort.inside(site.X(k % n), site.Y(k / n | 0))) urban[k] = Math.max(urban[k], 0.95);
    }
    if (CP.cross) notes.push(fort && fort.wall !== "open" && fort.wall !== "ring" ? "\u57CE\u5899\u8DE8\u6CB3\u800C\u7B51\uFF1A\u4E24\u5CB8\u540C\u5728\u57CE\u5185\uFF0C\u8FC7\u6CB3\u5904\u8BBE\u6C34\u95E8\u3002" : "\u57CE\u533A\u8DE8\u6CB3\uFF1A\u4E24\u5CB8\u90FD\u662F\u8857\u5E02\uFF0C\u6865\u628A\u4E24\u5CB8\u8FDE\u8D77\u6765\u3002");
    lap("urban");
    const g = new RoadGraph(1.5);
    const edgeS = half - cell * 2;
    const outlets = /* @__PURE__ */ new Map();
    const inRouteFrame = (x, y) => Math.max(Math.abs(x), Math.abs(y)) <= edgeS + 0.01;
    const canExit = (x, y) => frameOutlet(site, x, y, 0, 0, p.wArterial) !== null;
    const planExit = (pts, start, w) => {
      const i = start ? 0 : pts.length - 2, step = start ? 2 : -2;
      let j = i + step;
      while (j + step >= 0 && j + step < pts.length && Math.hypot(pts[i] - pts[j], pts[i + 1] - pts[j + 1]) < cell * 0.65) j += step;
      return frameOutlet(site, pts[i], pts[i + 1], pts[i] - pts[j], pts[i + 1] - pts[j + 1], w);
    };
    let gates = [];
    const clsOf = { trunk: 0, regional: 1, local: 2 };
    for (const r of input.roads) {
      const P2 = r.pts, c0 = clsOf[r.cls];
      let entered = false;
      for (let i = 2; i < P2.length; i += 2) {
        const ax = P2[i - 2], ay = P2[i - 1], bx = P2[i], by = P2[i + 1];
        for (const [nx, ny, off] of [[1, 0, edgeS], [-1, 0, edgeS], [0, 1, edgeS], [0, -1, edgeS]]) {
          const da = ax * nx + ay * ny - off, db = bx * nx + by * ny - off;
          if (da > 0 === db > 0) continue;
          const tt = da / (da - db), x = ax + (bx - ax) * tt, y = ay + (by - ay) * tt;
          if (Math.abs(x) <= edgeS + 1e-6 && Math.abs(y) <= edgeS + 1e-6) {
            gates.push({ x, y, cls: c0 });
            entered = true;
          }
        }
      }
      if (!entered) {
        let bd = Infinity, bx = 0, by = 0;
        for (let i = 2; i < P2.length; i += 2) {
          const ax = P2[i - 2], ay = P2[i - 1], cx = P2[i], cy = P2[i + 1], dx = cx - ax, dy = cy - ay, L2 = dx * dx + dy * dy, tt = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0, x = ax + dx * tt, y = ay + dy * tt, d = Math.hypot(x, y);
          if (d < bd) {
            bd = d;
            bx = x;
            by = y;
          }
        }
        if (bd < input.frame.cellKm * 1e3 * 1.1) {
          const a = Math.atan2(by, bx), s = edgeS / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
          gates.push({ x: Math.cos(a) * s, y: Math.sin(a) * s, cls: c0, derived: true });
        }
      }
    }
    gates.sort((a, b) => a.cls - b.cls || Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x));
    const merged = [];
    for (const gt of gates) {
      const a = Math.atan2(gt.y, gt.x);
      if (merged.some((m) => Math.abs(angDiff(Math.atan2(m.y, m.x), a)) < 0.26)) continue;
      merged.push(gt);
    }
    gates = merged.slice(0, 8);
    const costA = buildCost(site, p, false);
    for (let k = 0; k < N; k++) {
      if (!inRouteFrame(site.X(k % n), site.Y(Math.floor(k / n)))) costA[k] = Infinity;
      if (!isFinite(costA[k])) continue;
      if (site.riverD[k] < Math.max(cell * 0.75, 4)) {
        const w = site.riverWidthAt(site.X(k % n), site.Y(k / n | 0));
        costA[k] = w > p.maxBridgeSpan ? Infinity : costA[k] + 18 + w * 0.25;
      } else if (site.riverD[k] < p.floodBand) costA[k] += 0.6;
    }
    if (!gates.length) {
      const opts = [];
      for (let s = 0; s < 24; s++) {
        const a = s / 24 * Math.PI * 2, sc = edgeS / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), x = Math.cos(a) * sc, y = Math.sin(a) * sc, k = site.idx(x, y);
        if (k >= 0 && isFinite(costA[k]) && isFinite(dist[k])) opts.push({ a, c: dist[k], x, y });
      }
      opts.sort((a, b) => a.c - b.c);
      for (const o of opts) {
        if (gates.length >= (fort?.stronghold ? 1 : 2)) break;
        if (gates.some((gg) => Math.abs(angDiff(Math.atan2(gg.y, gg.x), o.a)) < 1.6)) continue;
        gates.push({ x: o.x, y: o.y, cls: 2, derived: true });
      }
      if (gates.length) notes.push("\u4E16\u754C\u9053\u8DEF\u7F51\u6CA1\u6709\u7ECF\u8FC7\u672C\u57CE\u7A97\u53E3\uFF1A\u57CE\u95E8\u65B9\u5411\u6309\u5730\u5F62\u4EE3\u4EF7\u6700\u4F4E\u7684\u51FA\u53E3\u63A8\u5BFC\u3002");
    } else if (gates.some((gg) => gg.derived)) notes.push("\u90E8\u5206\u4E16\u754C\u9053\u8DEF\u53EA\u5728\u57CE\u56FE\u7A97\u53E3\u5916\u64E6\u8FC7\uFF1A\u6309\u5176\u6700\u8FD1\u70B9\u65B9\u5411\u63A8\u5BFC\u57CE\u95E8\u3002");
    {
      const wantGates = CP.kind === "fort" ? 1 : CP.kind === "pass" ? 2 : Math.max(3, Math.min(7, Math.round(2 + Math.sqrt(input.city.population) / 110)));
      if (gates.length && gates.length < wantGates && !(CP.kind === "pass")) {
        const opts = [];
        let cmax = 0;
        for (let s2 = 0; s2 < 64; s2++) {
          const a = s2 / 64 * Math.PI * 2, sc = edgeS / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), x = Math.cos(a) * sc, y = Math.sin(a) * sc, k = site.idx(x, y);
          if (k >= 0 && isFinite(costA[k]) && isFinite(dist[k]) && !site.wet(x, y, 20)) {
            opts.push({ a: Math.atan2(y - M[1], x - M[0]), c: dist[k], x, y });
            cmax = Math.max(cmax, dist[k]);
          }
        }
        let added = 0;
        while (gates.length < wantGates && opts.length) {
          let best = null;
          for (const o of opts) {
            let sep = Infinity;
            for (const gg of gates) sep = Math.min(sep, Math.abs(angDiff(Math.atan2(gg.y - M[1], gg.x - M[0]), o.a)));
            if (sep < 0.8) continue;
            const sc = sep - 0.9 * o.c / (cmax || 1) + (hash32(p.seed, "gate", Math.round(o.a * 100)) & 255) / 255 * 0.25;
            if (!best || sc > best.sc) best = { o, sc };
          }
          if (!best) break;
          gates.push({ x: best.o.x, y: best.o.y, cls: 2, derived: true, extra: true });
          added++;
        }
        if (added) notes.push(`\u4E16\u754C\u9053\u8DEF\u53EA\u6709 ${gates.length - added} \u6761\u8FDB\u57CE\uFF1A\u987A\u5730\u5F62\u8865\u4E86 ${added} \u6761\u901A\u5F80\u56DB\u4E61\u7684\u8DEF\u3002`);
      }
    }
    for (const gt of gates) {
      let k = site.idx(gt.x, gt.y);
      if (k >= 0 && isFinite(costA[k]) && canExit(gt.x, gt.y)) continue;
      let found = false;
      for (let s = 1; s < n / 3 && !found; s++) for (const sg of [1, -1]) {
        const a = Math.atan2(gt.y, gt.x) + sg * s * cell / edgeS, sc = edgeS / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), x = Math.cos(a) * sc, y = Math.sin(a) * sc;
        k = site.idx(x, y);
        if (k >= 0 && isFinite(costA[k]) && canExit(x, y)) {
          gt.x = x;
          gt.y = y;
          found = true;
          break;
        }
      }
      if (!found) gt.cls = -1;
    }
    gates = gates.filter((gt) => gt.cls >= 0);
    if (fort && fort.wall !== "ring" && fort.wall !== "open") {
      const fixedGates = fixedFortApproach ? fort.gates : null;
      for (const P2 of [fort.ring, ...fort.wings]) for (let i = 2; i < P2.length; i += 2) {
        const L2 = Math.hypot(P2[i] - P2[i - 2], P2[i + 1] - P2[i - 1]), st = Math.max(1, Math.ceil(L2 / (cell * 0.35)));
        for (let s2 = 0; s2 <= st; s2++) {
          const x = P2[i - 2] + (P2[i] - P2[i - 2]) * s2 / st, y = P2[i - 1] + (P2[i + 1] - P2[i - 1]) * s2 / st;
          if (fixedGates && fixedGates.some((gg) => Math.hypot(gg.x - x, gg.y - y) < cell * 1.3)) continue;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            const ii = Math.round((x + half) / cell) + di, jj = Math.round((y + half) / cell) + dj;
            if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
            if (Math.hypot(site.X(ii) - x, site.Y(jj) - y) > cell * 0.75) continue;
            const k = jj * n + ii;
            costA[k] = fixedGates ? Infinity : costA[k] + 6;
          }
        }
      }
    }
    const costStitch = costA.slice();
    if (fixedFortApproach && fort.wall !== "ring") {
      for (let k = 0; k < N; k++) if (fort.inside(site.X(k % n), site.Y(k / n | 0))) costA[k] = Infinity;
    }
    lap("gates");
    const bridges = [];
    if (fixedFortApproach && fort.wall !== "open" && fort.wall !== "ring") {
      for (const gt of fort.gates) {
        const start = g.locate(gt.x, gt.y, 1);
        const end = g.addSegment(start, gt.x + gt.ox * gt.reach, gt.y + gt.oy * gt.reach, p.wArterial, 0, false, 1);
        g.nodeKeep[start] = g.nodeKeep[end] = 1;
        const exit = g.addSegment(end, gt.exitX, gt.exitY, p.wArterial, 0, false, 1);
        g.nodeKeep[exit] = 1;
        const gateCell = site.idx(gt.x, gt.y), r = Math.ceil(gt.depart / cell), gx = gateCell % n, gy = Math.floor(gateCell / n);
        for (let j = Math.max(0, gy - r); j <= Math.min(n - 1, gy + r); j++) for (let i = Math.max(0, gx - r); i <= Math.min(n - 1, gx + r); i++) {
          const dx = site.X(i) - gt.x, dy = site.Y(j) - gt.y;
          if (dx * gt.ox + dy * gt.oy >= 0 && Math.hypot(dx, dy) < gt.depart - cell * 0.8) costA[j * n + i] = Infinity;
        }
      }
    }
    let marketNode = fort?.stronghold ? g.locate(fort.stronghold.gate.x, fort.stronghold.gate.y, 1) : g.addNode(M[0], M[1]);
    g.nodeKeep[marketNode] = 1;
    const mk = site.idx(M[0], M[1]);
    const order = gates.map((gt, i) => i).sort((a, b) => gates[a].cls - gates[b].cls || Math.hypot(gates[b].x, gates[b].y) - Math.hypot(gates[a].x, gates[a].y));
    if (order.length > 2) {
      const a0 = Math.atan2(gates[order[0]].y - M[1], gates[order[0]].x - M[0]);
      let bi = 1, bs = -1;
      for (let q = 1; q < order.length; q++) {
        const gq = gates[order[q]], d = Math.abs(angDiff(Math.atan2(gq.y - M[1], gq.x - M[0]), a0)) - gq.cls * 0.35;
        if (d > bs) {
          bs = d;
          bi = q;
        }
      }
      if (bi !== 1) order.splice(1, 0, order.splice(bi, 1)[0]);
    }
    const routes = [], entries = [], worldBridgeSpans = [];
    let failedGates = 0;
    let routed = 0;
    for (const gi of order) {
      const gt = gates[gi], gk = site.idx(gt.x, gt.y);
      let goal = mk, tail = [M[0], M[1]];
      if (routed >= 2 && !fixedFortApproach) {
        let bn = -1, bd = Infinity;
        for (let nd = 0; nd < g.nodeCount; nd++) {
          if (!g.degree(nd) || nd === marketNode) continue;
          const dm = Math.hypot(g.x[nd] - M[0], g.y[nd] - M[1]);
          if (dm < 60 || urbanAt(g.x[nd], g.y[nd]) < 0.5) continue;
          if (fort && fort.wall !== "open" && fort.wall !== "ring" && !fort.inside(g.x[nd], g.y[nd])) continue;
          const d = Math.hypot(g.x[nd] - gt.x, g.y[nd] - gt.y) + 0.6 * dm;
          if (d < bd) {
            bd = d;
            bn = nd;
          }
        }
        if (bn >= 0 && site.idx(g.x[bn], g.y[bn]) >= 0) {
          goal = site.idx(g.x[bn], g.y[bn]);
          tail = [g.x[bn], g.y[bn]];
        }
      }
      routed++;
      if (fixedFortApproach && fort.gates.length) {
        let bg = null, bd = Infinity;
        for (const fg of fort.gates) {
          const ox = fg.exitX, oy = fg.exitY, d = Math.hypot(ox - gt.x, oy - gt.y) * (fg.main ? 0.85 : 1);
          if (d < bd && site.idx(ox, oy) >= 0 && Number.isFinite(costA[site.idx(ox, oy)])) {
            bd = d;
            bg = fg;
          }
        }
        if (bg) {
          tail = [bg.exitX, bg.exitY];
          goal = site.idx(tail[0], tail[1]);
          if (fort.wall === "open") tail.push(bg.x, bg.y);
        }
      }
      let entry = null;
      if (fort && !fixedFortApproach && fort.wall !== "ring" && fort.wall !== "open" && !fort.inside(gt.x, gt.y)) {
        const ga = Math.atan2(gt.y - M[1], gt.x - M[0]), RP = fort.ring;
        let best = null;
        for (let i = 0; i < RP.length - 2; i += 2) {
          const x = RP[i], y = RP[i + 1];
          if (site.wet(x, y, 14) || site.idx(x, y) < 0) continue;
          const sc = Math.abs(angDiff(Math.atan2(y - M[1], x - M[0]), ga)) + Math.hypot(x - gt.x, y - gt.y) / (half * 3);
          if (!best || sc < best.sc) best = { sc, x, y };
        }
        if (best) {
          const prev = entries.find((e) => Math.hypot(e.x - best.x, e.y - best.y) < 240);
          entry = prev || best;
          if (!prev) entries.push(best);
        }
      }
      let path = null;
      if (entry) {
        const ek = site.idx(entry.x, entry.y), p1 = astar(n, costA, gk, ek, 0.32), p2 = p1 && astar(n, costA, ek, goal, 0.32);
        if (p1 && p2) path = p1.concat(p2.slice(1));
      }
      if (!path) path = astar(n, costA, gk, goal, 0.32);
      if (!path) {
        failedGates++;
        continue;
      }
      for (const k of path) costA[k] = Math.max(0.3, costA[k] * (fort && !fort.inside(site.X(k % n), site.Y(k / n | 0)) ? 0.85 : 0.35));
      const raw = [gt.x, gt.y];
      for (let q = 1; q < path.length - 1; q++) raw.push(site.X(path[q] % n), site.Y(path[q] / n | 0));
      raw.push(...tail);
      const pieces = routePieces(site, raw, bridges, p);
      if (!pieces) {
        failedGates++;
        continue;
      }
      const w0 = p.wArterial * (gt.cls === 0 ? 1.1 : gt.cls === 1 ? 1 : 0.85);
      let node2 = g.locate(gt.x, gt.y, 2);
      g.nodeKeep[node2] = 2;
      const roadWidth = Math.max(4, w0 * 0.55);
      outlets.set(node2, { target: planExit(raw, true, roadWidth), width: roadWidth, cls: 0 });
      routes.push({ a: Math.atan2(gt.y - M[1], gt.x - M[0]), pts: raw });
      for (const pc of pieces) {
        if (pc.bridge) {
          if (!gt.derived) worldBridgeSpans.push(pc.pts);
          const a = g.locate(pc.pts[0], pc.pts[1], 2);
          if (a !== node2) node2 = g.addSegment(node2, pc.pts[0], pc.pts[1], w0, 0);
          node2 = g.addSegment(node2, pc.pts[2], pc.pts[3], Math.max(5, w0 * 0.8), 0, true, 2);
          g.nodeKeep[node2] = 1;
          g.nodeKeep[a] = 1;
          continue;
        }
        const pts = smoothPiece(site, pc.pts, cell);
        for (let q = 2; q < pts.length; q += 2) {
          const mx = (pts[q - 2] + pts[q]) / 2, my = (pts[q - 1] + pts[q + 1]) / 2, inU = urbanAt(mx, my) > 0.3;
          node2 = g.addSegment(node2, pts[q], pts[q + 1], inU ? w0 : Math.max(4, w0 * 0.55), 0, false, q === pts.length - 2 ? 2 : 1);
        }
      }
    }
    const bridgeLand = fort && !fort.stronghold && !fort.passPlan ? naturalBridgeLand(site, g, urbanComponents, p.maxSlope, builtR, worldBridgeSpans, !CP.cross) : null;
    if (bridgeLand) {
      for (let k = 0; k < N; k++) if (bridgeLand[k]) {
        urbanRaw[k] = 1;
        urban[k] = 1;
      }
    }
    for (const bk of farComps) {
      const path = astar(n, costA, bk, site.idx(M[0], M[1]), 0.32);
      if (!path) continue;
      const raw = [];
      for (let q = 0; q < path.length - 1; q++) raw.push(site.X(path[q] % n), site.Y(path[q] / n | 0));
      raw.push(g.x[marketNode], g.y[marketNode]);
      const pieces = routePieces(site, raw, bridges, p);
      if (!pieces) continue;
      let node2 = g.locate(raw[0], raw[1], 6);
      g.nodeKeep[node2] = 1;
      for (const pc of pieces) {
        if (pc.bridge) {
          const a = g.locate(pc.pts[0], pc.pts[1], 2);
          if (a !== node2) node2 = g.addSegment(node2, pc.pts[0], pc.pts[1], p.wArterial, 0);
          node2 = g.addSegment(node2, pc.pts[2], pc.pts[3], Math.max(5, p.wArterial * 0.8), 0, true, 2);
          g.nodeKeep[node2] = 1;
          g.nodeKeep[a] = 1;
          continue;
        }
        const pts = smoothPiece(site, pc.pts, cell);
        for (let q = 2; q < pts.length; q += 2) node2 = g.addSegment(node2, pts[q], pts[q + 1], p.wArterial, 0, false, q === pts.length - 2 ? 3 : 1);
      }
      routes.push({ a: Math.atan2(raw[1] - M[1], raw[0] - M[0]), pts: raw });
    }
    if (failedGates) notes.push(`${failedGates} \u4E2A\u4E16\u754C\u9053\u8DEF\u5165\u53E3\u4E0E\u57CE\u5FC3\u4E4B\u95F4\u6CA1\u6709\u53EF\u901A\u884C\u7684\u9646\u8DEF\uFF08\u5BBD\u6C34\u9762\u6216\u9661\u5D16\uFF09\uFF0C\u672A\u8FDE\u901A\u3002`);
    if (fort) {
      if (fort.wall === "ring") {
        const P2 = offsetRing(resampleRing(fort.poly, 20), 0);
        let run = null;
        const flush = () => {
          if (run && run.length >= 4) {
            let nd = g.locate(run[0], run[1], 3);
            for (let i = 2; i < run.length; i += 2) {
              if (!site.segDry(run[i - 2], run[i - 1], run[i], run[i + 1], p.wArterial * 0.7, 3)) {
                nd = g.locate(run[i], run[i + 1], 3);
                continue;
              }
              nd = g.addSegment(nd, run[i], run[i + 1], p.wArterial * 1.4, 0, false, 3);
            }
          }
          run = null;
        };
        for (let i = 0; i <= P2.length / 2; i++) {
          const k = i % (P2.length / 2), x = P2[k * 2], y = P2[k * 2 + 1];
          if (!site.wet(x, y, p.wArterial)) {
            if (!run) run = [];
            run.push(x, y);
          } else flush();
        }
        flush();
      } else {
        if (fort.passPlan) planPassStreets(fort.passPlan, site, p, g);
        else if (fort.frame && (CP.plan === "axial" || CP.plan === "grid")) plannedStreets({ p, CP, site, input, bridges }, fort, g);
        else if (fort.frame) {
          for (const fg of fort.gates) {
            if (!site.segDry(fg.x, fg.y, M[0], M[1], p.wArterial / 2 + 1, 3)) continue;
            const nd = g.locate(fg.x, fg.y, 3);
            g.addSegment(nd, M[0], M[1], p.wArterial, 0, false, 3);
          }
        } else if (!fort.stronghold) wallRingRoad({ p, CP, site }, fort, g);
        finishFort({ CP, site, p }, fort, g);
        if (fort.wall !== "open") {
          let portZone = null;
          if (fort.frame && fort.wall !== "open" && fort.gates.length && CP.kind !== "pass" && CP.kind !== "fort" && (CP.portCity || input.city.type === "river-city" || axes.terrain === "estuary")) {
            let bg = null;
            for (const gt of fort.gates) {
              const ol = Math.hypot(gt.ox, gt.oy) || 1;
              for (let d = 30; d < 760; d += 6) if (site.wet(gt.x + gt.ox / ol * d, gt.y + gt.oy / ol * d, 0)) {
                if (d >= 70 && (!bg || d < bg.d)) bg = { d, gt, ox: gt.ox / ol, oy: gt.oy / ol };
                break;
              }
            }
            if (bg) {
              const Lq = Math.min(1e3, 140 + Math.sqrt(input.city.population) * 2.3), w1 = Lq / 2 + 50, w0 = Math.min(w1, 110 + Math.sqrt(input.city.population) * 0.25), clear = fort.moats.length ? 52 : 34;
              portZone = new Uint8Array(N);
              let cnt2 = 0;
              for (let k = 0; k < N; k++) {
                const x = site.X(k % n), y = site.Y(k / n | 0), px = x - bg.gt.x, py = y - bg.gt.y, t2 = px * bg.ox + py * bg.oy, b = Math.abs(-px * bg.oy + py * bg.ox);
                if (t2 < 12 || t2 > bg.d + 60 || b > w1) continue;
                const wd = site.fine ? site.fbil(site.fine.wd, x, y) : site.shoreD[k];
                if (b > w0 + (w1 - w0) * Math.min(1, t2 / bg.d) && wd > 150) continue;
                if (fort.inside(x, y) || fort.dWall(x, y, 90) < clear || site.wet(x, y, 5) || site.slope[k] > p.maxSlope) continue;
                portZone[k] = 1;
                cnt2++;
              }
              if (cnt2 * cell * cell < 12e3) portZone = null;
              else {
                CP.portGate = bg.gt;
                CP.portSeeds = [];
                for (let d = (bg.gt.depart ?? bg.gt.reach) + 12, st = Math.max(44, Math.min(p.blockDepth * 0.95, (bg.d - 80) / 2)); d < bg.d - 26; d += st) CP.portSeeds.push([bg.gt.x + bg.ox * d, bg.gt.y + bg.oy * d, Math.atan2(bg.oy, bg.ox)]);
                {
                  const nd = g.locate(bg.gt.exitX, bg.gt.exitY, 3);
                  let dd = bg.d - 16;
                  while (dd > 40 && !site.segDry(g.x[nd], g.y[nd], bg.gt.x + bg.ox * dd, bg.gt.y + bg.oy * dd, p.wArterial / 2 + 1, 3)) dd -= 12;
                  if (dd > (bg.gt.depart ?? bg.gt.reach) + 8) {
                    CP.portLanding = g.addSegment(nd, bg.gt.x + bg.ox * dd, bg.gt.y + bg.oy * dd, p.wArterial, 0, false, 3);
                    g.nodeKeep[CP.portLanding] = 3;
                  }
                }
              }
            }
          }
          const F = fort.frame;
          const spareArea = CP.suburb !== "none" ? F?.outerArea || 0 : 0;
          const depth = Math.min(p.blockDepth * 4, Math.sqrt(spareArea / Math.max(1, fort.gates.length)) * 0.45);
          const reach = Math.min(builtR * 0.85, depth * 4);
          for (let k = 0; k < N; k++) {
            const x = site.X(k % n), y = site.Y(k / n | 0);
            if (fort.inside(x, y)) continue;
            let occupied = !!portZone?.[k] || !!bridgeLand?.[k];
            if (!occupied && urbanRaw[k] && depth > p.blockDepth && fort.gates.some((gt) => {
              const dx = x - gt.x, dy = y - gt.y, outward = dx * gt.ox + dy * gt.oy;
              return outward > gt.depart && Math.hypot(dx, dy) < reach;
            })) occupied = !!nearestArterialAngle(g, x, y, depth);
            urban[k] = occupied ? 1 : 0;
          }
          const ub = blur(urban, n);
          for (let k = 0; k < N; k++) urban[k] = fort.inside(site.X(k % n), site.Y(k / n | 0)) ? Math.max(0.95, ub[k]) : portZone && portZone[k] ? Math.max(0.9, ub[k]) : ub[k];
        }
      }
      if (g.degree(marketNode) === 0) {
        const near = g.locate(M[0], M[1], 12);
        if (g.degree(near) > 0) marketNode = near;
        else {
          let best = -1, bd = Infinity;
          for (let nd = 0; nd < g.nodeCount; nd++) if (g.degree(nd)) {
            const d = Math.hypot(g.x[nd] - M[0], g.y[nd] - M[1]);
            if (d < bd) {
              bd = d;
              best = nd;
            }
          }
          if (best >= 0) marketNode = best;
        }
        g.nodeKeep[marketNode] = 1;
      }
    }
    const planned = !!(fort && fort.frame && (CP.plan === "axial" || CP.plan === "grid") && !CP.planLight);
    let innerW = null;
    let estate = null;
    const clearOfMoat = moatClearance(fort?.moats || []);
    const fortOK = (x, y, w, waterfront2 = false) => {
      if (!estateClear(estate, x, y, x, y, w / 2 + 1)) return false;
      if (!fort || fort.wall === "ring") return true;
      if (fort.wall === "open") return waterfront2 || !(planned && fort.inside(x, y));
      const dw = fort.dWall(x, y, 80), ins = fort.inside(x, y);
      if (fort.passPlan && ins) return false;
      if (fort.stronghold && ins) return false;
      if (!ins && fixedFortApproach && fort.gates.some((gt) => Math.hypot(x - gt.x, y - gt.y) < gt.depart)) return false;
      if (dw < CP.wallW / 2 + w / 2 + 3) return false;
      if (!ins) {
        if (!bridgeLand?.[site.idx(x, y)] && dw < (fort.moats.length ? 48 : 30)) return false;
        if (!clearOfMoat(x, y, x, y, w / 2 + 3)) return false;
      }
      if (planned && ins && !waterfront2) return false;
      return true;
    };
    const segOK = (ax, ay, bx, by, buf, step) => estateClear(estate, ax, ay, bx, by, buf) && clearOfMoat(ax, ay, bx, by, buf) && site.segDry(ax, ay, bx, by, buf, step) && !(fort && fort.wall !== "ring" && fort.wall !== "open" && fort.crosses(ax, ay, bx, by)) && !(innerW && innerW.crosses(ax, ay, bx, by));
    const walled = !!(fort && fort.wall !== "ring" && fort.wall !== "open");
    const WF = new Float32Array(N);
    {
      const nzW = noise2(hash32(p.seed, "wealth")), hW = hash32(p.seed, "wealthPole");
      let eS = 0, eN = 0, eLo = Infinity, eHi = -Infinity;
      for (let k = 0; k < N; k++) if (urban[k] > 0.5) {
        const e = site.elev[k];
        eS += e;
        eN++;
        eLo = Math.min(eLo, e);
        eHi = Math.max(eHi, e);
      }
      const eMean = eN ? eS / eN : 0, eRel = Math.max(12, eHi - eLo);
      let rich = null, poor = null;
      for (let k = 0; k < N; k += 3) {
        if (urban[k] < 0.6) continue;
        const x = site.X(k % n), y = site.Y(k / n | 0), dm = Math.hypot(x - M[0], y - M[1]);
        if (walled && !fort.inside(x, y)) continue;
        const sh = Math.min(site.shoreD[k], Math.max(0, site.riverD[k]));
        const rs = (site.elev[k] - eMean) / eRel + Math.min(1, sh / 400) * 0.4 - Math.abs(dm - builtR * 0.4) / builtR + nzW(x / 900 + 7, y / 900) * 0.6;
        if (!rich || rs > rich.s) rich = { s: rs, x, y };
        const ps = -(site.elev[k] - eMean) / eRel + Math.exp(-sh / 200) * 0.6 + (walled ? Math.exp(-fort.dWall(x, y, 300) / 150) * 0.4 : dm / builtR * 0.4) + nzW(x / 900 - 5, y / 900) * 0.6;
        if (!poor || ps > poor.s) poor = { s: ps, x, y };
      }
      void hW;
      const rr = builtR * 0.42;
      for (let k = 0; k < N; k++) {
        const x = site.X(k % n), y = site.Y(k / n | 0);
        if (urban[k] < 0.05) {
          WF[k] = 0.35;
          continue;
        }
        let w = 0.5 + 0.55 * fbm(nzW, x / 520, y / 520, 2) + 0.22 * Math.max(-1, Math.min(1, (site.elev[k] - eMean) / eRel)) + 0.12 * Math.exp(-Math.hypot(x - M[0], y - M[1]) / (builtR * 0.5));
        if (rich) w += 0.34 * Math.exp(-((x - rich.x) ** 2 + (y - rich.y) ** 2) / (rr * rr));
        if (poor) w -= 0.3 * Math.exp(-((x - poor.x) ** 2 + (y - poor.y) ** 2) / (rr * rr));
        const sh = Math.min(site.shoreD[k], Math.max(0, site.riverD[k]));
        w -= 0.18 * Math.exp(-sh / 120);
        if (walled) {
          if (!fort.inside(x, y)) w -= 0.3;
          else w -= 0.25 * Math.exp(-fort.dWall(x, y, 300) / 110);
          let dg = 1e9;
          for (const gt of fort.gates) dg = Math.min(dg, Math.hypot(gt.x - x, gt.y - y));
          w -= 0.2 * Math.exp(-dg / 180);
        } else w -= 0.2 * Math.max(0, Math.hypot(x - M[0], y - M[1]) / builtR - 0.7);
        WF[k] = Math.max(0, Math.min(1, w));
      }
    }
    const wealthAt = (x, y) => site.bil(WF, x, y);
    const nzD = noise2(hash32(p.seed, "blocksize"));
    const blockScale = (x, y) => (0.78 + 0.5 * wealthAt(x, y)) * (0.9 + 0.35 * nzD(x / 600, y / 600));
    innerW = buildInnerWall({ site, p, CP, M, input, dist, mainMask }, fort, g);
    if (routes.length >= 3 && !(fort && fort.frame) && input.city.population > 6e3) {
      const rs = routes.slice().sort((a, b) => a.a - b.a), rr = builtR * 0.58;
      const ptAt = (P2) => {
        for (let i = 0; i < P2.length; i += 2) if (Math.hypot(P2[i] - M[0], P2[i + 1] - M[1]) <= rr) return [P2[i], P2[i + 1]];
        return null;
      };
      const costC = costStitch.slice();
      for (let k = 0; k < N; k++) {
        if (!isFinite(costC[k])) continue;
        const x = site.X(k % n), y = site.Y(k / n | 0);
        if (walled && (!fort.inside(x, y) || fort.dWall(x, y, 40) < CP.wallW / 2 + 14)) {
          costC[k] = Infinity;
          continue;
        }
        if (urbanAt(x, y) < 0.45) costC[k] *= 4;
        if (innerW && innerW.dWall(x, y, 30) < innerW.wW / 2 + 8) costC[k] += 30;
      }
      let made = 0;
      for (let i = 0; i < rs.length; i++) {
        const A0 = rs[i], B0 = rs[(i + 1) % rs.length];
        let gap = B0.a - A0.a;
        if (gap <= 0) gap += Math.PI * 2;
        if (gap < 0.7 || gap > 2.4) continue;
        const A = ptAt(A0.pts), B = ptAt(B0.pts);
        if (!A || !B) continue;
        const chord = Math.hypot(A[0] - B[0], A[1] - B[1]);
        if (chord < 160) continue;
        const ka = site.idx(A[0], A[1]), kb = site.idx(B[0], B[1]);
        if (ka < 0 || kb < 0) continue;
        const path = astar(n, costC, ka, kb, 0.32);
        if (!path || path.length * cell > chord * 1.7 + cell * 3) continue;
        const raw = [A[0], A[1]];
        for (let q = 1; q < path.length - 1; q++) raw.push(site.X(path[q] % n), site.Y(path[q] / n | 0));
        raw.push(B[0], B[1]);
        const pieces = routePieces(site, raw, bridges, p);
        if (!pieces) continue;
        let node2 = g.locate(A[0], A[1], 8);
        for (const pc of pieces) {
          if (pc.bridge) {
            const a = g.locate(pc.pts[0], pc.pts[1], 2);
            if (a !== node2) node2 = g.addSegment(node2, pc.pts[0], pc.pts[1], p.wStreet * 1.35, 1);
            node2 = g.addSegment(node2, pc.pts[2], pc.pts[3], p.wStreet * 1.2, 1, true, 2);
            g.nodeKeep[node2] = 1;
            continue;
          }
          const pts = smoothPiece(site, pc.pts, cell);
          for (let q = 2; q < pts.length; q += 2) {
            if (!site.segDry(pts[q - 2], pts[q - 1], pts[q], pts[q + 1], 1, 3)) {
              node2 = g.locate(pts[q], pts[q + 1], 3);
              continue;
            }
            node2 = g.addSegment(node2, pts[q], pts[q + 1], p.wStreet * 1.35, 1, false, q === pts.length - 2 ? 8 : 1.5);
          }
        }
        made++;
      }
      if (made) notes.push(`\u57CE\u5185\u5927\u8DEF\u6210\u7F51\uFF1A${made} \u6761\u6A2A\u8857\u628A\u76F8\u90BB\u7684\u8FDB\u57CE\u5927\u8DEF\u8FDE\u8D77\u6765\u3002`);
    }
    {
      let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity, riv = false;
      for (let k = 0; k < N; k++) {
        if (urban[k] < 0.4) continue;
        const x = site.X(k % n), y = site.Y(k / n | 0);
        bx0 = Math.min(bx0, x);
        bx1 = Math.max(bx1, x);
        by0 = Math.min(by0, y);
        by1 = Math.max(by1, y);
        if (site.riverD[k] < 60 || site.fine?.cd && site.fbil(site.fine.cd, x, y) < 60 + cell / 2) riv = true;
      }
      if (riv && isFinite(bx0)) {
        bx0 -= 60;
        by0 -= 60;
        bx1 += 60;
        by1 += 60;
        const S = Math.max(bx1 - bx0, by1 - by0);
        let step = 8;
        if (S / step > 900) step = S / 900;
        const m = Math.ceil(S / step) + 1, V = new Float32Array(m * m);
        const rdAt = (x, y) => Math.min(site.riverDist(x, y, 300), site.fine?.cd ? site.fbil(site.fine.cd, x, y) : Infinity);
        for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) V[j * m + i] = rdAt(bx0 + i * step, by0 + j * step);
        const level = p.wStreet / 2 + (p.quayKind === "quay" ? 5 : 8);
        let quayLen = 0;
        for (const line of marching(V, m, level)) {
          const W2 = [];
          for (let i = 0; i < line.length; i += 2) W2.push(bx0 + line[i] * step, by0 + line[i + 1] * step);
          if (W2.length < 8) continue;
          const P2 = lfResample(W2, 10), cnt2 = P2.length / 2, ok = new Uint8Array(cnt2), par = new Uint8Array(cnt2);
          for (let i = 0; i < cnt2; i++) {
            const x = P2[i * 2], y = P2[i * 2 + 1];
            const gx = rdAt(x + 6, y) - rdAt(x - 6, y), gy = rdAt(x, y + 6) - rdAt(x, y - 6), gl = Math.hypot(gx, gy) || 1;
            const ix = x + gx / gl * 40, iy = y + gy / gl * 40;
            ok[i] = urbanAt(ix, iy) > 0.5 && urbanAt(x, y) > 0.2 && !site.wet(x, y, p.wStreet / 2 + 1.5) && site.slopeAt(x, y) < p.maxSlope * 1.4 && fortOK(x, y, p.wStreet, true) && !(innerW && innerW.dWall(x, y, 30) < innerW.wW / 2 + p.wStreet / 2 + 3) ? 1 : 0;
            par[i] = g.clearance(x, y, p.wStreet + 6, []) < p.wStreet + 2 ? 1 : 0;
          }
          for (let i = 0; i < cnt2; ) {
            if (!par[i]) {
              i++;
              continue;
            }
            let j = i;
            while (j < cnt2 && par[j]) j++;
            if (j - i > 2) for (let q = i; q < j; q++) ok[q] = 0;
            i = j;
          }
          for (let i = 0; i < cnt2; ) {
            if (!ok[i]) {
              i++;
              continue;
            }
            let j = i;
            while (j < cnt2 && ok[j]) j++;
            if (j - i >= 5) {
              const run = douglas(Array.from(P2.slice(i * 2, j * 2)), 1.5);
              let nd = -1;
              for (let q = 2; q < run.length; q += 2) {
                if (!segOK(run[q - 2], run[q - 1], run[q], run[q + 1], p.wStreet / 2 + 1, 3)) {
                  nd = -1;
                  continue;
                }
                if (nd < 0) nd = g.locate(run[q - 2], run[q - 1], 2.5);
                nd = g.addSegment(nd, run[q], run[q + 1], p.wStreet, 1, false, 2.5);
                quayLen += Math.hypot(run[q] - run[q - 2], run[q + 1] - run[q - 1]);
              }
            }
            i = j;
          }
        }
        if (quayLen > 100) notes.push(`\u6EE8\u6CB3\u8857\uFF1A\u6CBF\u6CB3\u5CB8\u4FEE\u4E86 ${(quayLen / 1e3).toFixed(1)} \u516C\u91CC\u7684\u6CB3\u8857\uFF0C\u8857\u5DF7\u987A\u7740\u6CB3\u5CB8\u6392\u5F00\u3002`);
      }
    }
    estate = reserveCapitalEstate({ CP, input, site, p, M, builtR, urbanAt }, g, fort, innerW);
    const estateRouteClear = (pts, margin) => {
      if (!estate) return true;
      for (let i = 2; i < pts.length; i += 2) if (!estateClear(estate, pts[i - 2], pts[i - 1], pts[i], pts[i + 1], margin)) return false;
      return true;
    };
    let estateCosts = costA;
    if (estate) {
      estateCosts = costA.slice();
      const margin = p.wArterial / 2 + 2;
      const [l, t2, r, b] = estate.bounds;
      for (let j = 0; j < n; j++) {
        const y = site.Y(j);
        if (y < t2 - margin || y > b + margin) continue;
        for (let i = 0; i < n; i++) {
          const x = site.X(i);
          if (x < l - margin || x > r + margin || estateClear(estate, x, y, x, y, margin)) continue;
          estateCosts[j * n + i] = costStitch[j * n + i] = Infinity;
        }
      }
    }
    lap("arterials");
    const gridAng = p.cardinal > 0.5 ? 0 : mainAxisAngle(g, M);
    const nzP = noise2(hash32(p.seed, "patch"));
    const field = (x, y) => {
      let C = 0, S = 0;
      const add = (a, w) => {
        C += Math.cos(4 * a) * w;
        S += Math.sin(4 * a) * w;
      };
      add(gridAng, p.gridWeight);
      const dm = Math.hypot(x - M[0], y - M[1]);
      add(Math.atan2(y - M[1], x - M[0]), p.radialWeight * Math.min(1, dm / 120) * (p.radialFade ? Math.exp(-dm / p.radialFade) : 1));
      if (p.patchWeight) add(Math.PI * nzP(x / p.patchScale, y / p.patchScale), p.patchWeight);
      const e1 = site.elevAt(x + 6, y) - site.elevAt(x - 6, y), e2 = site.elevAt(x, y + 6) - site.elevAt(x, y - 6), sl = Math.hypot(e1, e2) / 12;
      if (sl > 5e-3) add(Math.atan2(e2, e1), p.contourWeight * Math.min(1.5, sl / 0.05));
      const sd = Math.min(site.bil(site.shoreD, x, y), Math.max(0, site.riverDist(x, y, 600)));
      if (sd < 700) {
        const ga = gradAngle(site, x, y);
        if (ga !== null) add(ga, p.shoreWeight * Math.exp(-sd / 260));
      }
      const ae = nearestArterialAngle(g, x, y, 160);
      if (ae) add(ae[0], p.arterialWeight * Math.exp(-ae[1] / 110));
      return Math.atan2(S, C) / 4 + p.jitter * (Math.PI / 7) * nz(x / 380, y / 380);
    };
    const snapDir = (x, y, want2) => {
      const th = field(x, y);
      let best = want2, bd = Infinity;
      for (let k = 0; k < 4; k++) {
        const a = th + k * Math.PI / 2, d = Math.abs(angDiff(a, want2));
        if (d < bd) {
          bd = d;
          best = a;
        }
      }
      return bd < 0.75 ? best : want2;
    };
    const heap = [];
    let seq = 0;
    const hpush = (q) => {
      heap.push(q);
      let c = heap.length - 1;
      while (c > 0) {
        const pp = c - 1 >> 1;
        if (less(heap[pp], heap[c])) break;
        [heap[pp], heap[c]] = [heap[c], heap[pp]];
        c = pp;
      }
    };
    const hpop = () => {
      const top = heap[0], last = heap.pop();
      if (heap.length) {
        heap[0] = last;
        let c = 0;
        for (; ; ) {
          const l = 2 * c + 1, r = l + 1;
          let m = c;
          if (l < heap.length && less(heap[l], heap[m])) m = l;
          if (r < heap.length && less(heap[r], heap[m])) m = r;
          if (m === c) break;
          [heap[m], heap[c]] = [heap[c], heap[m]];
          c = m;
        }
      }
      return top;
    };
    function less(a, b) {
      return a.pri < b.pri || a.pri === b.pri && a.seq < b.seq;
    }
    const RJ = { urban: 0, ang: 0, reach: 0, hit: 0, sep: 0 };
    const propose = (x, y, nn, ang, kind, gen) => {
      if (urbanAt(x, y) < 0.45) {
        RJ.urban++;
        return;
      }
      hpush({ x, y, n: nn, ang, kind, gen, pri: Math.hypot(x - M[0], y - M[1]) + gen * 35, seq: seq++ });
    };
    const L = p.blockLen, D = p.blockDepth, wS = p.wStreet, wL = p.wLane;
    for (let e = 0; e < g.ea.length; e++) {
      if (!g.alive[e] || g.ebridge[e]) continue;
      const a = g.ea[e], b = g.eb[e], ax = g.x[a], ay = g.y[a], bx = g.x[b], by = g.y[b], len = Math.hypot(bx - ax, by - ay);
      if (len < 1) continue;
      const ang = Math.atan2(by - ay, bx - ax);
      if (len < L * 0.5 + 8) {
        if (R() < len / L) {
          const x = (ax + bx) / 2, y = (ay + by) / 2;
          propose(x, y, -1, snapDir(x, y, ang + Math.PI / 2), 0, 0);
          propose(x, y, -1, snapDir(x, y, ang - Math.PI / 2), 0, 0);
        }
        continue;
      }
      for (let s = L * 0.5; s < len - 8; s += L * (0.9 + 0.2 * R())) {
        const x = ax + (bx - ax) * s / len, y = ay + (by - ay) * s / len;
        propose(x, y, -1, snapDir(x, y, ang + Math.PI / 2), 0, 0);
        propose(x, y, -1, snapDir(x, y, ang - Math.PI / 2), 0, 0);
      }
    }
    for (const [x, y, a] of CP.portSeeds || []) {
      propose(x, y, -1, a + Math.PI / 2, 0, 0);
      propose(x, y, -1, a - Math.PI / 2, 0, 0);
    }
    if (g.degree(marketNode) === 0 && !heap.length) for (let k = 0; k < 4; k++) {
      const a0 = snapDir(M[0], M[1], k * Math.PI / 2);
      propose(M[0], M[1], marketNode, a0, 0, 0);
    }
    if (p.radialWeight > 0.4 && CP.plan === "radial") {
      const used = g.adj[marketNode].map((e) => {
        const o = g.other(e, marketNode);
        return Math.atan2(g.y[o] - M[1], g.x[o] - M[0]);
      }).sort((a, b) => a - b);
      for (let k = 0; k < used.length; k++) {
        const a = used[k], b = k + 1 < used.length ? used[k + 1] : used[0] + Math.PI * 2;
        if (b - a > 1.4) propose(M[0], M[1], marketNode, (a + b) / 2, 0, 0);
      }
    }
    const maxEdges = Math.min(12e3, Math.round(p.builtArea / (L * D) * 3.2) + 400);
    const valid = (x, y, w) => Math.abs(x) < edgeS && Math.abs(y) < edgeS && urbanAt(x, y) > 0.32 && site.slopeAt(x, y) < p.maxSlope * 1.35 && !site.wet(x, y, w / 2 + 2) && (!site.fine?.cd || site.fbil(site.fine.cd, x, y) > w / 2 + 2) && fortOK(x, y, w) && !(innerW && innerW.dWall(x, y, 30) < innerW.wW / 2 + w / 2 + 3);
    let accepted = 0, rejected = 0;
    const edge0 = g.ea.length;
    while (heap.length && g.ea.length - edge0 < maxEdges) {
      const q = hpop();
      const thru = q.gen <= 3 && (hash32(p.seed, "thru", Math.round(q.x / 40), Math.round(q.y / 40)) & 1023) < 260;
      const cls = q.gen <= 1 || thru ? 1 : 2, w = cls === 1 ? wS : wL;
      const len = (q.kind === 0 ? D : L) * (1 + (R() - 0.5) * p.jitter * 0.5) * blockScale(q.x, q.y);
      const dx = Math.cos(q.ang), dy = Math.sin(q.ang);
      let s = q.n >= 0 && g.adj[q.n] ? q.n : -1;
      if (s < 0) {
        const near = g.nearestNode(q.x, q.y, 6);
        s = near >= 0 ? near : g.locate(q.x, q.y, 0.6);
      }
      if (g.minAngleAt(s, dx, dy) < 0.55) {
        rejected++;
        RJ.ang++;
        continue;
      }
      const sx = g.x[s], sy = g.y[s];
      let reach = 0;
      for (let d = 4; d <= len; d += 4) {
        if (!valid(sx + dx * d, sy + dy * d, w)) break;
        reach = d;
      }
      if (reach < Math.max(18, len * 0.45)) {
        rejected++;
        RJ.reach++;
        continue;
      }
      let ex = sx + dx * reach, ey = sy + dy * reach, endNode = -1, connected = false;
      const hit = g.firstHit(s, ex, ey);
      if (hit) {
        const e = hit.e, ea = g.ea[e], eb = g.eb[e], edx = g.x[eb] - g.x[ea], edy = g.y[eb] - g.y[ea], el = Math.hypot(edx, edy) || 1;
        if (Math.acos(Math.min(1, Math.abs((edx * dx + edy * dy) / el))) < 0.55 || hit.t * reach < 12) {
          rejected++;
          RJ.hit++;
          continue;
        }
        ex = hit.x;
        ey = hit.y;
        connected = true;
        for (const nd of [ea, eb]) if (Math.hypot(g.x[nd] - ex, g.y[nd] - ey) < Math.min(14, L * 0.16)) {
          const h2 = g.firstHit(s, g.x[nd], g.y[nd]);
          if ((!h2 || Math.hypot(h2.x - g.x[nd], h2.y - g.y[nd]) < 0.05) && segOK(sx, sy, g.x[nd], g.y[nd], w / 2 + 1.5, 4)) {
            endNode = nd;
            ex = g.x[nd];
            ey = g.y[nd];
          }
          break;
        }
      } else {
        const rN = Math.min(L, D) * 0.36;
        let best = -1, bd = rN;
        const cand = [];
        g.nmark++;
        g.ng.query(ex - rN, ey - rN, ex + rN, ey + rN, cand, g.nstamp, g.nmark);
        for (const nd of cand) {
          if (nd === s || !g.degree(nd)) continue;
          const d = Math.hypot(g.x[nd] - ex, g.y[nd] - ey);
          if (d >= bd) continue;
          const vx = g.x[nd] - sx, vy = g.y[nd] - sy, vl = Math.hypot(vx, vy);
          if (vl < 15) continue;
          if (g.minAngleAt(s, vx, vy) < 0.55 || g.minAngleAt(nd, -vx, -vy) < 0.55) continue;
          const h2 = g.firstHit(s, g.x[nd], g.y[nd]);
          if (h2 && Math.hypot(h2.x - g.x[nd], h2.y - g.y[nd]) > 0.05) continue;
          if (!segOK(sx, sy, g.x[nd], g.y[nd], w / 2 + 1.5, 5)) continue;
          best = nd;
          bd = d;
        }
        if (best >= 0) {
          endNode = best;
          ex = g.x[best];
          ey = g.y[best];
          connected = true;
        } else {
          const rE = D * 0.3;
          let be = -1, bdist = rE, px = 0, py = 0;
          for (const e of g.edgesNear(ex - rE, ey - rE, ex + rE, ey + rE)) {
            const a = g.ea[e], b = g.eb[e];
            if (a === s || b === s) continue;
            const d = distPtSeg(ex, ey, g.x[a], g.y[a], g.x[b], g.y[b]);
            if (d >= bdist) continue;
            const tq = Math.max(0.02, Math.min(0.98, ((ex - g.x[a]) * (g.x[b] - g.x[a]) + (ey - g.y[a]) * (g.y[b] - g.y[a])) / ((g.x[b] - g.x[a]) ** 2 + (g.y[b] - g.y[a]) ** 2 || 1)));
            const qx = g.x[a] + (g.x[b] - g.x[a]) * tq, qy = g.y[a] + (g.y[b] - g.y[a]) * tq, vx = qx - sx, vy = qy - sy, vl = Math.hypot(vx, vy);
            if (vl < 15) continue;
            const edx = g.x[b] - g.x[a], edy = g.y[b] - g.y[a], el = Math.hypot(edx, edy) || 1;
            if (Math.acos(Math.min(1, Math.abs((edx * vx + edy * vy) / (el * vl)))) < 0.6 || g.minAngleAt(s, vx, vy) < 0.55) continue;
            const h2 = g.firstHit(s, qx, qy, e);
            if (h2) continue;
            if (!segOK(sx, sy, qx, qy, w / 2 + 1.5, 5)) continue;
            be = e;
            bdist = d;
            px = qx;
            py = qy;
          }
          if (be >= 0) {
            ex = px;
            ey = py;
            connected = true;
          }
        }
      }
      const minSep = Math.min(D, L) * 0.36;
      let ok = true;
      for (const f of connected ? [0.3, 0.5] : [0.35, 0.65, 1]) {
        const x = sx + (ex - sx) * f, y = sy + (ey - sy) * f;
        if (g.clearance(x, y, minSep, [s, endNode]) < minSep * (f === 1 ? 0.8 : 1)) {
          ok = false;
          break;
        }
      }
      if (!ok || !estateClear(estate, sx, sy, ex, ey, w / 2 + 2) || !clearOfMoat(sx, sy, ex, ey, w / 2 + 2)) {
        rejected++;
        RJ.sep++;
        continue;
      }
      const nb = endNode >= 0 ? (g.link(s, endNode, w, cls, false), endNode) : g.addSegment(s, ex, ey, w, cls, false, 0.5);
      accepted++;
      if (!connected) {
        const na = snapDir(ex, ey, q.ang);
        if (R() < p.continueProb) propose(ex, ey, nb, na, q.kind, q.gen + 1);
        for (const sg of [1, -1]) if (R() < p.branchProb) propose(ex, ey, nb, snapDir(ex, ey, q.ang + sg * Math.PI / 2), 1 - q.kind, q.gen + 1);
      }
      const segL = Math.hypot(ex - sx, ey - sy), step = q.kind === 0 ? L : D;
      if (segL > step * 1.35) for (let d = step * 0.6; d < segL - step * 0.4; d += step) {
        const x = sx + (ex - sx) * d / segL, y = sy + (ey - sy) * d / segL;
        for (const sg of [1, -1]) propose(x, y, -1, snapDir(x, y, q.ang + sg * Math.PI / 2), 1 - q.kind, q.gen + 1);
      }
    }
    const shoreBends = /* @__PURE__ */ new Map();
    const shoreJoins = joinShoreStreets(g, site, p.wStreet, p.blockLen, (ax, ay, bx, by, margin) => urbanAt(bx, by) > 0.25 && fortOK(bx, by, p.wStreet, true) && site.slopeAt(bx, by) < p.maxSlope && segOK(ax, ay, bx, by, margin, 2) && (!site.fine?.cd || Math.min(site.fbil(site.fine.cd, ax, ay), site.fbil(site.fine.cd, (ax + bx) / 2, (ay + by) / 2), site.fbil(site.fine.cd, bx, by)) > margin), (node2, width) => shoreBends.set(node2, width));
    if (shoreJoins) notes.push(`\u6CBF\u5CB8\u8DEF\uFF1A${shoreJoins} \u5904\u4E34\u6C34\u8857\u53E3\u8F6C\u5165\u6CBF\u5CB8\u8DEF\u6216\u76F8\u90BB\u8857\u9053\u3002`);
    lap("streets");
    let pruned = 0, joined = 0;
    for (let pass = 0; pass < 12; pass++) {
      let changed = false;
      for (let nd = 0; nd < g.nodeCount; nd++) {
        if (g.degree(nd) !== 1 || g.nodeKeep[nd]) continue;
        const e = g.adj[nd].find((ee) => g.alive[ee]);
        if (e === void 0 || g.ecls[e] === 0) continue;
        const o = g.other(e, nd), dx = g.x[nd] - g.x[o], dy = g.y[nd] - g.y[o], dl = Math.hypot(dx, dy) || 1;
        const reachL = D * 0.75, tx = g.x[nd] + dx / dl * reachL, ty = g.y[nd] + dy / dl * reachL;
        const hit = g.firstHit(nd, tx, ty);
        if (hit && pass < 6) {
          const ea = g.ea[hit.e], eb = g.eb[hit.e], edx = g.x[eb] - g.x[ea], edy = g.y[eb] - g.y[ea], el = Math.hypot(edx, edy) || 1;
          if (Math.acos(Math.min(1, Math.abs((edx * dx + edy * dy) / (el * dl)))) > 0.55 && segOK(g.x[nd], g.y[nd], hit.x, hit.y, g.ew[e] / 2 + 1.5, 4) && urbanAt(hit.x, hit.y) > 0.2) {
            g.addSegment(nd, hit.x, hit.y, g.ew[e], g.ecls[e], false, 0.5);
            joined++;
            changed = true;
            continue;
          }
        }
        g.removeEdge(e);
        pruned++;
        changed = true;
      }
      if (!changed) break;
    }
    {
      const seen = new Uint8Array(g.nodeCount), st = [marketNode];
      seen[marketNode] = 1;
      while (st.length) {
        const u = st.pop();
        for (const e of g.adj[u]) {
          if (!g.alive[e]) continue;
          const v = g.other(e, u);
          if (!seen[v]) {
            seen[v] = 1;
            st.push(v);
          }
        }
      }
      const compOf = new Int32Array(g.nodeCount).fill(-1), comps = [];
      for (let nd = 0; nd < g.nodeCount; nd++) {
        if (seen[nd] || compOf[nd] >= 0 || !g.degree(nd)) continue;
        const cid = comps.length, list = [nd], stk = [nd];
        compOf[nd] = cid;
        let art = false, edge = false;
        while (stk.length) {
          const u = stk.pop();
          if (outlets.has(u)) edge = true;
          for (const e of g.adj[u]) {
            if (!g.alive[e]) continue;
            if (g.ecls[e] === 0) art = true;
            const v = g.other(e, u);
            if (compOf[v] < 0 && !seen[v]) {
              compOf[v] = cid;
              list.push(v);
              stk.push(v);
            }
          }
        }
        comps.push({ list, art, edge });
      }
      const mainNodes = [];
      for (let nd = 0; nd < g.nodeCount; nd++) if (seen[nd] && g.degree(nd)) mainNodes.push(nd);
      let stitched = 0;
      for (const cp of comps) {
        if (!(cp.art || cp.edge) || !mainNodes.length) continue;
        let best = null;
        for (const u of cp.list) for (let q = 0; q < mainNodes.length; q += Math.max(1, mainNodes.length / 600 | 0)) {
          const v = mainNodes[q], d = Math.hypot(g.x[u] - g.x[v], g.y[u] - g.y[v]);
          if (!best || d < best.d) best = { u, v, d };
        }
        if (!best) continue;
        const ax = g.x[best.u], ay = g.y[best.u], bx = g.x[best.v], by = g.y[best.v];
        const ok = best.d < cell * 1.5 && segOK(ax, ay, bx, by, p.wStreet / 2 + 1, 3);
        if (ok) g.addSegment(best.u, g.x[best.v], g.y[best.v], p.wStreet, 1, false, 0.5);
        else {
          const path = astar(n, costStitch, site.idx(g.x[best.u], g.y[best.u]), site.idx(g.x[best.v], g.y[best.v]), 0.32);
          if (!path) continue;
          const raw = [g.x[best.u], g.y[best.u]];
          for (let q = 1; q < path.length - 1; q++) raw.push(site.X(path[q] % n), site.Y(path[q] / n | 0));
          raw.push(g.x[best.v], g.y[best.v]);
          const pieces = routePieces(site, raw, bridges, p);
          if (!pieces) continue;
          const roads2 = pieces.map((pc) => pc.bridge ? pc : { ...pc, pts: smoothPiece(site, pc.pts, cell) });
          if (!roads2.every((pc) => estateRouteClear(pc.pts, p.wArterial / 2 + 1))) continue;
          let node2 = best.u;
          for (const pc of roads2) {
            if (pc.bridge) {
              node2 = g.addSegment(node2, pc.pts[0], pc.pts[1], p.wArterial, 0, false, 2);
              node2 = g.addSegment(node2, pc.pts[2], pc.pts[3], p.wArterial * 0.8, 0, true, 2);
              g.nodeKeep[node2] = 1;
              continue;
            }
            const pts = pc.pts;
            for (let q = 2; q < pts.length; q += 2) node2 = g.addSegment(node2, pts[q], pts[q + 1], p.wArterial, 0, false, q === pts.length - 2 ? 2 : 1);
          }
        }
        for (const u of cp.list) seen[u] = 1;
        stitched++;
      }
      const seen2 = new Uint8Array(g.nodeCount), st2 = [marketNode];
      seen2[marketNode] = 1;
      while (st2.length) {
        const u = st2.pop();
        for (const e of g.adj[u]) {
          if (!g.alive[e]) continue;
          const v = g.other(e, u);
          if (!seen2[v]) {
            seen2[v] = 1;
            st2.push(v);
          }
        }
      }
      for (let e = 0; e < g.ea.length; e++) if (g.alive[e] && !seen2[g.ea[e]] && !seen2[g.eb[e]]) {
        g.removeEdge(e);
        pruned++;
      }
      if (stitched) notes.push(`${stitched} \u6BB5\u51FA\u57CE\u5927\u8DEF\u4E0E\u57CE\u5185\u8857\u9053\u672A\u76F8\u8FDE\uFF0C\u5DF2\u987A\u5730\u5F62\u63A5\u5165\u3002`);
      let out = false;
      for (let nd = 0; nd < g.nodeCount && !out; nd++) if (g.degree(nd) && outlets.has(nd)) out = true;
      if (!out) {
        const goals = [];
        for (let s2 = 0; s2 < 32; s2++) {
          const a = s2 / 32 * Math.PI * 2, sc = edgeS / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), k = site.idx(Math.cos(a) * sc, Math.sin(a) * sc);
          if (k >= 0 && isFinite(costA[k]) && canExit(Math.cos(a) * sc, Math.sin(a) * sc)) goals.push({ k, x: Math.cos(a) * sc, y: Math.sin(a) * sc, d: Math.hypot(Math.cos(a) * sc - M[0], Math.sin(a) * sc - M[1]) });
        }
        goals.sort((A2, B2) => A2.d - B2.d);
        let made = 0;
        const firstGate = fort?.gates?.[0];
        const startNode = firstGate ? g.locate(firstGate.exitX ?? firstGate.x, firstGate.exitY ?? firstGate.y, 6) : marketNode;
        for (const gl of goals) {
          if (made >= 2) break;
          const path = astar(n, estateCosts, site.idx(g.x[startNode], g.y[startNode]), gl.k, 0.32);
          if (!path) continue;
          const raw = [g.x[startNode], g.y[startNode]];
          for (let q = 1; q < path.length - 1; q++) raw.push(site.X(path[q] % n), site.Y(path[q] / n | 0));
          raw.push(gl.x, gl.y);
          const pieces = routePieces(site, raw, bridges, p);
          if (!pieces) continue;
          const roads2 = pieces.map((pc) => pc.bridge ? pc : { ...pc, pts: smoothPiece(site, pc.pts, cell) });
          if (!roads2.every((pc) => estateRouteClear(pc.pts, p.wArterial / 2 + 1))) continue;
          let node2 = startNode;
          for (const pc of roads2) {
            if (pc.bridge) {
              node2 = g.addSegment(node2, pc.pts[0], pc.pts[1], p.wArterial, 0, false, 2);
              node2 = g.addSegment(node2, pc.pts[2], pc.pts[3], p.wArterial * 0.8, 0, true, 2);
              continue;
            }
            const pts = pc.pts;
            for (let q = 2; q < pts.length; q += 2) node2 = g.addSegment(node2, pts[q], pts[q + 1], p.wArterial * 0.85, 0, false, 1);
          }
          g.nodeKeep[node2] = 2;
          outlets.set(node2, { target: planExit(raw, false, p.wArterial * 0.85), width: p.wArterial * 0.85, cls: 0 });
          made++;
          goals.splice(0, goals.length, ...goals.filter((o) => Math.hypot(o.x - gl.x, o.y - gl.y) > half));
        }
        if (made) notes.push("\u4E16\u754C\u9053\u8DEF\u6CA1\u6709\u8FDB\u5165\u672C\u57CE\uFF1A\u987A\u5730\u5F62\u5F00\u51FA" + made + "\u6761\u51FA\u57CE\u8DEF\u3002");
      }
    }
    {
      let fixedX = 0;
      for (let guard = 0; guard < 4; guard++) {
        let any = false;
        const al = [];
        for (let e = 0; e < g.ea.length; e++) if (g.alive[e] && !g.ebridge[e]) al.push(e);
        const eg = new Grid(60), stamp = new Int32Array(g.ea.length + 1);
        let mark = 0;
        for (const e of al) eg.insertBox(e, Math.min(g.x[g.ea[e]], g.x[g.eb[e]]), Math.min(g.y[g.ea[e]], g.y[g.eb[e]]), Math.max(g.x[g.ea[e]], g.x[g.eb[e]]), Math.max(g.y[g.ea[e]], g.y[g.eb[e]]));
        for (const e of al) {
          if (!g.alive[e]) continue;
          const a = g.ea[e], b = g.eb[e], near = [];
          mark++;
          eg.query(Math.min(g.x[a], g.x[b]), Math.min(g.y[a], g.y[b]), Math.max(g.x[a], g.x[b]), Math.max(g.y[a], g.y[b]), near, stamp, mark);
          for (const f of near) {
            if (f === e || !g.alive[f] || g.ebridge[f]) continue;
            const c = g.ea[f], d = g.eb[f];
            if (c === a || c === b || d === a || d === b) continue;
            const r = segX(g.x[a], g.y[a], g.x[b], g.y[b], g.x[c], g.y[c], g.x[d], g.y[d], -1e-6);
            if (!r) continue;
            const x = g.x[a] + (g.x[b] - g.x[a]) * r[0], y = g.y[a] + (g.y[b] - g.y[a]) * r[0];
            const n1 = g.splitEdge(e, x, y);
            const f2 = g.adj[c].find((q) => g.alive[q] && g.other(q, c) === d);
            if (f2 !== void 0 && n1 !== c && n1 !== d) {
              const w2 = g.ew[f2], c2 = g.ecls[f2];
              g.removeEdge(f2);
              g.pushEdge(c, n1, w2, c2, false);
              g.pushEdge(n1, d, w2, c2, false);
            }
            fixedX++;
            any = true;
            break;
          }
        }
        if (!any) break;
      }
      void fixedX;
    }
    {
      // 断头路补桥：路正对着河道断开时，找对岸最近的路口或街道，修桥接过去；没有桥位的干道就近并入路网
      const pop = input.city.population || 0;
      const spanFor = (cls) => p.maxBridgeSpan * (cls === 0 ? 1 + 0.7 * Math.max(0, Math.min(1, (pop - 2e4) / 12e4)) : 1);
      const bridgeOK = (ax, ay, bx, by, buf) => bridgeAvoidsOpenWater(site, ax, ay, bx, by) && estateClear(estate, ax, ay, bx, by, buf) && clearOfMoat(ax, ay, bx, by, buf) && !(fort && fort.wall !== "ring" && fort.wall !== "open" && fort.crosses(ax, ay, bx, by)) && !(innerW && innerW.crosses(ax, ay, bx, by));
      const lim = half * 0.96;
      const chainDir = (nd) => {
        let cur = nd, prev = -1, len = 0, x = g.x[nd], y = g.y[nd];
        for (let guard = 0; guard < 8 && len < 28; guard++) {
          const e = g.adj[cur].find((f) => g.alive[f] && g.other(f, cur) !== prev);
          if (e === void 0) break;
          const o = g.other(e, cur);
          len += Math.hypot(g.x[o] - g.x[cur], g.y[o] - g.y[cur]);
          prev = cur;
          cur = o;
          x = g.x[o];
          y = g.y[o];
          if (g.degree(o) !== 2) break;
        }
        const dx = g.x[nd] - x, dy = g.y[nd] - y, L = Math.hypot(dx, dy);
        return L > 1 ? [dx / L, dy / L] : null;
      };
      const crossFree = (ax, ay, target) => {
        const bx = target.x, by = target.y;
        for (const f of g.edgesNear(Math.min(ax, bx) - 1, Math.min(ay, by) - 1, Math.max(ax, bx) + 1, Math.max(ay, by) + 1)) {
          if (f === target.edge) continue;
          const a = g.ea[f], b = g.eb[f];
          if (a === target.node || b === target.node) continue;
          if (segX(ax, ay, bx, by, g.x[a], g.y[a], g.x[b], g.y[b], 1e-6)) return false;
        }
        return true;
      };
      const handled = new Uint8Array(g.nodeCount + 4096);
      let spanned = 0, merged = 0;
      const ends = [];
      for (let nd = 0; nd < g.nodeCount; nd++) {
        if (g.degree(nd) !== 1 || outlets.has(nd)) continue;
        if (Math.abs(g.x[nd]) > lim || Math.abs(g.y[nd]) > lim) continue;
        const e = g.adj[nd].find((f) => g.alive[f]);
        if (e === void 0 || g.ebridge[e] || g.nodeKeep[nd] && g.ecls[e] !== 0) continue;
        ends.push(nd);
      }
      ends.sort((a, b) => g.ecls[g.adj[a].find((f) => g.alive[f])] - g.ecls[g.adj[b].find((f) => g.alive[f])]);
      for (const nd of ends) {
        if (handled[nd] || g.degree(nd) !== 1) continue;
        const e = g.adj[nd].find((f) => g.alive[f]);
        if (e === void 0) continue;
        const dir = chainDir(nd);
        if (!dir) continue;
        const w = g.ew[e], cls = g.ecls[e], maxSpan = spanFor(cls), x0 = g.x[nd], y0 = g.y[nd];
        let best = null;
        for (const da of [0, 0.16, -0.16, 0.32, -0.32, 0.5, -0.5]) {
          const ux = dir[0] * Math.cos(da) - dir[1] * Math.sin(da), uy = dir[0] * Math.sin(da) + dir[1] * Math.cos(da);
          const reach = maxSpan + 2 * w + 70;
          let wetStart = -1, wetEnd = -1, bad = false;
          for (let s = 1; s <= reach; s += 1.5) {
            const x = x0 + ux * s, y = y0 + uy * s, wet = site.wet(x, y);
            if (wet) {
              if (site.seaAt(x, y)) {
                bad = true;
                break;
              }
              if (wetEnd >= 0) {
                bad = true;
                break;
              }
              if (wetStart < 0) {
                if (s > 34 + w) {
                  bad = true;
                  break;
                }
                wetStart = s;
              }
            } else if (wetStart >= 0 && wetEnd < 0) {
              wetEnd = s;
              break;
            }
          }
          if (bad || wetStart < 0 || wetEnd < 0 || wetEnd - wetStart > maxSpan) continue;
          let land = wetEnd + w / 2 + 3;
          while (land < wetEnd + 30 && site.wet(x0 + ux * land, y0 + uy * land, w / 2 + 1)) land += 1.5;
          const lx = x0 + ux * land, ly = y0 + uy * land;
          if (site.wet(lx, ly, w / 2 + 1) || Math.abs(lx) > lim || Math.abs(ly) > lim) continue;
          if (!bridgeOK(x0, y0, lx, ly, w / 2 + 1) || g.firstHit(nd, lx, ly)) continue;
          const rT = Math.max(34, w * 4);
          let target = null;
          const near = [];
          g.nmark++;
          g.ng.query(lx - rT, ly - rT, lx + rT, ly + rT, near, g.nstamp, g.nmark);
          for (const m of near) {
            if (m === nd || !g.degree(m)) continue;
            const d = Math.hypot(g.x[m] - lx, g.y[m] - ly);
            if (d > rT || (g.x[m] - x0) * ux + (g.y[m] - y0) * uy < wetEnd) continue;
            const facing = g.degree(m) === 1 ? (() => {
              const dm = chainDir(m);
              return dm ? -(dm[0] * ux + dm[1] * uy) : 0;
            })() : 0;
            const score = d - (facing > 0.6 ? 25 : 0) + (g.degree(m) === 1 && facing <= 0.6 ? 20 : 0);
            if (!target || score < target.score) target = { node: m, x: g.x[m], y: g.y[m], score };
          }
          for (const f of g.edgesNear(lx - rT, ly - rT, lx + rT, ly + rT)) {
            if (g.ebridge[f]) continue;
            const a = g.ea[f], b = g.eb[f], t = projSeg(lx, ly, g.x[a], g.y[a], g.x[b], g.y[b]);
            if (t <= 0.02 || t >= 0.98) continue;
            const px = g.x[a] + (g.x[b] - g.x[a]) * t, py = g.y[a] + (g.y[b] - g.y[a]) * t, d = Math.hypot(px - lx, py - ly);
            if (d > rT || (px - x0) * ux + (py - y0) * uy < wetEnd) continue;
            if (!target || d < target.score) target = { edge: f, x: px, y: py, score: d };
          }
          if (!target) continue;
          const tail = Math.hypot(target.x - lx, target.y - ly);
          if (tail > 1.5 && (!segOK(lx, ly, target.x, target.y, Math.min(2, w / 2), 2) || !crossFree(lx, ly, target))) continue;
          const score = (wetEnd - wetStart) + target.score * 1.4 + Math.abs(da) * 60;
          if (!best || score < best.score) best = { lx, ly, target, score, span: wetEnd - wetStart, mx: x0 + ux * (wetStart + wetEnd) / 2, my: y0 + uy * (wetStart + wetEnd) / 2 };
        }
        if (best) {
          const landing = g.addSegment(nd, best.lx, best.ly, Math.max(5, w * 0.85), cls, true, 0.5);
          g.nodeKeep[nd] = g.nodeKeep[landing] = 1;
          let end = landing;
          if (Math.hypot(best.target.x - best.lx, best.target.y - best.ly) > 1.5) end = g.addSegment(landing, best.target.x, best.target.y, w, cls, false, 1.5);
          else if (best.target.node !== void 0 && best.target.node !== landing) g.link(landing, best.target.node, w, cls, false);
          handled[nd] = 1;
          if (best.target.node !== void 0) handled[best.target.node] = 1;
          void end;
          bridges.push({ a: [x0, y0], b: [best.lx, best.ly], x: best.mx, y: best.my, w: best.span });
          spanned++;
          continue;
        }
        if (cls !== 0) continue;
        // 过不去的干道：就近并进前方或两侧的路口，不让大路直接断在野地或水边
        let join = null;
        for (const f of g.edgesNear(x0 - 110, y0 - 110, x0 + 110, y0 + 110)) {
          if (g.onEdge(nd, f) || g.ebridge[f]) continue;
          const a = g.ea[f], b = g.eb[f], t = Math.max(0, Math.min(1, projSeg(x0, y0, g.x[a], g.y[a], g.x[b], g.y[b])));
          const px = g.x[a] + (g.x[b] - g.x[a]) * t, py = g.y[a] + (g.y[b] - g.y[a]) * t, d = Math.hypot(px - x0, py - y0);
          if (d < 4 || d > 110 || ((px - x0) * dir[0] + (py - y0) * dir[1]) / d < -0.2) continue;
          if (g.edgeBetween(nd, a) >= 0 || g.edgeBetween(nd, b) >= 0) continue;
          if (!join || d < join.d) join = { x: px, y: py, d };
        }
        if (join && segOK(x0, y0, join.x, join.y, w / 2 + 0.5, 2)) {
          const hit = g.firstHit(nd, join.x, join.y);
          if (!hit || Math.hypot(hit.x - join.x, hit.y - join.y) < 1) {
            g.addSegment(nd, join.x, join.y, Math.min(w, p.wStreet * 1.3), Math.max(1, cls), false, 1.5);
            merged++;
          }
        }
      }
      if (spanned) notes.push(`${spanned} \u5904\u65ad\u5728\u6cb3\u8fb9\u7684\u8def\u4fee\u6865\u63a5\u5230\u5bf9\u5cb8\u3002`);
      void merged;
    }
    lap("prune");
    if (walled && !planned && CP.kind !== "fort" && CP.kind !== "pass") completeWalledDistrict(fort, g, site, p, segOK);
    if (fort && fort.wall !== "ring" && fort.wall !== "open" && fort.gates.length) {
      const moatW0 = fort.moats.length ? fort.moats.reduce((m2, mo) => Math.max(m2, mo.w || 0), 0) : 0;
      const buf = CP.wallW / 2 + (moatW0 ? 14 + moatW0 + 8 : 10);
      const districtFaces = new Uint8Array(g.nodeCount);
      for (const face of g.faces()) {
        if (face.some((nd) => fort.inside(g.x[nd], g.y[nd]) || fort.dWall(g.x[nd], buf + 1) < buf)) continue;
        const poly = face.flatMap((nd) => [g.x[nd], g.y[nd]]), a = area(poly);
        if (a < 500 || a > p.blockLen * p.blockDepth * 5) continue;
        const [x, y] = centroidOf(poly);
        if (urbanAt(x, y) < 0.65 || site.wet(x, y, 5) || site.slopeAt(x, y) > p.maxSlope) continue;
        for (const nd of new Set(face)) districtFaces[nd]++;
      }
      const countryNetwork = () => {
        const reached = new Uint8Array(g.nodeCount), stack = [];
        for (let nd = 0; nd < g.nodeCount; nd++) {
          if (!g.degree(nd) || fort.inside(g.x[nd], g.y[nd])) continue;
          if (!outlets.has(nd) && !(districtFaces[nd] >= 2) && nd !== CP.portLanding) continue;
          reached[nd] = 1;
          stack.push(nd);
        }
        while (stack.length) {
          const u = stack.pop();
          for (const e of g.adj[u]) {
            const v = g.other(e, u);
            if (!g.alive[e] || reached[v] || fort.inside(g.x[v], g.y[v])) continue;
            reached[v] = 1;
            stack.push(v);
          }
        }
        return reached;
      };
      const costG = buildCost(site, p, false), wallBand = new Uint8Array(N);
      for (let k = 0; k < N; k++) {
        const x = site.X(k % n), y = site.Y(k / n | 0);
        const dw = fort.inside(x, y) ? 0 : fort.dWall(x, y, buf + 120);
        if (dw < buf || !inRouteFrame(x, y)) {
          costG[k] = Infinity;
          wallBand[k] = 1;
          continue;
        }
        if (!isFinite(costG[k])) continue;
        if (dw < buf + 120) costG[k] *= 1 + 3 * (1 - (dw - buf) / 120);
        if (site.riverD[k] < Math.max(cell * 0.75, 4)) {
          const w = site.riverWidthAt(x, y);
          costG[k] = w > p.maxBridgeSpan ? Infinity : costG[k] + 18 + w * 0.25;
        }
      }
      let madeG = 0, droppedG = 0;
      for (const gt of fort.gates.slice()) {
        const country = countryNetwork();
        if (gateRoadNodes(g, fort, gt).some((nd) => country[nd])) continue;
        const secondary = gt.secondary;
        const ol = Math.hypot(gt.ox, gt.oy) || 1, ox = gt.ox / ol, oy = gt.oy / ol;
        let O = null;
        const from = gt.fixed ? gt.depart : buf + cell * 0.8;
        for (let d0 = from; d0 <= from + cell * 3; d0 += cell * 0.5) {
          const x = gt.fixed ? gt.exitX + ox * (d0 - from) : gt.x + ox * d0;
          const y = gt.fixed ? gt.exitY + oy * (d0 - from) : gt.y + oy * d0;
          const k = site.idx(x, y);
          if (k >= 0 && isFinite(costG[k])) {
            O = [x, y, k];
            break;
          }
        }
        let path = null;
        if (O && !secondary) {
          const nodeAt = /* @__PURE__ */ new Map(), src = [];
          for (let nd = 0; nd < g.nodeCount; nd++) {
            if (!country[nd]) continue;
            const dx = g.x[nd] - gt.x, dy = g.y[nd] - gt.y;
            if (gt.fixed && dx * ox + dy * oy < from + cell * 0.6) continue;
            const k = site.idx(g.x[nd], g.y[nd]);
            if (k < 0 || wallBand[k] || !isFinite(costG[k])) continue;
            if (fort.inside(g.x[nd], g.y[nd]) || fort.dWall(g.x[nd], g.y[nd], buf + 1) < buf) continue;
            if (Math.hypot(g.x[nd] - gt.x, g.y[nd] - gt.y) < Math.max(buf + 60, from + cell * 1.5)) continue;
            if (!nodeAt.has(k)) {
              nodeAt.set(k, nd);
              src.push(k);
            }
          }
          for (let s2 = 0; s2 < 96; s2++) {
            const a = s2 / 96 * Math.PI * 2;
            if (Math.cos(a) * ox + Math.sin(a) * oy < 0.45) continue;
            const sc = edgeS / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), k = site.idx(Math.cos(a) * sc, Math.sin(a) * sc);
            if (k >= 0 && isFinite(costG[k]) && canExit(site.X(k % n), site.Y(Math.floor(k / n)))) src.push(k);
          }
          const dF = dijkstra(n, costG, src);
          if (isFinite(dF[O[2]])) {
            path = [O[2]];
            let k = O[2];
            const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1];
            for (let guard = 0; guard < n * 4 && dF[k] > 0; guard++) {
              const i = k % n, j = k / n | 0;
              let bk = -1, bv = dF[k];
              for (let d = 0; d < 8; d++) {
                const ii = i + DI[d], jj = j + DJ[d];
                if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
                const q = jj * n + ii;
                if (dF[q] < bv) {
                  bv = dF[q];
                  bk = q;
                }
              }
              if (bk < 0) break;
              path.push(bk);
              k = bk;
            }
            if (dF[k] > 0) path = null;
            else path.endNode = nodeAt.has(k) ? nodeAt.get(k) : -1;
          }
        }
        let pieces = null, raw = null;
        if (path) {
          const head = gt.fixed ? [gt.exitX, gt.exitY] : [gt.x, gt.y];
          raw = head.slice();
          if (Math.hypot(O[0] - head[0], O[1] - head[1]) > 1) raw.push(O[0], O[1]);
          for (let q = 1; q < path.length - 1; q++) raw.push(site.X(path[q] % n), site.Y(path[q] / n | 0));
          const last = path[path.length - 1];
          if (path.endNode >= 0) raw.push(g.x[path.endNode], g.y[path.endNode]);
          else raw.push(site.X(last % n), site.Y(last / n | 0));
          pieces = routePieces(site, raw, bridges, p);
        }
        if (!pieces) {
          fort.gates.splice(fort.gates.indexOf(gt), 1);
          const ang = gt.passageAngle ?? Math.atan2(gt.oy, gt.ox);
          const bx = gt.x + Math.cos(ang) * (CP.wallW * 0.5 + 13), by = gt.y + Math.sin(ang) * (CP.wallW * 0.5 + 13);
          fort.features = fort.features.filter((f) => {
            if (f.kind === "gatehouse") return f.x !== gt.x || f.y !== gt.y;
            if (f.kind === "barbican") return f.x !== bx || f.y !== by;
            return true;
          });
          for (let e = 0; e < g.ea.length; e++) {
            if (!g.alive[e]) continue;
            const ax = g.x[g.ea[e]], ay = g.y[g.ea[e]], bx = g.x[g.eb[e]], by = g.y[g.eb[e]];
            const onLead = (x, y) => {
              const dx = x - gt.x, dy = y - gt.y, d = dx * gt.ox + dy * gt.oy;
              return Math.abs(dx * gt.oy - dy * gt.ox) < 2 && d >= -1 && d <= gt.reach + 1 || distPtSeg(x, y, gt.x + gt.ox * gt.reach, gt.y + gt.oy * gt.reach, gt.exitX, gt.exitY) < 2;
            };
            if (gt.fixed && onLead(ax, ay) && onLead(bx, by) || distPtSeg(gt.x, gt.y, ax, ay, bx, by) < 25 && fort.crosses(ax, ay, bx, by)) g.removeEdge(e);
          }
          droppedG++;
          continue;
        }
        const links = gateRoadNodes(g, fort, gt);
        let inNode = links.length ? links[0] : -1, bd = links.length ? 0 : 40;
        for (let nd = 0; nd < g.nodeCount; nd++) {
          if (!g.degree(nd)) continue;
          const d = Math.hypot(g.x[nd] - gt.x, g.y[nd] - gt.y);
          if (d < bd) {
            bd = d;
            inNode = nd;
          }
        }
        let node2 = inNode >= 0 ? inNode : g.locate(gt.x, gt.y, 3);
        if (gt.fixed && !links.length) {
          node2 = g.locate(gt.x, gt.y, 1);
          node2 = g.addSegment(node2, gt.x + gt.ox * gt.reach, gt.y + gt.oy * gt.reach, p.wArterial, 0, false, 1);
          node2 = g.addSegment(node2, gt.exitX, gt.exitY, p.wArterial, 0, false, 1);
        }
        g.nodeKeep[node2] = 2;
        const w0 = p.wStreet * 1.25;
        for (const pc of pieces) {
          if (pc.bridge) {
            const a = g.locate(pc.pts[0], pc.pts[1], 2);
            if (a !== node2) node2 = g.addSegment(node2, pc.pts[0], pc.pts[1], w0, 1);
            node2 = g.addSegment(node2, pc.pts[2], pc.pts[3], Math.max(5, w0 * 0.85), 1, true, 2);
            g.nodeKeep[node2] = 1;
            continue;
          }
          const pts = !gt.fixed && pc === pieces[0] && pc.pts.length >= 6 ? [pc.pts[0], pc.pts[1], ...smoothPiece(site, pc.pts.slice(2), cell)] : smoothPiece(site, pc.pts, cell);
          for (let q = 2; q < pts.length; q += 2) node2 = g.addSegment(node2, pts[q], pts[q + 1], w0, 1, false, q === pts.length - 2 ? 3 : 1);
        }
        g.nodeKeep[node2] = 2;
        if (path.endNode < 0) outlets.set(node2, { target: planExit(raw, false, w0), width: w0, cls: 1 });
        gt.road = true;
        madeG++;
      }
      if (madeG) notes.push(`\u57CE\u95E8\u51FA\u8DEF\uFF1A${madeG} \u5EA7\u57CE\u95E8\u5916\u539F\u672C\u6CA1\u6709\u8DEF\uFF0C\u987A\u5730\u5F62\u4FEE\u4E86\u51FA\u57CE\u8DEF\uFF0C\u63A5\u5230\u6700\u8FD1\u7684\u8DEF\u7F51\u6216\u901A\u5F80\u56FE\u5916\u3002`);
      if (droppedG) notes.push(`${droppedG} \u5EA7\u57CE\u95E8\u95E8\u5916\u4FEE\u4E0D\u51FA\u8DEF\uFF08\u6C34\u9762\u6216\u9661\u5761\uFF09\uFF1A\u4E0D\u5F00\u8FD9\u51E0\u5EA7\u95E8\u3002`);
    }
    const docks = [], builtBridges = [];
    for (let e = 0; e < g.ea.length; e++) {
      if (!g.alive[e] || !g.ebridge[e]) continue;
      const a = [g.x[g.ea[e]], g.y[g.ea[e]]], b = [g.x[g.eb[e]], g.y[g.eb[e]]];
      builtBridges.push({ a, b, width: g.ew[e], x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 });
    }
    let HB = null;
    if (axes.terrain === "estuary" || /port/.test(input.city.type || "") || CP.kind === "port") HB = buildHarbor({ site, p, M, builtR, input, g, marketNode, urbanAt, bridges: builtBridges, fort: typeof fort !== "undefined" ? fort : null, wallW: CP.wallW, clearOfMoat });
    if (HB && HB.docks.length) {
      for (const d of HB.docks) docks.push(d);
      notes.push(`\u6E2F\u53E3\uFF1A\u6CBF${HB.waterKind === 1 ? "\u6D77" : HB.waterKind === 2 ? "\u6E56" : "\u6CB3"}\u5CB8\u7B51\u7801\u5934\u5CB8\u58C1${HB.lights.length ? "\u3001\u9632\u6CE2\u5824\u4E0E\u706F\u5854" : ""}\uFF0C\u5171 ${HB.docks.filter((d) => d.kind === "pier").length} \u5EA7\u6808\u6865\u3002`);
    } else HB = null;
    if (!HB && (axes.terrain === "estuary" || axes.terrain === "river" || an.riverW >= 28 && an.riverNear < builtR * 1.5)) {
      const creekAtLanding = creekWater(site, 3.5);
      const want2 = Math.min(10, 2 + Math.round(Math.sqrt(input.city.population / 4e3)));
      const cands = [];
      for (let nd = 0; nd < g.nodeCount; nd++) {
        if (!g.degree(nd)) continue;
        const x = g.x[nd], y = g.y[nd];
        if (urbanAt(x, y) < 0.3) continue;
        const sd = Math.min(site.bil(site.shoreD, x, y), Math.max(0, site.riverDist(x, y, 300)));
        if (sd < 70) cands.push({ nd, d: Math.hypot(x - M[0], y - M[1]) });
      }
      cands.sort((a, b) => a.d - b.d || a.nd - b.nd);
      const roots = [];
      for (const cd of cands) {
        if (docks.length >= want2) break;
        const x0 = g.x[cd.nd], y0 = g.y[cd.nd];
        let ga = gradAngle(site, x0, y0);
        if (ga === null) continue;
        const dx = -Math.cos(ga), dy = -Math.sin(ga);
        let entry = -1;
        for (let d = 2; d < 90; d += 1.5) if (site.wet(x0 + dx * d, y0 + dy * d)) {
          entry = d;
          break;
        }
        if (entry < 0) continue;
        const rx = x0 + dx * (entry - 3), ry = y0 + dy * (entry - 3);
        if (creekAtLanding?.(rx, ry) || !clearOfMoat(x0, y0, rx, ry, 3) || roots.some((r) => Math.hypot(r[0] - rx, r[1] - ry) < 45)) continue;
        if (builtBridges.some((b) => distPtSeg(rx, ry, b.a[0], b.a[1], b.b[0], b.b[1]) < 40)) continue;
        const wx = x0 + dx * (entry + 4), wy = y0 + dy * (entry + 4);
        if (site.waterKindAt(wx, wy) === 4) continue;
        const onRiver = !site.seaAt(wx, wy);
        if (onRiver && site.riverDist(wx, wy, 100) > Math.max(4, site.fine?.cf || 0)) continue;
        const rw = onRiver ? site.riverWidthAt(x0 + dx * (entry + 4), y0 + dy * (entry + 4)) : 0;
        if (onRiver && rw < 28) continue;
        const reach = berthReach(site, rx + dx * 3, ry + dy * 3, dx, dy);
        const desired = onRiver ? Math.min(rw * 0.3, 26) : (p.quayKind === "quay" ? 34 : 58) * (0.8 + 0.4 * R());
        const len = Math.min(desired, reach);
        if (len < 4) continue;
        const wd = p.quayKind === "quay" ? onRiver ? 9 : 14 : 5;
        const ex2 = rx + dx * (len + 3), ey2 = ry + dy * (len + 3);
        let open = true;
        for (let d = 6; d <= len + 18; d += 3) if (!site.wet(rx + dx * d, ry + dy * d)) {
          open = false;
          break;
        }
        if (!open) continue;
        const nx = -dy * wd / 2, ny = dx * wd / 2;
        const poly = Float32Array.from([rx + nx, ry + ny, ex2 + nx, ey2 + ny, ex2 - nx, ey2 - ny, rx - nx, ry - ny]);
        if (!clearOfBridge(poly, builtBridges)) continue;
        const access = landingAccess(fort, x0, y0, rx, ry);
        if (!access || fort && fort.wall !== "ring" && fort.wall !== "open" && fort.crosses(rx, ry, ex2, ey2)) continue;
        if (!roadTouchesDock(g, poly, p.wArterial + 2)) {
          if (!site.segDry(x0, y0, rx, ry, 1, 2) || g.firstHit(cd.nd, rx, ry) || !estateClear(estate, x0, y0, rx, ry, 3) || innerW && innerW.crosses(x0, y0, rx, ry)) continue;
          const entrance = typeof access === "object" ? g.addSegment(cd.nd, access.x, access.y, 4, 2, false, 0.05) : cd.nd;
          const rn = g.addSegment(entrance, rx, ry, 4, 2, false, 0.3);
          g.nodeKeep[rn] = 3;
        }
        if (typeof access === "object") installLandingGate(fort, access);
        docks.push({ poly, kind: p.quayKind + (onRiver ? "-river" : "") });
        roots.push([rx, ry]);
      }
      if (!docks.length) notes.push("\u8FD1\u6C34\u4F46\u6CA1\u6709\u6EE1\u8DB3\u5F00\u9614\u6C34\u9762\u4E0E\u9646\u4FA7\u53EF\u8FBE\u7684\u5CB8\u6BB5\uFF0C\u672A\u5EFA\u7801\u5934\u3002");
    }
    lap("docks");
    organizeCreekCrossings(g, site, p.maxBridgeSpan, (a, b, w) => segOK(...a, ...b, w / 2 + 1, 3));
    const blocks = [];
    let degenerate = 0, rural = 0;
    {
      const faces = g.faces(), plotsInUse = plotOccupancy(blocks);
      const typical = L * D;
      for (const f0 of faces) {
        let f = f0.slice();
        for (let changed = true; changed && f.length >= 3; ) {
          changed = false;
          for (let i = 0; i < f.length; i++) {
            const a = f[(i - 1 + f.length) % f.length], c2 = f[(i + 1) % f.length];
            if (a === c2) {
              f.splice(i, 1);
              f.splice(i % f.length, 1);
              changed = true;
              break;
            }
          }
          for (let i = 0; i < f.length; i++) if (f[i] === f[(i + 1) % f.length]) {
            f.splice(i, 1);
            changed = true;
            break;
          }
        }
        if (f.length < 3) continue;
        const poly = [];
        for (const nd of f) poly.push(g.x[nd], g.y[nd]);
        const A = area(poly);
        if (A <= 60) continue;
        const bb = bbox(poly);
        let su = 0, sw = 0, st = 0, sIn = 0;
        const step = Math.max(innerW ? 6 : 12, Math.sqrt(A) / 9);
        for (let y = bb[1] + step / 2; y < bb[3]; y += step) for (let x = bb[0] + step / 2; x < bb[2]; x += step) {
          if (!pointInPoly(x, y, poly)) continue;
          st++;
          if (urbanAt(x, y) > 0.4) su++;
          if (site.wet(x, y)) sw++;
          if (innerW && innerW.dWall(x, y, innerW.dOff + 2) < innerW.dOff + 1) sIn++;
        }
        if (innerW && st && sIn / st > 0.3) {
          if (globalThis.DBGF) DBGF.push({ poly, A, why: "inner" });
          rural++;
          continue;
        }
        if (!st) {
          const [cx2, cy2] = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
          st = 1;
          su = urbanAt(cx2, cy2) > 0.4 ? 1 : 0;
        }
        let palaceFace = false;
        if (fort && fort.palace && fort.frame) {
          const [pcx, pcy] = centroidOf(poly), F2 = fort.frame, du = (pcx - F2.cx) * F2.ux + (pcy - F2.cy) * F2.uy, dv = (pcx - F2.cx) * -F2.uy + (pcy - F2.cy) * F2.ux, pl = fort.palace;
          palaceFace = du > pl.u0 && du < pl.u1 && dv > pl.v0 && dv < pl.v1;
        }
        if (!palaceFace && (su / st < 0.5 || A > typical * 14)) {
          if (globalThis.DBGF) DBGF.push({ poly, A, why: su / st < 0.5 ? "rural" : "big", info: [su, st] });
          rural++;
          continue;
        }
        if (sw / st > 0.6) continue;
        const dist2 = [], cl = [];
        for (let i = 0; i < f.length; i++) {
          const e = g.edgeBetween(f[i], f[(i + 1) % f.length]);
          const w = e >= 0 ? g.ew[e] : 4, br = e >= 0 && g.ebridge[e];
          dist2.push(w / 2 + (br ? 3 : 1.2));
          cl.push(e >= 0 ? br ? 255 : g.ecls[e] : 255);
        }
        const ins = insetEdges(poly, dist2);
        if (!ins) {
          if (globalThis.DBGF) DBGF.push({ poly, A, why: "inset" });
          degenerate++;
          continue;
        }
        const inner = ins.inner, ia = area(inner);
        if (ia < 40 || plotsInUse.overlaps(inner)) {
          degenerate++;
          continue;
        }
        if (estate && bb[0] < estate.bounds[2] && bb[2] > estate.bounds[0] && bb[1] < estate.bounds[3] && bb[3] > estate.bounds[1] && polysOverlap(inner, estate.ring)) continue;
        if (outerDefenses.some(([ax, ay, bx, by, width]) => bb[0] <= Math.max(ax, bx) + width && bb[2] >= Math.min(ax, bx) - width && bb[1] <= Math.max(ay, by) + width && bb[3] >= Math.min(ay, by) - width && distPolySeg(inner, ax, ay, bx, by) < width)) continue;
        const edgeCls = Uint8Array.from(ins.edges.map((e) => cl[e]));
        const [cx, cy] = centroidOf(inner), dm = Math.hypot(cx - M[0], cy - M[1]);
        const d0 = Math.max(0.15, Math.min(1, 1.15 - Math.pow(dm / (builtR * 1.05), 1.4) * p.densityFalloff * 0.8 - site.slopeAt(cx, cy) * (axes.terrain === "valley" ? 2.5 : 1)));
        const wealth = wealthAt(cx, cy), ae2 = nearestArterialAngle(g, cx, cy, 200), artP = ae2 ? Math.exp(-ae2[1] / 90) : 0;
        const outside = walled && !fort.inside(cx, cy);
        const localCost = climateCosts ? site.bil(climateCosts, cx, cy) : 0;
        const density = Math.max(0.12, Math.min(1, -0.19 * localCost + 0.55 * d0 + 0.32 * (1 - wealth) + 0.18 * artP + 0.16 * nzD(cx / 350 + 11, cy / 350) - (wealth > 0.68 ? 0.18 : 0) - (outside ? 0.12 : 0) - 0.08));
        blocks.push({ id: blocks.length, poly: Float32Array.from(inner), edgeCls, kind: ia < 260 ? BLOCK_KIND.garden : BLOCK_KIND.res, density, wealth, bbox: bbox(inner), area: ia, face: Float32Array.from(poly) });
        plotsInUse.add(blocks[blocks.length - 1]);
      }
    }
    {
      const byDist = blocks.filter((b) => b.kind === BLOCK_KIND.res).map((b) => {
        const [cx, cy] = centroidOf(b.poly);
        return { b, d: Math.hypot(cx - M[0], cy - M[1]) };
      }).sort((a, b) => a.d - b.d || a.b.id - b.b.id);
      const small = input.city.population < 1e4;
      const inside = byDist.filter(({ b }) => !walled || fort.inside(...centroidOf(b.poly)));
      if (small && CP.kind !== "pass") {
        const maxMarket = Math.min(Math.max(550, input.city.population * 0.4), inside.reduce((sum, q) => sum + q.b.area, 0) * 0.08);
        for (const { b } of inside) {
          const parcel = planFrontage(b, 260, maxMarket, site);
          if (!parcel) continue;
          commitFrontage(blocks, b, parcel).kind = BLOCK_KIND.market;
          break;
        }
      } else if (CP.kind !== "pass") {
        const mkt = inside.find(({ b }) => b.area > 700 && b.area <= 9e3);
        if (mkt) mkt.b.kind = BLOCK_KIND.market;
      }
      if (CP.regime === "cityState") {
        // 城邦：城心再让出一整块作市民广场
        const sq = inside.find(({ b }) => b.kind === BLOCK_KIND.res && b.area >= 700 && b.area <= 12e3);
        if (sq) sq.b.kind = BLOCK_KIND.market;
      }
      for (const b of blocks) {
        if (b.kind !== BLOCK_KIND.res) continue;
        const [cx, cy] = centroidOf(b.poly);
        if (docks.some((d) => d.kind !== "mole" && Math.hypot(d.poly[0] - cx, d.poly[1] - cy) < (d.kind === "quay" ? 70 : 130))) b.kind = BLOCK_KIND.harbor;
      }
    }
    const coreCtx = { CP, p, M, site, input, R, builtR, extraFort: null, inner: innerW, estate };
    const coreLabels = coreBlocks(coreCtx, fort, blocks, g);
    buildCapitalEstate(coreCtx, fort, blocks, estate);
    for (const t2 of institutions(coreCtx, fort, blocks)) coreLabels.push(t2);
    {
      const posh = /* @__PURE__ */ new Set(["palace", "yamen", "castle", "cathedral", "residenz", "saray", "temple", "jami", "townhall"]);
      const anchors = blocks.filter((b) => b.role && posh.has(b.role)).map((b) => centroidOf(b.poly));
      if (anchors.length) for (const b of blocks) {
        if (b.kind !== BLOCK_KIND.res || b.village) continue;
        const [x, y] = centroidOf(b.poly);
        let d = Infinity;
        for (const a of anchors) d = Math.min(d, Math.hypot(a[0] - x, a[1] - y));
        const k = Math.exp(-d / 160);
        b.wealth = Math.min(1, b.wealth + 0.25 * k);
        b.density = Math.max(0.12, b.density - 0.12 * k);
      }
    }
    const fortOut = fort && fort.wall !== "ring" && fort.wall !== "open" ? fort : fort && fort.walls && fort.walls.length ? fort : coreCtx.extraFort;
    lap("blocks");
    const roadIdx = { segs: [] };
    for (let e = 0; e < g.ea.length; e++) if (g.alive[e]) roadIdx.segs.push(e);
    const nearRoad = (poly, pad) => {
      const bb = bbox(poly);
      for (const e of g.edgesNear(bb[0] - 20, bb[1] - 20, bb[2] + 20, bb[3] + 20)) {
        const a = g.ea[e], b = g.eb[e];
        if (distPolySeg(poly, g.x[a], g.y[a], g.x[b], g.y[b]) < g.ew[e] / 2 + pad) return true;
      }
      return false;
    };
    {
      const nr = ribbonSuburbs({ site, p, input, g, blocks, fort: walled ? fort : null, CP, docks, edgeS, cell, quays: HB && HB.quays ? HB.quays : [] });
      if (nr) notes.push(`\u5173\u53A2\uFF1A\u57CE\u95E8\u5916\u6CBF\u51FA\u57CE\u8DEF\u4E24\u4FA7\u6392\u5F00 ${nr} \u6BB5\u4E34\u8857\u623F\u5C4B\uFF0C\u79BB\u57CE\u8D8A\u8FDC\u8D8A\u758F\u3002`);
    }
    const gateApproaches = [];
    for (const gt of fixedFortApproach ? fort.gates : []) {
      if (!gt.fixed || !Number.isFinite(gt.exitX)) continue;
      const lx = gt.x + gt.ox * gt.reach, ly = gt.y + gt.oy * gt.reach;
      gateApproaches.push([gt.x, gt.y, lx, ly, p.wArterial / 2], [lx, ly, gt.exitX, gt.exitY, p.wArterial / 2]);
    }
    addRiverFrontage({
      site,
      g,
      blocks,
      docks,
      defenses: [...fortOut?.mask || [], ...gateApproaches],
      seed: p.seed,
      maxSlope: p.maxSlope,
      urbanAt,
      clearOfMoat
    });
    const daughterCity = addDaughterCity({
      site,
      g,
      fort,
      blocks,
      marketNode,
      builtR,
      urbanComponents,
      kind: CP.kind,
      maxSlope: p.maxSlope,
      culture: p.axes.culture,
      streetWidth: p.wStreet
    });
    if (daughterCity) {
      const [left, , right] = bbox(daughterCity.ring);
      coreLabels.push({ text: daughterCity.name, x: daughterCity.center[0], y: daughterCity.center[1], kind: "landmark", role: "daughter-city", len: right - left });
    }
    const trackClear = (ax, ay, bx, by) => (!daughterCity || distPolySeg(daughterCity.ring, ax, ay, bx, by) > 3) && estateClear(estate, ax, ay, bx, by, 2) && clearOfMoat(ax, ay, bx, by, 2) && (!walled || !fort.inside(bx, by) && !fort.crosses(ax, ay, bx, by)) && !gateApproaches.some(([x, y, u, v, w]) => distSegSeg(ax, ay, bx, by, x, y, u, v) < w + 1.3);
    for (const [node2, outlet] of outlets) {
      if (!g.degree(node2) || !outlet.target) continue;
      const [x, y] = outlet.target;
      const end = g.addSegment(node2, x, y, outlet.width, outlet.cls, false, 1e-3);
      g.nodeKeep[end] = 2;
      if (g.nodeKeep[node2] === 2 && g.degree(node2) > 1) g.nodeKeep[node2] = 1;
    }
    const RU = countryside({ site, p, input, g, blocks, M, builtR, docks, fort, trackClear });
    for (const t2 of RU.notes) notes.push(t2);
    const hedges = RU.hedges, trees = RU.trees, wet = RU.wet;
    for (const track of RU.farmTracks) {
      let node2 = g.addNode(track[0], track[1]);
      g.nodeKeep[node2] = 3;
      for (let i = 2; i < track.length; i += 2)
        node2 = g.addSegment(node2, track[i], track[i + 1], 2.6, 2, false, 0.05);
    }
    if (fort?.wall === "rect") for (let nd = 0; nd < g.nodeCount; nd++) {
      let end = nd;
      while (!g.nodeKeep[end] && g.degree(end) === 1) {
        const e = g.adj[end].find((e2) => g.alive[e2]);
        if (g.ecls[e] === 0 || g.ebridge[e]) break;
        end = g.other(e, end);
        g.removeEdge(e);
        pruned++;
      }
    }
    for (let nd = 0; nd < g.nodeCount; nd++) {
      if (g.degree(nd) !== 1 || g.nodeKeep[nd]) continue;
      const chain = [];
      let cur = nd, prev = -1, len = 0, ok = false;
      for (let guard = 0; guard < 12; guard++) {
        const e = g.adj[cur].find((e2) => g.alive[e2] && g.other(e2, cur) !== prev);
        if (e === void 0 || g.ecls[e] === 0 || g.ebridge[e]) break;
        const o = g.other(e, cur);
        len += Math.hypot(g.x[o] - g.x[cur], g.y[o] - g.y[cur]);
        chain.push(e);
        const dg = g.degree(o);
        if (dg >= 3 || dg === 1) {
          ok = true;
          break;
        }
        if (g.nodeKeep[o]) break;
        prev = cur;
        cur = o;
      }
      if (ok && len < 80) for (const e of chain) {
        g.removeEdge(e);
        pruned++;
      }
    }
    lap("rural");
    const img = site.fine ? terrainImageFine(site, p, input, RU.cover) : terrainImage(site, p, urban, input);
    const contours = contourLines(site);
    const water3 = site.fine ? waterRingsFine(site) : waterRings(site);
    lap("terrain");
    straightenMoatCrossings(g, fortOut?.moats || [], fort);
    spanWaterCrossings(g, input.hydro?.creeks || [], fortOut?.moats || []);
    trimUnlandedBridgeEnds(g);
    const labels = [...coreLabels];
    assembleInstitutions({ site, graph: g, params: p, skeleton: { fort: fortOut, water: water3 } }, blocks, labels, input);
    const shoreWidths = shoreApproachWidths(g, shoreBends);
    const gateWidths = gateApproachWidths(g, fort);
    measureGatePassages(g, fortOut, gateWidths);
    const roads = [];
    for (let e = 0; e < g.ea.length; e++) if (g.alive[e]) {
      const widths = gateWidths.get(e) || shoreWidths.get(e);
      const w = widths ? (widths[0] + widths[1]) / 2 : g.ew[e];
      const road = { pts: Float32Array.from([g.x[g.ea[e]], g.y[g.ea[e]], g.x[g.eb[e]], g.y[g.eb[e]]]), w, cls: g.ecls[e], bridge: g.ebridge[e] };
      if (widths && !road.bridge) road.widths = widths;
      if (road.bridge) {
        road.approachElevation = [site.groundAt(road.pts[0], road.pts[1]), site.groundAt(road.pts[2], road.pts[3])];
        road.abutments = [g.ea[e], g.eb[e]].map((node2) => g.adj[node2].some((q) => g.alive[q] && !g.ebridge[q]));
      }
      roads.push(road);
    }
    const nodes = new Float32Array(g.nodeCount * 2);
    for (let i = 0; i < g.nodeCount; i++) {
      nodes[i * 2] = g.x[i];
      nodes[i * 2 + 1] = g.y[i];
    }
    const cityName = input.city.name + (CP.kind === "pass" && !/\u5173$/.test(input.city.name) ? "\u5173" : CP.kind === "fort" && !/(\u5821|\u5BE8|\u57CE)$/.test(input.city.name) ? "\u5821" : "");
    void cityName;
    if (innerW && fort) finishInner(coreCtx, fort, innerW, g, labels);
    if (HB) labels.push({ text: input.city.name.slice(0, 2) + (HB.waterKind === 1 ? "\u6E2F" : HB.waterKind === 2 ? "\u6E56\u6E2F" : "\u6CB3\u6E2F"), x: HB.label[0], y: HB.label[1], kind: "harbor" });
    else if (docks.length) {
      const ferry = ferryLanding(site, docks, builtBridges), dock = docks[Math.max(0, ferry)];
      const name = ferry >= 0 ? "\u6E21\u53E3" : dock.kind.endsWith("-river") ? "\u6CB3\u57E0" : "\u7801\u5934";
      labels.push({ text: input.city.name.slice(0, 2) + name, x: dock.poly[2], y: dock.poly[3], kind: "harbor" });
    }
    if (site.rivers.length && input.names.rivers.length) {
      const rv = site.rivers.reduce((a, b) => b.length > a.length ? b : a);
      let bi = -1, bd = Infinity;
      for (let i = 0; i < rv.length; i += 3) {
        const d = Math.abs(Math.hypot(rv[i] - M[0], rv[i + 1] - M[1]) - builtR * 1.4);
        if (Math.abs(rv[i]) < half * 0.8 && Math.abs(rv[i + 1]) < half * 0.8 && d < bd) {
          bd = d;
          bi = i;
        }
      }
      const nm = input.names.rivers.slice().sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0];
      if (bi >= 0 && nm) labels.push({ text: nm.name, x: rv[bi], y: rv[bi + 1], kind: "river" });
    }
    const streetNames = townNames({ g, labels, input, p, fort: walled ? fort : null, urbanAt, blocks, CP, daughterCity });
    const cnt = (k) => blocks.filter((b) => b.kind === k).length;
    const stats = {
      nodes: g.nodeCount,
      edges: roads.length,
      bridges: roads.filter((r) => r.bridge).length,
      gates: gates.length,
      failedGates,
      blocks: blocks.length,
      cityKind: CP.kind,
      wallGates: fort ? fort.gates.length : 0,
      degenerate,
      ruralFaces: rural,
      market: cnt(BLOCK_KIND.market),
      civic: cnt(BLOCK_KIND.civic),
      harbor: cnt(BLOCK_KIND.harbor),
      docks: docks.length,
      fields: RU.fields.tone.length,
      villages: RU.villages,
      farms: RU.farms || 0,
      hamlets: RU.hamlets || 0,
      trees: trees.length / 3,
      streetsAccepted: accepted,
      streetsRejected: rejected,
      rejectWhy: RJ,
      pruned,
      joined,
      builtAreaM2: Math.round(p.builtArea),
      windowHalf: half
    };
    const key = `${TOWN_ALGO}|${input.key.worldKey}|${input.key.cityIndex}|${axes.culture}-${axes.material}-${axes.terrain}-${CP.kind}-${CP.plan}|${variant}|${input.city.lib && input.city.lib.plan ? JSON.stringify(input.city.lib.plan) : ""}`;
    plantPalacePark(site, fortOut, blocks, trees, p.seed);
    const waterClear = channelClearance(input.hydro?.creeks || [], fortOut?.moats || []);
    let treeEnd = 0;
    for (let i = 0; i < trees.length; i += 3) if (supportsTrees(site, trees[i], trees[i + 1]) && waterClear(trees[i], trees[i + 1], trees[i + 2])) {
      trees[treeEnd++] = trees[i];
      trees[treeEnd++] = trees[i + 1];
      trees[treeEnd++] = trees[i + 2];
    }
    trees.length = treeEnd;
    stats.trees = treeEnd / 3;
    for (const b of blocks) {
      const x = (b.bbox[0] + b.bbox[2]) / 2, y = (b.bbox[1] + b.bbox[3]) / 2;
      if (!supportsTrees(site, x, y)) b.bareCourt = true;
    }
    const skeleton = {
      algo: TOWN_ALGO,
      key,
      axes: { ...axes, kind: CP.kind, plan: CP.plan },
      landscape: { ...site.landscape, canopy: canopyForm(site.landscape, input.climate.tempC) },
      autoAxes: { ...auto.axes, kind: CPauto.kind, plan: CPauto.plan },
      center: [M[0], M[1]],
      city: { kind: CP.kind, plan: CP.plan, wall: CP.wall, moat: CP.moat, core: CP.core, suburb: CP.suburb, cross: CP.cross, daughterCity, regime: CP.regime || null, palisade: !!CP.palisade && CP.wall !== "none" },
      fort: fortOut ? { wall: fortOut.wall, walls: fortOut.walls, towers: Float32Array.from(fortOut.towers), moats: fortOut.moats, features: fortOut.features, gates: fortOut.wall === "open" ? [] : fortOut.gates.map((gg) => ({ x: gg.x, y: gg.y, ox: gg.ox, oy: gg.oy })), wallW: CP.wallW } : null,
      params: p,
      half,
      terrainImage: img,
      contours,
      water: water3,
      rivers: site.fine ? [] : site.rivers.map((r) => Float32Array.from(r)),
      creeks: input.hydro?.creeks || [],
      creekTips: input.hydro?.creekTips || new Float32Array(0),
      roads,
      nodes,
      bridges: roads.filter((r) => r.bridge).map((r) => ({ pts: r.pts, w: r.w, kind: p.bridgeKind, approachElevation: r.approachElevation })),
      docks,
      boats: Float32Array.from(HB ? HB.boats : planLandingFleet(site, docks, builtBridges, p.seed)),
      lights: HB ? Float32Array.from(HB.lights) : new Float32Array(0),
      blocks,
      fields: RU.fields,
      furrows: RU.furrows,
      hedges: Float32Array.from(hedges),
      trees: Float32Array.from(trees),
      wetlands: Float32Array.from(wet),
      shoreLines: site.fine ? shoreRipples(site) : [],
      coastRocks: site.fine?.coast ? site.fine.coast.rocks : new Float32Array(0),
      reefs: site.fine?.coast ? site.fine.coast.reefs : new Float32Array(0),
      labels,
      streets: streetNames,
      // 城边的水：河宽、离城心多远（窗口标题据此决定写不写“河港”）
      waterSide: { riverW: Math.round(an.riverW), riverNear: Math.round(an.riverNear), waterNear: Math.round(an.waterNear), builtR: Math.round(builtR), harbor: !!HB, docks: docks.length },
      faith: input.city.naming && input.city.naming.faith ? { name: input.city.naming.faith.name, lib: input.city.naming.faith.lib || "" } : null,
      stats,
      timings: T,
      notes
    };
    return { site, params: p, graph: g, skeleton, urban, market: M, builtR, fortRaw: fort };
  }
  var FAITH_WORDS = {
    "rel-west-church": ["\u4E3B\u6559\u5EA7\u5802", "\u6559\u5802", "\u4FEE\u9053\u9662"],
    "rel-crescent": ["\u5927\u6E05\u771F\u5BFA", "\u6E05\u771F\u5BFA", "\u7ECF\u5B66\u9662"],
    "rel-covenant": ["\u5927\u4F1A\u5802", "\u4F1A\u5802", "\u7ECF\u5B66\u9662"],
    "rel-awakening": ["\u5927\u5BFA", "\u5BFA", "\u7985\u9662"],
    "rel-samsara": ["\u5927\u795E\u5E99", "\u795E\u5E99", "\u9053\u9662"],
    "rel-rites": ["\u6587\u5E99", "\u7960", "\u4E66\u9662"],
    "rel-sky": ["\u5929\u575B", "\u795E\u7960", "\u796D\u575B"],
    "rel-fire": ["\u5927\u706B\u5E99", "\u706B\u7960", "\u4FEE\u9662"],
    "rel-astral": ["\u661F\u6BBF", "\u661F\u7960", "\u89C2\u661F\u53F0"],
    "rel-elements": ["\u5143\u7D20\u795E\u6BBF", "\u795E\u6BBF", "\u7960"],
    "rel-ancestors": ["\u5B97\u5E99", "\u7960\u5802", "\u5BB6\u5E99"],
    "rel-oldgods": ["\u795E\u6BBF", "\u795E\u7960", "\u5723\u6797"],
    "rel-lunar": ["\u6708\u795E\u6BBF", "\u6708\u7960", "\u7960"],
    "rel-sylvan": ["\u5723\u6797", "\u795E\u7960", "\u6811\u575B"],
    "rel-sun": ["\u592A\u9633\u795E\u6BBF", "\u65E5\u7960", "\u4FEE\u9662"]
  };
  var FAITH_TYPE_WORDS = { monotheist: ["\u5927\u6559\u5802", "\u6559\u5802", "\u4FEE\u9662"], dharmic: ["\u5927\u5BFA", "\u5BFA", "\u7985\u9662"], polytheist: ["\u795E\u5E99", "\u795E\u7960", "\u7960"], philosophy: ["\u6587\u5E99", "\u7960", "\u4E66\u9662"], shamanic: ["\u795E\u7960", "\u796D\u575B", "\u795E\u7960"], dualist: ["\u706B\u5E99", "\u706B\u7960", "\u4FEE\u9662"], ancestral: ["\u5B97\u5E99", "\u7960\u5802", "\u5BB6\u5E99"] };
  var FAITH_MAIN = /* @__PURE__ */ new Set(["cathedral", "jami"]);
  var FAITH_MINOR = /* @__PURE__ */ new Set(["church", "masjid", "buddhist", "daoist"]);
  var FAITH_HOUSE = /* @__PURE__ */ new Set(["monastery", "madrasa"]);
  function townNames(c) {
    const { g, labels, input, p, fort, urbanAt, CP } = c, N0 = input.city.naming;
    if (!N0) return [];
    const R = rng(hash32(p.seed, "names")), used = new Set(labels.map((l) => l.text));
    const pick = (arr) => arr && arr.length ? arr[Math.floor(R() * arr.length)] : "";
    const shuffle = (arr) => {
      const a = (arr || []).slice();
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(R() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };
    const roots = shuffle(N0.roots && N0.roots.length ? N0.roots : [...String(input.city.name)]);
    let ri = 0;
    const sufs = shuffle(N0.suffixes && N0.suffixes.length ? N0.suffixes : []);
    let sfi = 0;
    const root = () => {
      if (!roots.length) return "";
      const r = roots[ri++ % roots.length];
      return String(r).length === 1 && sufs.length ? r + String(sufs[sfi++ % sufs.length]).slice(0, 1) : r;
    };
    const uniq = (make) => {
      for (let t = 0; t < 12; t++) {
        const s2 = make(t);
        if (s2 && !used.has(s2)) {
          used.add(s2);
          return s2;
        }
      }
      return "";
    };
    const short = String(input.city.name).length > 3 ? String(input.city.name).slice(0, 2) : String(input.city.name);
    const F = N0.faith || null, words = F ? FAITH_WORDS[F.lib] || FAITH_TYPE_WORDS[F.type] || FAITH_TYPE_WORDS.polytheist : null;
    const holyRoot = (h) => String(h || "").replace(/(\u4E4B\u57CE|\u57CE|\u5C71|\u8C37|\u6797|\u5C9B|\u82D1|\u5BFA|\u5E99|\u6BBF|\u4E4B\u5C9B)$/, "");
    const saints = F && F.pontiffs && F.pontiffs.length ? shuffle(F.pontiffs) : null, holy = F ? shuffle([F.holy, ...F.holyList || []].filter(Boolean)) : [];
    let si = 0, hi = 0;
    const faithName = (lv) => uniq((t) => {
      const w = words[lv];
      if (lv === 0 && hi < holy.length && t < 2) {
        const h = String(holy[hi++]);
        return /(\u5E99|\u5BFA|\u6BBF|\u5802|\u7960|\u575B|\u5BAB|\u89C2)$/.test(h) ? h : holyRoot(h) + w;
      }
      if (saints && t < 6) return (F.type === "monotheist" ? "\u5723" : "") + saints[si++ % saints.length] + w;
      return root() + (t > 7 ? root() : "") + w;
    });
    for (const l of labels) {
      if (l.kind !== "landmark" || !l.role || l.seat) continue;
      const r = l.role;
      let nm = "";
      if (F && FAITH_MAIN.has(r)) nm = faithName(0);
      else if (F && FAITH_MINOR.has(r)) nm = faithName(1);
      else if (F && FAITH_HOUSE.has(r)) nm = faithName(2);
      else if (r === "yamen") nm = uniq(() => short + (CP.kind === "pass" ? "\u5B88\u5907\u7F72" : input.city.capital || input.city.seat ? "\u5E9C\u7F72" : "\u53BF\u7F72"));
      else if (r === "academy") nm = uniq(() => root() + "\u5C71\u4E66\u9662");
      else if (r === "granary") nm = uniq(() => root() + "\u4E30\u4ED3");
      else if (r === "castle") nm = uniq(() => root() + (p.axes.culture === "mideast" ? "\u536B\u57CE" : "\u5821"));
      else if (r === "residenz" || r === "saray") nm = uniq(() => root() + "\u5BAB");
      else if (r === "caravanserai") nm = uniq(() => root() + "\u5BA2\u6808");
      else if (r === "hospital") nm = uniq(() => (saints && F.type === "monotheist" ? "\u5723" + saints[si++ % saints.length] : root()) + "\u6D4E\u8D2B\u9662");
      if (nm) {
        l.generic = l.text;
        l.text = nm;
      }
    }
    const roadSuffix = /(?:大街|大道|大路|街道|小路|小径|小巷|巷子|胡同|弄堂|[街巷路道径弄坊里通]|\s+(?:street|avenue|road|lane|alley|boulevard))$/i;
    const stems = shuffle(N0.streets || []).filter((name) => typeof name === "string").map((name) => name.trim().replace(roadSuffix, "").trim()).filter(Boolean);
    const streets = [...new Set(stems)];
    if (!streets.length) return [];
    const inTown = (x, y) => fort ? fort.inside(x, y) || !!(c.daughterCity && pointInPoly(x, y, c.daughterCity.ring)) : urbanAt(x, y) > 0.5;
    const seenE = new Uint8Array(g.ea.length), chains = [];
    const okE = (e) => g.alive[e] && !g.ebridge[e] && g.ecls[e] <= 1 && inTown((g.x[g.ea[e]] + g.x[g.eb[e]]) / 2, (g.y[g.ea[e]] + g.y[g.eb[e]]) / 2);
    for (let e0 = 0; e0 < g.ea.length; e0++) {
      if (seenE[e0] || !okE(e0)) continue;
      seenE[e0] = 1;
      const cls = g.ecls[e0];
      const walk = (from, to) => {
        const pts2 = [];
        let u = from, v = to;
        for (let guard = 0; guard < 4e3; guard++) {
          const a2 = Math.atan2(g.y[v] - g.y[u], g.x[v] - g.x[u]);
          let best = -1, bt = 0.42;
          for (const e of g.adj[v]) {
            if (seenE[e] || !okE(e) || g.ecls[e] !== cls) continue;
            const w = g.other(e, v), t = Math.abs(angDiff(Math.atan2(g.y[w] - g.y[v], g.x[w] - g.x[v]), a2));
            if (t < bt) {
              bt = t;
              best = e;
            }
          }
          if (best < 0) break;
          seenE[best] = 1;
          u = v;
          v = g.other(best, v);
          pts2.push(g.x[v], g.y[v]);
        }
        return pts2;
      };
      const a = g.ea[e0], b = g.eb[e0], fw = walk(a, b), bw = walk(b, a);
      const pts = [];
      for (let i = bw.length - 2; i >= 0; i -= 2) pts.push(bw[i], bw[i + 1]);
      pts.push(g.x[a], g.y[a], g.x[b], g.y[b], ...fw);
      const L = lfLength(pts);
      if (L >= (cls === 0 ? 150 : 230)) chains.push({ pts, L, cls });
    }
    chains.sort((A, B) => A.cls - B.cls || B.L - A.L);
    const want = Math.min(streets.length, Math.round(4 + Math.sqrt(input.city.population) / 18), 36);
    const out = [];
    for (const ch of chains) {
      if (out.length >= want) break;
      const suffix = ch.cls === 0 ? "\u5927\u9053" : "\u8DEF";
      const index = streets.findIndex((stem) => !used.has(stem + suffix));
      if (index < 0) continue;
      const name = streets.splice(index, 1)[0] + suffix;
      used.add(name);
      const nL = ch.L > 1100 ? 3 : ch.L > 600 ? 2 : 1;
      for (let k = 0; k < nL; k++) {
        const at2 = ch.L * (k + 0.5) / nL;
        let acc = 0;
        for (let i = 2; i < ch.pts.length; i += 2) {
          const sl = Math.hypot(ch.pts[i] - ch.pts[i - 2], ch.pts[i + 1] - ch.pts[i - 1]);
          if (acc + sl >= at2) {
            const f = (at2 - acc) / (sl || 1), x = ch.pts[i - 2] + (ch.pts[i] - ch.pts[i - 2]) * f, y = ch.pts[i - 1] + (ch.pts[i + 1] - ch.pts[i - 1]) * f;
            const a0 = Math.max(0, i - 6), a1 = Math.min(ch.pts.length - 2, i + 4);
            let ang = Math.atan2(ch.pts[a1 + 1] - ch.pts[a0 + 1], ch.pts[a1] - ch.pts[a0]);
            if (ang > Math.PI / 2) ang -= Math.PI;
            if (ang < -Math.PI / 2) ang += Math.PI;
            labels.push({ text: name, x, y, kind: "street", ang, len: ch.L / nL, cls: ch.cls });
            break;
          }
          acc += sl;
        }
      }
      out.push({ name, cls: ch.cls, len: Math.round(ch.L) });
    }
    void pick;
    return out;
  }
  function measureGatePassages(g, fort, widths) {
    if (!fort) return;
    for (const gate of fort.features) {
      if (gate.kind !== "barbican" && (gate.kind !== "gatehouse" || gate.main === void 0 || gate.innerGate)) continue;
      const { x, y, ang } = gate;
      const ux = Math.cos(ang), uy = Math.sin(ang);
      let widest = 0;
      const ring = gate.kind === "gatehouse" && fort.ring;
      const reach = ring ? Math.max(9, fort.wallW * 1.8) : 2;
      for (const e of g.edgesNear(x - reach, y - reach, x + reach, y + reach)) {
        if (!g.alive[e]) continue;
        const a = g.ea[e], b = g.eb[e];
        const dx = g.x[b] - g.x[a], dy = g.y[b] - g.y[a], length = Math.hypot(dx, dy);
        if (!length || Math.abs((dx * ux + dy * uy) / length) < 0.45) continue;
        const distance = distPtSeg(x, y, g.x[a], g.y[a], g.x[b], g.y[b]);
        if (distance > reach) continue;
        const tapered = widths.get(e);
        const t = Math.max(0, Math.min(1, ((x - g.x[a]) * dx + (y - g.y[a]) * dy) / (length * length)));
        const widthAt = (offset) => tapered ? tapered[0] + (tapered[1] - tapered[0]) * offset : g.ew[e];
        if (distance <= 2) widest = Math.max(widest, widthAt(t));
        if (!ring) continue;
        for (let i = 2; i < ring.length; i += 2) {
          const hit = segX(g.x[a], g.y[a], g.x[b], g.y[b], ring[i - 2], ring[i - 1], ring[i], ring[i + 1], 0);
          if (!hit) continue;
          const cx = g.x[a] + dx * hit[0], cy = g.y[a] + dy * hit[0];
          if (Math.hypot(cx - x, cy - y) >= reach || !fort.hasMainWall(cx, cy)) continue;
          widest = Math.max(widest, widthForWallOpening(gate, { x: cx, y: cy, ang: Math.atan2(dy, dx), passageWidth: widthAt(hit[0]) }));
        }
      }
      if (widest) gate.passageWidth = widest;
    }
  }
  function gateApproachWidths(g, fort) {
    const widths = /* @__PURE__ */ new Map();
    if (fort?.wall !== "rect") return widths;
    for (const gt of fort.gates) {
      if (!gt.fixed || !(gt.depart > 0)) continue;
      const ex = gt.exitX, ey = gt.exitY;
      const gate = g.nearestNode(gt.x, gt.y, 2), exit = g.nearestNode(ex, ey, 2);
      if (gate < 0 || exit < 0) continue;
      const lx = gt.x + gt.ox * gt.reach, ly = gt.y + gt.oy * gt.reach;
      const onLead = (n) => distPtSeg(g.x[n], g.y[n], lx, ly, ex, ey) < 1;
      const along = (n) => onLead(n) ? gt.reach + Math.hypot(g.x[n] - lx, g.y[n] - ly) : (g.x[n] - gt.x) * gt.ox + (g.y[n] - gt.y) * gt.oy;
      const onApproach = (n) => onLead(n) || distPtSeg(g.x[n], g.y[n], gt.x, gt.y, lx, ly) < 1;
      const mainWidth = (nd, inside) => {
        let best = -Infinity, w = 0;
        for (const e of g.adj[nd]) {
          const n = g.other(e, nd), dx = g.x[n] - g.x[nd], dy = g.y[n] - g.y[nd];
          if (onApproach(n) || inside && !fort.inside(g.x[n], g.y[n])) continue;
          const dot = (dx * gt.ox + dy * gt.oy) / (Math.hypot(dx, dy) || 1);
          const score = (inside ? -dot : dot) - g.ecls[e] * 2;
          if (score > best) {
            best = score;
            w = g.ew[e];
          }
        }
        return w;
      };
      const inner = mainWidth(gate, true), outer = mainWidth(exit, false);
      if (!inner || !outer) continue;
      const corridor = g.edgesNear(Math.min(gt.x, lx, ex) - 2, Math.min(gt.y, ly, ey) - 2, Math.max(gt.x, lx, ex) + 2, Math.max(gt.y, ly, ey) + 2).filter((e) => onApproach(g.ea[e]) && onApproach(g.eb[e]));
      let from = Math.min(gt.depart * 0.3, fort.wallW * 1.5);
      for (const e of corridor) if (g.ebridge[e]) from = Math.max(from, along(g.ea[e]), along(g.eb[e]));
      const widthAt = (n) => inner + (outer - inner) * Math.max(0, Math.min(
        1,
        (along(n) - from) / Math.max(1, gt.depart - from)
      ));
      for (const e of corridor) widths.set(e, [widthAt(g.ea[e]), widthAt(g.eb[e])]);
    }
    return widths;
  }
  function gateRoadNodes(g, fort, gt) {
    if (gt.fixed) {
      const end = g.nearestNode(gt.exitX, gt.exitY, 2);
      return end >= 0 && g.degree(end) ? [end] : [];
    }
    const out = [], R2 = fort.ring;
    for (let e = 0; e < g.ea.length; e++) {
      if (!g.alive[e]) continue;
      const a = g.ea[e], b = g.eb[e], ax = g.x[a], ay = g.y[a], bx = g.x[b], by = g.y[b];
      if (distPtSeg(gt.x, gt.y, ax, ay, bx, by) > 30) continue;
      for (let i = 2; i < R2.length; i += 2) {
        const r = segX(ax, ay, bx, by, R2[i - 2], R2[i - 1], R2[i], R2[i + 1], 0);
        if (!r) continue;
        const x = ax + (bx - ax) * r[0], y = ay + (by - ay) * r[0];
        if (Math.hypot(x - gt.x, y - gt.y) > 2) continue;
        out.push(fort.inside(ax, ay) ? b : a);
        break;
      }
    }
    return out;
  }
  function ribbonSuburbs(c) {
    const { site, p, input, g, blocks, fort, CP, docks, edgeS } = c;
    if (!fort || !fort.gates || !fort.gates.length || CP.suburb === "none") return 0;
    const half = site.half, pop = input.city.population, R = rng(hash32(p.seed, "ribbon"));
    const Lsub = 220 + Math.sqrt(pop) * 2.8;
    const bc = Math.max(4, 2 * half / 1500), bn = Math.ceil(2 * half / bc) + 1, built = new Uint8Array(bn * bn);
    for (const b of blocks) rasterPoly(built, bn, bc, half, b.face || b.poly, 1);
    for (let e = 0; e < g.ea.length; e++) if (g.alive[e]) rasterLine(built, bn, bc, half, g.x[g.ea[e]], g.y[g.ea[e]], g.x[g.eb[e]], g.y[g.eb[e]], g.ew[e] / 2 + 1, 1);
    for (const d of docks) rasterPoly(built, bn, bc, half, d.poly, 1);
    for (const s2 of fort.mask) rasterLine(built, bn, bc, half, s2[0], s2[1], s2[2], s2[3], s2[4] + 4, 1);
    const hit = (x, y) => {
      const i = Math.round((x + half) / bc), j = Math.round((y + half) / bc);
      return i < 0 || j < 0 || i >= bn || j >= bn || built[j * bn + i] === 1;
    };
    const moatW = fort.moats.reduce((m2, mo) => Math.max(m2, mo.w || 0), 0);
    const clear0 = CP.wallW / 2 + (moatW ? 14 + moatW + 10 : 14);
    let made = 0;
    const strips2 = (line, cls, wMax, kind, fromWall) => {
      const L = lfLength(line);
      const P2 = lfResample(line, 4), m = P2.length / 2;
      const rw = wMax / 2 + 3.5;
      for (const sg of [1, -1]) {
        let sIdx = 0;
        while (fromWall && sIdx < m && fort.dWall(P2[sIdx * 2], P2[sIdx * 2 + 1], clear0 + 2) < clear0) sIdx++;
        sIdx += Math.round(R() * 3);
        while (sIdx < m - 3) {
          const sM = sIdx * 4, fall = fromWall ? Math.exp(-1.35 * sM / Lsub) : 0.85;
          const len = fromWall ? (24 + 70 * R()) * (0.55 + 0.45 * fall) : 18 + 26 * R(), nSeg = Math.max(3, Math.round(len / 4));
          const eIdx = Math.min(m - 1, sIdx + nSeg);
          const gap = Math.round((fall > 0.6 ? 3 + 5 * R() : 4 + 8 * R() + 22 * (1 - fall)) / 4) + 1;
          if (R() > 0.2 + 0.85 * fall) {
            sIdx = eIdx + gap;
            continue;
          }
          const ax = P2[sIdx * 2], ay = P2[sIdx * 2 + 1], bx = P2[eIdx * 2], by = P2[eIdx * 2 + 1], dl = Math.hypot(bx - ax, by - ay);
          let bend = 0;
          for (let q2 = sIdx + 1; q2 < eIdx; q2++) bend = Math.max(bend, distPtSeg(P2[q2 * 2], P2[q2 * 2 + 1], ax, ay, bx, by));
          if (dl < 12 || bend > (fromWall ? 3 : 5)) {
            sIdx += Math.max(2, eIdx - sIdx >> 1);
            continue;
          }
          const tx = (bx - ax) / dl, ty = (by - ay) / dl, nx = -ty * sg, ny = tx * sg;
          let dep = (18 + 22 * R()) * (0.65 + 0.45 * fall);
          const mk = (d) => [ax + nx * rw, ay + ny * rw, bx + nx * rw, by + ny * rw, bx + nx * (rw + d), by + ny * (rw + d), ax + nx * (rw + d), ay + ny * (rw + d)];
          {
            let free = dep;
            for (const t of [0.1, 0.5, 0.9]) {
              const x0 = ax + (bx - ax) * t, y0 = ay + (by - ay) * t;
              for (let d = bend + bc; d <= dep; d += 2) {
                const x = x0 + nx * (rw + d), y = y0 + ny * (rw + d);
                if (hit(x, y) || site.wet(x, y, 2) || fort.inside(x, y) || fort.dWall(x, y, clear0 + 2) < clear0) {
                  free = Math.min(free, d - 3);
                  break;
                }
              }
            }
            dep = free;
          }
          let q = null;
          for (let tries = 0; tries < 3 && !q; tries++, dep *= 0.7) {
            const cand = mk(dep);
            let ok = dep >= 10 && site.polyDry(cand, 3, 6);
            for (let t = 0.08; t <= 0.92 && ok; t += 0.12) for (let w2 = 0.15; w2 <= 1 && ok; w2 += 0.28) {
              const x = ax + (bx - ax) * t + nx * (rw + bend + bc + (dep - bend - bc) * w2), y = ay + (by - ay) * t + ny * (rw + bend + bc + (dep - bend - bc) * w2);
              if (hit(x, y) || site.slopeAt(x, y) > p.maxSlope * 1.3 || Math.abs(x) > edgeS || Math.abs(y) > edgeS || fort.inside(x, y) || fort.dWall(x, y, clear0 + 2) < clear0) ok = false;
            }
            if (ok) {
              const bb = bbox(cand);
              const overlaps2 = blocks.some((b) => b.bbox[0] < bb[2] && b.bbox[2] > bb[0] && b.bbox[1] < bb[3] && b.bbox[3] > bb[1] && polysOverlap(cand, b.poly));
              if (!overlaps2) q = cand;
            }
          }
          if (q) {
            const pp = area(q) > 0 ? q : [q[6], q[7], q[4], q[5], q[2], q[3], q[0], q[1]];
            const ec = [255, 255, 255, 255];
            let fe = 0, fd = Infinity;
            for (let e2 = 0; e2 < 4; e2++) {
              const mx = (pp[e2 * 2] + pp[(e2 + 1) % 4 * 2]) / 2, my = (pp[e2 * 2 + 1] + pp[(e2 + 1) % 4 * 2 + 1]) / 2, d = distPtSeg(mx, my, ax, ay, bx, by);
              if (d < fd) {
                fd = d;
                fe = e2;
              }
            }
            ec[fe] = Math.max(1, cls[Math.min(cls.length - 1, sIdx * 4 / Math.max(1, L) * cls.length | 0)] || 2);
            blocks.push({ id: blocks.length, poly: Float32Array.from(pp), edgeCls: Uint8Array.from(ec), kind, density: Math.min(0.85, 0.2 + 0.7 * fall), wealth: 0.22 + 0.1 * R(), bbox: bbox(pp), area: area(pp), face: Float32Array.from(pp), village: true, suburb: true });
            rasterPoly(built, bn, bc, half, pp, 1);
            made++;
          }
          sIdx = eIdx + gap;
        }
      }
    };
    const usedEdge = /* @__PURE__ */ new Set();
    for (const gt of fort.gates) {
      const [start] = gateRoadNodes(g, fort, gt);
      if (start === void 0) continue;
      const line = [gt.x, gt.y], cls = [];
      if (gt.fixed) {
        line.push(gt.x + gt.ox * gt.reach, gt.y + gt.oy * gt.reach);
        cls.push(0);
      }
      const lastX = line.at(-2), lastY = line.at(-1);
      line.push(g.x[start], g.y[start]);
      cls.push(0);
      let wMax = p.wArterial;
      let u = start, prevA = Math.atan2(g.y[start] - lastY, g.x[start] - lastX);
      let L = lfLength(line);
      const seenN = /* @__PURE__ */ new Set([start]);
      while (L < Lsub) {
        let best = null;
        for (const e of g.adj[u]) {
          if (!g.alive[e] || g.ebridge[e]) continue;
          const v = g.other(e, u);
          if (seenN.has(v) || fort.inside(g.x[v], g.y[v])) continue;
          const a = Math.atan2(g.y[v] - g.y[u], g.x[v] - g.x[u]), turn = Math.abs(angDiff(a, prevA));
          if (turn > 1.1) continue;
          const sc = turn + g.ecls[e] * 0.3;
          if (!best || sc < best.sc) best = { sc, v, e, a };
        }
        if (!best) break;
        if (usedEdge.has(best.e)) break;
        usedEdge.add(best.e);
        seenN.add(best.v);
        L += Math.hypot(g.x[best.v] - g.x[u], g.y[best.v] - g.y[u]);
        line.push(g.x[best.v], g.y[best.v]);
        cls.push(Math.min(2, g.ecls[best.e]));
        wMax = Math.max(wMax, g.ew[best.e]);
        prevA = best.a;
        u = best.v;
      }
      if (line.length < 4) continue;
      strips2(line, cls, wMax, BLOCK_KIND.res, true);
    }
    for (const qs of c.quays || []) if (qs.pts.length >= 8) strips2(qs.pts, [1], qs.w, BLOCK_KIND.harbor, false);
    return made;
  }
  function planParams(p, CP) {
    const pl = CP.plan;
    p.patchWeight = 0;
    p.patchScale = 420;
    p.radialFade = 0;
    if (pl === "organic") {
      p.radialWeight = Math.min(p.radialWeight, 0.3);
      p.radialFade = 260;
      p.gridWeight = Math.min(p.gridWeight, 0.25);
      p.patchWeight = 0.55;
      p.contourWeight = Math.max(p.contourWeight, 0.4) * 1.5;
      p.arterialWeight = Math.max(p.arterialWeight, 0.9) * 1.35;
      p.jitter = Math.max(p.jitter, 0.4);
    } else if (pl === "maze") {
      p.radialWeight = 0.1;
      p.radialFade = 200;
      p.gridWeight = 0.1;
      p.patchWeight = 0.8;
      p.patchScale = 260;
      p.jitter = Math.max(p.jitter, 0.6);
    } else if (pl === "radial") {
      p.radialWeight = Math.max(p.radialWeight, 1);
      p.gridWeight = Math.min(p.gridWeight, 0.3);
    } else if (pl === "grid" || pl === "axial") {
      p.radialWeight = 0;
      if (CP.planLight) {
        p.gridWeight = Math.min(Math.max(p.gridWeight, 0.8), 1);
        p.jitter = Math.max(p.jitter, 0.28);
        p.patchWeight = 0.35;
        p.patchScale = 520;
        p.contourWeight = Math.max(p.contourWeight, 0.35);
      } else {
        p.gridWeight = Math.max(p.gridWeight, 1.8);
        p.jitter = Math.min(p.jitter, 0.12);
      }
    }
  }
  function angDiff(a, b) {
    let d = (a - b) % (Math.PI * 2);
    if (d > Math.PI) d -= Math.PI * 2;
    if (d < -Math.PI) d += Math.PI * 2;
    return d;
  }
  function rev(p) {
    const o = [];
    for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]);
    return o;
  }
  function centroidOf(p) {
    let sx = 0, sy = 0;
    const m = p.length / 2;
    for (let i = 0; i < p.length; i += 2) {
      sx += p[i];
      sy += p[i + 1];
    }
    return [sx / m, sy / m];
  }
  function blur(F, n) {
    const o = new Float32Array(F.length);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let s = 0, c = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        s += F[jj * n + ii];
        c++;
      }
      o[j * n + i] = s / c;
    }
    return o;
  }
  function gradAngle(site, x, y) {
    const h = Math.max(8, site.cell * 0.5);
    const f = (xx, yy) => Math.min(site.bil(site.shoreD, xx, yy), Math.max(0, site.riverDist(xx, yy, 600)));
    const gx = f(x + h, y) - f(x - h, y), gy = f(x, y + h) - f(x, y - h);
    if (Math.hypot(gx, gy) < 1e-3) return null;
    return Math.atan2(gy, gx);
  }
  function nearestArterialAngle(g, x, y, r) {
    let best = -1, bd = r;
    for (const e of g.edgesNear(x - r, y - r, x + r, y + r)) {
      if (g.ecls[e] !== 0 || g.ebridge[e]) continue;
      const a2 = g.ea[e], b2 = g.eb[e], d = distPtSeg(x, y, g.x[a2], g.y[a2], g.x[b2], g.y[b2]);
      if (d < bd) {
        bd = d;
        best = e;
      }
    }
    if (best < 0) return null;
    const a = g.ea[best], b = g.eb[best];
    return [Math.atan2(g.y[b] - g.y[a], g.x[b] - g.x[a]), bd];
  }
  function mainAxisAngle(g, M) {
    let C = 0, S = 0;
    for (let e = 0; e < g.ea.length; e++) {
      if (!g.alive[e]) continue;
      const a = g.ea[e], b = g.eb[e], dx = g.x[b] - g.x[a], dy = g.y[b] - g.y[a], L = Math.hypot(dx, dy), mx = (g.x[a] + g.x[b]) / 2 - M[0], my = (g.y[a] + g.y[b]) / 2 - M[1], w = L / (1 + Math.hypot(mx, my) / 300);
      const t = Math.atan2(dy, dx);
      C += Math.cos(4 * t) * w;
      S += Math.sin(4 * t) * w;
    }
    return Math.atan2(S, C) / 4;
  }
  function routePieces(site, raw, bridges, p) {
    const pieces = [], proposed = [];
    let cur = [raw[0], raw[1]];
    let skipUntil = null;
    for (let i = 2; i < raw.length; i += 2) {
      const ax = raw[i - 2], ay = raw[i - 1], bx = raw[i], by = raw[i + 1];
      const cr = site.riverCrossings(ax, ay, bx, by);
      for (const X of cr) {
        if (skipUntil && Math.hypot(X.x - skipUntil[0], X.y - skipUntil[1]) < skipUntil[2]) continue;
        if (X.w > p.maxBridgeSpan) return null;
        const sdx = bx - ax, sdy = by - ay, sl = Math.hypot(sdx, sdy) || 1;
        let A = null, B = null;
        const nearby = (b) => Math.hypot(b.x - X.x, b.y - X.y) < 60;
        const ex = bridges.find(nearby) || proposed.find(nearby);
        if (ex) {
          const da = Math.hypot(ex.a[0] - ax, ex.a[1] - ay), db = Math.hypot(ex.b[0] - ax, ex.b[1] - ay);
          [A, B] = da < db ? [ex.a, ex.b] : [ex.b, ex.a];
          if (!bridgeAvoidsOpenWater(site, ...A, ...B)) return null;
        } else {
          const crossAngle = Math.abs(sdx * X.ty - sdy * X.tx) / sl;
          for (const mode of crossAngle >= 0.65 ? [1, 0] : [0]) {
            let nx = -X.ty, ny = X.tx;
            if (mode === 1) {
              nx = sdx / sl;
              ny = sdy / sl;
            }
            if (nx * sdx + ny * sdy < 0) {
              nx = -nx;
              ny = -ny;
            }
            for (let ext = 5; ext <= 40 && !A; ext += 3) {
              const hl2 = X.w / 2 + ext, a = [X.x - nx * hl2, X.y - ny * hl2], b = [X.x + nx * hl2, X.y + ny * hl2];
              if (hl2 * 2 <= p.maxBridgeSpan + 12 && !site.wet(a[0], a[1], 2) && !site.wet(b[0], b[1], 2) && bridgeAvoidsOpenWater(site, ...a, ...b)) {
                A = a;
                B = b;
              }
            }
            if (A) break;
          }
          if (!A) return null;
          proposed.push({ a: A, b: B, x: X.x, y: X.y, w: X.w });
        }
        const hl = Math.hypot(B[0] - A[0], B[1] - A[1]) / 2 + 12;
        const bl = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, ux = (B[0] - A[0]) / bl, uy = (B[1] - A[1]) / bl;
        const lead = (P2, sgn) => {
          for (let L = Math.min(48, 14 + X.w * 0.5); L >= 8; L -= 6) {
            const q = [P2[0] + sgn * ux * L, P2[1] + sgn * uy * L];
            if (!site.wet(q[0], q[1], 3) && site.segDry(P2[0], P2[1], q[0], q[1], 1.5, 3)) return { q, L };
          }
          return null;
        };
        const inA = lead(A, -1), outB = lead(B, 1);
        const reachA = hl + (inA ? inA.L : 0), reachB = hl + (outB ? outB.L : 0);
        while (cur.length > 2 && (Math.hypot(cur[cur.length - 2] - X.x, cur[cur.length - 1] - X.y) < reachA || Math.hypot(cur[cur.length - 2] - X.x, cur[cur.length - 1] - X.y) < reachA + 60 && (cur[cur.length - 2] - A[0]) * ux + (cur[cur.length - 1] - A[1]) * uy > -(inA ? inA.L : 0) - 4)) cur.length -= 2;
        if (inA) cur.push(inA.q[0], inA.q[1]);
        cur.push(A[0], A[1]);
        pieces.push({ pts: cur, bridge: false });
        pieces.push({ pts: [A[0], A[1], B[0], B[1]], bridge: true });
        cur = outB ? [B[0], B[1], outB.q[0], outB.q[1]] : [B[0], B[1]];
        skipUntil = [X.x, X.y, reachB + 8, B[0], B[1], ux, uy, outB ? outB.L : 0];
      }
      if (skipUntil && (Math.hypot(bx - skipUntil[0], by - skipUntil[1]) < skipUntil[2] || skipUntil.length > 3 && Math.hypot(bx - skipUntil[0], by - skipUntil[1]) < skipUntil[2] + 60 && (bx - skipUntil[3]) * skipUntil[5] + (by - skipUntil[4]) * skipUntil[6] < skipUntil[7] + 4) && i < raw.length - 2) continue;
      cur.push(bx, by);
    }
    pieces.push({ pts: cur, bridge: false });
    const out = [];
    for (const pc of pieces) {
      if (pc.bridge || pc.pts.length < 4) {
        out.push(pc);
        continue;
      }
      const P2 = pc.pts, dense = [P2[0], P2[1]];
      for (let i2 = 2; i2 < P2.length; i2 += 2) {
        const L = Math.hypot(P2[i2] - P2[i2 - 2], P2[i2 + 1] - P2[i2 - 1]), st = Math.max(1, Math.ceil(L / 3));
        for (let k = 1; k <= st; k++) dense.push(P2[i2 - 2] + (P2[i2] - P2[i2 - 2]) * k / st, P2[i2 - 1] + (P2[i2 + 1] - P2[i2 - 1]) * k / st);
      }
      const m = dense.length / 2, wetA = new Uint8Array(m);
      for (let i2 = 0; i2 < m; i2++) wetA[i2] = site.wet(dense[i2 * 2], dense[i2 * 2 + 1], 1.5) ? 1 : 0;
      if (!wetA.some((v) => v)) {
        out.push(pc);
        continue;
      }
      let run = [dense[0], dense[1]], i = 1, keepIdx = [];
      void keepIdx;
      while (i < m) {
        if (!wetA[i]) {
          run.push(dense[i * 2], dense[i * 2 + 1]);
          i++;
          continue;
        }
        let j = i;
        while (j < m && wetA[j]) j++;
        if (j >= m || i === 0) return null;
        const a0 = i - 1, b0 = j, len = Math.hypot(dense[b0 * 2] - dense[a0 * 2], dense[b0 * 2 + 1] - dense[a0 * 2 + 1]);
        if (len > p.maxBridgeSpan) return null;
        if (!bridgeAvoidsOpenWater(site, dense[a0 * 2], dense[a0 * 2 + 1], dense[b0 * 2], dense[b0 * 2 + 1])) {
          const bypass = dryPocketBypass(site, dense[a0 * 2], dense[a0 * 2 + 1], dense[b0 * 2], dense[b0 * 2 + 1]);
          if (!bypass) return null;
          if (run.length >= 4) out.push({ pts: douglas(run, 1), bridge: false });
          out.push({ pts: bypass, bridge: false });
          run = [dense[b0 * 2], dense[b0 * 2 + 1]];
          i = j + 1;
          continue;
        }
        if (run.length >= 4) out.push({ pts: douglas(run, 1), bridge: false });
        out.push({ pts: [dense[a0 * 2], dense[a0 * 2 + 1], dense[b0 * 2], dense[b0 * 2 + 1]], bridge: true });
        proposed.push({ a: [dense[a0 * 2], dense[a0 * 2 + 1]], b: [dense[b0 * 2], dense[b0 * 2 + 1]], x: (dense[a0 * 2] + dense[b0 * 2]) / 2, y: (dense[a0 * 2 + 1] + dense[b0 * 2 + 1]) / 2, w: len });
        run = [dense[b0 * 2], dense[b0 * 2 + 1]];
        i = j + 1;
      }
      if (run.length >= 4) out.push({ pts: douglas(run, 1), bridge: false });
    }
    bridges.push(...proposed);
    return out.filter((pc) => pc.pts.length >= 4);
  }
  function smoothPiece(site, pts, cell) {
    const s = douglas(pts, cell * 0.55);
    const c = chaikin(s, 2, (x, y) => !site.wet(x, y, 3));
    for (let i = 2; i < c.length; i += 2) if (!site.segDry(c[i - 2], c[i - 1], c[i], c[i + 1], 1.5, 3) || !bridgeAvoidsOpenWater(site, c[i - 2], c[i - 1], c[i], c[i + 1])) return pts;
    return c;
  }
  function terrainImage(site, p, urban, input) {
    const W2 = 720, H = 720, px = new Uint8ClampedArray(W2 * H * 4), half = site.half, s = 2 * half / W2;
    const { low: base, mid: deep } = landscapeArt(site.landscape);
    const nz = noise2(hash32(p.seed, "img"));
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < site.elev.length; k++) if (site.land[k] > 0) {
      lo = Math.min(lo, site.elev[k]);
      hi = Math.max(hi, site.elev[k]);
    }
    const rng2 = Math.max(30, hi - lo);
    for (let j = 0; j < H; j++) for (let i = 0; i < W2; i++) {
      const x = -half + (i + 0.5) * s, y = -half + (j + 0.5) * s, o = (j * W2 + i) * 4;
      const lv = site.bil(site.land, x, y);
      if (lv <= 0) {
        const sd2 = Math.min(1, -lv / 60);
        px[o] = 104 - 22 * sd2;
        px[o + 1] = 146 - 18 * sd2;
        px[o + 2] = 164 - 10 * sd2;
        px[o + 3] = 255;
        continue;
      }
      const e = site.elevAt(x, y), gx = (site.elevAt(x + s, y) - site.elevAt(x - s, y)) / (2 * s), gy = (site.elevAt(x, y + s) - site.elevAt(x, y - s)) / (2 * s);
      const k3 = 3.2, nxv = -gx * k3, nyv = -gy * k3, nl = Math.hypot(nxv, nyv, 1), shade = (nxv * -0.6 + nyv * -0.6 + 0.53) / nl;
      const t = Math.max(0, Math.min(1, (e - lo) / rng2)), nv = fbm(nz, x / 260, y / 260, 3) * 0.5 + nz(x / 45, y / 45) * 0.15;
      let r = base[0] + (deep[0] - base[0]) * (0.35 + nv), g = base[1] + (deep[1] - base[1]) * (0.35 + nv), b = base[2] + (deep[2] - base[2]) * (0.35 + nv);
      r += t * 14;
      g += t * 6;
      b += t * 4;
      const sl = Math.hypot(gx, gy);
      if (sl > 0.12) {
        const f = Math.min(1, (sl - 0.12) / 0.25);
        r -= 18 * f;
        g -= 10 * f;
        b -= 14 * f;
      }
      const sd = site.bil(site.shoreD, x, y), rd = site.bil(site.riverD, x, y);
      const bank = Math.min(sd, rd);
      if (bank < 14) {
        const f = 1 - bank / 14;
        r += (222 - r) * f * 0.7;
        g += (208 - g) * f * 0.7;
        b += (160 - b) * f * 0.7;
      } else if (rd < p.floodBand + 20 && sl < 0.04) {
        const f = 1 - (rd - 14) / (p.floodBand + 6);
        if (f > 0) {
          r -= 14 * f;
          g += 4 * f;
          b += 6 * f;
        }
      }
      const u = site.bil(urban, x, y);
      if (u > 0.3) {
        const f = Math.min(1, (u - 0.3) * 1.6) * 0.45;
        r += (206 - r) * f;
        g += (194 - g) * f;
        b += (150 - b) * f;
      }
      const sh = 0.72 + 0.5 * shade;
      px[o] = r * sh;
      px[o + 1] = g * sh;
      px[o + 2] = b * sh;
      px[o + 3] = 255;
    }
    return { w: W2, h: H, px };
  }
  function contourLines(site) {
    const n = site.n;
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < site.elev.length; k++) if (site.land[k] > 0) {
      lo = Math.min(lo, site.elev[k]);
      hi = Math.max(hi, site.elev[k]);
    }
    if (!isFinite(lo) || hi - lo < 2) return [];
    const steps2 = [1, 2, 5, 10, 20, 25, 50, 100];
    const iv = steps2.find((v) => (hi - lo) / v <= 28) || 100;
    const out = [];
    for (let L = Math.ceil(lo / iv) * iv; L < hi; L += iv) {
      for (const line of marching(site.elev, n, L)) {
        let cur = [];
        const flush = () => {
          if (cur.length >= 6) out.push({ level: L, major: Math.round(L / iv) % 5 === 0, pts: Float32Array.from(chaikin(cur, 1)) });
          cur = [];
        };
        for (let i = 0; i < line.length; i += 2) {
          const x = site.X(0) + line[i] * site.cell, y = site.Y(0) + line[i + 1] * site.cell;
          if (site.wet(x, y)) {
            flush();
            continue;
          }
          cur.push(x, y);
        }
        flush();
      }
    }
    return out;
  }
  function waterRings(site) {
    const n = site.n, r = 2 * n - 1, m = r + 2, h = site.cell / 2, F = new Float32Array(m * m).fill(-1);
    for (let j = 0; j < r; j++) for (let i = 0; i < r; i++) F[(j + 1) * m + i + 1] = -site.bil(site.land, site.X(0) + i * h, site.Y(0) + j * h);
    const out = [];
    for (const ring of marching(F, m, 0)) {
      const pts = [];
      for (let i = 0; i < ring.length - 2; i += 2) pts.push(site.X(0) + (ring[i] - 1) * h, site.Y(0) + (ring[i + 1] - 1) * h);
      if (pts.length < 6) continue;
      const k = site.idx(pts[0], pts[1]);
      out.push({ kind: k >= 0 ? site.kind[k] || 1 : 1, pts: Float32Array.from(pts) });
    }
    void segX;
    void chaikinClosed;
    return out;
  }
  function terrainImageFine(site, p, input, cover) {
    const fz = site.fine, nf = fz.nf, W2 = Math.min(nf, 1150), H = W2, px = new Uint8ClampedArray(W2 * H * 4), sh2 = new Uint8ClampedArray(W2 * H * 4), half = site.half, s = 2 * half / W2;
    const cl = input.climate, { low, mid, high, forest, garden: garden4, dry: dry3 } = landscapeArt(site.landscape);
    const rock = [150, 142, 130], snowC = [242, 244, 246], sand = [226, 212, 168], meadow = garden4;
    const nz = noise2(hash32(p.seed, "img"));
    const coverTint = [null, null, garden4, forest, garden4, [128, 160, 128], rock, null, dry3, sand];
    const islandSea = site.landscape.archipelago;
    const warmSea = islandSea && cl.tempC > 18;
    const dem = fz.dem, depth = fz.depth;
    const shelfW = Math.max(120, Math.min(420, half * 0.07));
    const seaShallow = warmSea || cl.tempC > 20 ? [152, 196, 188] : cl.tempC < 4 ? [150, 176, 182] : [146, 186, 184], seaDeep = cl.tempC < 4 ? [86, 118, 142] : [84, 128, 156];
    const lakeShallow = [148, 182, 170], lakeDeep = [90, 134, 156];
    const seaM = new Uint8Array(nf * nf);
    let anySea = false;
    for (let k = 0; k < seaM.length; k++) if (depth[k] > 0 && (fz.kind[k] === 1 || fz.kind[k] === 2)) {
      seaM[k] = 1;
      anySea = true;
    }
    const seaDist = anySea ? lfDist(seaM, nf, nf, fz.cf) : null;
    const beachN = noise2(hash32(p.seed, "beach-width"));
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < dem.length; k += 3) if (depth[k] < 0) {
      lo = Math.min(lo, dem[k]);
      hi = Math.max(hi, dem[k]);
    }
    const span = Math.max(40, hi - lo), tspan = Math.max(300, hi - lo), snowLine = cl.snowLineM, tree2 = snowLine - 700;
    const G = (x, y) => site.fbil(dem, x, y);
    const Eo = new Float32Array(W2 * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W2; i++) {
      const x = -half + (i + 0.5) * s, y = -half + (j + 0.5) * s, dp = site.fbil(depth, x, y);
      Eo[j * W2 + i] = dp > 0 ? G(x, y) + dp : G(x, y);
    }
    const rad = Math.max(1, Math.round(14 / s));
    const boxB = (A, r) => {
      const T2 = new Float32Array(A.length);
      for (let j = 0; j < H; j++) {
        let acc = 0;
        const row = j * W2;
        for (let i = -r; i <= r; i++) acc += A[row + Math.min(W2 - 1, Math.max(0, i))];
        for (let i = 0; i < W2; i++) {
          T2[row + i] = acc / (2 * r + 1);
          acc += A[row + Math.min(W2 - 1, i + r + 1)] - A[row + Math.max(0, i - r)];
        }
      }
      const O = new Float32Array(A.length);
      for (let i = 0; i < W2; i++) {
        let acc = 0;
        for (let j = -r; j <= r; j++) acc += T2[Math.min(H - 1, Math.max(0, j)) * W2 + i];
        for (let j = 0; j < H; j++) {
          O[j * W2 + i] = acc / (2 * r + 1);
          acc += T2[Math.min(H - 1, j + r + 1) * W2 + i] - T2[Math.max(0, j - r) * W2 + i];
        }
      }
      return O;
    };
    const Es = boxB(boxB(Eo, rad), rad);
    // 海与大湖的水色按平滑后的水深与离岸距离渐变；河口附近河水与海水互相过渡
    const radW = Math.max(1, Math.round(38 / s)), Dw = new Float32Array(W2 * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W2; i++) {
      const x = -half + (i + 0.5) * s, y = -half + (j + 0.5) * s, dp = site.fbil(depth, x, y);
      Dw[j * W2 + i] = dp > 0 ? Math.min(14, dp) : 0;
    }
    const Ds = boxB(boxB(Dw, radW), radW);
    let riverDist = null;
    if (anySea) {
      const rm = new Uint8Array(nf * nf);
      let anyRiver = false;
      for (let k = 0; k < rm.length; k++) if (depth[k] > 0 && fz.kind[k] === 3) {
        rm[k] = 1;
        anyRiver = true;
      }
      if (anyRiver) riverDist = lfDist(rm, nf, nf, fz.cf);
    }
    const smooth01 = (t) => {
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      return t * t * (3 - 2 * t);
    };
    const k3 = 2.1 - 1.3 * Math.min(1, span / 450);
    for (let j = 0; j < H; j++) for (let i = 0; i < W2; i++) {
      const x = -half + (i + 0.5) * s, y = -half + (j + 0.5) * s, o = (j * W2 + i) * 4;
      const e = G(x, y), dp = site.fbil(depth, x, y);
      const i0 = Math.max(0, i - 1), i1 = Math.min(W2 - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(H - 1, j + 1);
      const gx = (Es[j * W2 + i1] - Es[j * W2 + i0]) / ((i1 - i0) * s), gy = (Es[j1 * W2 + i] - Es[j0 * W2 + i]) / ((j1 - j0) * s);
      const sl = Math.hypot(gx, gy), nxv = -gx * k3, nyv = -gy * k3, nl = Math.hypot(nxv, nyv, 1);
      let shade = Math.max(0.08, Math.min(1, (nxv * -0.6 + nyv * -0.62 + 0.52) / nl));
      if (dp <= 0) {
        const wdv = site.fbil(fz.wd, x, y);
        if (wdv < 70) shade = 0.62 + (shade - 0.62) * Math.max(0.15, wdv / 70);
      }
      if (dp > 0) {
        const wetKind = fz.kind[Math.round((y + half) / fz.cf) * nf + Math.round((x + half) / fz.cf)];
        if (wetKind === 4) {
          const t2 = Math.min(1, dp / 0.75);
          const submergence = t2 * t2 * (3 - 2 * t2);
          px[o] = 143 - 40 * submergence;
          px[o + 1] = 165 - 16 * submergence;
          px[o + 2] = 144 + 27 * submergence;
        } else if (islandSea && wetKind === 1) {
          const shoreDistance = Math.min(1, -site.fbil(fz.wd, x, y) / 95);
          const t2 = Math.sqrt(Math.min(1, dp / 9) * Math.max(0, shoreDistance));
          px[o] = (warmSea ? 151 : 153) - (warmSea ? 63 : 61) * t2;
          px[o + 1] = (warmSea ? 193 : 177) - (warmSea ? 47 : 45) * t2;
          px[o + 2] = (warmSea ? 175 : 178) - (warmSea ? 20 : 30) * t2;
        } else if (wetKind === 1 || wetKind === 2) {
          const off = smooth01(-site.fbil(fz.wd, x, y) / shelfW), deep = smooth01(Ds[j * W2 + i] / 6.5);
          const grain = (nz(x / 90, y / 90) - 0.5) * 0.05;
          const t2 = Math.max(0, Math.min(1, Math.pow(off, 0.8) * (0.5 + 0.5 * deep) + grain));
          const sh = wetKind === 2 ? lakeShallow : seaShallow, dpC = wetKind === 2 ? lakeDeep : seaDeep;
          for (let q = 0; q < 3; q++) px[o + q] = sh[q] + (dpC[q] - sh[q]) * t2;
          if (riverDist && wetKind === 1) {
            const plume = Math.pow(1 - smooth01(site.fbil(riverDist, x, y) / 260), 2) * 0.55;
            if (plume > 0.01) {
              const rc = [122, 158, 168];
              for (let q = 0; q < 3; q++) px[o + q] += (rc[q] - px[o + q]) * plume;
            }
          }
        } else {
          const f = Math.min(1, dp / 6);
          px[o] = 116 - 16 * f;
          px[o + 1] = 156 - 12 * f;
          px[o + 2] = 172 - 6 * f;
          if (seaDist) {
            // 河口段：河水颜色渐渐并入海水（含河水冲出的浑水舌），不留直线接缝
            const m = 1 - smooth01(site.fbil(seaDist, x, y) / 240);
            if (m > 0.01) {
              const off = smooth01(-site.fbil(fz.wd, x, y) / shelfW), deep = smooth01(Ds[j * W2 + i] / 6.5);
              const t3 = Math.pow(off, 0.8) * (0.5 + 0.5 * deep), rc = [122, 158, 168];
              for (let q = 0; q < 3; q++) {
                const sc3 = seaShallow[q] + (seaDeep[q] - seaShallow[q]) * t3, mix = sc3 + (rc[q] - sc3) * 0.55;
                px[o + q] += (mix - px[o + q]) * m;
              }
            }
          }
        }
        px[o + 3] = 255;
        continue;
      }
      const t = Math.max(0, Math.min(1, (e - lo) / tspan)), nv = fbm(nz, x / 300, y / 300, 3) * 0.35 + nz(x / 60, y / 60) * 0.1;
      let c = t < 0.5 ? low.map((v, q) => v + (mid[q] - v) * t * 2) : mid.map((v, q) => v + (high[q] - v) * (t - 0.5) * 2);
      c = c.map((v) => v * (1 + nv * 0.18));
      const above = -dp;
      if (dp > -900 && above < 2.6) {
        const f = (1 - above / 2.6) * 0.55;
        c = c.map((v, q) => v + (meadow[q] - v) * f);
      }
      if (dp > -900 && above < 0.55 && site.fbil(fz.wd, x, y) < Math.max(14, fz.cf * 3)) {
        const f = 1 - above / 0.55;
        c = c.map((v, q) => v + (sand[q] - v) * f * 0.9);
      }
      if (seaDist) {
        const sdv = site.fbil(seaDist, x, y);
        if (sdv < 90) {
          const flatS = Math.max(0, 1 - sl / 0.22), bw = (8 + 34 * flatS) * (0.65 + 0.55 * (0.5 + 0.5 * beachN(x / 380, y / 380)));
          if (sdv < bw && above < 3.2) {
            const f = Math.min(1, (bw - sdv) / (bw * 0.45)) * (flatS > 0.2 ? 0.92 : 0.5);
            c = c.map((v, q) => v + (sand[q] - v) * f);
          }
          if (sl > 0.16 && sdv < 10 + 14 * Math.min(1, sl)) {
            const f = Math.min(0.75, (sl - 0.16) * 2.2) * (1 - sdv / (10 + 14 * Math.min(1, sl)));
            c = c.map((v, q) => v + (rock[q] - v) * f);
          }
        }
      }
      if (fz.rd) {
        // 大河两岸：贴水一道砂砾滩，宽窄随河宽与地势起伏，缓岸处更宽（像凸岸的边滩）
        const rdv = site.fbil(fz.rd, x, y);
        if (rdv > 0 && rdv < 26) {
          const rw = site.riverWidthAt ? site.riverWidthAt(x, y) : 0;
          if (rw > 22) {
            const flatR = Math.max(0, 1 - sl / 0.18), bw = Math.min(22, 3 + rw * 0.06) * (0.55 + 0.6 * flatR) * (0.7 + 0.6 * (0.5 + 0.5 * beachN(x / 160 + 5.1, y / 160)));
            if (rdv < bw) {
              const f = Math.pow(1 - rdv / bw, 0.7) * 0.62;
              c = c.map((v, q) => v + (sand[q] - 6 - v) * f);
            }
          }
        }
      }
      if (sl > 0.6) {
        const f = Math.min(1, (sl - 0.6) / 0.4) * 0.6;
        c = c.map((v, q) => v + (rock[q] - v) * f);
      }
      if (e > tree2) {
        const f = Math.min(1, (e - tree2) / 500) * 0.6;
        c = c.map((v, q) => v + (rock[q] - v) * f);
      }
      if (cover) {
        const jx = x + cover.c * 0.7 * nz(x / 46 + 3.3, y / 46), jy = y + cover.c * 0.7 * nz(x / 46, y / 46 - 7.1);
        const fx = (jx + half) / cover.c, fy = (jy + half) / cover.c, ci = Math.floor(fx), cj = Math.floor(fy), tx = fx - ci, ty = fy - cj;
        let tr = 0, tg = 0, tb = 0, tw = 0;
        for (let q = 0; q < 4; q++) {
          const ii = ci + (q & 1), jj = cj + (q >> 1);
          if (ii < 0 || jj < 0 || ii >= cover.n || jj >= cover.n) continue;
          const cv = cover.v[jj * cover.n + ii], tint = coverTint[cv];
          if (!tint) continue;
          const wq = (q & 1 ? tx : 1 - tx) * (q >> 1 ? ty : 1 - ty) * (cv === 6 ? 0.5 : 0.45);
          tr += tint[0] * wq;
          tg += tint[1] * wq;
          tb += tint[2] * wq;
          tw += wq;
        }
        if (tw > 0) c = [c[0] * (1 - tw) + tr, c[1] * (1 - tw) + tg, c[2] * (1 - tw) + tb];
      }
      if ((e > snowLine || site.landscape.cover === "ice") && sl < 0.9) c = snowC.slice();
      const sh = 0.79 + 0.38 * shade;
      px[o] = c[0] * sh;
      px[o + 1] = c[1] * sh;
      px[o + 2] = c[2] * sh;
      px[o + 3] = 255;
      const d = shade - 0.62;
      if (d < 0) {
        sh2[o] = 40;
        sh2[o + 1] = 34;
        sh2[o + 2] = 30;
        sh2[o + 3] = Math.min(72, -d * 170);
      } else {
        sh2[o] = 255;
        sh2[o + 1] = 250;
        sh2[o + 2] = 230;
        sh2[o + 3] = Math.min(46, d * 130);
      }
    }
    return { w: W2, h: H, px, shade: sh2 };
  }
  /** 开阔水面（海、大湖）的离岸等距线：第一条是贴岸浪花，往外几条水线渐淡 */
  function shoreRipples(site) {
    const fz = site.fine, nf = fz.nf, c = fz.cf, half = site.half;
    let open = 0;
    for (let k = 0; k < nf * nf; k += 3) if (fz.depth[k] > 0 && (fz.kind[k] === 1 || fz.kind[k] === 2)) open++;
    if (open < nf * nf / 3 * 0.015) return [];
    const F = new Float32Array(nf * nf), open2 = new Uint8Array(nf * nf);
    for (let k = 0; k < nf * nf; k++) open2[k] = fz.depth[k] > 0 && (fz.kind[k] === 1 || fz.kind[k] === 2) ? 1 : 0;
    const dOpen = lfDist(open2, nf, nf, c);
    // 河口：河水不是岸，离岸线顺着河口弯进去再收拢，不再横着把河口封住
    for (let k = 0; k < nf * nf; k++) F[k] = open2[k] || fz.depth[k] > 0 && fz.kind[k] === 3 ? -fz.wd[k] : -c;
    const openAt = (x, y) => {
      const i = Math.max(0, Math.min(nf - 1, Math.round(x))), j = Math.max(0, Math.min(nf - 1, Math.round(y)));
      return dOpen[j * nf + i] < c * 1.6;
    };
    const sc = Math.max(0.8, Math.min(1.9, Math.sqrt(half / 2400)));
    const levels = [Math.max(c * 0.7, 3.5), 15 * sc, 34 * sc, 62 * sc, 100 * sc];
    const out = [];
    levels.forEach((lv, d) => {
      const pieces = [];
      for (const line0 of marching(F, nf, lv)) {
        // 只保留开阔水面上的那一段：进了河道就断开，浪线沿岸拐进河口后自然收住
        let cur = [];
        for (let i = 0; i < line0.length; i += 2) {
          if (openAt(line0[i], line0[i + 1])) cur.push(line0[i], line0[i + 1]);
          else {
            if (cur.length >= 8) pieces.push(cur);
            cur = [];
          }
        }
        if (cur.length >= 8) pieces.push(cur);
      }
      for (const line of pieces) {
        if (line.length < 8) continue;
        let pts = [];
        for (let i = 0; i < line.length; i += 2) pts.push(-half + line[i] * c, -half + line[i + 1] * c);
        const closed = Math.hypot(pts[0] - pts[pts.length - 2], pts[1] - pts[pts.length - 1]) < c * 0.5;
        let len = 0;
        for (let i = 2; i < pts.length; i += 2) len += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
        if (len < Math.max(40, lv * 3)) continue;
        pts = douglas(pts, c * 0.35);
        for (let pass = 0; pass < 2; pass++) {
          const q = pts.slice();
          for (let i = 2; i < pts.length - 2; i += 2) {
            q[i] = 0.5 * pts[i] + 0.25 * (pts[i - 2] + pts[i + 2]);
            q[i + 1] = 0.5 * pts[i + 1] + 0.25 * (pts[i - 1] + pts[i + 3]);
          }
          pts = q;
        }
        if (pts.length >= 4) out.push({ d, closed, pts: Float32Array.from(pts) });
      }
    });
    return out;
  }
  function waterRingsFine(site) {
    const fz = site.fine, nf = fz.nf, m = nf + 2, F = new Float32Array(m * m).fill(-1), c = fz.cf, half = site.half;
    for (let j = 0; j < nf; j++) for (let i = 0; i < nf; i++) {
      const d = fz.depth[j * nf + i];
      F[(j + 1) * m + i + 1] = d > -900 ? d : -1;
    }
    const out = [];
    for (const ring of marching(F, m, 0)) {
      const pts = [];
      for (let i = 0; i < ring.length - 2; i += 2) pts.push(-half + (ring[i] - 1) * c, -half + (ring[i + 1] - 1) * c);
      if (pts.length < 6) continue;
      if (Math.abs(area(pts)) < c * c * 10) continue;
      let kind = 1;
      const i0 = Math.round(ring[0] - 1), j0 = Math.round(ring[1] - 1);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = Math.max(0, Math.min(nf - 1, i0 + di)), jj = Math.max(0, Math.min(nf - 1, j0 + dj)), kk = fz.kind[jj * nf + ii];
        if (kk) kind = kk;
      }
      let shore = pts;
      if (kind === 4) {
        const n = pts.length;
        shore = pts.map((v, i) => 0.75 * v + 0.125 * (pts[(i + n - 2) % n] + pts[(i + 2) % n]));
      }
      const tolerance = c * (kind === 4 ? 0.22 : 0.45);
      let simp = douglas(shore.concat([shore[0], shore[1]]), tolerance).slice(0, -2);
      if (simp.length < 6) continue;
      if (kind !== 4) simp = chaikinClosed(simp, 2);
      out.push({ kind, pts: Float32Array.from(simp) });
    }
    return out;
  }

  // 星球推演 · 城市生成器源码/src/fort-wards.ts
  function strip2(ax, ay, bx, by, halfWidth) {
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    if (len < 0.5) return null;
    const nx = -dy / len * halfWidth, ny = dx / len * halfWidth;
    return [ax - nx, ay - ny, bx - nx, by - ny, bx + nx, by + ny, ax + nx, ay + ny];
  }
  function finishFortWard(layout, block, poly, wood) {
    const [gx, gy] = block.gatePoint;
    const [ox, oy] = block.front;
    const allowed = (q) => q.every((x, i) => i % 2 || pointInPoly(x, q[i + 1], poly));
    const clear = (q) => allowed(q) && !layout.roofs.some((r) => polysOverlap(r.poly, q, 0));
    const entry = [gx - ox * block.gateDepth, gy - oy * block.gateDepth];
    const courts = layout.yards.filter((y) => y.kind === 5 || y.kind === 7);
    const entrances = courts.flatMap((y) => {
      const q = y.poly, x = (q[0] + q[4]) / 2, yy = (q[1] + q[5]) / 2;
      return [[x, yy], ...q.flatMap((v, i) => i % 2 ? [] : [[v * 0.86 + x * 0.14, q[i + 1] * 0.86 + yy * 0.14]])];
    }).sort((a, b) => Math.hypot(a[0] - gx, a[1] - gy) - Math.hypot(b[0] - gx, b[1] - gy));
    const approach2 = entrances.map(([x, y]) => strip2(entry[0], entry[1], x, y, 2.2)).find((q) => q && clear(q));
    if (approach2) layout.yards.push({ poly: approach2, kind: 5 });
    if (block.capacity < 240 || area(poly) < 5500 || ["junbao", "post", "castrum", "castle", "qasr", "motte"].includes(block.stronghold)) return layout;
    const rim = insetEdges(poly, Array(poly.length / 2).fill(4.5))?.inner;
    if (!rim) return layout;
    const ranges = layout.roofs, tone = wood ? 3 : block.culture === "east" ? 8 : block.culture === "mideast" ? 12 : 4;
    for (let i = 0; i < rim.length; i += 2) {
      const j = (i + 2) % rim.length, ax = rim[i], ay = rim[i + 1], dx = rim[j] - ax, dy = rim[j + 1] - ay;
      const length = Math.hypot(dx, dy), ux = dx / length, uy = dy / length;
      const lane = strip2(ax, ay, rim[j], rim[j + 1], 1.65);
      if (!lane || !clear(lane)) continue;
      layout.yards.push({ poly: lane, kind: 5 });
      const nx = -uy, ny = ux, F = (u, v) => [ax + ux * u + nx * v, ay + uy * u + ny * v];
      const t = projSeg(gx, gy, ax, ay, rim[j], rim[j + 1]);
      const gateEdge = Math.hypot(gx - ax - dx * t, gy - ay - dy * t) < block.gateDepth + 4;
      const service = gateEdge || block.stronghold === "ridge";
      const unit3 = service ? 18 : 25, depth = service ? 7.5 : 9.5;
      const count = Math.floor((length - 12) / (unit3 + 5));
      for (let k = 0; k < count; k++) {
        const c = length * (k + 0.5) / count, half = unit3 / 2;
        const q = [...F(c - half, 3.3), ...F(c + half, 3.3), ...F(c + half, 3.3 + depth), ...F(c - half, 3.3 + depth)];
        if (!clear(q) || distPolySeg(q, gx, gy, entry[0], entry[1]) < 5 || approach2 && polysOverlap(q, approach2, 0) || layout.walls.some((w) => distPolySeg(q, w[0], w[1], w[2], w[3]) < 1.5)) continue;
        ranges.push({
          poly: q,
          kind: block.culture === "mideast" ? ROOF.flat : service ? ROOF.gable : ROOF.hip,
          tone,
          height: service ? 2 : 3,
          axis: 0
        });
      }
    }
    return layout;
  }
  function watchCourt(F, block, poly, wood) {
    const { W: W2, D } = F, roofs = [], yards = [], walls = [];
    const [gx, gy] = block.gatePoint, [ox, oy] = block.front;
    const entry = [gx - ox * block.gateDepth, gy - oy * block.gateDepth];
    const gateU = ((entry[0] - F.ox) * F.rx + (entry[1] - F.oy) * F.ry) / W2;
    const mirror = gateU > 0.5;
    const reflect = (u) => mirror ? 1 - u : u;
    const P2 = (u, v) => F.P(reflect(u), v);
    const rect = (l, r, t, b) => F.R(Math.min(reflect(l), reflect(r)), Math.max(reflect(l), reflect(r)), t, b);
    const inside = (q) => q.every((n, i) => i % 2 || pointInPoly(n, q[i + 1], poly));
    const floor = (q, kind) => {
      if (inside(q)) yards.push({ poly: q, kind });
    };
    const roof2 = (u, v, w, d, kind, tone, height, use) => {
      const q = F.RM(reflect(u), v, w, d);
      if (!inside(q) || distPolySeg(q, gx, gy, entry[0], entry[1]) < 2 || roofs.some((r) => polysOverlap(q, r.poly, 0))) return;
      roofs.push({ poly: q, kind, tone, height, use, axis: w >= d ? 0 : 1 });
    };
    const path = (a, b, width) => {
      const q = strip2(a[0], a[1], b[0], b[1], width / 2);
      if (q && !roofs.some((r) => polysOverlap(q, r.poly, 0))) floor(q, 5);
    };
    const east = block.culture === "east", mid = block.culture === "mideast";
    const local = mid ? ROOF.flat : ROOF.gable, range = east ? ROOF.hip : local;
    const stocked = block.capacity >= 135 && W2 >= 28 && D >= 28;
    const tower2 = Math.min(18, W2 * 0.25, D * 0.27);
    roof2(0.75, 0.23, tower2, tower2, ROOF.tower, wood ? 3 : mid ? 2 : 15, 7, "keep");
    const hallW = Math.min(stocked ? 26 : 19, W2 * 0.39), hallD = Math.min(12, D * 0.22);
    roof2(0.36, 0.31, hallW, hallD, range, east ? 3 : mid ? 2 : 1, 4, "great-hall");
    const lodgeW = Math.min(10, W2 * 0.18), lodgeD = Math.min(15, D * 0.22);
    roof2(0.18, 0.74, lodgeW, lodgeD, local, 4, 2, "guardhouse");
    if (stocked) {
      roof2(0.18, 0.52, Math.min(10, W2 * 0.16), Math.min(10, D * 0.15), mid ? ROOF.dome : ROOF.hip, 2, 2, "kitchen");
      roof2(0.8, 0.66, Math.min(9, W2 * 0.16), Math.min(22, D * 0.34), local, 0, 2, "stable");
      if (block.capacity >= 175) roof2(0.79, 0.89, Math.min(14, W2 * 0.24), Math.min(7, D * 0.1), ROOF.shed, 5, 2, "storehouse");
    }
    floor(rect(0.245, 0.69, 0.44, 0.79), 7);
    floor(rect(0.57, 0.73, 0.53, 0.81), 5);
    if (stocked) {
      floor(rect(0.7, 0.947, 0.46, 0.86), 7);
      const fence2 = (u, v, x, y) => walls.push([...P2(u, v), ...P2(x, y)]);
      fence2(0.94, 0.47, 0.94, 0.86);
      fence2(0.94, 0.86, 0.71, 0.86);
      fence2(0.94, 0.47, 0.72, 0.47);
      const size = Math.min(3.8, W2 * 0.078, D * 0.08);
      floor(F.RM(reflect(0.61), 0.64, size + 2, size + 2), 5);
      floor(F.RM(reflect(0.61), 0.64, size, size), 4);
      floor(rect(0.04, 0.225, 0.1, 0.29), 6);
    }
    const yardDoor = P2(0.48, 0.755), cross = P2(0.48, 0.49);
    path(entry, yardDoor, 3.3);
    path(yardDoor, cross, 3.3);
    for (const [u, doorV] of [[0.36, 0.31 + hallD / (2 * D)], [0.75, 0.23 + tower2 / (2 * D)]]) {
      const turn = P2(u, 0.49);
      path(cross, turn, 2.4);
      path(turn, P2(u, doorV + 0.25 / D), 2.4);
    }
    path(yardDoor, P2(0.18 + lodgeW / (2 * W2) + 0.012, 0.74), 2.2);
    if (stocked) path(P2(0.48, 0.705), P2(0.8 - Math.min(9, W2 * 0.16) / (2 * W2) - 0.012, 0.705), 2.4);
    return { roofs, yards, walls };
  }

  // 星球推演 · 城市生成器源码/src/original-palace.ts
  function originalPalacePlan({ b, p }, _poly, F, variant = 0) {
    const { W: W2, D } = F, culture = p.axes.culture, east = culture === "east", mid = culture === "mideast";
    const imperial = !!b.imperial, seed = hash32(p.seed, "court", b.id, variant);
    const plan2 = { roofs: [], yards: [], walls: [] };
    const principal = mid ? ROOF.dome : ROOF.hip, ordinary = mid ? ROOF.flat : ROOF.gable;
    const form = variant % 5;
    const ceremonial = east ? imperial ? 8 : 9 : mid ? 14 : 10;
    const local = (i) => hash32(seed, i) % 5;
    const stone3 = 5, earth3 = 7, planting = 6, water3 = 4;
    const whole = [0, 0, 1, 1];
    function paving(a, b2, width, link = false) {
      const dx = b2[0] - a[0], dy = b2[1] - a[1], len = Math.hypot(dx, dy);
      if (len < 0.1) return;
      const x = -dy / len * width * 0.5, y = dx / len * width * 0.5;
      plan2.yards.push({ kind: stone3, estateLink: link, surface: "walk", poly: [a[0] + x, a[1] + y, b2[0] + x, b2[1] + y, b2[0] - x, b2[1] - y, a[0] - x, a[1] - y] });
    }
    const lane = Math.min(6, Math.max(2.1, Math.min(W2, D) * 0.045));
    function plot([x0, y0, x1, y1]) {
      const w = (x1 - x0) * W2, d = (y1 - y0) * D;
      const span = (a, z, u, v) => F.R(x0 + a * (x1 - x0), x0 + u * (x1 - x0), y0 + z * (y1 - y0), y0 + v * (y1 - y0));
      const pos = (a, z) => F.P(x0 + a * (x1 - x0), y0 + z * (y1 - y0));
      const yard = (a, z, u, v, kind, surface) => plan2.yards.push({ poly: span(a, z, u, v), kind, surface });
      const way = (a, z, u, v, width = lane) => paving(pos(a, z), pos(u, v), width);
      function roof2(a, z, width, depth, kind, tone, height, use) {
        if (width < 2.7 || depth < 2.7) return;
        const dx = width / (2 * w), dy = depth / (2 * d);
        plan2.roofs.push({ poly: span(a - dx, z - dy, a + dx, z + dy), kind, tone, height, axis: width >= depth ? 0 : 1, use });
      }
      function range(a, z, u, v, use, i, kind = ordinary, height = 2) {
        const across = (u - a) * w, deep = (v - z) * d, alongX = across >= deep;
        const length = Math.max(across, deep), thick = Math.min(across, deep, 12);
        if (thick < 3.4 || length < 6) return;
        const n = Math.max(1, Math.ceil(length / (east ? 29 : 24))), gap = n > 1 ? Math.min(3.6, length * 0.045) : 0;
        for (let k = 0; k < n; k++) {
          const f = (k + 0.5) / n, bay = length / n - gap;
          roof2(
            alongX ? a + (u - a) * f : (a + u) / 2,
            alongX ? (z + v) / 2 : z + (v - z) * f,
            alongX ? bay : thick,
            alongX ? thick : bay,
            kind,
            local(i + k),
            height,
            use
          );
        }
      }
      return { w, d, pos, yard, way, roof: roof2, range };
    }
    function entryLink(point, back = false) {
      if (!point) return;
      const a = Math.max(0, Math.min(1, ((point[0] - F.ox) * F.rx + (point[1] - F.oy) * F.ry) / W2));
      const z = back ? 0 : 1;
      const turn = F.P(a, z);
      paving(point, turn, lane, true);
      paving(turn, F.P(0.5, z), lane, true);
    }
    function garden4(bounds) {
      const g = plot(bounds), nw = Math.max(0.055, Math.min(0.14, 3 / g.w)), nd = Math.max(0.06, Math.min(0.15, 3 / g.d));
      const cross = [0.48, 0.55, 0.44, 0.37, 0.57][form];
      g.yard(0.075, 0.09, 0.925, 0.91, stone3);
      for (const [a, u] of [[0.09, 0.5 - nw], [0.5 + nw, 0.91]]) for (const [z, v] of [[0.12, cross - nd], [cross + nd, 0.88]])
        g.yard(a, z, u, v, planting);
      if (mid) {
        g.yard(0.12, cross - 0.02, 0.88, cross + 0.02, water3);
        g.yard(0.486, 0.24, 0.514, 0.82, water3);
        g.yard(0.44, cross - 0.05, 0.56, cross + 0.05, stone3);
      } else if (form === 2 || form === 4) {
        g.yard(0.31, cross - 0.03, 0.45, cross + 0.03, water3);
        g.yard(0.55, cross - 0.03, 0.69, cross + 0.03, water3);
      } else g.yard(0.47, cross - 0.035, 0.53, cross + 0.03, water3);
      const size = Math.min(14, g.w * 0.19, g.d * 0.16);
      g.roof(0.5, 0.16, size, size, mid ? ROOF.dome : ROOF.hip, mid ? 14 : local(6), 3, "pavilion");
      const span = Math.min(11, g.d * 0.13);
      if (g.w > 32 && g.d > 32) {
        for (const x of form === 0 || form === 3 ? [0.1, 0.9] : form === 2 ? [0.23, 0.77] : [0.84])
          g.roof(x, cross, Math.min(form === 4 ? 19 : 9, g.w * 0.16), span, ordinary, local(5), 2, "gallery");
      }
      g.way(0.5, 1, 0.5, 0.88);
    }
    function annex(bounds, use, i, ordinal) {
      const q = plot(bounds), { w, d } = q;
      const mark = local(i), side = i & 1 ? 1 : -1;
      const reception = use === "office" || use === "residence", service = use === "service";
      const family = (ordinal + form) % 5;
      const useName = use === "office" ? "council" : use === "residence" ? "residence" : service ? ["kitchen", "stable", "store"][i % 3] : "guardhouse";
      const hallX = [0.5, 0.44, 0.55, 0.5, 0.47][family], hallY = [0.22, 0.24, 0.2, 0.18, 0.25][family];
      const hw = Math.min(w * [0.55, 0.46, 0.51, 0.59, 0.47][family], reception ? 39 : 26), hd = Math.min(d * 0.22, Math.max(5, hw * 0.43), reception ? 15 : 11);
      q.yard(0.19, 0.29, 0.81, 0.87, reception ? stone3 : earth3);
      q.way(0.5, 1, 0.5, 0.52);
      q.way(0.5, 0.52, hallX, 0.52);
      q.way(hallX, 0.52, hallX, hallY + hd / (2 * d));
      q.roof(
        hallX,
        hallY,
        hw,
        hd,
        reception ? principal : ordinary,
        reception ? east ? mark : mid ? 12 : local(i + 2) : mark,
        reception ? 4 : 3,
        useName
      );
      if (w < 23 || d < 19) return;
      if (reception) {
        const sideUse = use === "office" ? "archive" : "household";
        if (family === 1 || family === 4) {
          q.range(0.08, 0.41, 0.29, 0.59, sideUse, i + 1);
          q.range(0.07, 0.69, 0.4, 0.86, use === "residence" ? "household" : "chancery", i + 2);
        } else q.range(0.075, 0.39, 0.26, family === 3 ? 0.71 : 0.87, sideUse, i + 1);
        if (use === "residence") {
          q.yard(0.66, 0.59, 0.86, 0.8, planting);
          const pavilionD = Math.min(10, 0.14 * d);
          q.roof(0.8, 0.47, Math.min(10, 0.2 * w), pavilionD, mid ? ROOF.dome : ROOF.hip, mark, 2, "pavilion");
          const door2 = 0.47 + pavilionD / (2 * d), walk = door2 + 1.25 / d;
          q.way(0.5, walk, 0.8, walk, 2.2);
          q.way(0.8, walk, 0.8, door2, 2.2);
        } else if (family === 2 || family === 4) {
          q.range(0.69, 0.49, 0.92, 0.64, "chancery", i + 3);
          q.yard(0.72, 0.69, 0.91, 0.84, planting);
        } else q.range(0.74, family === 1 ? 0.54 : 0.43, 0.92, 0.84, "chancery", i + 3);
      } else if (service) {
        q.range(0.06, 0.4, 0.29, 0.91, useName === "stable" ? "stable" : "store", i + 5);
        q.range(0.71, 0.57, 0.93, 0.9, useName === "kitchen" ? "bakehouse" : "workshop", i + 6);
        q.yard(0.65, 0.34, 0.88, 0.48, earth3);
      } else {
        q.range(0.06, 0.4, 0.23, family === 1 ? 0.72 : 0.88, "barracks", i + 4);
        q.range(0.77, 0.4, 0.94, 0.76, "armoury", i + 3);
        if (w > 44 && d > 38) q.roof(0.5 + side * 0.39, 0.17, Math.min(8, 0.11 * w), Math.min(8, 0.15 * d), ROOF.tower, mark, 4, "watch");
      }
      if (d >= 27 && w >= 23) {
        const gate = Math.min(0.18, Math.max(2.9, lane * 0.6) / w);
        for (const [a, z] of [[0.028, 0.5 - gate], [0.5 + gate, 0.972]])
          plan2.walls.push([...q.pos(a, 0.96), ...q.pos(z, 0.96)]);
        for (const x of [0.028, 0.972]) plan2.walls.push([...q.pos(x, 0.96), ...q.pos(x, 0.055)]);
        plan2.walls.push([...q.pos(0.028, 0.055), ...q.pos(0.972, 0.055)]);
        if (w >= 32 && d >= 31 && (family === 0 || family === 3 || reception)) {
          for (const x of [0.5 - gate - 0.055, 0.5 + gate + 0.055]) q.roof(x, 0.92, Math.min(7, w * 0.092), Math.min(6, d * 0.066), ordinary, mark, 2, "gatehouse");
        }
      }
    }
    function flankCourt(bounds, forApproach) {
      const q = plot(bounds), [x0, y0, x1, y1] = bounds;
      const core = forApproach ? imperial ? 126 : 94 : imperial ? 157 : 119;
      if (q.w < core + 71 || q.d < 50) return bounds;
      const cut = (q.w - core) / (2 * W2), margin = lane / W2, midY = y0 + (y1 - y0) * (forApproach ? 0.48 : 0.53);
      const left = x0 + cut, right = x1 - cut;
      for (const [a, z, sign] of [[x0, left - margin, -1], [right + margin, x1, 1]]) {
        const rearUse = forApproach ? "office" : sign < 0 ? "office" : "residence";
        functionalWing([a, y0, z, midY - lane / (2 * D)], rearUse);
        functionalWing([a, midY + lane / (2 * D), z, y1 - lane / D], forApproach ? "guard" : sign < 0 ? "guard" : "office");
        const street = sign < 0 ? left - margin * 0.5 : right + margin * 0.5;
        for (const [door2, streetY] of [[midY - lane / (2 * D), midY], [y1 - lane / D, y1]]) {
          paving(F.P((a + z) * 0.5, door2), F.P((a + z) * 0.5, streetY), lane);
          paving(F.P((a + z) * 0.5, streetY), F.P(street, streetY), lane);
        }
        paving(F.P(street, midY), F.P(street, y1), lane);
        paving(F.P(street, y1), F.P((x0 + x1) * 0.5, y1), Math.min(lane, q.d * 0.045));
      }
      return [left, y0, right, y1];
    }
    function commonYard(bounds, use) {
      const q = plot(bounds), { w, d } = q, guard = use === "guard";
      const division = guard ? [0.29, 0.24, 0.34, 0.28, 0.31][form] : [0.39, 0.33, 0.38, 0.3, 0.35][form];
      const apron = guard ? 0.83 : 0.88, hw = Math.min(guard ? 33 : 27, w * 0.38), hd = Math.min(guard ? 14 : 11, d * 0.16);
      const gap = Math.min(0.12, Math.max(3.6, lane * 0.7) / w);
      const wall = (a, z, u, v) => plan2.walls.push([...q.pos(a, z), ...q.pos(u, v)]);
      wall(0.035, 0.96, 0.5 - gap, 0.96);
      wall(0.5 + gap, 0.96, 0.965, 0.96);
      wall(0.035, 0.96, 0.035, 0.055);
      wall(0.965, 0.96, 0.965, 0.055);
      wall(0.035, 0.055, 0.965, 0.055);
      q.yard(0.18, division, 0.82, apron, earth3);
      q.way(0.5, 1, 0.5, 0.21 + hd / (2 * d));
      q.roof(0.5, 0.21, hw, hd, guard ? principal : ordinary, guard && east ? 9 : local(2), guard ? 4 : 3, guard ? "guardhouse" : "kitchen");
      if (guard) {
        for (const [a, u] of [[0.08, 0.19], [0.81, 0.92]]) {
          q.range(a, division + 0.05, u, 0.82, "barracks", 6, ordinary, 2);
          q.yard(a, 0.86, u, 0.93, planting);
          const x = (a + u) / 2;
          q.roof(x, 0.17, Math.min(11, w * 0.11), Math.min(11, d * 0.12), ROOF.tower, local(2), 5, "watch");
        }
        q.range(0.24, 0.06, 0.42, 0.114, "armoury", 4);
        q.range(0.58, 0.06, 0.76, 0.114, "armoury", 5);
        q.yard(0.27, division + 0.1, 0.4, 0.66, stone3);
        q.yard(0.6, division + 0.1, 0.73, 0.66, stone3);
      } else {
        q.range(0.075, 0.15, 0.225, 0.85, "store", 2);
        q.range(0.23, 0.73, 0.45, 0.85, "store", 2);
        q.yard(0.23, division + 0.07, 0.4, 0.72, stone3);
        const rows = Math.max(1, Math.min(5, Math.floor(d / 36)));
        for (let j = 0; j < rows; j++) {
          const z = division + 0.07 + j * (0.83 - division) / rows;
          q.range(0.59, z, 0.91, z + Math.min(0.115, 10 / d), "stable", 5 + j);
        }
        q.yard(0.725, 0.075, 0.91, 0.15, planting);
        const oven = Math.min(9, w * 0.105, d * 0.1);
        q.roof(0.83, 0.25, oven, oven, mid ? ROOF.dome : ROOF.hip, local(3), 2, "bakehouse");
      }
      for (const sign of [-1, 1]) {
        const gateW = Math.min(12, w * 0.11), gx = 0.5 + sign * (gap + gateW / (2 * w));
        q.roof(gx, 0.92, gateW, Math.min(8, d * 0.08), east ? ROOF.hip : ordinary, local(guard ? 2 : 1), 3, "gatehouse");
      }
    }
    function apartments(bounds) {
      const q = plot(bounds), { w, d } = q, axis = [0.47, 0.45, 0.54, 0.5, 0.55][form];
      const cross = [0.49, 0.41, 0.46, 0.54, 0.43][form], hallY = 0.26, rear = 0.065;
      const hw = Math.min(43, w * 0.42), hd = Math.min(16, d * 0.19);
      q.yard(0.18, 0.12, 0.82, 0.89, stone3);
      const side = 0.865;
      q.way(0.5, 1, 0.5, 0.85);
      q.way(0.5, 0.85, side, 0.85);
      q.way(side, 0.85, side, rear);
      q.way(side, rear, 0.5, rear);
      q.way(0.5, rear, 0.5, 0);
      q.way(0.5, 0.85, axis, 0.85);
      q.way(axis, 0.85, axis, hallY + hd / (2 * d));
      q.roof(axis, hallY, hw, hd, principal, east ? form === 1 ? 8 : 9 : mid ? 12 : 10, 4, "residence");
      for (const [a, u] of [[0.1, axis - 0.075], [axis + 0.075, 0.81]]) {
        const cols = Math.max(1, Math.round((u - a) * w / 47));
        for (let j = 0; j < cols; j++) {
          const left = a + (u - a) * j / cols, right = a + (u - a) * (j + 1) / cols;
          const x = (left + right) / 2;
          q.roof(x, cross, Math.min((right - left) * w * 0.86, 34), Math.min(d * 0.1, 12), ordinary, local(j + 2), 3, "household");
          q.yard(left + 0.018, 0.57, right - 0.018, 0.75, planting);
          if (d > 74 && (j + form) % 2 === 0) q.range(left, 0.77, right, 0.82, "gallery", 3, ROOF.shed, 1);
        }
      }
      if (w > 68) {
        q.range(0.07, 0.12, 0.16, 0.34, "household", 7);
        q.range(0.77, 0.12, 0.81, 0.34, "archive", 5);
      }
      const gap = Math.min(0.1, Math.max(3.6, lane * 0.65) / w);
      for (const z of [0.87, 0.1]) {
        for (const [a, u] of [[0.06, 0.5 - gap], [0.5 + gap, 0.83]]) plan2.walls.push([...q.pos(a, z), ...q.pos(u, z)]);
      }
    }
    function functionalWing(bounds, use) {
      if (use === "garden") {
        garden4(bounds);
        return;
      }
      if (use === "forecourt") bounds = flankCourt(bounds, true);
      const q = plot(bounds);
      if (use === "forecourt") {
        const wingX = [0.11, 0.16, 0.1, 0.12, 0.18][form], start = [0.18, 0.23, 0.12, 0.19, 0.29][form], end = [0.81, 0.74, 0.69, 0.79, 0.78][form];
        q.yard(wingX + 0.04, 0.04, 0.96 - wingX, 0.96, stone3);
        q.way(0.5, 0, 0.5, 1);
        for (const x of [wingX, 1 - wingX]) {
          q.range(x - 0.052, start, x + 0.052, end, "gallery", 5);
          if (q.w > 32 && q.d > 27) q.roof(x, 0.91, Math.min(10, q.w * 0.14), Math.min(10, q.d * 0.11), principal, ceremonial, 3, "guardhouse");
          if (form === 1 || form === 4) q.yard(x - 0.043, 0.09, x + 0.043, 0.17, planting);
          if (form === 2 || form === 4) q.range(x - 0.071, 0.035, x + 0.071, 0.11, "vestibule", 4, ordinary, 2);
          if (form === 3) q.yard(x < 0.5 ? 0.23 : 0.62, 0.27, x < 0.5 ? 0.38 : 0.77, 0.46, earth3);
        }
        if (q.w > 40 && q.d > 30) {
          const halfGap = Math.min(0.13, Math.max(4, lane) / q.w), threshold = form === 2 ? 0.48 : 0.51;
          for (const s of [-1, 1]) {
            const gateX = 0.5 + s * (halfGap + 0.075);
            const width = Math.min(q.w * 0.13, 14), depth = Math.min(q.d * 0.105, 11);
            q.roof(gateX, threshold, width, depth, east ? ROOF.hip : mid ? ROOF.dome : ROOF.tower, ceremonial, 4, "gatehouse");
            plan2.walls.push([...q.pos(0.5 + s * halfGap, threshold), ...q.pos(0.5 + s * 0.41, threshold)]);
            q.yard(s < 0 ? 0.22 : 0.63, 0.66, s < 0 ? 0.37 : 0.78, 0.83, planting);
            q.yard(s < 0 ? 0.22 : 0.63, 0.18, s < 0 ? 0.37 : 0.78, 0.38, planting);
          }
        }
        return;
      }
      if (q.w >= 45 && q.d >= 45) {
        if (use === "guard" || use === "service") {
          commonYard(bounds, use);
          return;
        }
        if (use === "residence") {
          apartments(bounds);
          return;
        }
      }
      const nx = Math.max(1, Math.ceil(q.w / 89)), ny = Math.max(1, Math.ceil(q.d / 102));
      const [x0, y0, x1, y1] = bounds, dx = (x1 - x0) / nx, dy = (y1 - y0) / ny;
      const walk = Math.min(lane / 2, dx * W2 * 0.065, dy * D * 0.033), trunk = x0 + walk / W2;
      for (let j = 0; j < ny; j++) {
        const edge = y0 + (j + 1) * dy - walk / D;
        const cut = (k) => x0 + (k === 0 || k === nx ? k : k + ((j + k + form) % 3 - 1) * 0.21) * dx;
        const lastDoor = (cut(nx - 1) + x1) * 0.5;
        if (nx > 1 || ny > 1) paving(F.P(trunk, edge), F.P(lastDoor, edge), walk * 2);
        for (let i = 0; i < nx; i++) {
          const s = i + j * nx;
          annex([cut(i) + walk / W2, y0 + j * dy + walk / D, cut(i + 1) - walk / W2, edge], use, (seed % 13 + variant + s) % 23, s);
        }
      }
      if (ny > 1) paving(F.P(trunk, y0 + dy - walk / D), F.P(trunk, y1 - walk / D), walk * 2);
      paving(F.P((x0 + x1) / 2, y1), F.P((x0 + x1) / 2, y1 - walk / D), lane);
      if (use === "residence" && b.estateExit && bounds === whole) {
        const side = x0 + walk / W2, front = y1 - walk / D, rear = y0 + walk / D;
        paving(F.P(0.5, front), F.P(side, front), walk * 2);
        paving(F.P(side, front), F.P(side, rear), walk * 2);
        paving(F.P(side, rear), F.P(0.5, rear), walk * 2);
        paving(F.P(0.5, rear), F.P(0.5, y0), walk * 2);
      }
    }
    function audience(bounds) {
      bounds = flankCourt(bounds, false);
      const q = plot(bounds), { w, d } = q;
      if (w < 25 || d < 25) {
        const width = Math.min(w * [0.78, 0.69, 0.74, 0.81, 0.72][form], 19);
        const depth = Math.min(d * 0.51, Math.max(3.2, width * 0.57), 10), hallY2 = 0.34;
        q.yard(0.1, 0.45, 0.9, 0.93, stone3);
        q.roof(0.5, hallY2, width, depth, principal, ceremonial, imperial ? 4 : 3, "audience");
        q.way(0.5, 1, 0.5, hallY2 + depth / (2 * d), Math.min(lane, w * 0.22));
        return;
      }
      const broad = Math.min(w * [0.53, 0.46, 0.59, 0.51, 0.55][form], imperial ? 68 : 50), deep = Math.min(d * 0.24, broad * 0.49, imperial ? 28 : 22);
      const level = imperial ? 6 : 5;
      const hallY = (east ? 0.46 : mid ? 0.4 : 0.37) + [0, 0.048, -0.022, 0.03, 0.065][form];
      const hallFront = hallY + deep / (2 * d);
      q.yard(0.18, hallY, 0.82, 0.95, stone3);
      for (const [offset, kind] of east ? [[3, earth3], [1.9, stone3], [0.75, earth3]] : [[1.5, earth3]]) {
        const dx = Math.min(offset, w * 0.023) / w, dy = Math.min(offset, d * 0.022) / d;
        q.yard(0.5 - broad / (2 * w) - dx, hallY - deep / (2 * d) - dy, 0.5 + broad / (2 * w) + dx, hallFront + dy, kind, "terrace");
      }
      if (east && d > 40) {
        for (let step = 0; step < 3; step++) {
          const z = hallFront + (2 + step * 1.1) / d;
          q.yard(0.5 - Math.min(0.11, 6 / w), z, 0.5 + Math.min(0.11, 6 / w), z + 0.75 / d, step % 2 ? earth3 : stone3, "steps");
        }
      }
      q.way(0.5, 1, 0.5, hallFront);
      if (mid && broad >= 21) {
        const dome2 = Math.min(deep, broad * 0.4);
        q.roof(0.5, hallY, dome2, dome2, ROOF.dome, 14, level, "audience");
        const wing3 = (broad - dome2) / 2;
        for (const sign of [-1, 1]) q.roof(0.5 + sign * (dome2 + wing3) / (2 * w), hallY, wing3, deep * 0.77, ROOF.flat, 12, 4, "salon");
      } else q.roof(0.5, hallY, broad, deep, principal, ceremonial, level, "audience");
      const backSize = Math.min(15, w * 0.22, d * 0.13);
      if (east) {
        if (d >= 47) {
          q.roof(0.5, 0.24, backSize, backSize * 0.85, ROOF.hip, ceremonial, level - 1, "council");
          if (imperial || form === 0 || form === 4) q.roof(0.5, 0.112, Math.min(broad * 0.74, w * 0.47), Math.min(14, d * 0.11), ROOF.hip, ceremonial, level - 1, "inner-hall");
        }
        for (const x of [0.16, 0.84]) {
          const wingDepth = Math.min(11, d * 0.12);
          q.range(x - 0.045, Math.max(form === 1 ? 0.62 : 0.54, hallY + wingDepth / (2 * d) + 0.025), x + 0.045, form === 2 ? 0.73 : 0.81, "gallery", 3, ROOF.gable, 2);
          q.roof(x, 0.89, Math.min(w * 0.17, 18), Math.min(d * 0.1, 10), ROOF.hip, ceremonial, 3, "guardhouse");
          q.roof(x, hallY, Math.min(18, w * 0.16, (0.34 * w - broad / 2) * 2 - 1), wingDepth, ROOF.hip, form === 1 ? 9 : ceremonial, 4, "side-hall");
          if (d >= 38) q.roof(x, 0.23, Math.min(12, w * 0.14), Math.min(10, d * 0.12), ROOF.hip, local(2), 3, "archive");
          if (d >= 30) q.roof(x, 0.085, Math.min(8, w * 0.12), Math.min(8, d * 0.105), ROOF.tower, local(2), 4, "watch");
        }
      } else {
        for (const sign of [-1, 1]) {
          const width = Math.min(w * 0.12, mid ? 13 : 17), x = 0.5 + sign * (broad - width) / (2 * w);
          const length = Math.min(d * [0.43, 0.33, 0.46, 0.37, 0.4][form], mid ? 52 : 61);
          q.roof(x, hallFront + length / (2 * d), width, length, mid ? ROOF.flat : ROOF.hip, mid ? 12 : local(4), 3, "gallery");
          if (d > 46) q.roof(0.5 + sign * 0.19, 0.115, Math.min(w * 0.26, 26), Math.min(d * 0.14, 13), ordinary, local(2), 3, sign < 0 ? "council" : "chancery");
        }
      }
      const aisle = east ? 0.035 : 0.125;
      const passage = Math.min(lane, 3.6, w * 0.045, d * 0.031);
      for (const x of [aisle, 1 - aisle]) {
        q.way(x, 0.989, x, 0.014, passage);
        q.way(x, 0.989, 0.5, 0.989, passage);
        q.way(x, 0.014, 0.5, 0.014, passage);
      }
      if (w > 68 && d > 54 && !east) {
        for (const x of [0.061, 0.939])
          q.range(x - 0.025, 0.19, x + 0.025, form === 1 ? 0.46 : 0.39, x < 0.5 ? "archive" : "vestibule", 4);
      }
      if (east && w >= 43 && d >= 37) {
        for (const sign of [-1, 1]) {
          const hole = Math.min(0.1, 5 / w);
          plan2.walls.push([...q.pos(0.5 + sign * hole, 0.93), ...q.pos(0.5 + sign * 0.44, 0.93)]);
          q.roof(0.5 + sign * (hole + 0.057), 0.93, Math.min(w * 0.105, 12), Math.min(d * 0.075, 8), ROOF.hip, ceremonial, 4, "gatehouse");
        }
      }
    }
    if (b.lakesideEntry) {
      const q = plot(whole), axis = east ? form % 2 ? 0.38 : 0.62 : 0.5;
      const pavilionW = Math.min(east ? 18 : mid ? 15 : 20, W2 * (east ? 0.34 : 0.42));
      const pavilionD = Math.min(east ? 10 : mid ? 14 : 11, D * 0.29);
      const hallY = 0.23, door2 = hallY + pavilionD / (2 * D), walk = Math.min(3, D * 0.11);
      q.yard(axis - pavilionW / W2 * 0.58, 0.04, axis + pavilionW / W2 * 0.58, door2 + 0.045, stone3, "terrace");
      q.roof(
        axis,
        hallY,
        pavilionW,
        pavilionD,
        mid ? ROOF.dome : east ? ROOF.hip : ROOF.gable,
        mid ? 14 : east ? 9 : local(6),
        3,
        "pavilion"
      );
      q.way(0.5, 0.96, 0.5, 0.64, walk);
      q.way(0.5, 0.64, axis, 0.64, walk);
      q.way(axis, 0.64, axis, door2, walk);
      if (mid) {
        for (const [a, u] of [[0.07, 0.43], [0.57, 0.93]]) for (const [z, v] of [[0.46, 0.6], [0.7, 0.9]])
          q.yard(a, z, u, v, planting);
        q.way(0.07, 0.64, 0.93, 0.64, walk);
      } else if (east) {
        const side = axis > 0.5 ? 0.19 : 0.81;
        q.yard(side - 0.12, 0.18, side + 0.12, 0.51, planting);
        q.yard(axis > 0.5 ? 0.08 : 0.6, 0.72, axis > 0.5 ? 0.4 : 0.92, 0.9, planting);
        q.yard(axis > 0.5 ? 0.72 : 0.07, 0.52, axis > 0.5 ? 0.93 : 0.28, 0.83, planting);
        if (W2 > 36) {
          q.range(side - 0.1, 0.58, side + 0.1, 0.7, "gallery", 4, ROOF.gable, 2);
          q.way(side + (side < 0.5 ? 0.1 : -0.1), 0.64, 0.5, 0.64, walk);
        }
      } else {
        for (const [a, u] of [[0.09, 0.42], [0.58, 0.91]]) q.yard(a, 0.71, u, 0.9, planting);
        q.way(0.14, 0.64, 0.86, 0.64, walk);
        for (const x of [0.14, 0.86]) {
          q.yard(x - 0.065, 0.21, x + 0.065, 0.41, planting);
          if (W2 > 37) q.roof(x, 0.52, Math.min(9, W2 * 0.14), Math.min(7, D * 0.19), ROOF.hip, local(2), 2, "gallery");
        }
      }
      return plan2;
    }
    if (b.role === "palace-wing") functionalWing(whole, b.estateUse || "office");
    else if (b.estateMember || Math.min(W2, D) < 56) audience(whole);
    else {
      const rear = D > 95 ? 0.35 : 0.29;
      const x = W2 > 115 ? 0.21 : 0;
      audience([x, rear, 1 - x, 1]);
      garden4([x, 0, 1 - x, rear - 0.016]);
      if (x) {
        functionalWing([0.01, 0.02, x - 0.015, 0.65], "residence");
        functionalWing([1 - x + 0.015, 0.02, 0.99, 0.65], "office");
        functionalWing([0.01, 0.66, x - 0.015, 0.96], "guard");
        functionalWing([1 - x + 0.015, 0.66, 0.99, 0.96], "service");
        for (const [u, doorX] of [[x - 7e-3, (x - 5e-3) / 2], [1 - x + 7e-3, 1 - (x - 5e-3) / 2]]) {
          paving(F.P(u, 0.97), F.P(u, 0.03), lane);
          paving(F.P(u, 0.97), F.P(0.5, 0.97), lane);
          for (const z of [0.65, 0.96]) {
            paving(F.P(doorX, z), F.P(doorX, z + 5e-3), lane);
            paving(F.P(doorX, z + 5e-3), F.P(u, z + 5e-3), lane);
          }
        }
      }
      paving(F.P(x, rear - 8e-3), F.P(1 - x, rear - 8e-3), lane);
      paving(F.P(0.5, rear + 0.014 * (1 - rear)), F.P(0.5, rear - 0.02), lane);
    }
    entryLink(b.estateEntry || b.entry);
    if (b.estateExit) {
      entryLink(b.estateExit, true);
      if (b.role !== "palace-wing") paving(F.P(0.5, 0), F.P(0.5, 0.014), lane);
    }
    return plan2;
  }

  // 星球推演 · 城市生成器源码/src/civic.js
  var ROLE_LABEL = {
    palace: "\u5BAB\u57CE",
    yamen: "\u8859\u7F72",
    temple: "\u6587\u5E99",
    shrine: "\u57CE\u968D\u5E99",
    buddhist: "\u5BFA",
    daoist: "\u89C2",
    granary: "\u4ED3",
    barracks: "\u8425",
    academy: "\u4E66\u9662",
    guild: "\u4F1A\u9986",
    cathedral: "\u5927\u6559\u5802",
    church: "\u6559\u5802",
    townhall: "\u5E02\u653F\u5385",
    monastery: "\u4FEE\u9053\u9662",
    residenz: "\u738B\u5BAB",
    arsenal: "\u5175\u8425",
    warehouse: "\u4ED3\u5E93",
    hospital: "\u6D4E\u8D2B\u9662",
    guildhall: "\u884C\u4F1A",
    jami: "\u5927\u6E05\u771F\u5BFA",
    masjid: "\u6E05\u771F\u5BFA",
    madrasa: "\u7ECF\u5B66\u9662",
    caravanserai: "\u5BA2\u6808",
    hammam: "\u6D74\u5BA4",
    saray: "\u738B\u5BAB",
    castle: "\u57CE\u5821"
  };
  function institutions(c, fort, blocks) {
    const { CP, p, M, site, input } = c, cul = p.axes.culture, P2 = input.city.population, R = rng(hash32(p.seed, "inst"));
    const out = [], taken = /* @__PURE__ */ new Set();
    const cen = (b) => centroidOf(b.poly);
    const free = (b) => !b.village && !b.role && !b.estateMember && b.kind === BLOCK_KIND.res;
    const walled = fort && fort.wall !== "open" && fort.wall !== "ring";
    const inTown = (b) => !walled || fort.inside(...cen(b));
    const gates = fort && fort.gates && fort.gates.length ? fort.gates : [];
    const dGate = (x, y) => gates.reduce((d, gg) => Math.min(d, Math.hypot(gg.x - x, gg.y - y)), 1e9);
    const dWall = (x, y) => walled ? fort.dWall(x, y, 400) : Math.max(0, c.builtR - Math.hypot(x - M[0], y - M[1]));
    const dWater = (x, y) => Math.max(0, site.fine ? site.fbil(site.fine.wd, x, y) : site.riverDist(x, y, 600));
    const dMkt = (x, y) => Math.hypot(x - M[0], y - M[1]);
    const small = P2 < 1e4;
    const fitParcel = small || CP.kind === "pass";
    const lots = fitParcel ? blocks.filter((b) => !b.village && inTown(b)) : [];
    const reserved = lots.filter((b) => b.kind === BLOCK_KIND.civic || b.kind === BLOCK_KIND.market);
    const civicShare = CP.kind === "pass" ? 0.4 : 0.18;
    let budget = fitParcel ? lots.reduce((sum, b) => sum + b.area, 0) * civicShare - reserved.reduce((sum, b) => sum + b.area, 0) : Infinity;
    const serviceCount = CP.kind === "pass" ? 1 + Number(p.garrison >= 380) + Number(p.garrison >= 1200) + Number(p.garrison >= 2500) : P2 < 4500 ? 2 : 3;
    let slots = fitParcel ? serviceCount - reserved.length : Infinity;
    const south = fort && fort.frame ? [-fort.frame.uy, fort.frame.ux] : [0, 1];
    const qa = (hash32(p.seed, "qibla") & 1023) / 1024 * Math.PI * 2, qibla = [Math.cos(qa), Math.sin(qa)];
    const ROLE_MAX = {
      guildhall: 5e3,
      guild: 6e3,
      masjid: 5e3,
      hammam: 3500,
      shrine: 7e3,
      church: 7e3,
      warehouse: 9e3,
      townhall: 8e3,
      madrasa: 1e4,
      academy: 12e3,
      daoist: 14e3,
      cathedral: 24e3,
      temple: 26e3,
      jami: 22e3,
      monastery: 32e3,
      buddhist: 3e4,
      barracks: 24e3,
      arsenal: 24e3,
      granary: 16e3,
      caravanserai: 14e3,
      hospital: 16e3
    };
    const place = (role, n, score, opt = {}) => {
      const placed = [];
      for (let k = 0; k < n; k++) {
        if (slots <= 0 || budget <= 0) break;
        let best = null;
        for (const relax of [1, 2.5]) {
          const maxA = (opt.maxA || ROLE_MAX[role] || 4e5) * relax;
          for (const b of blocks) {
            if (!free(b) || taken.has(b) || opt.inside !== false && !inTown(b)) continue;
            const minA = opt.minA || 1500;
            const parcelCap = Math.min(budget, Math.max(650, P2 * (CP.kind === "pass" ? 1.25 : 0.65)), maxA);
            const parcel = fitParcel ? planFrontage(b, minA, parcelCap, site) || (CP.kind === "pass" ? passFrontage(b, minA, parcelCap, site) : null) : null;
            if (fitParcel && !parcel) continue;
            const lot = parcel ? parcel.lot : b;
            if (lot.area < minA || lot.area > Math.max(maxA, minA * 1.5)) continue;
            const [x, y] = cen(lot);
            if (placed.some((q) => Math.hypot(q[0] - x, q[1] - y) < (opt.sep || 0))) continue;
            if (opt.sepAll && out.some((o) => Math.hypot(o.x - x, o.y - y) < opt.sepAll)) continue;
            const s0 = score(x, y, lot);
            if (!isFinite(s0)) continue;
            const s = s0 + R() * (opt.jit || 30);
            if (!best || s < best.s) best = { s, b, x, y, parcel };
          }
          if (best) break;
        }
        if (!best) break;
        if (best.parcel) best.b = commitFrontage(blocks, best.b, best.parcel);
        best.b.kind = BLOCK_KIND.civic;
        budget -= best.b.area;
        slots--;
        best.b.role = role;
        if (opt.text) best.b.kitPurpose = opt.text;
        best.b.front = opt.front ? opt.front(best.x, best.y) : null;
        taken.add(best.b);
        placed.push([best.x, best.y]);
        out.push({ role, x: best.x, y: best.y, text: opt.text, label: opt.label !== false && (opt.label === "all" || k === 0) });
      }
    };
    const toward = (tx, ty) => (x, y) => {
      const dx = tx - x, dy = ty - y, L = Math.hypot(dx, dy) || 1;
      return [dx / L, dy / L];
    };
    for (const b of blocks) if (b.role && !b.front) {
      if (cul === "east") b.front = south;
      else if (b.role === "castle") b.front = toward(M[0], M[1])(...cen(b));
    }
    const big = CP.kind === "capital" ? 1.6 : CP.kind === "seat" ? 1.2 : 1;
    const nR = (per, cap, min = 0) => Math.max(min, Math.min(cap, Math.round(P2 / per * (0.8 + 0.4 * R()))));
    if (CP.kind === "pass") {
      const march = fort?.passPlan?.street || [M], muster = march[Math.floor(march.length / 2)];
      const front = toward(...muster);
      const central = (x, y, b) => Math.hypot(x - muster[0], y - muster[1]) + b.area / 100;
      place("barracks", 1, central, { minA: p.capacity < 220 ? 130 : 240, maxA: Math.max(360, Math.min(1800, P2 * 0.85)), front, text: "\u8425\u623F" });
      if (p.garrison >= 380) place(
        "yamen",
        1,
        (x, y, b) => dGate(x, y) + b.area / 100,
        { minA: 210, maxA: Math.min(2100, 480 + p.garrison * 0.24), front, text: "\u5173\u7F72" }
      );
      if (p.garrison >= 1200) place(
        cul === "east" ? "granary" : "warehouse",
        1,
        (x, y, b) => dGate(x, y) * 0.5 + central(x, y, b) * 0.28,
        { minA: 260, maxA: Math.min(3200, 500 + p.capacity * 0.45), front, text: "\u8F6C\u8FD0\u4ED3" }
      );
      if (p.garrison >= 2500 && input.roads.some((r) => r.cls === "trunk" || r.cls === "regional")) {
        place(
          "caravanserai",
          1,
          (x, y, b) => dGate(x, y) + b.area / 150,
          { minA: 380, maxA: 2600, front, text: cul === "east" ? "\u9A7F\u9662" : "\u5546\u65C5\u5BA2\u6808" }
        );
      }
      return out.map((o) => ({ role: o.role, text: o.text, x: o.x, y: o.y, kind: "landmark" }));
    }
    if (small) {
      const central = (x, y, b) => dMkt(x, y) + b.area / 80;
      if (CP.kind === "fort") place(cul === "east" ? "barracks" : "arsenal", 1, central, { minA: 380 });
      else if (CP.republic && !CP.seat && (CP.kind === "seat" || P2 >= 4500)) place("townhall", 1, central, { minA: 380 });
      else if (CP.kind === "seat" && cul === "east") place("yamen", 1, central, { minA: 380, front: () => south });
      else if (CP.portCity && P2 >= 4500) place(cul === "east" ? "granary" : "warehouse", 1, (x, y) => dWater(x, y), { minA: 350 });
      if (P2 >= 4500) place(cul === "east" ? "shrine" : cul === "west" ? "church" : "masjid", 1, central, { minA: 380, sepAll: 70 });
      return out.map((o) => ({ role: o.role, text: o.text || ROLE_LABEL[o.role], x: o.x, y: o.y, kind: "landmark" }));
    }
    if (CP.kind === "fort") {
      place(cul === "west" ? "arsenal" : cul === "east" ? "barracks" : "arsenal", 1 + (P2 > 4e3 ? 1 : 0), (x, y) => dGate(x, y) * 0.3 + dMkt(x, y) * 0.2, { minA: 900, sep: 120 });
      place(cul === "west" ? "warehouse" : "granary", 1, (x, y) => dWall(x, y), { minA: 700 });
      if (cul === "east") place("shrine", 1, (x, y) => dMkt(x, y), { minA: 600, label: false });
      else if (cul === "west") place("church", 1, (x, y) => dMkt(x, y), { minA: 600, label: false, front: () => [-1, 0] });
      else place("masjid", 1, (x, y) => dMkt(x, y), { minA: 500, label: false, front: () => qibla });
    } else if (cul === "east") {
      const planned = !!(fort && fort.frame);
      if (CP.portGate) {
        const pg = CP.portGate, inPort = (x, y) => walled && !fort.inside(x, y) && Math.hypot(x - pg.x, y - pg.y) < 900;
        place("shrine", 1, (x, y) => inPort(x, y) ? dWater(x, y) + Math.hypot(x - pg.x, y - pg.y) * 0.15 : Infinity, { inside: false, minA: 500, maxA: 7e3, front: () => south, text: "\u5929\u540E\u5BAB", jit: 8 });
        place("yamen", 1, (x, y) => inPort(x, y) ? Math.hypot(x - pg.x, y - pg.y) + dWater(x, y) * 0.3 : Infinity, { inside: false, minA: 700, maxA: 8e3, front: () => south, text: "\u5E02\u8236\u53F8", sepAll: 40, jit: 8 });
        if (P2 > 8e3) place("granary", P2 > 5e4 ? 3 : 2, (x, y) => inPort(x, y) ? dWater(x, y) : Infinity, { inside: false, minA: 900, maxA: 9e3, sep: 90, sepAll: 30, front: () => south, text: "\u6808\u623F", label: false, jit: 8 });
      }
      const gr = CP.kind === "capital" ? CP.grade || 2 : 0;
      if (!CP.seat && !blocks.some((b) => b.role === "yamen")) place("yamen", 1, (x, y) => dMkt(x, y), { minA: 1500, maxA: 8e3, front: () => south });
      if (CP.seat === "palace" && gr === 3 && !planned) {
        place("temple", 1, (x, y) => Math.abs(dMkt(x, y) - 220) - Math.max(0, x - M[0]) * 0.2, { minA: 5e3, front: () => south, sepAll: 120, text: "\u592A\u5E99" });
        place("shrine", 1, (x, y) => Math.abs(dMkt(x, y) - 220) - Math.max(0, M[0] - x) * 0.2, { minA: 5e3, front: () => south, sepAll: 120, text: "\u793E\u7A37\u575B" });
      }
      if (!planned) {
        place("temple", 1, (x, y) => Math.abs(dMkt(x, y) - c.builtR * 0.35), { minA: 3e3, front: () => south, sepAll: 150 });
        place("shrine", 1, (x, y) => Math.abs(dMkt(x, y) - c.builtR * 0.3), { minA: 2e3, front: () => south, sepAll: 150 });
      }
      place("buddhist", nR(16e3, 8, 1), (x, y) => Math.abs(dWall(x, y) - 140) * 0.6 + dMkt(x, y) * 0.1, { minA: 3500, sep: 600, sepAll: 180, front: () => south });
      if (P2 > 2e4) place("daoist", 1, (x, y) => Math.abs(dMkt(x, y) - c.builtR * 0.5), { minA: 2500, sepAll: 200, front: () => south });
      if (P2 > 5e3) place("granary", nR(4e4, 3, 1), (x, y) => dWall(x, y) + (dWater(x, y) < 300 ? -80 : 0), { minA: 3e3, sep: 500, front: () => south });
      if (walled && P2 > 8e3 || CP.kind === "capital") place("barracks", nR(6e4, 3, 1), (x, y) => dGate(x, y) * 0.6 + dWall(x, y) * 0.5, { minA: 5e3, sep: 500, sepAll: 120, front: () => south });
      if (P2 > 12e3) place("academy", nR(5e4, 3, 1), (x, y) => Math.abs(dMkt(x, y) - c.builtR * 0.55), { minA: 2500, sep: 500, sepAll: 150, front: () => south });
      if (P2 > 25e3) place("guild", nR(3e4, 5, 1), (x, y) => dMkt(x, y), { minA: 1500, sep: 220, sepAll: 90, label: false, front: () => south });
    } else if (cul === "west") {
      const mainR = P2 > 8e3 ? "cathedral" : "church";
      place(mainR, 1, (x, y) => dMkt(x, y), { minA: 2500, sepAll: 0, front: () => [-1, 0], jit: 5 });
      place("church", nR(9e3 / big, 14, 0), (x, y) => -Math.min(dMkt(x, y), 900) * 0.2 + Math.abs(dMkt(x, y) - c.builtR * 0.55) * 0.3, { minA: 1500, sep: 420, sepAll: 160, label: false, front: () => [-1, 0] });
      if (P2 > 1e4) place("monastery", Math.min(4, 1 + Math.floor(P2 / 5e4)), (x, y) => dWall(x, y) * 0.8 + 200 - Math.min(400, dMkt(x, y)) * 0.3, { minA: 6e3, sep: 700, sepAll: 200, front: () => [-1, 0] });
      const grW = CP.kind === "capital" ? CP.grade || 2 : 0;
      if (grW === 3) {
        place("arsenal", 1, (x, y) => dGate(x, y) * 0.5 + dWall(x, y) * 0.6, { minA: 4e3, sep: 600, sepAll: 150 });
        place("hospital", 1, (x, y) => dWall(x, y) + 80, { minA: 3e3, sepAll: 150 });
        place("monastery", 2, (x, y) => dWall(x, y) * 0.8 + 200 - Math.min(400, dMkt(x, y)) * 0.3, { minA: 6e3, sep: 500, sepAll: 200, front: () => [-1, 0], label: false });
      }
      if (walled && P2 > 15e3 || CP.kind === "capital") place("arsenal", nR(7e4, 3, 1), (x, y) => dGate(x, y) * 0.5 + dWall(x, y) * 0.6, { minA: 4e3, sep: 600, sepAll: 150 });
      if (P2 > 8e3) place("warehouse", nR(3e4, 4, 1), (x, y) => Math.min(dWater(x, y), dGate(x, y) * 1.5), { minA: 1500, sep: 300, sepAll: 80, label: false, front: () => null });
      if (P2 > 3e4) place("hospital", 1, (x, y) => dWall(x, y) + 80, { minA: 3e3, sepAll: 150 });
      if (P2 > 2e4) place("guildhall", nR(3e4, 5, 1), (x, y) => dMkt(x, y), { minA: 900, sep: 160, sepAll: 70, label: false, front: toward(M[0], M[1]) });
    } else {
      place("jami", 1, (x, y) => dMkt(x, y), { minA: 3e3, front: () => qibla, jit: 5 });
      place("masjid", nR(7e3, 16, 0), (x, y) => Math.abs(dMkt(x, y) - c.builtR * 0.5) * 0.4, { minA: 700, sep: 320, sepAll: 90, label: false, front: () => qibla });
      if (P2 > 12e3) place("madrasa", nR(4e4, 4, 1), (x, y) => dMkt(x, y) * 0.6, { minA: 2e3, sep: 300, sepAll: 100, label: false, front: toward(M[0], M[1]) });
      if (P2 > 5e3) place("caravanserai", nR(3e4, 5, 1), (x, y) => dGate(x, y) * 0.7 + (walled ? 0 : dMkt(x, y) * 0.2), { minA: 2500, sep: 350, sepAll: 100, inside: false, front: () => null });
      if (P2 > 6e3) place("hammam", nR(12e3, 7, 1), (x, y) => Math.abs(dMkt(x, y) - c.builtR * 0.3), { minA: 600, sep: 300, sepAll: 70, label: false, front: () => qibla });
      if (walled && P2 > 2e4) place("arsenal", 1, (x, y) => dGate(x, y) * 0.5 + dWall(x, y) * 0.5, { minA: 3e3, sepAll: 150 });
    }
    if (CP.republic && !CP.seat) place("townhall", 1, (x, y) => dMkt(x, y), { minA: 900, front: toward(M[0], M[1]), jit: 5 });
    return out.filter((o) => o.label).map((o) => ({ text: o.text || ROLE_LABEL[o.role], x: o.x, y: o.y, kind: "landmark", role: o.role }));
  }
  function instFrame(c, poly, front) {
    const ob = obb(poly);
    if (!ob) return null;
    const m = poly.length / 2;
    let cx = 0, cy = 0;
    for (let i = 0; i < poly.length; i += 2) {
      cx += poly[i] / m;
      cy += poly[i + 1] / m;
    }
    const cands = [];
    const axes4 = [[ob.ux, ob.uy], [-ob.ux, -ob.uy], [-ob.uy, ob.ux], [ob.uy, -ob.ux]];
    if (front) {
      cands.push({ f: front, pen: 1 });
      const sovereign = c.b?.estateMember || c.b?.role === "palace" || c.b?.role === "castle";
      for (const a of sovereign ? [] : axes4) {
        const dot = a[0] * front[0] + a[1] * front[1];
        if (dot > 0.3) cands.push({ f: a, pen: 0.75 + 0.2 * dot });
      }
    } else cands.push({ f: [-ob.uy, ob.ux], pen: 1 });
    let best = null;
    const inside = (x, y) => pointInPoly(x, y, poly);
    const castle = c.b?.role === "castle";
    const narrowSeat = (castle || c.b?.role === "palace") && c.b.entry && Math.abs(area(poly)) < 1200;
    const minHalf = narrowSeat ? 2.5 : castle ? 4 : 6;
    const setback = narrowSeat ? 0.5 : castle ? 2 : 3;
    for (const cd of cands) {
      const [fx, fy] = cd.f, rx = -fy, ry = fx;
      let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
      for (let i = 0; i < poly.length; i += 2) {
        const a = (poly[i] - cx) * rx + (poly[i + 1] - cy) * ry, b = (poly[i] - cx) * fx + (poly[i + 1] - cy) * fy;
        a0 = Math.min(a0, a);
        a1 = Math.max(a1, a);
        b0 = Math.min(b0, b);
        b1 = Math.max(b1, b);
      }
      const HA = (a1 - a0) / 2, HB = (b1 - b0) / 2, ac0 = (a0 + a1) / 2, bc0 = (b0 + b1) / 2;
      for (let sa = 0.95; sa > 0.25; sa *= 0.9) for (const asp of [1, 0.8, 1.25]) {
        const ha = HA * sa * Math.min(1, asp) - setback, hb = HB * sa * Math.min(1, 1 / asp) - setback;
        if (ha < minHalf || hb < minHalf) continue;
        const sc = 4 * ha * hb * cd.pen;
        if (best && sc <= best.sc) continue;
        for (let oj = -2; oj <= 2; oj++) for (let oi = -2; oi <= 2; oi++) {
          const ac = ac0 + oi * HA * 0.12, bc = bc0 + oj * HB * 0.12;
          let ok = true;
          for (let t = 0; t < 16 && ok; t++) {
            const ua = t < 4 ? -1 + t * 0.5 : t < 8 ? 1 : t < 12 ? 1 - (t - 8) * 0.5 : -1, ub = t < 4 ? -1 : t < 8 ? -1 + (t - 4) * 0.5 : t < 12 ? 1 : 1 - (t - 12) * 0.5;
            if (!inside(cx + rx * (ac + ua * ha) + fx * (bc + ub * hb), cy + ry * (ac + ua * ha) + fy * (bc + ub * hb))) ok = false;
          }
          if (ok) {
            best = { sc, F: { ox: cx + rx * (ac - ha) + fx * (bc - hb), oy: cy + ry * (ac - ha) + fy * (bc - hb), rx, ry, fx, fy, W: ha * 2, D: hb * 2 } };
            break;
          }
        }
        if (best && best.sc >= sc) break;
      }
    }
    if (!best) return null;
    const F = best.F;
    F.P = (a, b) => [F.ox + F.rx * a * F.W + F.fx * b * F.D, F.oy + F.ry * a * F.W + F.fy * b * F.D];
    F.RM = (ac, bc, w, d) => {
      w = Math.min(w, F.W);
      d = Math.min(d, F.D);
      const [x, y] = F.P(ac, bc), hw = w / 2, hd = d / 2;
      return [x - F.rx * hw - F.fx * hd, y - F.ry * hw - F.fy * hd, x + F.rx * hw - F.fx * hd, y + F.ry * hw - F.fy * hd, x + F.rx * hw + F.fx * hd, y + F.ry * hw + F.fy * hd, x - F.rx * hw + F.fx * hd, y - F.ry * hw + F.fy * hd];
    };
    F.R = (a0_, a1_, b0_, b1_) => [...F.P(a0_, b0_), ...F.P(a1_, b0_), ...F.P(a1_, b1_), ...F.P(a0_, b1_)];
    return F;
  }
  function strongholdPlan(block, poly, wood) {
    const layout = strongholdCore(block, poly, wood);
    return layout && (block.stronghold === "keep" ? layout : finishFortWard(layout, block, poly, wood));
  }
  // ---- 真实堡垒原型的内部布局：军堡、墩堡、罗马营堡、四边形城堡、方堡、土丘外庭堡 ----
  function archetypeCourt(block, F0, wood, K) {
    const kind = block.stronghold, { W: W2, D } = F0, { roof2, yard, walls } = K;
    if (!["junbao", "post", "castrum", "castle", "qasr", "motte"].includes(kind)) return false;
    // 同一形制按堡而异：左右镜像
    const F = hash32(Math.round(block.area), block.capacity | 0, 7) & 1 ? F0 : { ...F0, P: (a, b) => F0.P(1 - a, b), R: (a0, a1, b0, b1) => F0.R(1 - a1, 1 - a0, b0, b1), RM: (ac, bc, w, d) => F0.RM(1 - ac, bc, w, d) };
    const east = block.culture === "east", mid = block.culture === "mideast", cap = block.capacity || 300;
    const stone = wood ? 3 : 15, tile = east ? 2 : mid ? 12 : 4;
    const u = (m) => m / W2, v = (m) => m / D;
    const box = (a0, a1, b0, b1, kind2, tone, h, axis) => {
      if ((a1 - a0) * W2 < 3 || (b1 - b0) * D < 3) return;
      roof2(F.R(a0, a1, b0, b1), kind2, tone, h, axis ?? ((a1 - a0) * W2 >= (b1 - b0) * D ? 0 : 1));
    };
    // 一排排房：沿 u 方向排列，每栋 len×dep 米，排与排之间留 alley 米
    const rows = (a0, a1, b0, b1, len, dep, alley, kind2, tone, h, alongV = false) => {
      if (alongV) {
        const span = (b1 - b0) * D, wide = (a1 - a0) * W2;
        const n = Math.max(1, Math.floor((wide + alley) / (dep + alley)));
        const k = Math.max(1, Math.floor((span + 2) / (len + 2))), L = (span - (k - 1) * 2) / k;
        for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
          const x0 = a0 + u(i * (dep + alley)), y0 = b0 + v(j * (L + 2));
          if (x0 + u(dep) > a1 + 1e-6) continue;
          box(x0, x0 + u(dep), y0, y0 + v(L), kind2, tone, h, 1);
        }
        return;
      }
      const span = (a1 - a0) * W2, deep = (b1 - b0) * D;
      const n = Math.max(1, Math.floor((deep + alley) / (dep + alley)));
      const k = Math.max(1, Math.floor((span + 2) / (len + 2))), L = (span - (k - 1) * 2) / k;
      for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
        const y0 = b0 + v(i * (dep + alley)), x0 = a0 + u(j * (L + 2));
        if (y0 + v(dep) > b1 + 1e-6) continue;
        box(x0, x0 + u(L), y0, y0 + v(dep), kind2, tone, h, 0);
      }
    };
    const fenceRect = (a0, a1, b0, b1, gapAt) => {
      const P0 = F.P(a0, b0), P1 = F.P(a1, b0), P2 = F.P(a1, b1), P3 = F.P(a0, b1);
      walls.push([...P0, ...P1], [...P1, ...P2], [...P3, ...P0]);
      if (gapAt === void 0) walls.push([...P2, ...P3]);
      else {
        const g0 = F.P(gapAt - u(2.5), b1), g1 = F.P(gapAt + u(2.5), b1);
        walls.push([...P3, ...g0], [...g1, ...P2]);
      }
    };
    const disk = (cu, cv, r, kind2) => {
      const n = 6;
      for (let i = 0; i < n; i++) {
        const t0 = -1 + 2 * i / n, t1 = -1 + 2 * (i + 1) / n, w0 = Math.sqrt(Math.max(0, 1 - t0 * t0)) * r, w1 = Math.sqrt(Math.max(0, 1 - t1 * t1)) * r;
        yard([...F.P(cu - u(w0), cv + v(t0 * r)), ...F.P(cu + u(w0), cv + v(t0 * r)), ...F.P(cu + u(w1), cv + v(t1 * r)), ...F.P(cu - u(w1), cv + v(t1 * r))], kind2);
      }
    };
    const ring = (cu, cv, r, gapAngle) => {
      const n = Math.max(12, Math.round(r * 1.2));
      for (let k = 0; k < n; k++) {
        const a0 = k / n * 6.2832, a1 = (k + 1) / n * 6.2832, mid2 = (a0 + a1) / 2;
        if (gapAngle !== void 0 && Math.abs(Math.atan2(Math.sin(mid2 - gapAngle), Math.cos(mid2 - gapAngle))) < 0.35) continue;
        walls.push([...F.P(cu + u(Math.cos(a0) * r), cv + v(Math.sin(a0) * r)), ...F.P(cu + u(Math.cos(a1) * r), cv + v(Math.sin(a1) * r))]);
      }
    };
    const street = (a0, a1, b0, b1) => yard(F.R(a0, a1, b0, b1), 5);
    if (kind === "junbao") {
      // 明清军堡三种街制：丁字街（守备署居后）、十字街（街心鼓楼）、一字街（直街尽头是衙署）
      const hv = hash32(block.capacity | 0, Math.round(block.area), block.id) >>> 0, form = Math.min(W2, D) >= 150 ? 1 : hv % 3;
      const sw = Math.min(5, W2 * 0.035), tv = form === 1 ? 0.5 : 0.44;
      const hqBox = (hq) => {
        const hw = hq[1] - hq[0], hd = hq[3] - hq[2];
        fenceRect(hq[0], hq[1], hq[2], hq[3], (hq[0] + hq[1]) / 2);
        box(hq[0] + hw * 0.18, hq[1] - hw * 0.18, hq[2] + hd * 0.1, hq[2] + hd * 0.1 + Math.min(hd * 0.34, v(13)), ROOF.hip, tile, 4, 0);
        box(hq[0] + hw * 0.06, hq[0] + hw * 0.24, hq[2] + hd * 0.5, hq[3] - hd * 0.08, ROOF.gable, tile, 2, 1);
        box(hq[1] - hw * 0.24, hq[1] - hw * 0.06, hq[2] + hd * 0.5, hq[3] - hd * 0.08, ROOF.gable, tile, 2, 1);
        yard(F.R(hq[0] + hw * 0.28, hq[1] - hw * 0.28, hq[2] + hd * 0.48, hq[3] - hd * 0.04), 5);
      };
      const gateL = 0.5 - u(sw) - 0.03, gateR = 0.5 + u(sw) + 0.03;
      if (form === 2) {
        const hqv = 0.3;
        street(0.5 - u(sw), 0.5 + u(sw), hqv, 0.985);
        hqBox([0.32, 0.68, 0.04, hqv - 0.02]);
        rows(0.05, gateL, 0.06, 0.62, 30, 7.5, 6, ROOF.gable, tile, 2, true);
        rows(gateR, 0.95, 0.34, 0.95, 30, 7.5, 6, ROOF.gable, tile, 2, true);
        rows(0.72, 0.95, 0.05, 0.3, 12, 12, 4, ROOF.hip, stone, 3);
        yard(F.R(0.06, gateL, 0.67, 0.95), 7);
        box(0.06, 0.06 + u(10), 0.67, 0.67 + v(7), ROOF.hip, tile, 3, 0);
        box(gateR, gateR + u(9), 0.97 - v(9), 0.97, ROOF.hip, 13, 3, 0);
        return true;
      }
      street(0.5 - u(sw), 0.5 + u(sw), tv - v(sw), 0.985);
      street(0.04, 0.96, tv - v(sw), tv + v(sw));
      if (form === 1) street(0.5 - u(sw * 0.8), 0.5 + u(sw * 0.8), 0.03, tv);
      const back1 = tv - v(sw) - 0.03, front0 = tv + v(sw) + 0.03;
      const hq = form === 1 ? [gateR, 0.95, 0.05, back1] : [0.3, 0.7, 0.05, back1];
      hqBox(hq);
      yard(F.R(0.06, gateL, front0 + v(9), 0.95), 7);
      box(0.06 + (gateL - 0.06) * 0.25, gateL - (gateL - 0.06) * 0.25, front0, front0 + v(7), ROOF.hip, tile, 3, 0);
      rows(gateR, 0.95, front0, 0.95, 24, 7.5, 6, ROOF.gable, tile, 2);
      box(gateR, gateR + u(9), 0.97 - v(9), 0.97, ROOF.hip, 13, 3, 0);
      if (form === 1) {
        rows(0.05, gateL, 0.05, back1 - 0.16, 24, 7.5, 6, ROOF.gable, tile, 2);
        rows(0.05, gateL, back1 - 0.13, back1, 12, 12, 4, ROOF.hip, stone, 3);
      } else {
        rows(0.05, hq[0] - 0.03, 0.05, back1, 12, 12, 4, ROOF.hip, stone, 3);
        rows(hq[1] + 0.03, 0.95, 0.05, back1, 22, 7.5, 6, ROOF.gable, tile, 2);
      }
      if (form === 1 || cap >= 900) roof2(F.RM(0.5, tv, 11, 11), ROOF.tower, east ? 13 : stone, 6);
      return true;
    }
    if (kind === "post") {
      // 墩堡：烽墩、靠墙兵房、小院
      const s2 = Math.min(13, W2 * 0.3, D * 0.3);
      roof2(F.RM(0.78, 0.22, s2, s2), ROOF.tower, stone, 7);
      rows(0.05, 0.05 + u(Math.min(8, W2 * 0.2)), 0.08, 0.82, 12, Math.min(8, W2 * 0.2), 2, mid ? ROOF.flat : ROOF.gable, tile, 2, true);
      box(0.3, 0.6, 0.05, 0.05 + v(Math.min(8, D * 0.2)), mid ? ROOF.flat : ROOF.hip, tile, 3, 0);
      yard(F.R(0.3, 0.92, 0.42, 0.9), 7);
      street(0.5 - u(2), 0.5 + u(2), 0.6, 0.99);
      return true;
    }
    if (kind === "castrum") {
      // 罗马营堡：正门大道直通司令部，横街分前后，前部两侧成对长条营房，后部粮仓、司令官宅
      const tv = 0.44, sw = Math.min(5, W2 * 0.03);
      street(0.5 - u(sw), 0.5 + u(sw), tv, 0.985);
      street(0.04, 0.96, tv - v(sw), tv + v(sw));
      const pr = [0.38, 0.62, 0.07, tv - v(sw) - 0.025], pw = pr[1] - pr[0], pd = pr[3] - pr[2], th = Math.min(7, pw * W2 * 0.22);
      box(pr[0], pr[1], pr[2], pr[2] + v(th * 1.4), ROOF.gable, stone, 4, 0);
      box(pr[0], pr[0] + u(th), pr[2] + v(th * 1.4), pr[3], ROOF.gable, stone, 2, 1);
      box(pr[1] - u(th), pr[1], pr[2] + v(th * 1.4), pr[3], ROOF.gable, stone, 2, 1);
      box(pr[0] + u(th), pr[0] + pw * 0.4, pr[3] - v(th), pr[3], ROOF.gable, stone, 2, 0);
      box(pr[1] - pw * 0.4, pr[1] - u(th), pr[3] - v(th), pr[3], ROOF.gable, stone, 2, 0);
      yard(F.R(pr[0] + u(th), pr[1] - u(th), pr[2] + v(th * 1.4), pr[3] - v(th)), 5);
      box(0.65, 0.84, 0.08, tv - v(sw) - 0.04, ROOF.hip, 2, 3, 0);
      rows(0.18, 0.35, 0.08, tv - v(sw) - 0.04, 40, Math.min(9, W2 * 0.05), 5, ROOF.gable, stone, 3, true);
      for (const [a0, a1] of [[0.05, 0.5 - u(sw) - 0.03], [0.5 + u(sw) + 0.03, 0.95]]) rows(a0, a1, tv + v(sw) + 0.03, 0.95, 60, Math.min(8, W2 * 0.045), 6, ROOF.gable, 4, 2, true);
      return true;
    }
    if (kind === "castle") {
      // 四边形城堡：内庭开阔，大厅靠后墙，主塔守后角，礼拜堂、厨房、马厩沿内墙
      const t = Math.max(8, Math.min(12, Math.min(W2, D) * 0.13));
      yard(F.R(0.2, 0.8, 0.22, 0.84), 7);
      box(0.24, 0.74, 0.04, 0.04 + v(t), ROOF.gable, stone, 4, 0);
      const keep = Math.max(12, Math.min(24, Math.min(W2, D) * 0.24));
      roof2(F.RM(0.04 + u(keep / 2), 0.04 + v(keep / 2), keep, keep), ROOF.tower, stone, 8);
      box(0.8, 0.96, 0.06, 0.06 + v(Math.min(18, D * 0.22)), ROOF.gable, 2, 3, 1);
      box(0.04, 0.04 + u(t), 0.04 + v(keep) + 0.03, 0.7, ROOF.gable, 4, 2, 1);
      box(0.96 - u(t), 0.96, 0.4, 0.86, ROOF.shed, 4, 2, 1);
      box(0.06, 0.4, 0.96 - v(t * 0.8), 0.96, ROOF.gable, 4, 2, 0);
      box(0.6, 0.94, 0.96 - v(t * 0.8), 0.96, ROOF.gable, 4, 2, 0);
      yard(F.RM(0.55, 0.5, 3.4, 3.4), 4);
      street(0.47, 0.53, 0.8, 0.985);
      return true;
    }
    if (kind === "qasr") {
      // 方堡：房间一圈贴四墙，围出中庭；中庭蓄水池，后侧小礼拜室
      const dr = Math.max(6, Math.min(9, Math.min(W2, D) * 0.12)), du = u(dr), dv = v(dr), m0 = 0.03;
      rows(m0, 1 - m0, m0, m0 + dv, 8, dr, 0, ROOF.flat, 12, 2);
      rows(m0, m0 + du, m0 + dv, 1 - m0 - dv, 8, dr, 0, ROOF.flat, 12, 2, true);
      rows(1 - m0 - du, 1 - m0, m0 + dv, 1 - m0 - dv, 8, dr, 0, ROOF.flat, 12, 2, true);
      rows(m0, 0.5 - u(4), 1 - m0 - dv, 1 - m0, 8, dr, 0, ROOF.flat, 12, 2);
      rows(0.5 + u(4), 1 - m0, 1 - m0 - dv, 1 - m0, 8, dr, 0, ROOF.flat, 12, 2);
      yard(F.R(m0 + du, 1 - m0 - du, m0 + dv, 1 - m0 - dv), 7);
      roof2(F.RM(0.5, m0 + dv + v(6), Math.min(11, W2 * 0.18), Math.min(11, D * 0.18)), ROOF.dome, 12, 4);
      yard(F.RM(0.5, 0.58, Math.min(9, W2 * 0.14), Math.min(9, D * 0.14)), 4);
      street(0.5 - u(2.5), 0.5 + u(2.5), 0.66, 0.99);
      if (Math.min(W2, D) >= 110) rows(0.2, 0.36, 0.3, 0.75, 14, 9, 5, ROOF.flat, 12, 2, true), rows(0.64, 0.8, 0.3, 0.75, 14, 9, 5, ROOF.flat, 12, 2, true);
      return true;
    }
    if (kind === "motte") {
      // 土丘外庭堡：后部土丘（圆台）+ 丘顶木塔与环栅；外庭里大厅、马厩与仆役屋
      const r = Math.max(10, Math.min(22, Math.min(W2, D) * 0.2)), cu = 0.5, cv = 0.06 + v(r);
      disk(cu, cv, r + 4, 4);
      disk(cu, cv, r, 7);
      ring(cu, cv, r * 0.82, Math.PI / 2);
      roof2(F.RM(cu, cv, r * 0.75, r * 0.75), ROOF.tower, 3, 7);
      street(0.48, 0.52, cv + v(r) - 0.01, cv + v(r + 6));
      box(0.14, 0.46, cv + v(r + 9), cv + v(r + 9) + v(10), ROOF.gable, 3, 3, 0);
      box(0.6, 0.88, cv + v(r + 8), cv + v(r + 8) + v(8), ROOF.shed, 3, 2, 0);
      rows(0.12, 0.88, 0.8, 0.94, 10, 7, 4, ROOF.gable, 3, 2);
      yard(F.R(0.2, 0.8, cv + v(r + 21), 0.78), 7);
      street(0.47, 0.53, 0.78, 0.985);
      return true;
    }
    return false;
  }
  function strongholdCore(block, poly, wood) {
    const F = instFrame({ b: block }, poly, block.front || null);
    if (!F) return null;
    if (block.stronghold === "keep") return watchCourt(F, block, poly, wood);
    const { W: W2, D } = F, roofs = [], yards = [], walls = [];
    const imperial = !!block.imperial;
    const roof2 = (poly2, kind, tone, height, axis = 0) => roofs.push({ poly: poly2, kind, tone, height, axis });
    const yard = (poly2, kind) => yards.push({ poly: poly2, kind });
    const divide = (a0, a1, b) => walls.push([...F.P(a0, b), ...F.P(a1, b)]);
    const strip3 = (a0, a1, b0, b1, w, d, kind, tone, height) => {
      const na = Math.max(1, Math.round((a1 - a0) * W2 / w));
      const nb = Math.max(1, Math.round((b1 - b0) * D / d));
      const aw = (a1 - a0) / na, bd = (b1 - b0) / nb;
      const gx = Math.min(aw * 0.14, 3 / W2), gy = Math.min(bd * 0.14, 3 / D);
      for (let i = 0; i < na; i++) for (let j = 0; j < nb; j++) {
        roof2(
          F.R(a0 + i * aw + gx, a0 + (i + 1) * aw - gx, b0 + j * bd + gy, b0 + (j + 1) * bd - gy),
          kind,
          tone,
          height,
          aw * W2 > bd * D ? 0 : 1
        );
      }
    };
    const stone3 = wood ? 3 : 15;
    const archetype = archetypeCourt(block, F, wood, { roof2, yard, divide, strip3, walls, roofs, yards });
    if (archetype) return { roofs, yards, walls };
    if (block.stronghold === "ridge") {
      const size = Math.min(W2 * 0.54, D * 0.18, 34);
      const aperture = Math.min(0.2, 7 / W2);
      roof2(F.RM(0.5, 0.17, size, size), ROOF.tower, stone3, 8);
      for (const [b0, b1] of [[0.33, 0.54], [0.59, 0.93]]) {
        yard(F.R(0.12, 0.88, b0, b1), 7);
        if (W2 >= 24) {
          strip3(0.12, 0.31, b0 + 0.022, b1 - 0.022, 20, 42, ROOF.gable, stone3, 2);
          strip3(0.69, 0.88, b0 + 0.022, b1 - 0.022, 20, 42, ROOF.gable, stone3, 2);
        }
        divide(0.09, 0.5 - aperture, b0 - 0.018);
        divide(0.5 + aperture, 0.91, b0 - 0.018);
      }
      yard(F.R(0.5 - aperture, 0.5 + aperture, 0.28, 0.96), 5);
      return { roofs, yards, walls };
    }
    if (block.stronghold === "rock") {
      const size = Math.min(W2 * 0.37, D * 0.26, 34);
      roof2(F.RM(0.34, 0.29, size, size), ROOF.tower, stone3, 8);
      yard(F.R(0.3, 0.77, 0.47, 0.91), 7);
      if (W2 >= 28 && D >= 28) {
        strip3(0.63, 0.87, 0.15, 0.44, 25, 46, ROOF.hip, stone3, 4);
        strip3(0.12, 0.26, 0.48, 0.84, 16, 40, ROOF.gable, stone3, 2);
        strip3(0.79, 0.91, 0.58, 0.86, 16, 40, ROOF.gable, stone3, 2);
        yard(F.R(0.4, 0.62, 0.88, 0.97), 5);
        if (D >= 100) divide(0.56, 0.9, 0.47);
      }
      return { roofs, yards, walls };
    }
    if (block.stronghold === "bailey" && Math.min(W2, D) >= 48) {
      const size = Math.min(W2 * 0.31, D * 0.29, 36);
      roof2(F.RM(0.64, 0.28, size, size), ROOF.tower, stone3, 8);
      yard(F.R(0.27, 0.76, 0.45, 0.95), 7);
      yard(F.R(0.42, 0.57, 0.49, 0.97), 5);
      strip3(0.1, 0.34, 0.56, 0.85, 22, 43, ROOF.gable, stone3, 2);
      strip3(0.68, 0.91, 0.57, 0.83, 22, 41, ROOF.gable, stone3, 2);
      strip3(0.13, 0.47, 0.16, 0.36, 55, 24, ROOF.hip, stone3, 4);
      if (D >= 100) {
        divide(0.11, 0.4, 0.49);
        divide(0.6, 0.89, 0.49);
        strip3(0.16, 0.31, 0.38, 0.47, 18, 45, ROOF.gable, stone3, 2);
      }
      return { roofs, yards, walls };
    }
    if (block.stronghold === "terrace" && Math.min(W2, D) >= 34) {
      const keep2 = Math.min(31, W2 * 0.27, D * 0.24);
      roof2(F.RM(0.5, 0.23, keep2, keep2), ROOF.tower, stone3, 8);
      yard(F.R(0.3, 0.7, 0.38, 0.61), 7);
      yard(F.R(0.32, 0.68, 0.66, 0.92), 5);
      divide(0.11, 0.43, 0.633);
      divide(0.57, 0.89, 0.633);
      for (const [a0, a1] of [[0.11, 0.27], [0.73, 0.89]]) {
        strip3(a0, a1, 0.24, 0.61, 24, 39, ROOF.hip, wood ? 3 : 8, 3);
        if (D >= 72) strip3(a0, a1, 0.69, 0.87, 23, 40, ROOF.gable, wood ? 3 : 8, 2);
      }
      return { roofs, yards, walls };
    }
    if (block.stronghold === "courtyard" && Math.min(W2, D) >= 34) {
      const keep2 = Math.min(33, W2 * 0.29, D * 0.21);
      roof2(F.RM(0.67, 0.23, keep2, keep2), ROOF.tower, 12, 8);
      yard(F.R(0.3, 0.68, 0.4, 0.79), 7);
      yard(F.R(0.467, 0.533, 0.71, 0.94), 5);
      for (const [a0, a1] of [[0.12, 0.26], [0.72, 0.88]])
        strip3(a0, a1, 0.39, 0.83, 23, 34, ROOF.flat, 12, 2);
      strip3(0.14, 0.45, 0.16, 0.31, 28, 18, ROOF.flat, 12, 3);
      if (D >= 80) yard(F.R(0.41, 0.57, 0.53, 0.64), 4);
      return { roofs, yards, walls };
    }
    const large = Math.min(W2, D) >= 94;
    const keep = Math.min(Math.min(W2, D) * (large ? 0.21 : 0.47), imperial ? 44 : 32);
    yard(F.R(0.1, 0.9, 0.09, 0.94), 7);
    roof2(F.RM(0.5, 0.29, keep, keep), ROOF.tower, stone3, 8);
    if (Math.min(W2, D) >= 26) {
      strip3(0.1, 0.34, 0.6, 0.87, 36, 58, ROOF.gable, stone3, 2);
      strip3(0.66, 0.9, 0.6, 0.87, 36, 58, ROOF.gable, stone3, 2);
    }
    if (large) {
      yard(F.R(0.37, 0.63, 0.49, 0.94), 5);
      divide(0.1, 0.43, 0.55);
      divide(0.57, 0.9, 0.55);
      strip3(0.1, 0.34, 0.12, 0.52, 30, 75, ROOF.gable, stone3, 3);
      strip3(0.66, 0.9, 0.12, 0.52, 30, 75, ROOF.gable, stone3, 3);
      strip3(0.35, 0.65, 0.07, 0.16, 92, 36, ROOF.hip, stone3, 4);
      if (W2 * D >= 65e3) {
        strip3(0.37, 0.63, 0.39, 0.48, 62, 24, ROOF.hip, stone3, 3);
        for (const [a0, a1] of [[0.11, 0.32], [0.68, 0.89]]) yard(F.R(a0, a1, 0.54, 0.58), 6);
      }
    }
    return { roofs, yards, walls };
  }
  function instRole(c, poly, role) {
    const { o, R } = c, b = c.b, wood = c.p.axes.material === "wood";
    if (c.p.regime && c.p.regime !== "cityState" && (role === "yamen" || role === "palace" || role === "castle") && looseSeat(c, poly)) {
      o.civicSurfaces = o.yardKind.map(() => null);
      return true;
    }
    if (b.assembly || b.stronghold || b.role === "castle" || b.role === "palace" || b.role === "palace-wing") {
      const plan2 = b.assembly || b.stronghold && strongholdPlan(b, poly, wood);
      if (!plan2) return true;
      const parts = o.parts.length;
      for (const r of plan2.roofs) {
        const footprint2 = area(r.poly) > 0 ? r.poly : [r.poly[6], r.poly[7], r.poly[4], r.poly[5], r.poly[2], r.poly[3], r.poly[0], r.poly[1]];
        addIn(c, poly, footprint2, r.kind, r.axis, r.tone, r.height);
      }
      if (parts === o.parts.length && !b.assembly?.yards.length) return false;
      pushLot(o, plan2.parcel || poly, role === "castle" || b.role === "palace" || role === "palace-wing" && b.estateUse !== "garden" ? 5 : 2);
      o.civicSurfaces = [];
      const paths = plan2.yards.filter(y => y.estateLink || y.kind === 4 || y.surface === "walk");
      for (const { poly: q, kind, estateLink, streetLink, surface } of plan2.yards) {
        if (!streetLink && !(estateLink && b.estateEntry) && !q.every((value, i) => i % 2 || pointInPoly(value, q[i + 1], poly))) continue;
        if (streetLink) (o.civicStreetLinks ??= []).push(o.yardKind.length);
        o.yards.push(...q);
        o.yardKind.push(kind);
        o.civicSurfaces.push(surface ?? null);
        if (kind === 6) {
          const u = Math.max(1, Math.min(12, Math.floor(Math.hypot(q[2] - q[0], q[3] - q[1]) / 18)));
          const v = Math.max(1, Math.min(12, Math.floor(Math.hypot(q[6] - q[0], q[7] - q[1]) / 22)));
          for (let i = 0; i < u; i++) for (let j = 0; j < v; j++) {
            const a = (i + 0.5) / u, b2 = (j + 0.5) / v;
            const x = q[0] + (q[2] - q[0]) * a + (q[6] - q[0]) * b2, y = q[1] + (q[3] - q[1]) * a + (q[7] - q[1]) * b2;
            if (plan2.roofs.some((r) => pointInPoly(x, y, r.poly)) || paths.some((p) => pointInPoly(x, y, p.poly))) continue;
            tree(c, x, y, 2.1 + R() * 1.6);
          }
        }
      }
      if (plan2.doors) o.doors.push(...plan2.doors);
      for (const wall of plan2.walls) o.walls.push(...wall);
      if (o.parts.length > parts) o.nb++;
      return true;
    }
    const F = instFrame(c, poly, b.front || null);
    if (!F) return false;
    const snap = {};
    for (const k of ["lots", "lotOff", "lotKind", "yards", "yardKind", "walls", "trees", "parts"]) snap[k] = o[k].length;
    const ok = instLayout(c, poly, role, F);
    if (!ok || o.parts.length === snap.parts) {
      for (const k in snap) o[k].length = snap[k];
      return false;
    }
    if (/^(church|cathedral|monastery|buddhist|temple|daoist|academy|palace)$/.test(role)) {
      const [x0, y0, x1, y1] = bboxOf(poly), Ar = Math.abs(area(poly)) - F.W * F.D, k = Math.min(120, Math.round(Ar / 220));
      for (let i = 0, tries = 0; i < k && tries < k * 5; tries++) {
        const x = x0 + R() * (x1 - x0), y = y0 + R() * (y1 - y0);
        if (!pointInPoly(x, y, poly)) continue;
        const u = (x - F.ox) * F.rx + (y - F.oy) * F.ry, v = (x - F.ox) * F.fx + (y - F.oy) * F.fy;
        if (u > -4 && u < F.W + 4 && v > -4 && v < F.D + 4) continue;
        tree(c, x, y, 2.4 + R() * 2.2);
        i++;
      }
    }
    o.civicSurfaces = o.yardKind.map(() => null);
    return true;
  }
  // ---- 松散政体的居住与王庭：毡帐营地、圆屋院落、长屋，以及汗廷斡耳朵 / 酋长厅 ----
  function roundCamp(c, poly) {
    const { o, R, p, st, b } = c, site = st.site, regime = p.fantasy === "sylvan" ? "sylvan" : p.regime;
    const inner = insetEdges(poly, Array(poly.length / 2).fill(3))?.inner;
    if (!inner || Math.abs(area(inner)) < 150) return false;
    const [x0, y0, x1, y1] = bboxOf(inner), dens = Math.max(0.2, Math.min(1, b.density ?? 0.5));
    const placed = [];
    const free = (x, y, r) => {
      if (!pointInPoly(x, y, inner) || site.wet(x, y, r * 0.6)) return false;
      for (let k = 0; k < 8; k++) {
        const a = k * 0.785;
        if (!pointInPoly(x + Math.cos(a) * r, y + Math.sin(a) * r, inner)) return false;
      }
      for (const q of placed) if (Math.hypot(q[0] - x, q[1] - y) < q[2] + r + 1.2) return false;
      return true;
    };
    const sq = (x, y, r) => [x - r, y - r, x + r, y - r, x + r, y + r, x - r, y + r];
    const round = (x, y, r, kind, tone) => {
      if (!free(x, y, r)) return false;
      if (!addIn(c, poly, sq(x, y, r), kind, 0, tone, 1)) return false;
      placed.push([x, y, r]);
      o.nb++;
      return true;
    };
    const fenceRing = (x, y, r, gap) => {
      const n = Math.max(10, Math.round(r * 1.4));
      for (let k = 0; k < n; k++) {
        const a0 = k / n * 6.2832, a1 = (k + 1) / n * 6.2832, mid = (a0 + a1) / 2;
        if (gap !== void 0 && Math.abs(Math.atan2(Math.sin(mid - gap), Math.cos(mid - gap))) < 0.42) continue;
        o.walls.push(x + Math.cos(a0) * r, y + Math.sin(a0) * r, x + Math.cos(a1) * r, y + Math.sin(a1) * r);
      }
    };
    const pen = (x, y, w, d) => {
      const q = [x - w / 2, y - d / 2, x + w / 2, y - d / 2, x + w / 2, y + d / 2, x - w / 2, y + d / 2];
      if (!q.every((v, i) => i % 2 || pointInPoly(v, q[i + 1], inner))) return;
      for (const pq of placed) if (distPolySeg(q, pq[0], pq[1], pq[0], pq[1]) < pq[2] + 0.8) return;
      o.yards.push(...q);
      o.yardKind.push(7);
      for (let i = 0; i < 8; i += 2) {
        const j = (i + 2) % 8;
        if (i === 4) {
          o.walls.push(q[i], q[i + 1], (q[i] + q[j]) / 2 + 0.9, (q[i + 1] + q[j + 1]) / 2);
          o.walls.push((q[i] + q[j]) / 2 - 0.9, (q[i + 1] + q[j + 1]) / 2, q[j], q[j + 1]);
        } else o.walls.push(q[i], q[i + 1], q[j], q[j + 1]);
      }
      placed.push([x, y, Math.hypot(w, d) / 2 * 0.8]);
    };
    const before = o.nb;
    if (regime === "nomad") {
      // 一户一阿寅勒：主帐、一两顶小帐，帐门朝南，帐北是羊圈
      const sp = 26 - dens * 8;
      let row = 0;
      for (let y = y0 + sp * 0.45; y < y1; y += sp * 0.82, row++) for (let x = x0 + (row % 2 ? sp * 0.5 : sp * 0.15); x < x1; x += sp) {
        if (R() < 0.12) continue;
        const cx = x + (R() - 0.5) * sp * 0.4, cy = y + (R() - 0.5) * sp * 0.3, r = 2.7 + R() * 1.1, tone = Math.floor(R() * 6);
        if (!round(cx, cy, r, ROOF.ger, tone)) continue;
        const n = R() < 0.55 ? 1 : R() < 0.5 ? 2 : 0;
        for (let k = 0; k < n; k++) round(cx + (k ? -1 : 1) * (r + 2.6 + R() * 1.5), cy + (R() - 0.3) * 2.5, 1.9 + R() * 0.8, ROOF.ger, Math.floor(R() * 6));
        if (R() < 0.6) pen(cx + (R() - 0.5) * 3, cy - r - 5.5 - R() * 2, 7 + R() * 4, 5 + R() * 3);
      }
    } else if (regime === "sylvan") {
      // 精灵林城：苔顶圆舍三五成簇，围着一棵大树，林木远多于房屋
      const sp = 30 - dens * 7;
      let row = 0;
      for (let y = y0 + sp * 0.5; y < y1; y += sp * 0.86, row++) for (let x = x0 + (row % 2 ? sp * 0.5 : sp * 0.12); x < x1; x += sp) {
        if (R() < 0.15) continue;
        const cx = x + (R() - 0.5) * sp * 0.35, cy = y + (R() - 0.5) * sp * 0.35, ring = 6 + R() * 3;
        if (!free(cx, cy, ring + 2)) continue;
        const k0 = R() * 6.28, n = 2 + Math.floor(R() * 3);
        let got = 0;
        for (let k = 0; k < n; k++) {
          const a = k0 + k / n * 6.2832 + (R() - 0.5) * 0.5;
          if (round(cx + Math.cos(a) * ring, cy + Math.sin(a) * ring, k === 0 ? 3.6 + R() * 1.2 : 2.4 + R() * 1.1, ROOF.hut, R() < 0.5 ? 9 : 11)) got++;
        }
        if (got) {
          tree(c, cx, cy, 4.5 + R() * 2.5);
          placed.push([cx, cy, 4]);
        }
      }
    } else {
      // 圆屋院落：几座圆屋与小粮仓围着一块院场，外面一圈篱笆；部落里夹着氏族长屋
      const sp = (regime === "tribal" ? 34 : 30) - dens * 6;
      let row = 0;
      for (let y = y0 + sp * 0.5; y < y1; y += sp * 0.86, row++) for (let x = x0 + (row % 2 ? sp * 0.5 : sp * 0.1); x < x1; x += sp) {
        if (R() < 0.1) continue;
        const cx = x + (R() - 0.5) * sp * 0.3, cy = y + (R() - 0.5) * sp * 0.3;
        if (regime === "tribal" && R() < 0.38) {
          const L = 16 + R() * 12, W2 = 6 + R() * 1.6, a = R() * Math.PI, ux = Math.cos(a), uy = Math.sin(a);
          const q = [cx - ux * L / 2 + uy * W2 / 2, cy - uy * L / 2 - ux * W2 / 2, cx + ux * L / 2 + uy * W2 / 2, cy + uy * L / 2 - ux * W2 / 2, cx + ux * L / 2 - uy * W2 / 2, cy + uy * L / 2 + ux * W2 / 2, cx - ux * L / 2 - uy * W2 / 2, cy - uy * L / 2 + ux * W2 / 2];
          const qq = area(q) > 0 ? q : [q[6], q[7], q[4], q[5], q[2], q[3], q[0], q[1]];
          if (free(cx, cy, L / 2) && addIn(c, poly, qq, ROOF.gable, 0, Math.floor(R() * 5), 1)) {
            placed.push([cx, cy, L / 2]);
            o.nb++;
          }
          continue;
        }
        const ring = 6.5 + R() * 2.5;
        if (!free(cx, cy, ring + 2)) continue;
        const k0 = R() * 6.28, n = 3 + Math.floor(R() * 3);
        let got = 0;
        for (let k = 0; k < n; k++) {
          const a = k0 + k / n * 6.2832;
          if (round(cx + Math.cos(a) * ring, cy + Math.sin(a) * ring, k === 0 ? 3 + R() * 0.8 : 2.1 + R() * 0.9, ROOF.hut, Math.floor(R() * 6))) got++;
        }
        if (got) {
          if (R() < 0.7) round(cx + (R() - 0.5) * 2, cy + (R() - 0.5) * 2, 1.2 + R() * 0.3, ROOF.hut, 3);
          fenceRing(cx, cy, ring + 4.2, Math.PI / 2 + (R() - 0.5));
          placed.push([cx, cy, ring + 4.4]);
        }
      }
    }
    if (o.nb === before) return false;
    const [bx0, by0, bx1, by1] = bboxOf(poly), k = Math.round(Math.abs(area(poly)) / (regime === "nomad" ? 900 : regime === "sylvan" ? 380 : 420));
    for (let i = 0, tries = 0; i < k && tries < k * 4; tries++) {
      const x = bx0 + R() * (bx1 - bx0), y = by0 + R() * (by1 - by0);
      if (!pointInPoly(x, y, inner) || placed.some((q) => Math.hypot(q[0] - x, q[1] - y) < q[2] + 3)) continue;
      tree(c, x, y, 2 + R() * 2);
      i++;
    }
    return true;
  }
  function looseSeat(c, poly) {
    const { o, R, p } = c, nomad = p.regime === "nomad";
    const [x0, y0, x1, y1] = bboxOf(poly);
    let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rad = Math.min(x1 - x0, y1 - y0) / 2;
    while (rad > 9) {
      let ok = pointInPoly(cx, cy, poly);
      for (let k = 0; ok && k < 16; k++) ok = pointInPoly(cx + Math.cos(k * 0.3927) * rad, cy + Math.sin(k * 0.3927) * rad, poly);
      if (ok) break;
      rad *= 0.9;
    }
    if (rad < 12) return false;
    rad -= 2;
    pushLot(o, poly, 5);
    const sq = (x, y, r) => [x - r, y - r, x + r, y - r, x + r, y + r, x - r, y + r];
    const ring = (r, gap) => {
      const n = Math.max(16, Math.round(r * 1.1));
      for (let k = 0; k < n; k++) {
        const a0 = k / n * 6.2832, a1 = (k + 1) / n * 6.2832, mid = (a0 + a1) / 2;
        if (Math.abs(Math.atan2(Math.sin(mid - gap), Math.cos(mid - gap))) < 0.2) continue;
        o.walls.push(cx + Math.cos(a0) * r, cy + Math.sin(a0) * r, cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
      }
    };
    const south = Math.PI / 2;
    ring(rad, south);
    // 南门到大帐的御道与集会场
    o.yards.push(cx - 3, cy, cx + 3, cy, cx + 3, cy + rad, cx - 3, cy + rad);
    o.yardKind.push(5);
    if (nomad) {
      const big = Math.min(12, rad * 0.26);
      addPart(c, sq(cx, cy - rad * 0.08, big), ROOF.ger, 0, 2, 2);
      o.nb++;
      const n = Math.max(6, Math.min(16, Math.round(rad / 4.2)));
      for (let k = 0; k < n; k++) {
        const a = south + 0.55 + k / (n - 1) * (6.2832 - 1.1);
        const r = 2.6 + R() * 1.2, x = cx + Math.cos(a) * rad * 0.66, y = cy + Math.sin(a) * rad * 0.66;
        if (pointInPoly(x, y, poly)) {
          addPart(c, sq(x, y, r), ROOF.ger, 0, Math.floor(R() * 6), 1);
          o.nb++;
        }
      }
    } else {
      const L = Math.min(34, rad * 0.95), W2 = Math.min(11, rad * 0.34);
      addPart(c, [cx - L / 2, cy - rad * 0.32 - W2 / 2, cx + L / 2, cy - rad * 0.32 - W2 / 2, cx + L / 2, cy - rad * 0.32 + W2 / 2, cx - L / 2, cy - rad * 0.32 + W2 / 2], ROOF.gable, 0, 1, 2);
      o.nb++;
      const n = Math.max(5, Math.min(12, Math.round(rad / 4.6)));
      for (let k = 0; k < n; k++) {
        const a = south + 0.7 + k / (n - 1) * (6.2832 - 1.4), x = cx + Math.cos(a) * rad * 0.72, y = cy + Math.sin(a) * rad * 0.72;
        if (Math.sin(a) < -0.55 && Math.abs(Math.cos(a)) < 0.7) continue;
        addPart(c, sq(x, y, 2.4 + R() * 0.8), ROOF.hut, 0, Math.floor(R() * 6), 1);
        o.nb++;
      }
      o.yards.push(cx - rad * 0.35, cy - rad * 0.05, cx + rad * 0.35, cy - rad * 0.05, cx + rad * 0.35, cy + rad * 0.4, cx - rad * 0.35, cy + rad * 0.4);
      o.yardKind.push(7);
    }
    return true;
  }
  function instLayout(c, poly, role, F) {
    const { o, R } = c, wood = c.p.axes.material === "wood";
    pushLot(o, poly, /^(church|cathedral|monastery|hospital|academy|buddhist|temple|daoist|shrine)$/.test(role) ? 2 : 5);
    const W2 = F.W, D = F.D;
    const bld = (q, roof2, axis, tone, h) => {
      const qq = area(q) > 0 ? q : [q[6], q[7], q[4], q[5], q[2], q[3], q[0], q[1]];
      if (addIn(c, poly, qq, roof2, axis, tone, h)) return true;
      return false;
    };
    const yard = (q, kind) => {
      o.yards.push(...q);
      o.yardKind.push(kind);
    };
    const ring = (q) => {
      for (let i = 0; i < 8; i += 2) {
        const j = (i + 2) % 8;
        o.walls.push(q[i], q[i + 1], q[j], q[j + 1]);
      }
    };
    const trees = (a0, a1, b0, b1, n, r = 3) => {
      for (let i = 0; i < n; i++) {
        const [x, y] = F.P(a0 + (a1 - a0) * R(), b0 + (b1 - b0) * R());
        tree(c, x, y, r * (0.7 + 0.6 * R()));
      }
    };
    const row = (a0, a1, bc, d, n, roof2, tone, h, gap = 0.12) => {
      for (let i = 0; i < n; i++) {
        const w = (a1 - a0) / n;
        bld(F.R(a0 + w * i + w * gap / 2, a0 + w * (i + 1) - w * gap / 2, bc - d / D / 2, bc + d / D / 2), roof2, 0, tone, h);
      }
    };
    const court2 = (ac, bc, w, d, tone, h) => {
      const sw = Math.min(w, W2) / W2, sd = Math.min(d, D) / D;
      bld(F.RM(ac, bc - sd * 0.38, w * 0.62, d * 0.24), ROOF.hip, 0, tone, h);
      bld(F.RM(ac - sw * 0.38, bc, w * 0.18, d * 0.5), ROOF.gable, 1, tone, h * 0.8);
      bld(F.RM(ac + sw * 0.38, bc, w * 0.18, d * 0.5), ROOF.gable, 1, tone, h * 0.8);
      bld(F.RM(ac, bc + sd * 0.42, w * 0.3, d * 0.12), ROOF.gable, 0, tone, h * 0.7);
      yard(F.RM(ac, bc + sd * 0.05, w * 0.5, d * 0.5), 5);
    };
    const grey = wood ? 3 : 1;
    switch (role) {
      case "yamen": {
        ring(F.R(0.04, 0.96, 0.02, 0.98));
        bld(F.RM(0.5, 0.93, 16, 8), ROOF.gable, 0, grey, 2);
        bld(F.RM(0.5, 0.76, 14, 7), ROOF.gable, 0, grey, 2);
        yard(F.RM(0.5, 0.65, Math.min(40, W2 * 0.6), Math.min(30, D * 0.2)), 5);
        bld(F.RM(0.5, 0.55, 22, 12), ROOF.hip, 0, grey, 3);
        for (const sg of [-1, 1]) bld(F.RM(0.5 + sg * 0.33, 0.66, 8, Math.min(32, D * 0.24)), ROOF.gable, 1, grey, 2);
        bld(F.RM(0.5, 0.38, 18, 10), ROOF.hip, 0, grey, 2);
        bld(F.RM(0.5, 0.2, 22, 10), ROOF.gable, 0, grey, 2);
        trees(0.08, 0.92, 0.04, 0.12, 8);
        o.nb++;
        break;
      }
      case "temple": {
        ring(F.R(0.06, 0.94, 0.02, 0.98));
        bld(F.RM(0.5, 0.95, 18, 4), ROOF.flat, 0, 13, 2);
        yard(F.RM(0.5, 0.85, Math.min(30, W2 * 0.4), Math.min(14, D * 0.1)), 4);
        bld(F.RM(0.5, 0.74, 18, 8), ROOF.hip, 0, 9, 2);
        yard(F.RM(0.5, 0.56, Math.min(46, W2 * 0.6), Math.min(36, D * 0.3)), 5);
        bld(F.RM(0.5, 0.44, 28, 16), ROOF.hip, 0, wood ? 9 : 8, 4);
        for (const sg of [-1, 1]) bld(F.RM(0.5 + sg * 0.34, 0.58, 7, Math.min(40, D * 0.3)), ROOF.gable, 1, grey, 2);
        bld(F.RM(0.5, 0.18, 22, 10), ROOF.hip, 0, grey, 2);
        trees(0.1, 0.9, 0.05, 0.3, 14, 3.5);
        o.nb++;
        break;
      }
      case "shrine":
      case "daoist": {
        ring(F.R(0.08, 0.92, 0.04, 0.96));
        bld(F.RM(0.5, 0.9, 14, 7), ROOF.hip, 0, 13, 2);
        if (role === "shrine") bld(F.RM(0.5, 0.74, 10, 8), ROOF.hip, 0, 13, 2);
        yard(F.RM(0.5, 0.6, Math.min(34, W2 * 0.6), Math.min(24, D * 0.25)), 5);
        bld(F.RM(0.5, 0.42, 20, 12), ROOF.hip, 0, role === "daoist" ? 9 : grey, 3);
        for (const sg of [-1, 1]) bld(F.RM(0.5 + sg * 0.32, 0.6, 6, Math.min(22, D * 0.2)), ROOF.gable, 1, grey, 2);
        bld(F.RM(0.5, 0.18, 18, 9), ROOF.gable, 0, grey, 2);
        trees(0.1, 0.9, 0.06, 0.3, 10, 3.5);
        o.nb++;
        break;
      }
      case "buddhist": {
        ring(F.R(0.05, 0.95, 0.02, 0.98));
        bld(F.RM(0.5, 0.93, 14, 8), ROOF.hip, 0, grey, 2);
        bld(F.RM(0.3, 0.8, 7, 7), ROOF.hip, 0, grey, 3);
        bld(F.RM(0.7, 0.8, 7, 7), ROOF.hip, 0, grey, 3);
        bld(F.RM(0.5, 0.7, 18, 10), ROOF.hip, 0, grey, 2);
        yard(F.RM(0.5, 0.58, Math.min(40, W2 * 0.6), Math.min(26, D * 0.2)), 5);
        bld(F.RM(0.5, 0.46, 26, 16), ROOF.hip, 0, wood ? 9 : 8, 4);
        const tb = R() < 0.5 ? 0.6 : 0.27;
        bld(F.RM(tb > 0.5 ? 0.5 : 0.5, tb, 9, 9), ROOF.tower, 0, grey, 9);
        bld(F.RM(0.5, 0.15, 20, 9), ROOF.hip, 0, grey, 3);
        for (const sg of [-1, 1]) bld(F.RM(0.5 + sg * 0.36, 0.45, 7, Math.min(50, D * 0.4)), ROOF.gable, 1, grey, 2);
        trees(0.08, 0.92, 0.04, 0.95, 18, 3.5);
        o.nb++;
        break;
      }
      case "granary": {
        ring(F.R(0.03, 0.97, 0.03, 0.97));
        const n = Math.max(2, Math.min(8, Math.floor(D / 22)));
        for (let k = 0; k < n; k++) bld(F.RM(0.5, 0.12 + 0.76 * (k + 0.5) / n, W2 * 0.8, Math.min(11, D / n * 0.55)), ROOF.gable, 0, grey, 2);
        o.nb++;
        break;
      }
      case "barracks": {
        ring(F.R(0.03, 0.97, 0.03, 0.97));
        yard(F.R(0.08, 0.92, 0.45, 0.92), 7);
        bld(F.RM(0.5, 0.6, 9, 6), ROOF.hip, 0, 13, 3);
        const n = Math.max(2, Math.min(6, Math.floor(D * 0.38 / 14)));
        for (let k = 0; k < n; k++) row(0.08, 0.92, 0.07 + 0.32 * (k + 0.5) / n, Math.min(8, D * 0.3 / n * 0.6), Math.max(1, Math.round(W2 / 50)), ROOF.gable, grey, 1);
        o.nb++;
        break;
      }
      case "academy": {
        ring(F.R(0.06, 0.94, 0.03, 0.97));
        court2(0.5, 0.72, Math.min(50, W2 * 0.8), Math.min(44, D * 0.4), grey, 2);
        bld(F.RM(0.5, 0.42, 22, 10), ROOF.hip, 0, grey, 3);
        yard(F.R(0.15, 0.85, 0.06, 0.32), 6);
        yard(F.R(0.4, 0.6, 0.12, 0.22), 4);
        trees(0.12, 0.88, 0.06, 0.32, 14, 3);
        bld(F.RM(0.25, 0.17, 7, 7), ROOF.hip, 0, grey, 2);
        o.nb++;
        break;
      }
      case "guild": {
        ring(F.R(0.06, 0.94, 0.04, 0.96));
        bld(F.RM(0.5, 0.9, 14, 7), ROOF.hip, 0, 13, 2);
        bld(F.RM(0.5, 0.72, 9, 8), ROOF.hip, 0, grey, 3);
        yard(F.RM(0.5, 0.55, Math.min(30, W2 * 0.6), Math.min(20, D * 0.25)), 5);
        bld(F.RM(0.5, 0.36, 18, 11), ROOF.hip, 0, grey, 3);
        bld(F.RM(0.5, 0.15, 16, 8), ROOF.gable, 0, grey, 2);
        o.nb++;
        break;
      }
      // ——— 西方系 ———
      case "cathedral":
      case "church": {
        const big = role === "cathedral", L = Math.min(D * 0.9, big ? 110 : 44), nw = big ? 14 : 9, aisle = big ? 7 : 0;
        const b0 = 0.5 - L / D / 2, b1 = 0.5 + L / D / 2;
        yard(F.R(0.02, 0.98, 0.02, 0.98), 6);
        bld(F.RM(0.5, (b0 + b1) / 2 + 0.03, nw, L * 0.72), ROOF.gable, 1, 10, big ? 4 : 3);
        if (aisle) for (const sg of [-1, 1]) bld(F.RM(0.5 + sg * (nw / 2 + aisle / 2) / W2, (b0 + b1) / 2 + 0.05, aisle, L * 0.6), ROOF.shed, 1, 10, 2);
        bld(F.RM(0.5, b0 + L / D * 0.3, nw + (big ? 34 : 14), nw * 0.9), ROOF.gable, 0, 10, big ? 4 : 3);
        bld(F.RM(0.5, b0 + L / D * 0.08, nw * 0.8, L * 0.12), ROOF.hip, 1, 10, big ? 4 : 3);
        if (big) for (const sg of [-1, 1]) bld(F.RM(0.5 + sg * (nw / 2 + 2) / W2, b1 - 0.03, 9, 9), ROOF.tower, 0, 10, 9);
        else bld(F.RM(0.5, b1 - L / D * 0.05, 7, 7), ROOF.tower, 0, 10, 7);
        if (big) {
          const ca = 0.5 + (nw / 2 + aisle + 22) / W2;
          if (ca < 0.9) {
            yard(F.RM(ca, 0.55, 28, 28), 6);
            for (const [da, db, w, d] of [[0, -16, 36, 5], [0, 16, 36, 5], [-16, 0, 5, 28], [16, 0, 5, 28]]) bld(F.RM(ca + da / W2, 0.55 + db / D, w, d), ROOF.shed, 0, 10, 1);
          }
        }
        trees(0.04, 0.96, 0.04, 0.96, big ? 10 : 8, 3);
        o.nb++;
        break;
      }
      case "townhall": {
        yard(F.R(0.05, 0.95, 0.05, 0.95), 5);
        bld(F.RM(0.5, 0.7, Math.min(40, W2 * 0.85), 14), ROOF.hip, 0, 7, 4);
        bld(F.RM(0.5, 0.78, 7, 7), ROOF.tower, 0, 7, 9);
        bld(F.RM(0.2, 0.4, 10, Math.min(30, D * 0.5)), ROOF.gable, 1, 7, 3);
        bld(F.RM(0.8, 0.4, 10, Math.min(30, D * 0.5)), ROOF.gable, 1, 7, 3);
        o.nb++;
        break;
      }
      case "monastery": {
        ring(F.R(0.02, 0.98, 0.02, 0.98));
        const wide = W2 > 70, cw = Math.min(11, W2 * 0.3), L = Math.min(D * (wide ? 0.55 : 0.32), 60);
        const ca = wide ? 0.3 : 0.5, cb = wide ? 0.7 : 0.97 - L / D / 2 - 0.03;
        bld(F.RM(ca, cb, cw, L), ROOF.gable, 1, 10, 3);
        bld(F.RM(ca, cb + L / D * 0.5, 6, 6), ROOF.tower, 0, 10, 6);
        const cs = Math.min(30, W2 * 0.75, D * 0.3), qa = wide ? Math.min(0.85, ca + (cw / 2 + cs / 2 + 3) / W2) : 0.5, qb = wide ? cb : cb - L / D / 2 - cs / D / 2 - 0.02;
        yard(F.RM(qa, qb, cs - 6, cs - 6), 6);
        for (const [da, db, w, d] of [[0, -(cs / 2 - 2.5), cs, 5], [0, cs / 2 - 2.5, cs, 5], [-(cs / 2 - 2.5), 0, 5, cs - 10], [cs / 2 - 2.5, 0, 5, cs - 10]]) bld(F.RM(qa + da / W2, qb + db / D, w, d), ROOF.gable, w > d ? 0 : 1, 3, 2);
        const gEnd = wide ? 0.4 : Math.max(0.08, qb - cs / D / 2 - 0.03);
        yard(F.R(0.08, 0.92, 0.05, gEnd), 0);
        trees(0.08, 0.92, 0.05, gEnd, Math.round(W2 * D * (gEnd - 0.05) / 260), 2.6);
        o.nb++;
        break;
      }
      case "arsenal": {
        ring(F.R(0.03, 0.97, 0.03, 0.97));
        yard(F.R(0.2, 0.8, 0.2, 0.8), 7);
        bld(F.R(0.06, 0.94, 0.06, 0.18), ROOF.gable, 0, 15, 3);
        bld(F.R(0.06, 0.18, 0.2, 0.92), ROOF.gable, 1, 15, 3);
        bld(F.R(0.82, 0.94, 0.2, 0.92), ROOF.gable, 1, 15, 3);
        o.nb++;
        break;
      }
      case "warehouse": {
        const n = Math.max(1, Math.min(5, Math.floor(W2 / 18)));
        for (let k = 0; k < n; k++) bld(F.R(0.06 + 0.9 * k / n, 0.06 + 0.9 * (k + 1) / n - 0.04, 0.12, 0.88), ROOF.gable, 1, wood ? 3 : 7, 3);
        o.nb++;
        break;
      }
      case "hospital": {
        yard(F.R(0.25, 0.75, 0.25, 0.75), 6);
        bld(F.R(0.1, 0.9, 0.1, 0.22), ROOF.gable, 0, 7, 2);
        bld(F.R(0.1, 0.9, 0.78, 0.9), ROOF.gable, 0, 7, 2);
        bld(F.R(0.1, 0.22, 0.22, 0.78), ROOF.gable, 1, 7, 2);
        bld(F.R(0.78, 0.9, 0.22, 0.78), ROOF.gable, 1, 7, 2);
        bld(F.RM(0.5, 0.5, 8, 14), ROOF.gable, 1, 10, 3);
        o.nb++;
        break;
      }
      case "guildhall": {
        yard(F.R(0.05, 0.95, 0.05, 0.95), 5);
        bld(F.RM(0.5, 0.75, Math.min(26, W2 * 0.8), 12), ROOF.gable, 1, 7, 4);
        bld(F.RM(0.5, 0.4, Math.min(22, W2 * 0.6), 10), ROOF.gable, 0, 2, 3);
        o.nb++;
        break;
      }
      // ——— 中东系 ———
      case "jami":
      case "masjid": {
        const big = role === "jami", w = Math.min(W2 * 0.92, big ? 90 : 26), d = Math.min(D * 0.92, big ? 100 : 30);
        const b1 = 0.5 + d / D / 2, b0 = 0.5 - d / D / 2, hd = big ? 0.42 : 0.55;
        bld(F.R(0.5 - w / W2 / 2, 0.5 + w / W2 / 2, b1 - (b1 - b0) * hd, b1), ROOF.flat, 0, 12, 3);
        bld(F.RM(0.5, b1 - (b1 - b0) * hd * 0.5, Math.min(w * 0.45, big ? 30 : 12), Math.min(w * 0.45, big ? 30 : 12)), ROOF.dome, 0, big ? 14 : 11, 5);
        if (big) for (const sg of [-1, 1]) for (const t of [0.25, 0.75]) bld(F.RM(0.5 + sg * w / W2 * 0.3, b1 - (b1 - b0) * hd * t, 9, 9), ROOF.dome, 0, 12, 3);
        yard(F.R(0.5 - w / W2 / 2, 0.5 + w / W2 / 2, b0, b1 - (b1 - b0) * hd), 5);
        if (big) {
          const ar = 0.07;
          bld(F.R(0.5 - w / W2 / 2, 0.5 - w / W2 / 2 + ar, b0, b1 - (b1 - b0) * hd), ROOF.flat, 0, 12, 2);
          bld(F.R(0.5 + w / W2 / 2 - ar, 0.5 + w / W2 / 2, b0, b1 - (b1 - b0) * hd), ROOF.flat, 0, 12, 2);
          bld(F.R(0.5 - w / W2 / 2, 0.5 + w / W2 / 2, b0, b0 + 0.06), ROOF.flat, 0, 12, 2);
          yard(F.RM(0.5, (b0 + b1 - (b1 - b0) * hd) / 2, 8, 8), 4);
        }
        bld(F.RM(0.5 - w / W2 / 2 + 0.03, b0 + 0.04, 5, 5), ROOF.tower, 0, 12, 10);
        if (big) bld(F.RM(0.5 + w / W2 / 2 - 0.03, b0 + 0.04, 5, 5), ROOF.tower, 0, 12, 10);
        trees(0.04, 0.96, 0.04, 0.2, big ? 6 : 2, 2.5);
        o.nb++;
        break;
      }
      case "madrasa": {
        const w = Math.min(W2 * 0.9, 50), d = Math.min(D * 0.9, 50);
        bld(F.RM(0.5, 0.5, w, d), ROOF.flat, 0, 12, 2);
        yard(F.RM(0.5, 0.5, w * 0.6, d * 0.6), 5);
        yard(F.RM(0.5, 0.5, 6, 6), 4);
        bld(F.RM(0.5, 0.5 - d / D * 0.4, 10, 10), ROOF.dome, 0, 14, 4);
        for (const sg of [-1, 1]) bld(F.RM(0.5 + sg * w / W2 * 0.45, 0.5 + d / D * 0.45, 5, 5), ROOF.tower, 0, 12, 7);
        o.nb++;
        break;
      }
      case "caravanserai": {
        const s = Math.min(W2, D) * 0.92, w = Math.min(s, 70);
        bld(F.RM(0.5, 0.5, w, w), ROOF.flat, 0, 12, 2);
        yard(F.RM(0.5, 0.5, w - 18, w - 18), 7);
        yard(F.RM(0.5, 0.5, 6, 6), 4);
        bld(F.RM(0.5, 0.5 + w / D / 2, 12, 8), ROOF.flat, 0, 12, 3);
        o.nb++;
        break;
      }
      case "hammam": {
        const w = Math.min(W2 * 0.8, 30), d = Math.min(D * 0.8, 24);
        bld(F.RM(0.5, 0.5, w, d), ROOF.flat, 0, 12, 2);
        bld(F.RM(0.5 - w / W2 * 0.25, 0.5, d * 0.6, d * 0.6), ROOF.dome, 0, 12, 3);
        for (const t of [-0.5, 0.5]) bld(F.RM(0.5 + w / W2 * 0.22, 0.5 + t * d / D * 0.5, d * 0.36, d * 0.36), ROOF.dome, 0, 12, 2);
        o.nb++;
        break;
      }
      default:
        return false;
    }
    return true;
  }

  // 星球推演 · 城市生成器源码/src/bank-housing.js
  var stationsBySite = /* @__PURE__ */ new WeakMap();
  function bankStations(st) {
    let cached = stationsBySite.get(st.site);
    if (cached) return cached;
    const lines = [...st.site.rivers || [], ...st.skeleton?.creeks || []];
    const stations = [], grid = new Grid(48);
    for (const [channel, line] of lines.entries()) {
      let next = 7;
      for (let i = 3; i < line.length; i += 3) {
        const ax = line[i - 3], ay = line[i - 2], dx = line[i] - ax, dy = line[i + 1] - ay, span = Math.hypot(dx, dy);
        if (span < 0.01) continue;
        while (next < span) {
          const t = next / span, x = ax + dx * t, y = ay + dy * t;
          const width = line[i - 1] + (line[i + 2] - line[i - 1]) * t;
          const radius = Math.max(0, width / 2) + 31;
          grid.insertBox(stations.length, x - radius, y - radius, x + radius, y + radius);
          stations.push({ x, y, dx: dx / span, dy: dy / span, width, channel });
          next += 13.5;
        }
        next -= span;
      }
    }
    cached = { grid, stations, stamp: new Int32Array(stations.length), mark: 0 };
    stationsBySite.set(st.site, cached);
    return cached;
  }
  function bankAccess(ctx, x, y, nx, ny, house, occupied, anchors) {
    const { graph: g, site } = ctx.st;
    let best = null, distance4 = 35;
    const consider = (tx, ty, shore) => {
      const d = Math.hypot(tx - x, ty - y);
      if (d >= distance4 || d < 0.4 || shore && d > 25 || (tx - x) * nx + (ty - y) * ny < (shore ? -Math.min(3.5, d * 0.23) : 0.4)) return;
      if (!site.segDry(x, y, tx, ty, 1.1, 2.5)) return;
      if (ctx.wallSegments.some((w) => distPolySeg([x, y, tx, ty], w[0], w[1], w[2], w[3]) < w[4] + 0.5)) return;
      if (distPolySeg(house, x, y, tx, ty) < 1.28 || occupied.some((q) => distPolySeg(q, x, y, tx, ty) < 1.28)) return;
      best = [tx, ty];
      distance4 = d;
    };
    for (const e of g.edgesNear(x - 36, y - 36, x + 36, y + 36)) {
      if (g.ebridge[e]) continue;
      const a = g.ea[e], b = g.eb[e], ax = g.x[a], ay = g.y[a], bx = g.x[b], by = g.y[b];
      const t = projSeg(x, y, ax, ay, bx, by), tx = ax + (bx - ax) * t, ty = ay + (by - ay) * t;
      consider(tx, ty, false);
    }
    for (const [tx, ty] of anchors) consider(tx, ty, true);
    return best && { point: best, distance: distance4 };
  }
  function rectAt(x, y, ux, uy, w, d) {
    const a = w / 2, b = d / 2, vx = -uy, vy = ux;
    return [
      x - ux * a - vx * b,
      y - uy * a - vy * b,
      x + ux * a - vx * b,
      y + uy * a - vy * b,
      x + ux * a + vx * b,
      y + uy * a + vy * b,
      x - ux * a + vx * b,
      y - uy * a + vy * b
    ];
  }
  function bankHousing(ctx, reservedLots, fits2) {
    const { st, b, o, p } = ctx;
    if (b.village || b.area < 220 || !st.skeleton?.creeks && !st.site.rivers?.length) return [];
    const index = bankStations(st), near = [];
    index.grid.query(...b.bbox, near, index.stamp, ++index.mark);
    if (!near.length) return [];
    const occupied = [];
    for (let i = 0; i < o.parts.length; i += 8) occupied.push(o.parts.slice(i, i + 8));
    const built = [], lanes = [], bankRoutes = /* @__PURE__ */ new Map(), placed = /* @__PURE__ */ new Set();
    for (let i = 0; i < o.lanes.length; i += 5) lanes.push(o.lanes.slice(i, i + 5));
    near.sort((a, b2) => a - b2);
    for (const n of [...near, ...near.slice().reverse()]) {
      const { x, y, dx, dy, width, channel } = index.stations[n], seed = hash32(p.seed, "bank frontage", n);
      const frontage = 8.5 + (seed & 7) * 0.53, depth = 6.8 + (seed >>> 5 & 7) * 0.44;
      for (const side of [-1, 1]) {
        const key = channel * 2 + (side === 1 ? 1 : 0), station = n * 2 + (side === 1 ? 1 : 0);
        if (placed.has(station)) continue;
        const anchors = bankRoutes.get(key) || [];
        const nx = -dy * side, ny = dx * side;
        for (const dry3 of [4.4, 10.2, 16]) {
          const off = width / 2 + dry3 + 10 - depth / 2, cx = x + nx * off, cy = y + ny * off;
          if (!pointInPoly(cx, cy, b.poly) || st.site.wet(cx, cy, 2 + depth / 2)) continue;
          const poly = rectAt(cx, cy, dx, dy, frontage, depth);
          if (!fits2(ctx, b.poly, poly) || occupied.some((q) => polysOverlap(poly, q)) || lanes.some(([a, b2, c, d, w]) => distPolySeg(poly, a, b2, c, d) < w / 2)) continue;
          const lots = reservedLots.filter((q) => polysOverlap(poly, q));
          const sharesLot = lots.length === 1 && fits2(ctx, lots[0], poly);
          if (lots.length && !sharesLot) continue;
          const faces = [];
          for (const sign of [-1, 1]) {
            const door3 = [cx + nx * sign * (depth / 2), cy + ny * sign * (depth / 2)];
            const start2 = [door3[0] + nx * sign * 1.32, door3[1] + ny * sign * 1.32];
            const access2 = bankAccess(ctx, start2[0], start2[1], nx * sign, ny * sign, poly, occupied, anchors);
            if (access2) faces.push({ door: door3, start: start2, access: access2 });
          }
          faces.sort((a, b2) => a.access.distance - b2.access.distance);
          if (!faces.length) continue;
          const { door: door2, start, access } = faces[0];
          const lane = [...start, ...access.point, 2.5];
          const landing = rectAt((door2[0] + start[0]) * 0.5, (door2[1] + start[1]) * 0.5, dx, dy, 2.5, 1.32);
          occupied.push(poly);
          lanes.push(lane);
          anchors.push(start);
          bankRoutes.set(key, anchors);
          placed.add(station);
          built.push({ poly, door: door2, lane, landing, sharesLot, angle: Math.atan2(dy, dx), tone: (seed >>> 9) % 6 });
          break;
        }
      }
    }
    return built;
  }

  // 星球推演 · 城市生成器源码/src/detail.js
  var wallIndexes = /* @__PURE__ */ new WeakMap();
  function wallsNearBlock(st, b) {
    const walls = st.skeleton?.fort?.walls;
    if (!walls?.length) return [];
    let index = wallIndexes.get(walls);
    if (!index) {
      const grid = new Grid(40), segments = [];
      for (const { pts, w } of walls) {
        const clearance = w / 2 + 0.3;
        for (let i = 2; i < pts.length; i += 2) {
          const ax = pts[i - 2], ay = pts[i - 1], bx = pts[i], by = pts[i + 1];
          grid.insertBox(
            segments.length,
            Math.min(ax, bx) - clearance,
            Math.min(ay, by) - clearance,
            Math.max(ax, bx) + clearance,
            Math.max(ay, by) + clearance
          );
          segments.push([ax, ay, bx, by, clearance]);
        }
      }
      index = { grid, segments, stamp: new Int32Array(segments.length), mark: 0 };
      wallIndexes.set(walls, index);
    }
    const near = [];
    index.grid.query(...b.bbox, near, index.stamp, ++index.mark);
    return near.map((i) => index.segments[i]);
  }
  function containsLake(block, site) {
    if (!site.fine) return false;
    const { kind, nf, cf } = site.fine, [left, top, right, bottom] = block.bbox;
    const firstX = Math.max(0, Math.ceil((left + site.half) / cf));
    const firstY = Math.max(0, Math.ceil((top + site.half) / cf));
    const lastX = Math.min(nf - 1, Math.floor((right + site.half) / cf));
    const lastY = Math.min(nf - 1, Math.floor((bottom + site.half) / cf));
    for (let y = firstY; y <= lastY; y++) for (let x = firstX; x <= lastX; x++)
      if (kind[y * nf + x] === 4 && pointInPoly(x * cf - site.half, y * cf - site.half, block.poly)) return true;
    return false;
  }
  function prepareOverview(state2) {
    const details = /* @__PURE__ */ new Map();
    for (const block of state2.skeleton.blocks) {
      if (block.kind === BLOCK_KIND.civic && (block.assembly || block.stronghold)) {
        const detail2 = blockDetail(state2, block);
        block.landmarkDetail = detail2;
        details.set(block.id, detail2);
        continue;
      }
      if (block.kind !== BLOCK_KIND.res && block.kind !== BLOCK_KIND.harbor && block.kind !== BLOCK_KIND.ribbon) continue;
      const detail = blockDetail(state2, block);
      block.housingRoofs = { parts: detail.parts, tone: detail.partTone };
      if (block.openRiverbank || containsLake(block, state2.site)) block.bankLots = { pts: detail.lots, off: detail.lotOff, kind: detail.lotKind };
      details.set(block.id, detail);
    }
    return details;
  }
  function blockTreesClear(st, trees) {
    if (!trees.length) return trees;
    const clear = st.waterClear || (st.waterClear = channelClearance(st.skeleton?.creeks || [], st.skeleton?.fort?.moats || []));
    const out = [];
    for (let i = 0; i < trees.length; i += 3) if (clear(trees[i], trees[i + 1], trees[i + 2])) out.push(trees[i], trees[i + 1], trees[i + 2]);
    return out;
  }
  function dryPublicParcel(site, poly) {
    if (site.polyDry(poly, 0.3, 1.5)) return poly;
    const fine = site.fine;
    if (!fine) return null;
    const landDistance = (x, y) => fine.cd ? Math.min(site.fbil(fine.wd, x, y), site.fbil(fine.cd, x, y) - 0.5) : site.fbil(fine.wd, x, y);
    for (let cut = 0; cut < 4; cut++) {
      let closest = Infinity, x = 0, y = 0;
      for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
        const dx = poly[i] - poly[j], dy = poly[i + 1] - poly[j + 1];
        const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 1.5));
        for (let k = 0; k <= steps; k++) {
          const px = poly[j] + dx * k / steps, py = poly[j + 1] + dy * k / steps;
          const distance = landDistance(px, py);
          if (distance < closest) {
            closest = distance;
            x = px;
            y = py;
          }
        }
      }
      const h = Math.max(1, fine.cf * 0.5);
      const dx = landDistance(x + h, y) - landDistance(x - h, y);
      const dy = landDistance(x, y + h) - landDistance(x, y - h);
      const length = Math.hypot(dx, dy);
      if (length < 0.05) return null;
      const offset = Math.max(0.25, 0.75 - closest), nx = dx / length, ny = dy / length;
      poly = dedupe(clipHalf(poly, x + nx * offset, y + ny * offset, nx, ny));
      if (poly.length < 6 || area(poly) < 20 || !isSimple(poly)) return null;
      if (site.polyDry(poly, 0.3, 1.5)) return poly;
    }
    return null;
  }
  function blockDetail(st, b) {
    const t0 = typeof performance !== "undefined" ? performance.now() : 0;
    const p = st.params, R = rng(hash32(p.seed, "block", b.id, Math.round(b.bbox[0] * 10), Math.round(b.bbox[1] * 10)));
    const o = { parts: [], bld: [], roof: [], axis: [], tone: [], h: [], walls: [], doors: [], yards: [], yardKind: [], trees: [], lanes: [], stalls: [], lots: [], lotOff: [], lotKind: [], nb: 0 };
    const blockPoly = Array.from(b.poly);
    const ctx = { st, p, R, o, b, wallSegments: wallsNearBlock(st, b) };
    const singleLot = b.kind === BLOCK_KIND.civic || b.kind === BLOCK_KIND.market || b.kind === BLOCK_KIND.garden;
    const ground = singleLot && !b.assembly?.parcel ? clearRoads(ctx, { poly: blockPoly })?.poly : blockPoly;
    const poly = ground && (b.kind === BLOCK_KIND.civic || b.kind === BLOCK_KIND.garden) ? dryPublicParcel(st.site, ground) : ground;
    if (poly) {
      if (b.riverFrontage) {
        const { roof: roof2, door: door2, pathEnd, angle } = b.riverFrontage;
        pushLot(o, blockPoly, 0);
        const style = p.roof === "flat" ? ROOF.flat : p.roof === "hip" ? ROOF.hip : ROOF.gable;
        addPart(ctx, roof2, style, 0, Math.floor(R() * 5), storeys(ctx, b.density));
        o.doors.push(...door2, angle, 1.7);
        const span = Math.hypot(pathEnd[0] - door2[0], pathEnd[1] - door2[1]);
        const nx = (pathEnd[0] - door2[0]) / span, ny = (pathEnd[1] - door2[1]) / span;
        const ax = door2[0] + nx * 1.32, ay = door2[1] + ny * 1.32;
        o.yards.push(door2[0] - ny, door2[1] + nx, door2[0] + ny, door2[1] - nx, ax + ny, ay - nx, ax - ny, ay + nx);
        o.yardKind.push(5);
        o.lanes.push(ax, ay, ...pathEnd, 1.7);
        o.nb++;
      } else if (b.kind === BLOCK_KIND.market) market(ctx, poly);
      else if (b.kind === BLOCK_KIND.civic && !(b.role && !instRole(ctx, poly, b.role === "palace" && p.axes.culture !== "east" ? p.axes.culture === "west" ? "residenz" : "saray" : b.role))) {
        if (!b.role) civic(ctx, poly);
      } else if (b.kind === BLOCK_KIND.garden) {
        pushLot(o, poly, 2);
        publicCourt(ctx, poly);
      } else if ((p.regime === "nomad" || p.regime === "primitive" || p.regime === "tribal" || p.fantasy === "sylvan") && (b.kind === BLOCK_KIND.res || b.kind === BLOCK_KIND.ribbon || b.kind === BLOCK_KIND.harbor) && roundCamp(ctx, blockPoly)) {
      } else {
        const site = st.site, lots = [];
        for (const part of splitConcave(blockPoly, b.edgeCls, 0)) {
          const sub = { ...ctx, b: { ...b, edgeCls: part.cls } };
          for (const l of subdivide(sub, part.poly)) {
            const l2 = clearRoads(ctx, l);
            if (l2 && site.polyDry(l2.poly, 0.3, 1.5) && !lots.some((old) => polysOverlap(old.poly, l2.poly, 0.05))) lots.push(l2);
          }
        }
        for (const lot of lots) {
          pushLot(o, lot.poly, lot.kind);
          if (lot.kind === 2) {
            garden3(ctx, lot.poly);
            continue;
          }
          building(ctx, lot);
        }
        if (b.kind === BLOCK_KIND.res || b.kind === BLOCK_KIND.harbor) {
          const plan2 = bankHousing(ctx, lots.map((l) => l.poly), fits);
          const roof2 = p.roof === "flat" ? ROOF.flat : p.roof === "hip" ? ROOF.hip : ROOF.gable;
          for (const house of plan2) {
            if (!house.sharesLot) pushLot(o, house.poly, 0);
            addPart(ctx, house.poly, roof2, 0, house.tone, b.density > 0.62 ? 2 : 1);
            o.doors.push(...house.door, house.angle, 1.7);
            o.lanes.push(...house.lane);
            o.yards.push(...house.landing);
            o.yardKind.push(5);
            o.nb++;
          }
        }
      }
    }
    const t1 = typeof performance !== "undefined" ? performance.now() : 0;
    return {
      id: b.id,
      lots: Float32Array.from(o.lots),
      lotOff: Uint32Array.from(o.lotOff),
      lotKind: Uint8Array.from(o.lotKind),
      parts: Float32Array.from(o.parts),
      partBld: Uint32Array.from(o.bld),
      partRoof: Uint8Array.from(o.roof),
      partAxis: Uint8Array.from(o.axis),
      partTone: Uint8Array.from(o.tone),
      partH: Uint8Array.from(o.h),
      walls: Float32Array.from(o.walls),
      doors: Float32Array.from(o.doors),
      yards: Float32Array.from(o.yards),
      yardKind: Uint8Array.from(o.yardKind),
      ...(o.civicSurfaces ? { civicSurfaces: o.civicSurfaces } : {}),
      ...(o.civicStreetLinks ? { civicStreetLinks: o.civicStreetLinks } : {}),
      trees: Float32Array.from(blockTreesClear(st, o.trees)),
      lanes: Float32Array.from(o.lanes),
      stalls: Float32Array.from(o.stalls),
      buildings: o.nb,
      ms: +(t1 - t0).toFixed(2)
    };
  }
  function splitConcave(poly, cls, depth) {
    const n = poly.length / 2;
    if (depth > 5 || n < 4) return [{ poly, cls }];
    let ri = -1, worst = -0.38;
    for (let i = 0; i < n; i++) {
      const a2 = (i - 1 + n) % n, b = (i + 1) % n, e1x = poly[i * 2] - poly[a2 * 2], e1y = poly[i * 2 + 1] - poly[a2 * 2 + 1], e2x = poly[b * 2] - poly[i * 2], e2y = poly[b * 2 + 1] - poly[i * 2 + 1];
      if (Math.hypot(e1x, e1y) < 3 || Math.hypot(e2x, e2y) < 3) continue;
      const ang = Math.atan2(e1x * e2y - e1y * e2x, e1x * e2x + e1y * e2y);
      if (ang < worst) {
        worst = ang;
        ri = i;
      }
    }
    if (ri < 0) return [{ poly, cls }];
    const a = (ri - 1 + n) % n, vx = poly[ri * 2], vy = poly[ri * 2 + 1];
    let best = null;
    const b0 = (ri + 1) % n;
    for (const [dx0, dy0] of [[vx - poly[a * 2], vy - poly[a * 2 + 1]], [vx - poly[b0 * 2], vy - poly[b0 * 2 + 1]]]) {
      const L = Math.hypot(dx0, dy0) || 1, dx = dx0 / L, dy = dy0 / L;
      for (let k = 0; k < n; k++) {
        const k2 = (k + 1) % n;
        if (k === ri || k2 === ri) continue;
        const ax = poly[k * 2], ay = poly[k * 2 + 1], bx = poly[k2 * 2], by = poly[k2 * 2 + 1], sx = bx - ax, sy = by - ay, den = dx * sy - dy * sx;
        if (Math.abs(den) < 1e-9) continue;
        const t = ((ax - vx) * sy - (ay - vy) * sx) / den, u = ((ax - vx) * dy - (ay - vy) * dx) / den;
        if (t <= 0.5 || u < 0 || u > 1) continue;
        if (!best || t < best.t) best = { t, k, x: vx + dx * t, y: vy + dy * t };
      }
    }
    if (!best) return [{ poly, cls }];
    const A = [], Ac = [], B = [], Bc = [];
    for (let i = ri; ; i = (i + 1) % n) {
      A.push(poly[i * 2], poly[i * 2 + 1]);
      Ac.push(cls[i] === void 0 ? 1 : cls[i]);
      if (i === best.k) break;
    }
    A.push(best.x, best.y);
    Ac[Ac.length - 1] = cls[best.k] === void 0 ? 1 : cls[best.k];
    Ac.push(255);
    B.push(best.x, best.y);
    Bc.push(cls[best.k] === void 0 ? 1 : cls[best.k]);
    for (let i = (best.k + 1) % n; ; i = (i + 1) % n) {
      B.push(poly[i * 2], poly[i * 2 + 1]);
      if (i === ri) {
        Bc.push(255);
        break;
      }
      Bc.push(cls[i] === void 0 ? 1 : cls[i]);
    }
    const out = [];
    for (const [P2, C] of [[A, Ac], [B, Bc]]) {
      if (P2.length < 6 || Math.abs(area(P2)) < 30) continue;
      for (const q of splitConcave(P2, C, depth + 1)) out.push(q);
    }
    return out.length ? out : [{ poly, cls }];
  }
  function clearRoads(c, lot) {
    const g = c.st.graph;
    let poly = lot.poly;
    for (let pass = 0; pass < 3; pass++) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < poly.length; i += 2) {
        x0 = Math.min(x0, poly[i]);
        x1 = Math.max(x1, poly[i]);
        y0 = Math.min(y0, poly[i + 1]);
        y1 = Math.max(y1, poly[i + 1]);
      }
      let changed = false;
      for (const e of g.edgesNear(x0 - 15, y0 - 15, x1 + 15, y1 + 15)) {
        const a = g.ea[e], b = g.eb[e], ax = g.x[a], ay = g.y[a], bx = g.x[b], by = g.y[b], need = g.ew[e] / 2 + 0.3;
        if (distPolySeg(poly, ax, ay, bx, by) >= need - 0.05) continue;
        const L = Math.hypot(bx - ax, by - ay) || 1;
        let nx = -(by - ay) / L, ny = (bx - ax) / L;
        let ox = ax, oy = ay;
        const tx = (bx - ax) / L, ty = (by - ay) / L;
        let lo = Infinity, hi = -Infinity;
        for (let i = 0; i < poly.length; i += 2) {
          const t = (poly[i] - ax) * tx + (poly[i + 1] - ay) * ty;
          lo = Math.min(lo, t);
          hi = Math.max(hi, t);
        }
        if (lo >= L - 1e-3) {
          nx = tx;
          ny = ty;
          ox = bx;
          oy = by;
        } else if (hi <= 1e-3) {
          nx = -tx;
          ny = -ty;
        }
        let sx = 0, sy = 0;
        for (let i = 0; i < poly.length; i += 2) {
          sx += poly[i];
          sy += poly[i + 1];
        }
        sx /= poly.length / 2;
        sy /= poly.length / 2;
        if ((sx - ox) * nx + (sy - oy) * ny < 0) {
          nx = -nx;
          ny = -ny;
        }
        poly = dedupe(clipHalf(poly, ox + nx * need, oy + ny * need, nx, ny));
        changed = true;
        if (poly.length < 6 || area(poly) < 12) return null;
      }
      if (!changed) break;
    }
    return poly === lot.poly ? lot : { ...lot, poly };
  }
  function pushLot(o, poly, kind) {
    o.lotOff.push(o.lots.length / 2);
    o.lots.push(...poly);
    o.lotKind.push(kind);
  }
  function subdivide(c, poly) {
    const { p, R, b } = c, A = area(poly), per = perimeter(poly), inr = 2 * A / per;
    const dens = b.density, harbor = b.kind === BLOCK_KIND.harbor, WL = b.wealth === void 0 ? 0.5 : b.wealth;
    let D = Math.min(p.lotDepth * (harbor ? 1.1 : 0.8 + 0.4 * dens) * (0.85 + 0.45 * WL), inr * 0.97);
    let ins = null;
    for (let k = 0; k < 5 && D > 6; k++) {
      ins = insetEdges(poly, new Array(poly.length / 2).fill(D));
      if (ins) break;
      D *= 0.8;
    }
    const lots = [];
    if (!ins || D <= 6) return strips(c, poly);
    const n = poly.length / 2, pv = ins.perVertex;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, ax = poly[i * 2], ay = poly[i * 2 + 1], bx = poly[j * 2], by = poly[j * 2 + 1];
      const Lo = Math.hypot(bx - ax, by - ay);
      if (Lo < 3) continue;
      const cls = b.edgeCls[i] === void 0 ? 1 : b.edgeCls[i];
      const ux = (bx - ax) / Lo, uy = (by - ay) / Lo, vx = -uy, vy = ux;
      if (cls === 255) {
        const q = [ax, ay, bx, by, pv[j * 2], pv[j * 2 + 1], pv[i * 2], pv[i * 2 + 1]];
        const cq = dedupe(q);
        if (cq.length >= 6 && area(cq) > 10) lots.push({ poly: cq, ox: ax, oy: ay, ux, uy, vx, vy, fw: Lo, fd: D, cls, kind: 2 });
        continue;
      }
      const frontage = p.lotFront * (cls === 0 ? 0.85 : cls === 2 ? 1.2 : 1) * (1.2 - 0.35 * dens) * (harbor ? 2 : 1) * (0.68 + 0.95 * WL * WL);
      const f = D < p.span * 1.7 ? Math.min(frontage, Math.max(8, D * (harbor ? 2.4 : 1.45))) : frontage;
      const k = Math.max(1, Math.round(Lo / f)), ts = [0];
      for (let q = 1; q < k; q++) ts.push((q + (R() - 0.5) * 0.45) / k);
      ts.push(1);
      const band = dedupe([ax, ay, bx, by, pv[j * 2], pv[j * 2 + 1], pv[i * 2], pv[i * 2 + 1]]);
      if (band.length < 6 || area(band) < 12) continue;
      for (let q = 0; q < k; q++) {
        let pc = band;
        if (q > 0) {
          const t12 = ts[q];
          pc = clipHalf(pc, ax + (bx - ax) * t12, ay + (by - ay) * t12, ux, uy);
        }
        if (q < k - 1) {
          const t2 = ts[q + 1];
          pc = clipHalf(pc, ax + (bx - ax) * t2, ay + (by - ay) * t2, -ux, -uy);
        }
        pc = dedupe(pc);
        if (pc.length < 6 || area(pc) < 12 || !isSimple(pc)) continue;
        const t1 = ts[q], A1x = ax + (bx - ax) * t1, A1y = ay + (by - ay) * t1;
        lots.push({ poly: pc, ox: A1x, oy: A1y, ux, uy, vx, vy, fw: Lo * (ts[q + 1] - t1), fd: D, cls, kind: 0 });
      }
    }
    const inner = ins.inner;
    if (area(inner) > 30) {
      if (p.deadEndLanes > 0 && area(inner) > 700 && R() < p.deadEndLanes) return disjoint(laneSplit(c, poly, lots.filter((l) => insideBlock(l.poly, poly)), inner));
      lots.push({ poly: inner, ox: inner[0], oy: inner[1], ux: 1, uy: 0, vx: 0, vy: 1, fw: 0, fd: 0, cls: 255, kind: 2 });
    }
    return disjoint(lots.filter((l) => insideBlock(l.poly, poly)));
  }
  function disjoint(lots) {
    const out = [], bb = (p) => {
      let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
      for (let i = 0; i < p.length; i += 2) {
        a = Math.min(a, p[i]);
        c = Math.max(c, p[i]);
        b = Math.min(b, p[i + 1]);
        d = Math.max(d, p[i + 1]);
      }
      return [a, b, c, d];
    };
    const boxes = [];
    for (const l of lots) {
      const B = bb(l.poly);
      let ok = true;
      for (let k = 0; k < out.length && ok; k++) {
        const C = boxes[k];
        if (B[0] > C[2] || B[2] < C[0] || B[1] > C[3] || B[3] < C[1]) continue;
        if (polysOverlap(l.poly, out[k].poly, 0.05)) ok = false;
      }
      if (ok) {
        out.push(l);
        boxes.push(B);
      }
    }
    return out;
  }
  function insideBlock(lot, block) {
    let cx = 0, cy = 0;
    const m = lot.length / 2;
    for (let i = 0; i < lot.length; i += 2) {
      cx += lot[i];
      cy += lot[i + 1];
    }
    cx /= m;
    cy /= m;
    for (let i = 0; i < lot.length; i += 2) {
      const dx = cx - lot[i], dy = cy - lot[i + 1], L = Math.hypot(dx, dy) || 1;
      if (!pointInPoly(lot[i] + dx / L * 0.05, lot[i + 1] + dy / L * 0.05, block)) return false;
    }
    const n = lot.length, nb = block.length;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) for (let k = 0, l = nb - 2; k < nb; l = k, k += 2) if (properCross(lot[j], lot[j + 1], lot[i], lot[i + 1], block[l], block[l + 1], block[k], block[k + 1])) return false;
    return true;
  }
  function strips(c, poly) {
    const { p, R } = c, ob = obb(poly);
    if (!ob) return [];
    const lots = [], len = ob.hu * 2, frontage = Math.min(p.lotFront * 1.1, Math.max(7, ob.hv * 2.5));
    const k = Math.max(1, Math.round(len / frontage));
    const ux = ob.ux, uy = ob.uy;
    const s0x = ob.cx - ux * ob.hu, s0y = ob.cy - uy * ob.hu;
    let prev = 0;
    for (let q = 1; q <= k; q++) {
      const t = q === k ? 1 : (q + (R() - 0.5) * 0.3) / k;
      let piece = clipHalf(poly, s0x + ux * len * prev, s0y + uy * len * prev, ux, uy);
      piece = clipHalf(piece, s0x + ux * len * t, s0y + uy * len * t, -ux, -uy);
      piece = dedupe(piece);
      if (piece.length >= 6 && area(piece) > 15) {
        const vx = -uy, vy = ux, ox = s0x + ux * len * prev - vx * ob.hv, oy = s0y + uy * len * prev - vy * ob.hv;
        lots.push({ poly: piece, ox, oy, ux, uy, vx, vy, fw: len * (t - prev), fd: ob.hv * 2, cls: 1, kind: 0 });
      }
      prev = t;
    }
    return lots;
  }
  function laneSplit(c, poly, lots, inner) {
    const { p, o } = c, n = poly.length / 2;
    let bi = -1, bl = 0;
    for (let i = 0; i < n; i++) {
      if (c.b.edgeCls[i] === 255) continue;
      const j2 = (i + 1) % n, L2 = Math.hypot(poly[j2 * 2] - poly[i * 2], poly[j2 * 2 + 1] - poly[i * 2 + 1]);
      if (L2 > bl) {
        bl = L2;
        bi = i;
      }
    }
    if (bi < 0) {
      lots.push({ poly: inner, ox: 0, oy: 0, ux: 1, uy: 0, vx: 0, vy: 1, fw: 0, fd: 0, cls: 255, kind: 2 });
      return lots;
    }
    const j = (bi + 1) % n, ax = poly[bi * 2], ay = poly[bi * 2 + 1], bx = poly[j * 2], by = poly[j * 2 + 1], L = Math.hypot(bx - ax, by - ay);
    const ux = (bx - ax) / L, uy = (by - ay) / L, vx = -uy, vy = ux, mx = (ax + bx) / 2, my = (ay + by) / 2, wl = Math.max(2.4, p.wLane * 0.85);
    let far = 0;
    for (let k = 0; k < inner.length; k += 2) far = Math.max(far, (inner[k] - mx) * vx + (inner[k + 1] - my) * vy);
    let reach = far - 3;
    if (reach >= 12) {
      // A concave block can have interior lots beyond the first boundary along the lane.
      const proposed = reach, halfWidth = wl / 2;
      for (const offset of [-halfWidth, halfWidth]) {
        const x = mx + ux * offset, y = my + uy * offset;
        const endX = x + vx * proposed, endY = y + vy * proposed;
        for (let k = 0; k < n; k++) {
          if (k === bi) continue;
          const next = (k + 1) % n;
          const cross = segX(x, y, endX, endY, poly[k * 2], poly[k * 2 + 1], poly[next * 2], poly[next * 2 + 1]);
          if (cross) reach = Math.min(reach, proposed * cross[0] - halfWidth);
        }
      }
    }
    if (reach < 12) {
      lots.push({ poly: inner, ox: 0, oy: 0, ux: 1, uy: 0, vx: 0, vy: 1, fw: 0, fd: 0, cls: 255, kind: 2 });
      return lots;
    }
    const ex = mx + vx * reach, ey = my + vy * reach;
    o.lanes.push(mx, my, ex, ey, wl);
    const out = [];
    const cutSides = (pl) => [dedupe(clipHalf(pl, mx + ux * wl / 2, my + uy * wl / 2, ux, uy)), dedupe(clipHalf(pl, mx - ux * wl / 2, my - uy * wl / 2, -ux, -uy))];
    for (const lot of lots) {
      if (distPolySeg(lot.poly, mx, my, ex, ey) > wl / 2 + 0.05) {
        out.push(lot);
        continue;
      }
      for (const pc of cutSides(lot.poly)) if (pc.length >= 6 && area(pc) > 14) out.push({ ...lot, poly: pc, fw: lot.fw / 2 });
    }
    const sides = cutSides(inner);
    sides.forEach((half, si) => {
      if (half.length < 6 || area(half) < 20) return;
      const sg = si === 0 ? 1 : -1;
      const f = p.lotFront * 1.05;
      let s0 = Infinity, s1 = -Infinity;
      for (let k2 = 0; k2 < half.length; k2 += 2) {
        const s = (half[k2] - mx) * vx + (half[k2 + 1] - my) * vy;
        s0 = Math.min(s0, s);
        s1 = Math.max(s1, s);
      }
      const k = Math.max(1, Math.round((s1 - s0) / f));
      for (let q = 0; q < k; q++) {
        const a = s0 + (s1 - s0) * q / k, z = s0 + (s1 - s0) * (q + 1) / k;
        let pc = clipHalf(half, mx + vx * a, my + vy * a, vx, vy);
        pc = dedupe(clipHalf(pc, mx + vx * z, my + vy * z, -vx, -vy));
        if (pc.length < 6 || area(pc) < 15) continue;
        const s = sg > 0 ? z : a, oxp = mx + ux * sg * wl / 2 + vx * s, oyp = my + uy * sg * wl / 2 + vy * s;
        out.push({ poly: pc, ox: oxp, oy: oyp, ux: -vx * sg, uy: -vy * sg, vx: ux * sg, vy: uy * sg, fw: z - a, fd: 40, cls: 3, kind: 3 });
      }
    });
    return out;
  }
  function dedupe(p) {
    const o = [];
    for (let i = 0; i < p.length; i += 2) {
      const n = o.length;
      if (n && Math.hypot(o[n - 2] - p[i], o[n - 1] - p[i + 1]) < 0.05) continue;
      o.push(p[i], p[i + 1]);
    }
    if (o.length >= 4 && Math.hypot(o[0] - o[o.length - 2], o[1] - o[o.length - 1]) < 0.05) o.length -= 2;
    return o;
  }
  function spanAt(lot, v) {
    const P2 = lot.poly, n = P2.length;
    let lo = Infinity, hi = -Infinity;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const ua = (P2[j] - lot.ox) * lot.ux + (P2[j + 1] - lot.oy) * lot.uy, va = (P2[j] - lot.ox) * lot.vx + (P2[j + 1] - lot.oy) * lot.vy;
      const ub = (P2[i] - lot.ox) * lot.ux + (P2[i + 1] - lot.oy) * lot.uy, vb = (P2[i] - lot.ox) * lot.vx + (P2[i + 1] - lot.oy) * lot.vy;
      if ((va - v) * (vb - v) > 0 || va === vb) {
        if (va === vb && va === v) {
          lo = Math.min(lo, ua, ub);
          hi = Math.max(hi, ua, ub);
        }
        continue;
      }
      const u = ua + (ub - ua) * (v - va) / (vb - va);
      lo = Math.min(lo, u);
      hi = Math.max(hi, u);
    }
    return [lo, hi];
  }
  function usable(lot, v0, v1) {
    let lo = -Infinity, hi = Infinity;
    for (const v of [v0, (v0 + v1) / 2, v1]) {
      const s = spanAt(lot, v);
      lo = Math.max(lo, s[0]);
      hi = Math.min(hi, s[1]);
    }
    return [lo, hi];
  }
  function depthRange(lot) {
    let lo = Infinity, hi = -Infinity;
    const P2 = lot.poly;
    for (let i = 0; i < P2.length; i += 2) {
      const v = (P2[i] - lot.ox) * lot.vx + (P2[i + 1] - lot.oy) * lot.vy;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    return [lo, hi];
  }
  function W(lot, u, v) {
    return [lot.ox + lot.ux * u + lot.vx * v, lot.oy + lot.uy * u + lot.vy * v];
  }
  function rectW(lot, u0, u1, v0, v1) {
    const a = W(lot, u0, v0), b = W(lot, u1, v0), cc = W(lot, u1, v1), d = W(lot, u0, v1);
    return [a[0], a[1], b[0], b[1], cc[0], cc[1], d[0], d[1]];
  }
  function fits(c, lot, q) {
    for (let i = 0; i < 8; i += 2) if (!pointInPoly(q[i], q[i + 1], lot)) return false;
    const n = lot.length;
    for (let i = 0; i < 8; i += 2) {
      const j = (i + 2) % 8;
      for (let k = 0, l = n - 2; k < n; l = k, k += 2) if (segX(q[i], q[i + 1], q[j], q[j + 1], lot[l], lot[l + 1], lot[k], lot[k + 1], -1e-6)) return false;
    }
    return legal(c, q);
  }
  function legal(c, q) {
    for (const [ax, ay, bx, by, clearance] of c.wallSegments || []) {
      if (distPolySeg(q, ax, ay, bx, by) < clearance) return false;
    }
    const s = c.st.site;
    if (!s.polyDry(q, 1.5, 3)) return false;
    if (s.hasSnow) for (let i = 0; i < 8; i += 2) {
      if (s.snowAt(q[i], q[i + 1])) return false;
    }
    let sl = 0;
    for (let i = 0; i < 8; i += 2) sl = Math.max(sl, s.slopeAt(q[i], q[i + 1]));
    if (sl > c.p.maxSlope * 1.25) return false;
    const g = c.st.graph;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < 8; i += 2) {
      x0 = Math.min(x0, q[i]);
      x1 = Math.max(x1, q[i]);
      y0 = Math.min(y0, q[i + 1]);
      y1 = Math.max(y1, q[i + 1]);
    }
    for (const e of g.edgesNear(x0 - 15, y0 - 15, x1 + 15, y1 + 15)) {
      const a = g.ea[e], b = g.eb[e];
      if (distPolySeg(q, g.x[a], g.y[a], g.x[b], g.y[b]) < g.ew[e] / 2 + 0.3) return false;
    }
    return true;
  }
  function addIn(c, poly, q, roof2, axis, tone, h) {
    if (fits(c, poly, q)) {
      addPart(c, q, roof2, axis, tone, h);
      return true;
    }
    return false;
  }
  function addPart(c, q, roof2, axis, tone, h) {
    const o = c.o;
    o.parts.push(...q);
    o.bld.push(o.nb);
    o.roof.push(roof2);
    o.axis.push(axis);
    o.tone.push(tone);
    o.h.push(h);
  }
  function storeys(c, dens) {
    const [a, b] = c.p.storeys;
    return Math.max(1, Math.min(4, Math.round(a + (b - a) * Math.min(1, dens * 1.1 + (c.R() - 0.5) * 0.4))));
  }
  function building(c, lot) {
    const { p, R, b } = c;
    {
      const [v0] = depthRange(lot);
      if (Math.abs(v0) > 0.02) lot = { ...lot, ox: lot.ox + lot.vx * v0, oy: lot.oy + lot.vy * v0 };
    }
    const [vmin, vmax] = depthRange(lot), fd = vmax - Math.max(0, vmin);
    if (fd < 5 || lot.fw < 3.5) {
      garden3(c, lot.poly);
      return;
    }
    const harbor = b.kind === BLOCK_KIND.harbor, dens = b.density, culture = p.axes.culture, wood = p.axes.material === "wood", WL = b.wealth === void 0 ? 0.5 : b.wealth;
    if (p.newTradition && !harbor && R() > Math.min(1, p.coverage + 0.45)) {
      garden3(c, lot.poly);
      return;
    }
    const rich = WL > 0.66 && !b.village, poor = WL < 0.34 && !b.village;
    const g = p.partyWall || poor && dens > 0.5 ? 0.15 : p.sideGap * (0.6 + 0.8 * R()) * (rich ? 1.8 : 1);
    const sb = culture === "mideast" ? 0.25 : wood ? culture === "west" ? 0.4 + R() * 1.4 : 0.6 + R() * 1 : 0.3;
    const mainRoof = p.roof === "flat" ? ROOF.flat : p.roof === "hip" ? ROOF.hip : ROOF.gable, wingRoof = p.roof === "flat" ? ROOF.flat : ROOF.gable;
    const S = p.span, h = Math.min(4, storeys(c, dens) + (poor && dens > 0.7 && R() < 0.4 ? 1 : 0)), placed = [];
    const footprint2 = (u0, u1, v0, v1) => {
      if (u1 - u0 < 2.4 || v1 - v0 < 2.4) return null;
      const [lo, hi] = usable(lot, v0, v1);
      u0 = Math.max(u0, lo + g);
      u1 = Math.min(u1, hi - g);
      if (u1 - u0 < 2.4) return null;
      const q = rectW(lot, u0, u1, v0, v1);
      return fits(c, lot.poly, q) ? q : null;
    };
    const place = (q, roof2, axis, tone, hh = h) => {
      addPart(c, q, roof2, axis, tone, hh);
      placed.push(q);
    };
    const put = (u0, u1, v0, v1, roof2, axis, tone, hh = h) => {
      const q = footprint2(u0, u1, v0, v1);
      if (!q) return false;
      place(q, roof2, axis, tone, hh);
      return true;
    };
    let plan2 = "row";
    if (harbor && R() < 0.75) plan2 = "warehouse";
    else {
      const w = { ...p.plans };
      if (lot.fw < 11 || fd < 15) w.court = 0;
      if (dens < 0.45) {
        w.detached *= 3;
        w.row *= 0.6;
      }
      if (lot.cls === 0) {
        w.row *= 1.8;
        w.detached *= 0.2;
      }
      if (lot.cls === 3) {
        w.court *= 1.5;
        w.row *= 0.3;
      }
      if (rich) {
        w.court *= culture === "west" ? 1.5 : 3;
        w.detached *= culture === "west" ? 2.5 : 1;
        w.L *= 1.6;
        w.row *= 0.35;
      } else if (poor) {
        w.row *= 2.2;
        w.court *= 0.25;
        w.detached *= dens > 0.5 ? 0.3 : 1.2;
      }
      const canShop = lot.cls <= 1 && lot.fw >= 9 && fd >= 20 && !b.village;
      const groundAt = c.st.site.groundAt?.bind(c.st.site);
      const rise = groundAt && fd >= 20 && lot.fw >= 8 ? groundAt(...W(lot, lot.fw / 2, fd * 0.8)) - groundAt(...W(lot, lot.fw / 2, fd * 0.2)) : 0;
      const shop = canShop ? w.row * 0.58 + w.L * 0.28 : 0;
      const terrace = Math.abs(rise) > 2.6 ? 0.44 + Math.min(0.5, Math.abs(rise) / 10) : 0;
      const tot = w.row + w.L + w.court + w.detached + shop + terrace;
      let r = R() * tot;
      plan2 = (r -= w.row) < 0 ? "row" : (r -= w.L) < 0 ? "L" : (r -= w.court) < 0 ? "court" : (r -= w.detached) < 0 ? "detached" : r < shop ? "shop" : "terrace";
      if (plan2 === "shop" || plan2 === "terrace") {
        const side = lot.fw * 0.23;
        const frontDepth = Math.min(S * 0.95, fd * 0.36);
        const frontEnd = sb + frontDepth, rear = Math.min(fd - 7, frontEnd + Math.max(4, fd * 0.15));
        const rearEnd = Math.min(fd - 0.9, rear + S * 1.12);
        const front = footprint2(side, lot.fw, sb, frontEnd);
        const back = footprint2(side * (plan2 === "terrace" ? 0.5 : 0.12), lot.fw * 0.91, rear, rearEnd);
        const middle = rectW(lot, side * 0.45, lot.fw * 0.91, frontEnd + 0.45, rear - 0.45);
        if (front && back && rear - frontEnd > 2 && fits(c, lot.poly, middle)) {
          const tone = R.int(6);
          place(front, wingRoof, plan2 === "shop" ? 0 : 1, tone, h);
          place(back, mainRoof, 0, (tone + 1) % 6, plan2 === "terrace" && rise > 0 ? Math.min(4, h + 1) : h);
          c.o.yards.push(...middle);
          c.o.yardKind.push(plan2 === "shop" ? 5 : 3);
          const laneU = side * 0.5, laneHalf = Math.min(0.8, side * 0.22);
          const laneEnd = frontEnd + Math.min(1.1, (rear - frontEnd) / 2);
          const lane = rectW(lot, laneU - laneHalf, laneU + laneHalf, 1.05, laneEnd);
          if (fits(c, lot.poly, lane)) c.o.lanes.push(...W(lot, laneU, 1.05), ...W(lot, laneU, laneEnd), laneHalf * 2);
          if (plan2 === "terrace") c.o.walls.push(...W(lot, side * 0.45, rear - 0.4), ...W(lot, lot.fw * 0.91, rear - 0.4));
          door(c, lot, (side + lot.fw) / 2, sb, plan2 === "shop" ? 2.8 : 1.5);
          c.o.nb++;
          return;
        }
        plan2 = "row";
      }
    }
    const tone0 = R.int(6);
    let ok = false, yardFrom = sb, vmaxCut = null;
    const across = (wid) => culture === "west" && wid <= S * 1.05 && R() < p.ridgeAcross;
    if (plan2 === "warehouse") {
      const dd = Math.min(fd - sb - 1, 30, S * 2.6);
      ok = put(0, lot.fw, sb, sb + dd, ROOF.gable, lot.fw > dd ? 0 : 1, 6, 1);
      yardFrom = sb + dd;
    } else if (plan2 === "court") {
      const isE = culture === "east", wf = (isE ? 0.55 : 0.6) * S, wb = (isE ? 1 : 0.62) * S, ws = (isE ? 0.68 : 0.6) * S;
      const depth = Math.min(fd - sb - (wood ? 2.5 : 1), isE ? S * 3.6 : S * 2.9);
      const vb = sb + depth;
      if (depth > wf + wb + 3.5) {
        const tone = tone0;
        ok = put(0, lot.fw, sb, sb + wf, isE ? ROOF.gable : wingRoof, 0, tone, Math.max(1, h - 1));
        ok = put(0, lot.fw, vb - wb, vb, isE ? mainRoof : wingRoof, 0, tone, h) || ok;
        const [lo, hi] = usable(lot, sb + wf, vb - wb), cw = hi - lo - 2 * g;
        if (cw > 2 * ws + 3.5) {
          put(lo, lo + g + ws, sb + wf + 0.1, vb - wb - 0.1, wingRoof, 1, tone, Math.max(1, h - 1));
          put(hi - g - ws, hi, sb + wf + 0.1, vb - wb - 0.1, wingRoof, 1, tone, Math.max(1, h - 1));
        }
        if (ok) {
          const [clo, chi] = usable(lot, sb + wf, vb - wb), cu0 = clo + g + (cw > 2 * ws + 3.5 ? ws : 0) + 0.3, cu1 = chi - g - (cw > 2 * ws + 3.5 ? ws : 0) - 0.3;
          if (cu1 - cu0 > 2) {
            c.o.yards.push(...rectW(lot, cu0, cu1, sb + wf + 0.3, vb - wb - 0.3));
            c.o.yardKind.push(3);
            if (R() < (isE ? 0.7 : 0.85)) tree(c, ...W(lot, (cu0 + cu1) / 2 + (R() - 0.5) * 2, (sb + wf + vb - wb) / 2), Math.min(3.2, (cu1 - cu0) / 3));
          }
          const du = culture === "mideast" ? lot.fw * (0.2 + 0.15 * R()) : lot.fw / 2;
          door(c, lot, du, sb, wood ? 3.2 : 2.6);
          if (isE && wood) put(lot.fw * 0.18, lot.fw * 0.82, vb - wb - 1.6, vb - wb - 0.05, ROOF.shed, 0, 7, 1);
        }
        yardFrom = vb;
      }
      if (!ok) plan2 = "row";
    }
    if (plan2 === "L" || plan2 === "row") {
      const ac = across(lot.fw - 2 * g);
      const dm = ac ? Math.min(fd * 0.62, S * 1.75) : Math.min(fd * (0.45 + 0.25 * dens), S * (wood ? 1 : 1.15));
      ok = put(0, lot.fw, sb, sb + dm, ac ? ROOF.gable : mainRoof === ROOF.hip && lot.fw < 10 ? ROOF.gable : mainRoof, ac ? 1 : 0, tone0, h);
      yardFrom = sb + dm;
      if (ok) {
        door(c, lot, lot.fw * (0.3 + 0.4 * R()), sb, wood ? 2.8 : 1.8);
        if (wood && culture !== "mideast" && lot.cls <= 1 && R() < 0.45) put(lot.fw * 0.08, lot.fw * 0.92, Math.max(0.2, sb - 1.5), sb - 0.05, ROOF.shed, 0, 7, 1);
        if (plan2 === "L") {
          const [lo, hi] = usable(lot, yardFrom, yardFrom + 4), ww = Math.min(S * 0.75, (hi - lo - 2 * g) * 0.45), wl = Math.min(S * 1.5, fd - dm - sb - 2.5);
          if (ww > 3 && wl > 3) {
            const left = R() < 0.5;
            if (left) put(lo, lo + g + ww, yardFrom + 0.05, yardFrom + wl, wingRoof, 1, tone0, Math.max(1, h - 1));
            else put(hi - g - ww, hi, yardFrom + 0.05, yardFrom + wl, wingRoof, 1, tone0, Math.max(1, h - 1));
            yardFrom += wl * 0.5;
          }
        }
      }
    }
    if (plan2 === "detached" || !ok) {
      const ww = Math.min(lot.fw - 2 * g - 1.5, S * 1.35), dd = Math.min(fd * 0.42, S * (wood ? 0.95 : 1.05)), v0 = sb + (dens < 0.5 ? 2 + R() * 4 : 0.5);
      const [lo, hi] = usable(lot, v0, v0 + dd), mid = (lo + hi) / 2 + (R() - 0.5) * Math.max(0, hi - lo - ww - 2 * g) * 0.6;
      ok = put(mid - ww / 2, mid + ww / 2, v0, v0 + dd, wood && culture !== "mideast" ? ROOF.gable : mainRoof, ww >= dd ? 0 : 1, tone0, Math.max(1, h - 1));
      if (ok) {
        door(c, lot, mid, v0, 1.6);
        yardFrom = v0 + dd;
        if (v0 > 2.5) {
          c.o.yards.push(...rectW(lot, Math.max(lo, 0) + 0.4, Math.min(hi, lot.fw) - 0.4, 0.4, v0 - 0.4));
          c.o.yardKind.push(2);
        }
      }
    }
    if (ok) c.o.nb++;
    let usedV = yardFrom;
    for (const q of placed) for (let k = 0; k < 8; k += 2) usedV = Math.max(usedV, (q[k] - lot.ox) * lot.vx + (q[k + 1] - lot.oy) * lot.vy);
    if (ok && poor && dens > 0.45 && vmax - usedV > S * 1.2 + 3) {
      const bd = Math.min(S * 0.9, (vmax - usedV) * 0.5), v1 = vmax - 0.8, v0 = v1 - bd;
      if (v0 > usedV + 2 && put(0, lot.fw, v0, v1, wingRoof, 0, (tone0 + 3) % 6, Math.max(1, h - 1))) {
        c.o.nb++;
        vmaxCut = v0 - 0.6;
      }
    }
    const yv0 = yardFrom + 0.6, yv1 = (vmaxCut !== null ? vmaxCut : vmax) - 0.6;
    if (yv1 - yv0 > 2.5) {
      const [lo, hi] = usable(lot, yv0, yv1);
      if (hi - lo > 2.5) {
        const kind = rich ? 2 : poor ? 1 : culture === "mideast" && !wood ? 1 : culture === "east" ? R() < 0.5 ? 0 : 2 : R() < 0.6 ? 0 : 2;
        c.o.yards.push(...rectW(lot, lo + 0.4, hi - 0.4, yv0, yv1));
        c.o.yardKind.push(kind);
        const nt = Math.min(rich ? 8 : poor ? 1 : 3, Math.floor((yv1 - yv0) * (hi - lo) / (rich ? 45 : 90)));
        for (let k = 0; k < nt; k++) {
          const [x, y] = W(lot, lo + 1.5 + R() * (hi - lo - 3), yv0 + 1.5 + R() * (yv1 - yv0 - 3));
          if (placed.every((q) => !pointInPoly(x, y, q))) tree(c, x, y, 1.6 + R() * 1.8);
        }
      }
    }
    void fence;
  }
  function door(c, lot, u, v, w) {
    const [x, y] = W(lot, u, v);
    c.o.doors.push(x, y, Math.atan2(lot.uy, lot.ux), w);
  }
  function tree(c, x, y, r) {
    const site = c.st.site;
    if (!site.wet(x, y, r) && supportsTrees(site, x, y)) c.o.trees.push(x, y, r);
  }
  function fence(c, lot) {
    const P2 = lot.poly, n = P2.length, cx = P2.reduce((s, v, i) => i % 2 ? s : s + v, 0) / (n / 2), cy = P2.reduce((s, v, i) => i % 2 ? s + v : s, 0) / (n / 2);
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const ax = P2[j], ay = P2[j + 1], bx = P2[i], by = P2[i + 1];
      const va = (ax - lot.ox) * lot.vx + (ay - lot.oy) * lot.vy, vb = (bx - lot.ox) * lot.vx + (by - lot.oy) * lot.vy;
      if (Math.abs(va) < 0.3 && Math.abs(vb) < 0.3) continue;
      const k = 0.25, s = (x, y) => {
        const dx = cx - x, dy = cy - y, L = Math.hypot(dx, dy) || 1;
        return [x + dx / L * k, y + dy / L * k];
      };
      const a = s(ax, ay), b = s(bx, by);
      c.o.walls.push(a[0], a[1], b[0], b[1]);
    }
  }
  function publicCourt(c, poly) {
    const ob = obb(poly);
    const plot = ob && Math.min(ob.hu, ob.hv) > 7 && fitRect(c, poly, ob.hu * 2, ob.hv * 2, ob);
    if (!plot || area(plot) < 135) {
      scatterTrees(c, poly, 4e-3);
      return;
    }
    const ground = c.st.site, elevations = [];
    for (let i = 0; i < 8; i += 2) elevations.push(ground.groundAt(plot[i], plot[i + 1]));
    const form = courtForm(
      c.p.axes.culture,
      Math.max(...elevations) - Math.min(...elevations),
      hash32(c.p.seed, "public-court", c.b.id) >>> 0
    );
    const groundKinds = { paving: 5, sand: 7, lawn: 6, pool: 4, trees: 6, stair: 3 };
    for (const [u0, u1, v0, v1, kind] of courtPieces(form)) {
      const q = subRect(plot, u0, u1, v0, v1);
      if (kind === "shelter") {
        const culture = c.p.axes.culture;
        const roof2 = culture === "east" ? ROOF.hip : culture === "mideast" ? ROOF.flat : ROOF.gable;
        if (area(q) >= 10 && addIn(c, poly, q, roof2, 0, 2, 1)) c.o.nb++;
      } else if (kind === "wall") {
        c.o.walls.push(q[0], q[1], q[2], q[3]);
      } else {
        c.o.yards.push(...q);
        c.o.yardKind.push(groundKinds[kind]);
        if (kind === "trees") {
          const count = Math.max(2, Math.min(6, Math.floor(Math.hypot(q[2] - q[0], q[3] - q[1]) / 4)));
          for (let i = 0; i < count; i++) {
            const t = (i + 0.5) / count;
            tree(c, q[0] + (q[2] - q[0]) * t + (q[6] - q[0]) / 2, q[1] + (q[3] - q[1]) * t + (q[7] - q[1]) / 2, 2.1);
          }
        }
      }
    }
  }
  function garden3(c, poly) {
    const A = area(poly);
    if (A < 20) return;
    if (c.p.axes.culture === "mideast" && c.p.axes.material === "stone") scatterTrees(c, poly, 3e-3);
    else scatterTrees(c, poly, c.p.axes.culture === "east" ? 6e-3 : 9e-3);
  }
  function scatterTrees(c, poly, density) {
    const A = area(poly), k = Math.min(60, Math.round(A * density)), [x0, y0, x1, y1] = bboxOf(poly);
    for (let i = 0, tries = 0; i < k && tries < k * 6; tries++) {
      const x = x0 + c.R() * (x1 - x0), y = y0 + c.R() * (y1 - y0);
      if (!pointInPoly(x, y, poly)) continue;
      tree(c, x, y, 2 + c.R() * 2.5);
      i++;
    }
  }
  function bboxOf(p) {
    let a = Infinity, b = Infinity, cc = -Infinity, d = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      a = Math.min(a, p[i]);
      cc = Math.max(cc, p[i]);
      b = Math.min(b, p[i + 1]);
      d = Math.max(d, p[i + 1]);
    }
    return [a, b, cc, d];
  }
  function fitRect(c, poly, wantU, wantV, ob = obb(poly), cu = 0, cv = 0) {
    if (!ob) return null;
    for (let s = 1; s > 0.25; s *= 0.88) {
      const hu = Math.min(wantU / 2, ob.hu * 0.92) * s, hv = Math.min(wantV / 2, ob.hv * 0.92) * s;
      const cx = ob.cx + ob.ux * cu - ob.uy * cv, cy = ob.cy + ob.uy * cu + ob.ux * cv;
      const q = [cx - ob.ux * hu + ob.uy * hv, cy - ob.uy * hu - ob.ux * hv, cx + ob.ux * hu + ob.uy * hv, cy + ob.uy * hu - ob.ux * hv, cx + ob.ux * hu - ob.uy * hv, cy + ob.uy * hu + ob.ux * hv, cx - ob.ux * hu - ob.uy * hv, cy - ob.uy * hu + ob.ux * hv];
      const qq = area(q) > 0 ? q : [q[6], q[7], q[4], q[5], q[2], q[3], q[0], q[1]];
      if (fits(c, poly, qq)) return qq;
    }
    return null;
  }
  function subRect(q, a0, a1, b0, b1) {
    const ux = q[2] - q[0], uy = q[3] - q[1], vx = q[6] - q[0], vy = q[7] - q[1];
    const P2 = (a, b) => [q[0] + ux * a + vx * b, q[1] + uy * a + vy * b];
    return [...P2(a0, b0), ...P2(a1, b0), ...P2(a1, b1), ...P2(a0, b1)];
  }
  function market(c, poly) {
    const { p, R, o } = c;
    pushLot(o, poly, 4);
    const ob = obb(poly);
    if (!ob) return;
    const culture = p.axes.culture, wood = p.axes.material === "wood";
    const compact = c.st.site.input.city.population < 1e4 && area(poly) < 1500;
    const form = marketForm(ob.hu, ob.hv, area(poly) / (4 * ob.hu * ob.hv), hash32(p.seed, "market-form", c.b.id) >>> 0);
    const hallDepth = wood ? 9 : 11;
    const vHall = form === "aisle" || form === "nodes" ? ob.hv * 0.63 : 0;
    const uHall = form === "rim" ? ob.hu * 0.55 : 0;
    const hall3 = compact || form === "corner" ? null : culture === "mideast" ? fitRect(c, poly, Math.min(70, ob.hu * 1.6), hallDepth, ob, uHall, vHall) : culture === "east" ? fitRect(c, poly, 14, 14, ob, uHall, vHall) : fitRect(c, poly, 26, hallDepth, ob, uHall, vHall);
    if (hall3) {
      if (culture === "mideast") {
        addIn(c, poly, hall3, ROOF.flat, 0, 4, 1);
        const n = Math.max(2, Math.round(Math.hypot(hall3[2] - hall3[0], hall3[3] - hall3[1]) / 12));
        for (let k = 0; k < n; k++) {
          const a = (k + 0.3) / n, b = (k + 0.7) / n;
          addIn(c, poly, subRect(hall3, a, b, 0.22, 0.78), ROOF.dome, 0, wood ? 5 : 4, 2);
        }
      } else addIn(c, poly, hall3, culture === "east" ? ROOF.hip : ROOF.gable, 0, culture === "east" ? 3 : 2, culture === "east" ? 3 : 2);
      o.nb++;
    }
    const margin = compact ? 3 : 5, hu = Math.max(0, ob.hu - margin), hv = Math.max(0, ob.hv - margin), step = compact ? 5.5 : 6.5;
    const stallAt = (a, b2) => {
      const cx = ob.cx + ob.ux * a - ob.uy * b2, cy = ob.cy + ob.uy * a + ob.ux * b2, s = 1.4 + R() * 0.5;
      const q = [-s, -s, s, -s, s, s, -s, s].map((d, i, pt) => i % 2 ? cy + ob.uy * pt[i - 1] + ob.ux * d : cx + ob.ux * d - ob.uy * pt[i + 1]);
      if (hall3 && polyNear(hall3, cx, cy, s + 2.5) || !fits(c, poly, q)) return;
      o.stalls.push(...q);
    };
    for (const [a, b2] of marketStations(form, hu, hv, step)) {
      if (o.stalls.length && R() < 0.18) continue;
      stallAt(a, b2);
    }
    if (!o.stalls.length && !hall3) for (const a of [0, -hu / 2, hu / 2]) {
      stallAt(a, 0);
      if (o.stalls.length) break;
    }
    tree(c, ob.cx + ob.ux * hu * 0.6, ob.cy + ob.uy * hu * 0.6, 2.8);
  }
  function polyNear(q, x, y, r) {
    return distPolySeg(q, x, y, x, y) < r;
  }
  function civic(c, poly) {
    const { p, R, o } = c;
    pushLot(o, poly, 5);
    const ob = obb(poly);
    if (!ob) return;
    const culture = p.axes.culture, wood = p.axes.material === "wood";
    const n = poly.length, cx = ob.cx, cy = ob.cy;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const ax = poly[j], ay = poly[j + 1], bx = poly[i], by = poly[i + 1], L = Math.hypot(bx - ax, by - ay);
      if (L < 2) continue;
      const s = (x, y) => {
        const dx = cx - x, dy = cy - y, l = Math.hypot(dx, dy) || 1;
        return [x + dx / l * 0.4, y + dy / l * 0.4];
      };
      const a = s(ax, ay), b = s(bx, by);
      if (L > 24 && i === 2) {
        const g1 = 0.5 - 2.2 / L, g2 = 0.5 + 2.2 / L;
        o.walls.push(a[0], a[1], a[0] + (b[0] - a[0]) * g1, a[1] + (b[1] - a[1]) * g1, a[0] + (b[0] - a[0]) * g2, a[1] + (b[1] - a[1]) * g2, b[0], b[1]);
        o.doors.push((ax + bx) / 2, (ay + by) / 2, Math.atan2(by - ay, bx - ax), 4.4);
      } else o.walls.push(a[0], a[1], b[0], b[1]);
    }
    if (culture === "west") {
      const nave = fitRect(c, poly, Math.min(56, ob.hu * 1.5), wood ? 10 : 13, ob, -ob.hu * 0.05, 0);
      if (nave) {
        addIn(c, poly, subRect(nave, 0.16, 0.82, 0, 1), ROOF.gable, 0, wood ? 1 : 2, 3);
        addIn(c, poly, subRect(nave, 0.82, 1, 0.18, 0.82), ROOF.hip, 0, wood ? 1 : 2, 3);
        addIn(c, poly, subRect(nave, 0, 0.16, 0.12, 0.88), ROOF.tower, 0, wood ? 1 : 3, 5);
        if (!wood) {
          addIn(c, poly, subRect(nave, 0.56, 0.7, -0.45, 0), ROOF.gable, 1, 2, 3);
          addIn(c, poly, subRect(nave, 0.56, 0.7, 1, 1.45), ROOF.gable, 1, 2, 3);
          for (const a of [0.28, 0.4, 0.86]) for (const [b0, b1] of [[-0.12, 0], [1, 1.12]]) addIn(c, poly, subRect(nave, a, a + 0.03, b0, b1), ROOF.flat, 0, 3, 1);
        }
        o.nb++;
      }
      scatterTrees(c, poly, 3e-3);
    } else if (culture === "east") {
      const core = fitRect(c, poly, Math.min(60, ob.hu * 1.7), Math.min(54, ob.hv * 1.7), ob);
      if (core) {
        addIn(c, poly, subRect(core, 0.3, 0.7, 0.62, 0.95), ROOF.hip, 0, wood ? 3 : 0, 2);
        addIn(c, poly, subRect(core, 0.38, 0.62, 0.02, 0.17), ROOF.gable, 0, wood ? 3 : 0, 1);
        addIn(c, poly, subRect(core, 0.05, 0.22, 0.25, 0.58), ROOF.gable, 1, wood ? 3 : 0, 1);
        addIn(c, poly, subRect(core, 0.78, 0.95, 0.25, 0.58), ROOF.gable, 1, wood ? 3 : 0, 1);
        if (wood) addIn(c, poly, subRect(core, 0.3, 0.7, 0.58, 0.62), ROOF.shed, 0, 7, 1);
        o.yards.push(...subRect(core, 0.24, 0.76, 0.2, 0.58));
        o.yardKind.push(3);
        for (const a of [0.3, 0.7]) tree(c, ...subRect(core, a, a, 0.38, 0.38).slice(0, 2), 3);
        o.nb++;
      }
      scatterTrees(c, poly, 2e-3);
    } else {
      const core = fitRect(c, poly, Math.min(64, ob.hu * 1.7), Math.min(50, ob.hv * 1.7), ob);
      if (core) {
        addIn(c, poly, subRect(core, 0, 1, 0.6, 1), ROOF.flat, 0, 4, 2);
        addIn(c, poly, subRect(core, 0.36, 0.64, 0.64, 0.96), ROOF.dome, 0, wood ? 5 : 4, 3);
        if (!wood) {
          addIn(c, poly, subRect(core, 0.12, 0.28, 0.7, 0.9), ROOF.dome, 0, 4, 2);
          addIn(c, poly, subRect(core, 0.72, 0.88, 0.7, 0.9), ROOF.dome, 0, 4, 2);
        }
        addIn(c, poly, subRect(core, 0, 0.1, 0, 0.58), ROOF.flat, 1, 4, 1);
        addIn(c, poly, subRect(core, 0.9, 1, 0, 0.58), ROOF.flat, 1, 4, 1);
        addIn(c, poly, subRect(core, 0.1, 0.9, 0, 0.1), ROOF.flat, 0, 4, 1);
        addIn(c, poly, subRect(core, 0.02, 0.08, 0.62, 0.7), ROOF.tower, 0, 4, 6);
        o.yards.push(...subRect(core, 0.1, 0.9, 0.1, 0.58));
        o.yardKind.push(1);
        tree(c, ...subRect(core, 0.5, 0.5, 0.34, 0.34).slice(0, 2), 2.2);
        o.nb++;
      }
    }
    void R;
  }

  // 星球推演 · 城市生成器源码/src/harbor-access.ts
  function roadTouchesDock(g, poly, radius) {
    const [x0, y0, x1, y1] = bbox(poly);
    for (const e of g.edgesNear(x0 - radius, y0 - radius, x1 + radius, y1 + radius)) {
      if (g.ebridge[e]) continue;
      const a = g.ea[e], b = g.eb[e];
      if (distPolySeg(poly, g.x[a], g.y[a], g.x[b], g.y[b]) <= g.ew[e] / 2 + 0.05) return true;
    }
    return false;
  }
  function reachableDocks(docks, touchesRoad) {
    const reached = /* @__PURE__ */ new Set();
    const queue2 = [];
    const boxes = docks.map((d) => bbox(d.poly));
    for (let i = 0; i < docks.length; i++) if (touchesRoad(docks[i].poly)) {
      queue2.push(i);
      reached.add(i);
    }
    for (let k = 0; k < queue2.length; k++) {
      const id = queue2[k], bounds = boxes[id], from = docks[id].poly;
      for (let j = 0; j < docks.length; j++) {
        if (reached.has(j)) continue;
        const [x0, y0, x1, y1] = boxes[j];
        if (x0 > bounds[2] + 0.05 || y0 > bounds[3] + 0.05 || x1 < bounds[0] - 0.05 || y1 < bounds[1] - 0.05) continue;
        const to = docks[j].poly;
        for (let i = 0; i < to.length; i += 2) {
          const next = (i + 2) % to.length;
          if (distPolySeg(from, to[i], to[i + 1], to[next], to[next + 1]) > 0.05) continue;
          reached.add(j);
          queue2.push(j);
          break;
        }
      }
    }
    return reached;
  }

  // 星球推演 · 城市生成器源码/src/validate.js
  function convexClipRing(p) {
    if (area(p) <= 0) return false;
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length, k = (i + 4) % p.length;
      const turn = (p[j] - p[i]) * (p[k + 1] - p[j + 1]) - (p[j + 1] - p[i + 1]) * (p[k] - p[j]);
      if (turn < 0) return false;
    }
    return true;
  }
  function blockInteriorsOverlap(a, b) {
    if (!polysOverlap(a, b, 0.05)) return false;
    if (convexClipRing(b)) return Math.abs(area(clipConvex(a, b))) > 1e-6;
    if (convexClipRing(a)) return Math.abs(area(clipConvex(b, a))) > 1e-6;
    return true;
  }
  function audit(st, details) {
    const t0 = typeof performance !== "undefined" ? performance.now() : 0;
    const g = st.graph, site = st.site, sk = st.skeleton;
    const alive = [];
    for (let e = 0; e < g.ea.length; e++) if (g.alive[e]) alive.push(e);
    let crossings = 0, wetEdges = 0, badBridges = 0, overSea = 0, bridges = 0;
    const eg = new Grid(50);
    for (const e of alive) {
      const a = g.ea[e], b = g.eb[e];
      eg.insertBox(e, Math.min(g.x[a], g.x[b]), Math.min(g.y[a], g.y[b]), Math.max(g.x[a], g.x[b]), Math.max(g.y[a], g.y[b]));
    }
    const stamp = new Int32Array(g.ea.length + 1);
    let mark = 0;
    const checkedDecks = /* @__PURE__ */ new Set();
    function checkDeck(firstEdge) {
      if (checkedDecks.has(firstEdge)) return;
      const nodes = [g.ea[firstEdge]], seen = new Set(nodes);
      let edges = 0, landings = 0, valid = true;
      for (let i = 0; i < nodes.length; i++) {
        const node2 = nodes[i], adjacent = g.adj[node2].filter((e) => g.alive[e]);
        const deck = adjacent.filter((e) => g.ebridge[e]);
        if (deck.length < adjacent.length) {
          landings++;
          if (site.wet(g.x[node2], g.y[node2])) valid = false;
        } else if (deck.length < 2) valid = false;
        for (const e of deck) {
          if (checkedDecks.has(e)) continue;
          checkedDecks.add(e);
          edges++;
          const other = g.other(e, node2);
          if (!seen.has(other)) {
            seen.add(other);
            nodes.push(other);
          }
        }
      }
      if (!valid || landings < 2) badBridges += edges;
    }
    for (const e of alive) {
      const a = g.ea[e], b = g.eb[e], ax = g.x[a], ay = g.y[a], bx = g.x[b], by = g.y[b];
      const near = [];
      mark++;
      eg.query(Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by), near, stamp, mark);
      for (const f of near) {
        if (f <= e) continue;
        const c = g.ea[f], d = g.eb[f];
        if (c === a || c === b || d === a || d === b) continue;
        if (segX(ax, ay, bx, by, g.x[c], g.y[c], g.x[d], g.y[d], -1e-6)) crossings++;
      }
      if (g.ebridge[e]) {
        bridges++;
        checkDeck(e);
        if (!bridgeAvoidsOpenWater(site, ax, ay, bx, by)) overSea++;
      } else if (!site.segDry(ax, ay, bx, by, 0, 3)) wetEdges++;
    }
    let dangling = 0;
    for (let n = 0; n < g.nodeCount; n++) {
      if (g.degree(n) !== 1 || g.nodeKeep[n]) continue;
      const e = g.adj[n].find((f) => g.alive[f]);
      if (e !== void 0 && g.ecls[e] > 0) dangling++;
    }
    let comps = 0;
    {
      const seen = new Uint8Array(g.nodeCount);
      for (let s = 0; s < g.nodeCount; s++) {
        if (seen[s] || !g.degree(s)) continue;
        comps++;
        const q = [s];
        seen[s] = 1;
        while (q.length) {
          const u = q.pop();
          for (const e of g.adj[u]) {
            if (!g.alive[e]) continue;
            const v = g.other(e, u);
            if (!seen[v]) {
              seen[v] = 1;
              q.push(v);
            }
          }
        }
      }
    }
    const roadNear = (poly, tol) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < poly.length; i += 2) {
        x0 = Math.min(x0, poly[i]);
        x1 = Math.max(x1, poly[i]);
        y0 = Math.min(y0, poly[i + 1]);
        y1 = Math.max(y1, poly[i + 1]);
      }
      const near = [];
      mark++;
      eg.query(x0 - 20, y0 - 20, x1 + 20, y1 + 20, near, stamp, mark);
      for (const e of near) {
        const a = g.ea[e], b = g.eb[e];
        if (distPolySeg(poly, g.x[a], g.y[a], g.x[b], g.y[b]) < g.ew[e] / 2 - tol) return true;
      }
      return false;
    };
    let blockOverlaps = 0;
    {
      const bg = new Grid(120);
      sk.blocks.forEach((b, i) => bg.insertBox(i, b.bbox[0], b.bbox[1], b.bbox[2], b.bbox[3]));
      const bs = new Int32Array(sk.blocks.length + 1);
      let bm = 0;
      sk.blocks.forEach((b, i) => {
        const near = [];
        bm++;
        bg.query(b.bbox[0], b.bbox[1], b.bbox[2], b.bbox[3], near, bs, bm);
        for (const j of near) if (j > i && blockInteriorsOverlap(b.poly, sk.blocks[j].poly)) blockOverlaps++;
      });
    }
    let lots = 0, lotWet = 0, lotRoad = 0, lotOver = 0, parts = 0, bWet = 0, bRoad = 0, bOver = 0, steep = 0, outside = 0, onLane = 0, stalls = 0, buildings = 0;
    const pg = new Grid(30), allParts = [];
    const byId = new Map(details.map((d) => [d.id, d]));
    for (const b of sk.blocks) {
      const d = byId.get(b.id);
      if (!d) continue;
      buildings += d.buildings;
      const lp = [];
      for (let k = 0; k < d.lotOff.length; k++) {
        const a = d.lotOff[k] * 2, z = k + 1 < d.lotOff.length ? d.lotOff[k + 1] * 2 : d.lots.length, poly = d.lots.subarray(a, z);
        lots++;
        lp.push(poly);
        if (d.lotKind[k] !== 4 && d.lotKind[k] !== 5 && !site.polyDry(poly, 0, 3)) lotWet++;
        if (roadNear(poly, 0.05)) lotRoad++;
      }
      for (let i = 0; i < lp.length; i++) for (let j = i + 1; j < lp.length; j++) if (polysOverlap(lp[i], lp[j], 0.05)) lotOver++;
      for (let k = 0; k < d.partBld.length; k++) {
        const q = d.parts.subarray(k * 8, k * 8 + 8);
        parts++;
        if (!site.polyDry(q, 0, 2)) bWet++;
        if (roadNear(q, 0.02)) bRoad++;
        let sl = 0;
        for (let i = 0; i < 8; i += 2) sl = Math.max(sl, site.slopeAt(q[i], q[i + 1]));
        if (sl > st.params.maxSlope * 1.25 + 1e-6) steep++;
        for (let i = 0; i < 8; i += 2) if (!pointInPoly(q[i], q[i + 1], b.poly)) {
          outside++;
          break;
        }
        for (let l = 0; l < d.lanes.length; l += 5) if (distPolySeg(q, d.lanes[l], d.lanes[l + 1], d.lanes[l + 2], d.lanes[l + 3]) < d.lanes[l + 4] / 2 - 0.02) {
          onLane++;
          break;
        }
        const key = b.id * 1e5 + d.partBld[k];
        allParts.push({ q, key });
      }
      for (let k = 0; k < d.stalls.length; k += 8) {
        stalls++;
        allParts.push({ q: d.stalls.subarray(k, k + 8), key: -1 - allParts.length });
      }
    }
    allParts.forEach((p, i) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let k = 0; k < 8; k += 2) {
        x0 = Math.min(x0, p.q[k]);
        x1 = Math.max(x1, p.q[k]);
        y0 = Math.min(y0, p.q[k + 1]);
        y1 = Math.max(y1, p.q[k + 1]);
      }
      pg.insertBox(i, x0, y0, x1, y1);
      p.bb = [x0, y0, x1, y1];
    });
    {
      const ps = new Int32Array(allParts.length + 1);
      let pm = 0;
      allParts.forEach((p, i) => {
        const bb = p.bb, near = [];
        pm++;
        pg.query(bb[0], bb[1], bb[2], bb[3], near, ps, pm);
        for (const j of near) {
          if (j <= i || allParts[j].key === p.key) continue;
          if (satDepth(p.q, allParts[j].q) > 0.02) bOver++;
        }
      });
    }
    let bldOnWall = 0, roadThroughWall = 0, wallInWater = 0;
    if (sk.fort) {
      const wg = new Grid(40), segs = [];
      for (const w of sk.fort.walls) {
        const P2 = w.pts;
        for (let i = 2; i < P2.length; i += 2) {
          const id = segs.length;
          segs.push([P2[i - 2], P2[i - 1], P2[i], P2[i + 1], w.w / 2, w.kind]);
          wg.insertBox(id, Math.min(P2[i - 2], P2[i]) - w.w, Math.min(P2[i - 1], P2[i + 1]) - w.w, Math.max(P2[i - 2], P2[i]) + w.w, Math.max(P2[i - 1], P2[i + 1]) + w.w);
          if (w.kind !== "wing" && site.wet((P2[i - 2] + P2[i]) / 2, (P2[i - 1] + P2[i + 1]) / 2, -1)) wallInWater++;
        }
      }
      const ws = new Int32Array(segs.length + 1);
      let wm = 0;
      for (const p0 of allParts) {
        if (p0.key < 0) continue;
        const bb = p0.bb, near = [];
        wm++;
        wg.query(bb[0], bb[1], bb[2], bb[3], near, ws, wm);
        for (const id of near) {
          const S = segs[id];
          if (distPolySeg(p0.q, S[0], S[1], S[2], S[3]) < S[4] - 0.05) {
            bldOnWall++;
            break;
          }
        }
      }
      const gateFeat = sk.fort.features.filter((f) => f.kind === "gatehouse" || f.kind === "watergate");
      for (const e of alive) {
        const a = g.ea[e], b = g.eb[e], ax = g.x[a], ay = g.y[a], bx = g.x[b], by = g.y[b], near = [];
        wm++;
        wg.query(Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by), near, ws, wm);
        for (const id of near) {
          const S = segs[id];
          if (S[5] === "palace" || S[5] === "citadel") continue;
          const r = segX(ax, ay, bx, by, S[0], S[1], S[2], S[3], 0);
          if (!r) continue;
          const x = ax + (bx - ax) * r[0], y = ay + (by - ay) * r[0];
          if (!gateFeat.some((f) => Math.hypot(f.x - x, f.y - y) < Math.max(14, f.s))) roadThroughWall++;
        }
      }
    }
    const radius = alive.reduce((r, e) => Math.max(r, g.ew[e] / 2 + 0.1), 0);
    const reached = reachableDocks(sk.docks, (poly) => roadTouchesDock(g, poly, radius));
    const dockBad = sk.docks.length - reached.size;
    let dockDry = 0;
    for (const dock of sk.docks) {
      const p = dock.poly;
      if (dock.kind === "quay") {
        if (![0, 4].some((i) => site.wet((p[i] + p[i + 2]) / 2, (p[i + 1] + p[i + 3]) / 2))) dockDry++;
      } else if (!site.wet((p[2] + p[4]) / 2, (p[3] + p[5]) / 2)) dockDry++;
    }
    const rep = {
      ok: false,
      hash: layoutHash(st, details),
      roads: { edges: alive.length, nodes: g.nodeCount, components: comps, unsplitCrossings: crossings, wetEdges, danglingStreets: dangling, bridges, badBridges, bridgeOverSea: overSea },
      lots: { count: lots, wet: lotWet, onRoad: lotRoad, overlaps: lotOver },
      buildings: { count: buildings, parts, wet: bWet, onRoad: bRoad, overlaps: bOver, steep, outsideBlock: outside, onLane, stalls },
      blocks: { count: sk.blocks.length, overlaps: blockOverlaps, degenerate: sk.stats.degenerate },
      docks: { count: sk.docks.length, unreachable: dockBad, dry: dockDry },
      walls: { bldOnWall, roadThroughWall, wallInWater },
      ms: 0
    };
    rep.ok = crossings === 0 && wetEdges === 0 && badBridges === 0 && overSea === 0 && comps <= 1 && dangling === 0 && lotWet === 0 && lotRoad === 0 && lotOver === 0 && bWet === 0 && bRoad === 0 && bOver === 0 && steep === 0 && outside === 0 && onLane === 0 && blockOverlaps === 0 && dockBad === 0 && dockDry === 0 && bldOnWall === 0 && roadThroughWall === 0;
    rep.ms = +((typeof performance !== "undefined" ? performance.now() : 0) - t0).toFixed(1);
    void BLOCK_KIND;
    return rep;
  }
  function layoutHash(st, details) {
    let h1 = 2166136261 >>> 0, h2 = 16777619 >>> 0;
    const mix2 = (v) => {
      const q = Math.round(v * 100) | 0;
      h1 = Math.imul(h1 ^ q & 65535, 16777619) >>> 0;
      h1 = Math.imul(h1 ^ q >>> 16, 16777619) >>> 0;
      h2 = Math.imul(h2 ^ q, 1540483477) >>> 0;
      h2 ^= h2 >>> 15;
    };
    const sk = st.skeleton;
    for (const r of sk.roads) {
      for (const v of r.pts) mix2(v);
      mix2(r.w);
      mix2(r.cls);
    }
    for (const b of sk.blocks) {
      mix2(b.id);
      for (const v of b.poly) mix2(v);
    }
    for (const d of [...details].sort((a, b) => a.id - b.id)) {
      mix2(d.id);
      for (const v of d.lots) mix2(v);
      for (const v of d.parts) mix2(v);
      for (const v of d.partRoof) mix2(v);
      for (const v of d.yards) mix2(v);
      for (const v of d.trees) mix2(v);
    }
    return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
  }

  // 星球推演 · 城市生成器源码/src/worker.js
  var state = null;
  var job = 0;
  var queue = [];
  var timer = 0;
  var cache = /* @__PURE__ */ new Map();
  var post = (m, tr = []) => self.postMessage(m, tr);
  function detailTransfers(d) {
    return [d.lots, d.lotOff, d.lotKind, d.parts, d.partBld, d.partRoof, d.partAxis, d.partTone, d.partH, d.walls, d.doors, d.yards, d.yardKind, d.trees, d.lanes, d.stalls].map((a) => a.buffer);
  }
  function cloneDetail(d) {
    const o = { ...d };
    for (const k in o) if (ArrayBuffer.isView(o[k])) o[k] = o[k].slice();
    return o;
  }
  function getDetail(id) {
    let d = cache.get(id);
    if (!d) {
      d = blockDetail(state, state.skeleton.blocks[id]);
      cache.set(id, d);
    }
    return d;
  }
  function pump() {
    timer = 0;
    if (!state || !queue.length) return;
    const t0 = performance.now(), batch = [];
    while (queue.length && performance.now() - t0 < 14) {
      const id = queue.shift();
      if (state.skeleton.blocks[id]) batch.push(cloneDetail(getDetail(id)));
    }
    const tr = [];
    for (const d of batch) tr.push(...detailTransfers(d));
    post({ type: "details", job, details: batch, pending: queue.length }, tr);
    if (queue.length) timer = setTimeout(pump, 0);
  }
  self.onmessage = (ev) => {
    const m = ev.data;
    try {
      if (m.type === "skeleton") {
        job = m.job;
        queue = [];
        cache.clear();
        if (timer) {
          clearTimeout(timer);
          timer = 0;
        }
        const t0 = performance.now();
        state = buildSkeleton(m.input, m.axes, m.variant);
        cache = prepareOverview(state);
        const sk = state.skeleton;
        sk.timings.total = +(performance.now() - t0).toFixed(1);
        const out = { ...sk, terrainImage: { ...sk.terrainImage }, fields: { pts: sk.fields.pts.slice(), off: sk.fields.off.slice(), tone: sk.fields.tone.slice() }, furrows: sk.furrows.slice(), trees: sk.trees.slice() };
        post({ type: "skeleton", job, skeleton: out }, [out.terrainImage.px.buffer, ...out.terrainImage.shade ? [out.terrainImage.shade.buffer] : [], out.fields.pts.buffer, out.furrows.buffer, out.trees.buffer]);
        sk.terrainImage = { w: 0, h: 0, px: new Uint8ClampedArray(0) };
      } else if (m.type === "detail") {
        if (m.job !== job || !state) return;
        queue = m.ids.slice();
        if (!timer) timer = setTimeout(pump, 0);
      } else if (m.type === "audit") {
        if (m.job !== job || !state) return;
        const t0 = performance.now(), all = [];
        for (const b of state.skeleton.blocks) all.push(getDetail(b.id));
        const genMs = performance.now() - t0, rep = audit(state, all);
        rep.detailAllMs = +genMs.toFixed(1);
        rep.blocks.detailed = all.length;
        post({ type: "audit", job, report: rep });
      } else if (m.type === "classify") {
        const inp = m.input.fine ? m.input : shapeLand(m.input, null), an = analyse(inp), a = autoAxes(inp, an.stats);
        if (inp.landform) a.axes.terrain = inp.landform.kind;
        post({ type: "classify", job: m.job, result: { axes: a.axes, why: a.why, stats: an.stats, population: m.input.city.population, lib: m.input.city.lib } });
      } else if (m.type === "cancel") {
        job = -1;
        queue = [];
        state = null;
        cache.clear();
      }
    } catch (err) {
      post({ type: "error", job: m.job, message: String(err && err.stack || err) });
    }
  };
})();
