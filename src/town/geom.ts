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

  function area(p: ArrayLike<number>): number {
    let s = 0;
    const n = p.length;
    if (n < 4) return 0;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const xi = p[i], yi = p[i + 1], xj = p[j], yj = p[j + 1];
      if (xi === undefined || yi === undefined || xj === undefined || yj === undefined) continue;
      s += xj * yi - xi * yj;
    }
    return s / 2;
  }
  function centroid(p: number[]): [number, number] {
    let a = 0, cx = 0, cy = 0;
    const n = p.length;
    if (n < 2) return [0, 0];
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const xi = p[i], yi = p[i + 1], xj = p[j], yj = p[j + 1];
      if (xi === undefined || yi === undefined || xj === undefined || yj === undefined) continue;
      const f = xj * yi - xi * yj;
      a += f;
      cx += (xj + xi) * f;
      cy += (yj + yi) * f;
    }
    if (Math.abs(a) < 1e-9) {
      let sx = 0, sy = 0, count = 0;
      for (let i = 0; i < n; i += 2) {
        const xi = p[i], yi = p[i + 1];
        if (xi === undefined || yi === undefined) continue;
        sx += xi;
        sy += yi;
        count++;
      }
      return count ? [sx / count, sy / count] : [0, 0];
    }
    return [cx / (3 * a), cy / (3 * a)];
  }
  function perimeter(p: number[]): number {
    let s = 0;
    const n = p.length;
    if (n < 4) return 0;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const xi = p[i], yi = p[i + 1], xj = p[j], yj = p[j + 1];
      if (xi === undefined || yi === undefined || xj === undefined || yj === undefined) continue;
      s += Math.hypot(xi - xj, yi - yj);
    }
    return s;
  }
  function bbox(p: number[]): [number, number, number, number] {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < p.length; i += 2) {
      const x = p[i], y = p[i + 1];
      if (x === undefined || y === undefined) continue;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
    }
    return [x0, y0, x1, y1];
  }
  function pointInPoly(x: number, y: number, p: ArrayLike<number>): boolean {
    let inside = false;
    const n = p.length;
    if (n < 4) return false;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const xi = p[i], yi = p[i + 1], xj = p[j], yj = p[j + 1];
      if (xi === undefined || yi === undefined || xj === undefined || yj === undefined) continue;
      if (yi > y !== yj > y && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function segX(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number, eps: number = 1e-9): [number, number] | null {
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
    if (n < 4) return d;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const xj = p[j], yj = p[j + 1], xi = p[i], yi = p[i + 1];
      if (xj === undefined || yj === undefined || xi === undefined || yi === undefined) continue;
      const e = distSegSeg(xj, yj, xi, yi, ax, ay, bx, by);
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
      if (ax === undefined || ay === undefined || bx === undefined || by === undefined) continue;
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
      const j = (i + 2) % n, cx = clip[i], cy = clip[i + 1], nx = clip[j], ny = clip[j + 1];
      if (cx === undefined || cy === undefined || nx === undefined || ny === undefined) continue;
      const dx = nx - cx, dy = ny - cy;
      r = clipHalf(r, cx, cy, -dy, dx);
    }
    return r;
  }
  function isSimple(p: number[]): boolean {
    const n = p.length / 2;
    if (n < 3) return false;
    for (let i = 0; i < n; i++) {
      const a = i * 2, b = (i + 1) % n * 2;
      const ax = p[a], ay = p[a + 1], bx = p[b], by = p[b + 1];
      if (ax === undefined || ay === undefined || bx === undefined || by === undefined) return false;
      for (let j = i + 1; j < n; j++) {
        if (j === i || (j + 1) % n === i || (i + 1) % n === j) continue;
        const c = j * 2, d = (j + 1) % n * 2;
        const cx = p[c], cy = p[c + 1], dx = p[d], dy = p[d + 1];
        if (cx === undefined || cy === undefined || dx === undefined || dy === undefined) return false;
        if (segX(ax, ay, bx, by, cx, cy, dx, dy, -1e-7)) return false;
      }
    }
    return true;
  }
  function insetEdges(p: number[], dist: number[]): GeomInsetEdgesResult | null {
    const n = p.length / 2;
    if (n < 3 || dist.length < n) return null;
    const lx = new Float64Array(n), ly = new Float64Array(n), tx = new Float64Array(n), ty = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const a = i * 2, b = (i + 1) % n * 2;
      const ax = p[a], ay = p[a + 1], bx = p[b], by = p[b + 1], di = dist[i];
      if (ax === undefined || ay === undefined || bx === undefined || by === undefined || di === undefined) return null;
      const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1;
      const txi = dx / L, tyi = dy / L;
      tx[i] = txi;
      ty[i] = tyi;
      lx[i] = ax - tyi * di;
      ly[i] = ay + txi * di;
    }
    const meet = (i: number, j: number): [number, number] => {
      const txi = tx[i] ?? 0, tyi = ty[i] ?? 0, txj = tx[j] ?? 0, tyj = ty[j] ?? 0;
      const lxi = lx[i] ?? 0, lyi = ly[i] ?? 0, lxj = lx[j] ?? 0, lyj = ly[j] ?? 0;
      const den = txi * tyj - tyi * txj;
      if (Math.abs(den) < 1e-6) return [lxj, lyj];
      const s = ((lxj - lxi) * tyj - (lyj - lyi) * txj) / den;
      return [lxi + txi * s, lyi + tyi * s];
    };
    let active: number[] = [];
    for (let i = 0; i < n; i++) active.push(i);
    for (let guard = 0; guard < n; guard++) {
      if (active.length < 3) return null;
      const m = active.length, V: Array<[number, number]> = [];
      for (let k = 0; k < m; k++) {
        const prev = active[(k - 1 + m) % m], curr = active[k];
        if (prev === undefined || curr === undefined) return null;
        V.push(meet(prev, curr));
      }
      let drop = -1, worst = 0;
      for (let k = 0; k < m; k++) {
        const a = V[k], b = V[(k + 1) % m], e = active[k];
        if (!a || !b || e === undefined) continue;
        const txe = tx[e], tye = ty[e];
        if (txe === undefined || tye === undefined) continue;
        const d = (b[0] - a[0]) * txe + (b[1] - a[1]) * tye;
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
          while ((isAct[b] ?? -1) < 0) b = (b + 1) % n;
          const idx = isAct[b];
          const v = idx !== undefined ? V[idx] : undefined;
          if (!v) return null;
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
    if (n < 4) return null;
    let best: GeomObbCandidate | null = null;
    for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
      const xi = p[i], yi = p[i + 1], xj = p[j], yj = p[j + 1];
      if (xi === undefined || yi === undefined || xj === undefined || yj === undefined) continue;
      const dx = xi - xj, dy = yi - yj, L = Math.hypot(dx, dy);
      if (L < 1e-6) continue;
      const ux2 = dx / L, uy2 = dy / L;
      let u02 = Infinity, u12 = -Infinity, v02 = Infinity, v12 = -Infinity;
      for (let k = 0; k < n; k += 2) {
        const xk = p[k], yk = p[k + 1];
        if (xk === undefined || yk === undefined) continue;
        const u = xk * ux2 + yk * uy2, v = -xk * uy2 + yk * ux2;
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
  function satDepth(a: ArrayLike<number>, b: ArrayLike<number>): number {
    let minDepth = Infinity;
    for (const P2 of [a, b]) {
      const n = P2.length;
      if (n < 4) continue;
      for (let i = 0, j = n - 2; i < n; j = i, i += 2) {
        const xi = P2[i], yi = P2[i + 1], xj = P2[j], yj = P2[j + 1];
        if (xi === undefined || yi === undefined || xj === undefined || yj === undefined) continue;
        const ex = xi - xj, ey = yi - yj, L = Math.hypot(ex, ey);
        if (L < 1e-9) continue;
        const nx = -ey / L, ny = ex / L;
        let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
        for (let k = 0; k < a.length; k += 2) {
          const ax = a[k], ay = a[k + 1];
          if (ax === undefined || ay === undefined) continue;
          const d = ax * nx + ay * ny;
          if (d < a0) a0 = d;
          if (d > a1) a1 = d;
        }
        for (let k = 0; k < b.length; k += 2) {
          const bx = b[k], by = b[k + 1];
          if (bx === undefined || by === undefined) continue;
          const d = bx * nx + by * ny;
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
    // Most lots are disjoint. Even for a concave lot with an external centroid,
    // each vertex can move by at most |shrink| before the exact intersection test.
    const [ax0, ay0, ax1, ay1] = bbox(a), [bx0, by0, bx1, by1] = bbox(b);
    const pad = 2 * Math.abs(shrink);
    if (ax1 + pad < bx0 || bx1 + pad < ax0 || ay1 + pad < by0 || by1 + pad < ay0) return false;
    const s = (p: number[]): number[] => {
      const [cx, cy] = centroid(p), o: number[] = [];
      for (let i = 0; i < p.length; i += 2) {
        const xi = p[i], yi = p[i + 1];
        if (xi === undefined || yi === undefined) continue;
        const dx = xi - cx, dy = yi - cy, L = Math.hypot(dx, dy) || 1, k = Math.max(0, L - shrink) / L;
        o.push(cx + dx * k, cy + dy * k);
      }
      return o;
    };
    const A = s(a), B = s(b);
    for (let i = 0; i < A.length; i += 2) {
      const ax = A[i], ay = A[i + 1];
      if (ax !== undefined && ay !== undefined && pointInPoly(ax, ay, B)) return true;
    }
    for (let i = 0; i < B.length; i += 2) {
      const bx = B[i], by = B[i + 1];
      if (bx !== undefined && by !== undefined && pointInPoly(bx, by, A)) return true;
    }
    const na = A.length, nb = B.length;
    if (na < 4 || nb < 4) return false;
    for (let i = 0, j = na - 2; i < na; j = i, i += 2) {
      const ajx = A[j], ajy = A[j + 1], aix = A[i], aiy = A[i + 1];
      if (ajx === undefined || ajy === undefined || aix === undefined || aiy === undefined) continue;
      for (let k = 0, l = nb - 2; k < nb; l = k, k += 2) {
        const blx = B[l], bly = B[l + 1], bkx = B[k], bky = B[k + 1];
        if (blx === undefined || bly === undefined || bkx === undefined || bky === undefined) continue;
        if (segX(ajx, ajy, aix, aiy, blx, bly, bkx, bky, -1e-7)) return true;
      }
    }
    return false;
  }
  function douglas(pts: number[], tol: number): number[] {
    const n = pts.length / 2;
    if (n <= 2) return pts.slice();
    const keep = new Uint8Array(n);
    keep[0] = keep[n - 1] = 1;
    const st: Array<[number, number]> = [[0, n - 1]];
    for (let top = st.pop(); top !== undefined; top = st.pop()) {
      const [a, b] = top;
      const ax = pts[a * 2], ay = pts[a * 2 + 1], bx = pts[b * 2], by = pts[b * 2 + 1];
      if (ax === undefined || ay === undefined || bx === undefined || by === undefined) continue;
      let md = 0, mi = -1;
      for (let i = a + 1; i < b; i++) {
        const ix = pts[i * 2], iy = pts[i * 2 + 1];
        if (ix === undefined || iy === undefined) continue;
        const d = distPtSeg(ix, iy, ax, ay, bx, by);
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
    for (let i = 0; i < n; i++) {
      if (keep[i]) {
        const ix = pts[i * 2], iy = pts[i * 2 + 1];
        if (ix !== undefined && iy !== undefined) o.push(ix, iy);
      }
    }
    return o;
  }
  function chaikin(pts: number[], iters: number, ok?: (x: number, y: number) => boolean): number[] {
    let p = pts;
    for (let it = 0; it < iters; it++) {
      const n = p.length / 2;
      if (n < 3) return p;
      const p0 = p[0], p1 = p[1], pl0 = p[p.length - 2], pl1 = p[p.length - 1];
      if (p0 === undefined || p1 === undefined || pl0 === undefined || pl1 === undefined) return p;
      const o = [p0, p1];
      for (let i = 0; i < n - 1; i++) {
        const ax = p[i * 2], ay = p[i * 2 + 1], bx = p[i * 2 + 2], by = p[i * 2 + 3];
        if (ax === undefined || ay === undefined || bx === undefined || by === undefined) continue;
        const q0 = ax * 0.75 + bx * 0.25, q1 = ay * 0.75 + by * 0.25;
        const q2 = ax * 0.25 + bx * 0.75, q3 = ay * 0.25 + by * 0.75;
        if (i > 0) {
          if (!ok || ok(q0, q1)) o.push(q0, q1);
          else o.push(ax, ay);
        }
        if (i < n - 2) {
          if (!ok || ok(q2, q3)) o.push(q2, q3);
        }
      }
      o.push(pl0, pl1);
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
        if (ax === undefined || ay === undefined || bx === undefined || by === undefined) continue;
        o.push(ax * 0.75 + bx * 0.25, ay * 0.75 + by * 0.25, ax * 0.25 + bx * 0.75, ay * 0.25 + by * 0.75);
      }
      q = o;
    }
    return q;
  }
  var Grid = class Grid<T = number> {
    cell: number;
    map = /* @__PURE__ */ new Map<number, T[]>();
    constructor(cell: number) {
      this.cell = cell;
    }
    key(i: number, j: number): number {
      return (i + 32768) * 65536 + (j + 32768);
    }
    insertBox(id: T, x0: number, y0: number, x1: number, y1: number): void {
      const c = this.cell, i0 = Math.floor(x0 / c), i1 = Math.floor(x1 / c), j0 = Math.floor(y0 / c), j1 = Math.floor(y1 / c);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const k = this.key(i, j);
        let a = this.map.get(k);
        if (!a) this.map.set(k, a = []);
        a.push(id);
      }
    }
    query(x0: number, y0: number, x1: number, y1: number, out: T[], stamp?: { [id: number]: number } | null, mark?: number): T[] {
      const c = this.cell, i0 = Math.floor(x0 / c), i1 = Math.floor(x1 / c), j0 = Math.floor(y0 / c), j1 = Math.floor(y1 / c);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const a = this.map.get(this.key(i, j));
        if (!a) continue;
        for (const id of a) {
          if (stamp && typeof id === "number") {
            if (stamp[id] === mark) continue;
            if (mark !== undefined) stamp[id] = mark;
          }
          out.push(id);
        }
      }
      return out;
    }
  };
  function marching(v: ArrayLike<number>, n: number, level: number, span?: GeomMarchingSpan): number[][] {
    const segs: number[] = [];
    const at2 = (i: number, j: number) => (v[j * n + i] ?? 0) - level;
    const ip = (x0: number, y0: number, x1: number, y1: number, a: number, b: number): [number, number] => {
      const t = a / (a - b);
      return [x0 + (x1 - x0) * t, y0 + (y1 - y0) * t];
    };
    for (let j = 0; j < n - 1; j++) for (let i = span ? (span.start[j] ?? 0) : 0, end = span ? (span.end[j] ?? n - 1) : n - 1; i < end; i++) {
      const a = at2(i, j), b = at2(i + 1, j), c = at2(i + 1, j + 1), d = at2(i, j + 1);
      const code = (a > 0 ? 8 : 0) | (b > 0 ? 4 : 0) | (c > 0 ? 2 : 0) | (d > 0 ? 1 : 0);
      if (code === 0 || code === 15) continue;
      const T = () => ip(i, j, i + 1, j, a, b), R = () => ip(i + 1, j, i + 1, j + 1, b, c), B = () => ip(i, j + 1, i + 1, j + 1, d, c), L = () => ip(i, j, i, j + 1, a, d);
      const add = (p: [number, number], q: [number, number]) => segs.push(p[0], p[1], q[0], q[1]);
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
      const sx = segs[s * 4], sy = segs[s * 4 + 1];
      if (sx === undefined || sy === undefined) continue;
      const k = key(sx, sy);
      let a: number[] | undefined = startOf.get(k);
      if (!a) startOf.set(k, a = []);
      a.push(s);
    }
    const endOf: Map<number, number[]> = /* @__PURE__ */ new Map();
    for (let s = 0; s < m; s++) {
      const ex = segs[s * 4 + 2], ey = segs[s * 4 + 3];
      if (ex === undefined || ey === undefined) continue;
      const k = key(ex, ey);
      let a: number[] | undefined = endOf.get(k);
      if (!a) endOf.set(k, a = []);
      a.push(s);
    }
    const lines: number[][] = [];
    for (let s0 = 0; s0 < m; s0++) {
      if (used[s0]) continue;
      const x0 = segs[s0 * 4], y0 = segs[s0 * 4 + 1], x1 = segs[s0 * 4 + 2], y1 = segs[s0 * 4 + 3];
      if (x0 === undefined || y0 === undefined || x1 === undefined || y1 === undefined) continue;
      used[s0] = 1;
      const line = [x0, y0, x1, y1];
      for (; ; ) {
        const lx = line[line.length - 2], ly = line[line.length - 1];
        if (lx === undefined || ly === undefined) break;
        const k = key(lx, ly);
        const c = startOf.get(k);
        let nx = -1;
        if (c) {
          for (const s of c) if (!used[s]) {
            nx = s;
            break;
          }
        }
        if (nx < 0) break;
        const nx2 = segs[nx * 4 + 2], ny2 = segs[nx * 4 + 3];
        if (nx2 === undefined || ny2 === undefined) break;
        used[nx] = 1;
        line.push(nx2, ny2);
      }
      for (; ; ) {
        const fx = line[0], fy = line[1];
        if (fx === undefined || fy === undefined) break;
        const k = key(fx, fy);
        const c = endOf.get(k);
        let nx = -1;
        if (c) {
          for (const s of c) if (!used[s]) {
            nx = s;
            break;
          }
        }
        if (nx < 0) break;
        const nx0 = segs[nx * 4], ny0 = segs[nx * 4 + 1];
        if (nx0 === undefined || ny0 === undefined) break;
        used[nx] = 1;
        line.unshift(nx0, ny0);
      }
      lines.push(line);
    }
    return lines;
  }

