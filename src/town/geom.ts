  // 星球推演 · 城市生成器源码/src/geom.js
interface GeomObbCandidate {
    a: number;
    ux: number;
    uy: number;
    u0: number;
    u1: number;
    v0: number;
    v1: number;
}

interface GeomObb {
    ux: number;
    uy: number;
    cx: number;
    cy: number;
    hu: number;
    hv: number;
}

interface GeomInsetEdgesResult {
    inner: number[];
    perVertex: number[];
    edges: number[];
}

interface GeomMarchingSpan {
    start: ArrayLike<number>;
    end: ArrayLike<number>;
}

  function area(p: number[]): number {
    let s = 0;
    const n = p.length;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) s += p[j] * p[i + 1] - p[i] * p[j + 1];
    return s / 2;
  }
  function centroid(p: number[]): number[] {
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
  function perimeter(p: number[]): number {
    let s = 0;
    const n = p.length;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) s += Math.hypot(p[i] - p[j], p[i + 1] - p[j + 1]);
    return s;
  }
  function bbox(p: number[]): number[] {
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
  function pointInPoly(x: number, y: number, p: number[]): boolean {
    let inside = false;
    const n = p.length;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const yi = p[i + 1], yj = p[j + 1];
      if (yi > y !== yj > y && x < (p[j] - p[i]) * (y - yi) / (yj - yi) + p[i]) inside = !inside;
    }
    return inside;
  }
  function segX(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number, eps: number = 1e-9): number[] | null {
    const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy, den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-12) return null;
    const t = ((cx - ax) * sy - (cy - ay) * sx) / den, u = ((cx - ax) * ry - (cy - ay) * rx) / den;
    if (t < -eps || t > 1 + eps || u < -eps || u > 1 + eps) return null;
    return [t, u];
  }
  function properCross(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number, dtol: number = 1e-4): boolean {
    const l1 = Math.hypot(bx - ax, by - ay) || 1, l2 = Math.hypot(dx - cx, dy - cy) || 1;
    const o1 = ((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / l1, o2 = ((bx - ax) * (dy - ay) - (by - ay) * (dx - ax)) / l1;
    const o3 = ((dx - cx) * (ay - cy) - (dy - cy) * (ax - cx)) / l2, o4 = ((dx - cx) * (by - cy) - (dy - cy) * (bx - cx)) / l2;
    return (o1 > dtol && o2 < -dtol || o1 < -dtol && o2 > dtol) && (o3 > dtol && o4 < -dtol || o3 < -dtol && o4 > dtol);
  }
  function distPtSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let t = L > 0 ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return Math.hypot(px - ax - dx * t, py - ay - dy * t);
  }
  function projSeg(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
    const dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    let t = L > 0 ? ((px - ax) * dx + (py - ay) * dy) / L : 0;
    return t < 0 ? 0 : t > 1 ? 1 : t;
  }
  function distSegSeg(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number): number {
    if (segX(ax, ay, bx, by, cx, cy, dx, dy, 0)) return 0;
    return Math.min(distPtSeg(ax, ay, cx, cy, dx, dy), distPtSeg(bx, by, cx, cy, dx, dy), distPtSeg(cx, cy, ax, ay, bx, by), distPtSeg(dx, dy, ax, ay, bx, by));
  }
  function distPolySeg(p: number[], ax: number, ay: number, bx: number, by: number): number {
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
  function clipHalf(p: number[], px: number, py: number, nx: number, ny: number): number[] {
    const out: number[] = [], n = p.length;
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
  function clipConvex(p: number[], clip: number[]): number[] {
    let r = p;
    const n = clip.length;
    for (let i = 0; i < n && r.length >= 6; i += 2) {
      const j = (i + 2) % n, dx = clip[j] - clip[i], dy = clip[j + 1] - clip[i + 1];
      r = clipHalf(r, clip[i], clip[i + 1], -dy, dx);
    }
    return r;
  }
  function isSimple(p: number[]): boolean {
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
  function insetEdges(p: number[], dist: number[]): GeomInsetEdgesResult | null {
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
    const meet = (i: number, j: number) => {
      const den = tx[i] * ty[j] - ty[i] * tx[j];
      if (Math.abs(den) < 1e-6) return [lx[j], ly[j]];
      const s = ((lx[j] - lx[i]) * ty[j] - (ly[j] - ly[i]) * tx[j]) / den;
      return [lx[i] + tx[i] * s, ly[i] + ty[i] * s];
    };
    let active: number[] = [];
    for (let i = 0; i < n; i++) active.push(i);
    for (let guard = 0; guard < n; guard++) {
      if (active.length < 3) return null;
      const m = active.length, V: number[][] = [];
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
        const inner: number[] = [];
        for (const v of V) inner.push(v[0], v[1]);
        if (area(inner) <= 0.5 || !isSimple(inner)) return null;
        const per: number[] = [], isAct = new Int32Array(n).fill(-1);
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
  function obb(p: number[]): GeomObb | null {
    const n = p.length;
    let best: GeomObbCandidate | null = null;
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
  function satDepth(a: number[], b: number[]): number {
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
  function polysOverlap(a: number[], b: number[], shrink: number = 0.02): boolean {
    const s = (p: number[]): number[] => {
      const [cx, cy] = centroid(p), o: number[] = [];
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
  function douglas(pts: number[], tol: number): number[] {
    const n = pts.length / 2;
    if (n <= 2) return pts.slice();
    const keep = new Uint8Array(n);
    keep[0] = keep[n - 1] = 1;
    const st: Array<[number, number]> = [[0, n - 1]];
    while (st.length) {
      const [a, b] = st.pop()!;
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
    const o: number[] = [];
    for (let i = 0; i < n; i++) if (keep[i]) o.push(pts[i * 2], pts[i * 2 + 1]);
    return o;
  }
  function chaikin(pts: number[], iters: number, ok?: (x: number, y: number) => boolean): number[] {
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
  function chaikinClosed(p: number[], iters: number): number[] {
    let q = p;
    for (let it = 0; it < iters; it++) {
      const n = q.length, o: number[] = [];
      for (let i = 0; i < n; i += 2) {
        const j = (i + 2) % n, ax = q[i], ay = q[i + 1], bx = q[j], by = q[j + 1];
        o.push(ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25, ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75);
      }
      q = o;
    }
    return q;
  }
  var Grid = class {
    cell: number;
    map = /* @__PURE__ */ new Map<number, any[]>();
    constructor(cell: number) {
      this.cell = cell;
    }
    key(i: number, j: number): number {
      return (i + 32768) * 65536 + (j + 32768);
    }
    insertBox(id: any, x0: number, y0: number, x1: number, y1: number): void {
      const c = this.cell, i0 = Math.floor(x0 / c), i1 = Math.floor(x1 / c), j0 = Math.floor(y0 / c), j1 = Math.floor(y1 / c);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const k = this.key(i, j);
        let a = this.map.get(k);
        if (!a) this.map.set(k, a = []);
        a.push(id);
      }
    }
    query(x0: number, y0: number, x1: number, y1: number, out: any[], stamp?: { [id: number]: number } | null, mark?: number): any[] {
      const c = this.cell, i0 = Math.floor(x0 / c), i1 = Math.floor(x1 / c), j0 = Math.floor(y0 / c), j1 = Math.floor(y1 / c);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const a = this.map.get(this.key(i, j));
        if (!a) continue;
        for (const id of a) {
          if (stamp) {
            if (stamp[id] === mark) continue;
            stamp[id] = mark!;
          }
          out.push(id);
        }
      }
      return out;
    }
  };
  function marching(v: ArrayLike<number>, n: number, level: number, span?: GeomMarchingSpan): number[][] {
    const segs: number[] = [];
    const at2 = (i: number, j: number) => v[j * n + i] - level;
    const ip = (x0: number, y0: number, x1: number, y1: number, a: number, b: number) => {
      const t = a / (a - b);
      return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
    };
    for (let j = 0; j < n - 1; j++) for (let i = span ? span.start[j] : 0, end = span ? span.end[j] : n - 1; i < end; i++) {
      const a = at2(i, j), b = at2(i + 1, j), c = at2(i + 1, j + 1), d = at2(i, j + 1);
      const code = (a > 0 ? 8 : 0) | (b > 0 ? 4 : 0) | (c > 0 ? 2 : 0) | (d > 0 ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const T = () => ip(i, j, i + 1, j, a, b), R = () => ip(i + 1, j, i + 1, j + 1, b, c), B = () => ip(i, j + 1, i + 1, j + 1, d, c), L = () => ip(i, j, i, j + 1, a, d);
      const add = (p: number[], q: number[]) => segs.push(p[0], p[1], q[0], q[1]);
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
    const key = (x: number, y: number) => Math.round(x * 1e3) * 1e7 + Math.round(y * 1e3);
    const m = segs.length / 4, startOf: Map<number, number[]> = /* @__PURE__ */ new Map(), used = new Uint8Array(m);
    for (let s = 0; s < m; s++) {
      const k = key(segs[s * 4], segs[s * 4 + 1]);
      let a: number[] | undefined = startOf.get(k);
      if (!a) startOf.set(k, a = []);
      a.push(s);
    }
    const endOf: Map<number, number[]> = /* @__PURE__ */ new Map();
    for (let s = 0; s < m; s++) {
      const k = key(segs[s * 4 + 2], segs[s * 4 + 3]);
      let a: number[] | undefined = endOf.get(k);
      if (!a) endOf.set(k, a = []);
      a.push(s);
    }
    const lines: number[][] = [];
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

