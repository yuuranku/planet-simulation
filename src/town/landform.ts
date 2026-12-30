  // 星球推演 · 城市生成器源码/src/landform.js
// 圈内待转片段提供的全局，拼装时清理
interface LfLineBounds {
    left: number;
    top: number;
    right: number;
    bottom: number;
    start?: number;
    end?: number;
    a?: LfLineBounds;
    b?: LfLineBounds;
}
  var LF_HURST = 0.6;
  function lfStep(a: number, b: number, x: number): number {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }
  function lfCubic(a0: number, a1: number, a2: number, a3: number, t: number): number {
    return a1 + 0.5 * t * (a2 - a0 + t * (2 * a0 - 5 * a1 + 4 * a2 - a3 + t * (3 * (a1 - a2) + a3 - a0)));
  }
  // 大河急弯：两段河道之间夹出的细长尖嘴（宽度不到半个河宽）在真实河流里早被冲圆，
  // 这里对河岸陆地做一次形态学开运算：先按半径 r 收缩、再放回，凡回不来的尖嘴改成河水，凸岸随之变圆
  function roundRiverBends(nf: number, cf: number, dem: Float32Array, lvl: Float32Array, wkind: Uint8Array, channels: {w:number}[]): number {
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
    let queue: number[] = [];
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
      const next: number[] = [];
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
  function lfDist(src: ArrayLike<number>, nx: number, ny: number, c: number): Float32Array {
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
  function lfResample(P2: ArrayLike<number>, ds: number): number[] {
    const out = [P2[0], P2[1]];
    let carry = 0;
    for (let i = 2; i < P2.length; i += 2) {
      const ax = P2[i - 2], ay = P2[i - 1], bx = P2[i], by = P2[i + 1], L = Math.hypot(bx - ax, by - ay);
      if (L <= 0) continue;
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
  function lfLength(P2: ArrayLike<number>): number {
    let s = 0;
    for (let i = 2; i < P2.length; i += 2) s += Math.hypot(P2[i] - P2[i - 2], P2[i + 1] - P2[i - 1]);
    return s;
  }
  var LfLine = class {
    P: ArrayLike<number>;
    acc: Float64Array;
    declare bounds: LfLineBounds;
    constructor(P2: ArrayLike<number>) {
      this.P = P2;
      const m = P2.length / 2;
      this.acc = new Float64Array(m);
      for (let i = 1; i < m; i++) this.acc[i] = this.acc[i - 1] + Math.hypot(P2[i * 2] - P2[i * 2 - 2], P2[i * 2 + 1] - P2[i * 2 - 1]);
      // 地形会为每个像素查询整条河。按连续河段建立包围盒树，查询半径再大也不用扫空网格。
      const bounds = (start: number, end: number): LfLineBounds => {
        if (end - start <= 8) {
          let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
          for (let i = start; i <= end; i++) {
            const x = P2[2*i], y = P2[2*i+1];
            left = Math.min(left, x);
            right = Math.max(right, x);
            top = Math.min(top, y);
            bottom = Math.max(bottom, y);
          }
          return { left, top, right, bottom, start, end };
        }
        const mid = (start + end) >> 1;
        const a = bounds(start, mid), b = bounds(mid, end);
        return { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top),
          right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom), a, b };
      };
      this.bounds = bounds(0, m - 1);
    }
    get length(): number {
      return this.acc[this.acc.length - 1];
    }
    near(x: number, y: number, r: number): { d: number; s: number; i: number; t: number; tx: number; ty: number; side: number } | null {
      const pts = this.P;
      let best = -1, bestT = 0, closest = r * r;
      function distance2(box: LfLineBounds): number {
        const dx = Math.max(box.left - x, 0, x - box.right);
        const dy = Math.max(box.top - y, 0, y - box.bottom);
        return dx * dx + dy * dy;
      }
      function visit(box: LfLineBounds, distance: number): void {
        if (distance > closest) return;
        if (box.a) {
          const da = distance2(box.a), db = distance2(box.b!);
          if (da <= db) {
            visit(box.a, da);
            visit(box.b!, db);
          } else {
            visit(box.b!, db);
            visit(box.a, da);
          }
          return;
        }
        for (let i = box.start!; i < box.end!; i++) {
          const ax = pts[i*2], ay = pts[i*2+1];
          const dx = pts[i*2+2] - ax, dy = pts[i*2+3] - ay;
          const length2 = dx * dx + dy * dy;
          const t = length2 ? Math.max(0, Math.min(1, ((x-ax)*dx + (y-ay)*dy) / length2)) : 0;
          const ex = x - (ax + dx*t), ey = y - (ay + dy*t);
          const d2 = ex*ex + ey*ey;
          if (d2 < closest || (d2 === closest && i < best)) {
            closest = d2;
            best = i;
            bestT = t;
          }
        }
      }
      if (r > 0) visit(this.bounds, distance2(this.bounds));
      if (best < 0) return null;
      const ax = pts[best*2], ay = pts[best*2+1];
      const dx = pts[best*2+2]-ax, dy = pts[best*2+3]-ay;
      const length = Math.sqrt(dx*dx + dy*dy) || 1;
      return { d: Math.sqrt(closest), s: this.acc[best] + bestT * length, i: best, t: bestT,
        tx: dx / length, ty: dy / length, side: dx * (y-ay) - dy * (x-ax) >= 0 ? 1 : -1 };
    }
    /** 里程 s 处的点与走向 */
    at(s: number): number[] {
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
  function lfJ0(x: number): number {
    const t = x * x / 9;
    return 1 + t * (-2.2499997 + t * (1.2656208 + t * (-0.3163866 + t * (0.0444479 + t * (-39444e-7 + t * 21e-5)))));
  }
  function lfOmega(sinu: number): number {
    const target = 1 / Math.max(1.0001, sinu);
    let a = 0, b = 2.2;
    for (let i = 0; i < 30; i++) {
      const c = (a + b) / 2;
      if (lfJ0(c) > target) a = c;
      else b = c;
    }
    return (a + b) / 2;
  }
  function lfSwing(om: number): number {
    let s = 0;
    const K = 24;
    for (let i = 0; i < K; i++) s += Math.sin(om * Math.cos((i + 0.5) / K * Math.PI / 2));
    return s * (Math.PI / 2 / K) / (2 * Math.PI);
  }
  function lfCurv(P2: ArrayLike<number>, passes: number = 4): Float64Array {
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
  function meanderChannel(axis: number[], w: number, opt: any): { pts: number[]; scars: number[][]; sinu: number } {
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
    const project = (x: number, y: number, i0: number, i1: number) => {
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
    const bs: number[] = [];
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
    const march = (scale: number): number[] | null => {
      let x = axis[0], y = axis[1], ia = 0, s = 0, phi = ph0, done = false;
      const P3 = [x, y], limit = Math.ceil(total * 6 / ds) + 300;
      const bendA: number[] = [], bendL: number[] = [];
      const bend = (k: number) => {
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
      const mm2 = P2.length / 2, gap = Math.max(12, Math.ceil(w * 6 / ds)), gr = new Grid(Math.max(8, w * 1.5)), cand: any[] = [];
      for (let i2 = 0; i2 < mm2; i2++) gr.insertBox(i2, P2[i2 * 2], P2[i2 * 2 + 1], P2[i2 * 2], P2[i2 * 2 + 1]);
      let cut: [number, number] | null = null;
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
    const scars: number[][] = [];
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
            const line: number[] = [];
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
  function lfAxisField(P2: ArrayLike<number>, n: number, cell: number, half: number): { sd: Float32Array; s: Float32Array; acc: Float64Array } {
    const N = n * n, m = P2.length / 2, idx = new Int32Array(N).fill(-1), D = new Float32Array(N).fill(1e9);
    const acc = new Float64Array(m);
    for (let i = 1; i < m; i++) acc[i] = acc[i - 1] + Math.hypot(P2[i * 2] - P2[i * 2 - 2], P2[i * 2 + 1] - P2[i * 2 - 1]);
    const X = (i: number) => -half + i * cell;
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
    const relax = (k: number, q: number) => {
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
  function lfHeap(cap: number) {
    let limit = Math.max(16, cap);
    let hk = new Int32Array(limit), hv = new Float64Array(limit);
    let m = 0;
    return {
      size: () => m,
      clear: () => {
        m = 0;
      },
      topV: () => hv[0],
      push(k: number, v: number) {
        if (m >= limit) {
          limit *= 2;
          const nk = new Int32Array(limit), nv = new Float64Array(limit);
          nk.set(hk);
          nv.set(hv);
          hk = nk;
          hv = nv;
        }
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
  function lfDrainTree(n: number, cell: number, cost: ArrayLike<number>, isBase: Uint8Array, start: ArrayLike<number>, upX: number, upY: number, beta: number) {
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
  // 在城图边界给既有来路留出岸肩。河曲、溪线与后续水面、距离场都使用同一条修正线。
  function bendAtRoadEnds(points: number[], stride: 2 | 3, width: number, ends: [number, number][]) {
    for (const [x, y] of ends) {
      const axis = Math.abs(x) > Math.abs(y) ? 1 : 0;
      const target = axis ? y : x;
      let offset = 0;
      for (let i = 0; i + stride < points.length; i += stride) {
        const dx = points[i + stride] - points[i], dy = points[i + stride + 1] - points[i + 1];
        const t = Math.max(0, Math.min(1, ((x - points[i]) * dx + (y - points[i + 1]) * dy) / (dx*dx + dy*dy || 1)));
        const u = points[i] + dx*t, v = points[i + 1] + dy*t;
        const margin = (stride === 3 ? points[i + 2] : width) * .5 + 12;
        if (Math.hypot(x - u, y - v) >= margin) continue;
        const delta = (axis ? v : u) - target;
        const shift = (Math.sign(delta) || 1) * (margin - Math.abs(delta));
        if (Math.abs(shift) > Math.abs(offset)) offset = shift;
      }
      if (!offset) continue;
      const reach = Math.max(120, width * 3, Math.abs(offset) * 5);
      for (let i = 0; i < points.length; i += stride) {
        const d = Math.hypot(points[i] - x, points[i + 1] - y);
        points[i + axis] += offset * (1 - lfStep(reach * .4, reach, d));
      }
    }
  }
  // One continuous field in town metres for the centre, the outskirts and the regional mesh.
  // Keep the street grades shallow. Long ridges break into smaller spurs beyond the built-up area.
  function townHills(seed: number, rough: number, cx: number, cy: number, radius: number) {
    const noise = noise2(hash32(seed, "town-hills"));
    const turn = (seed >>> 0) * (Math.PI / 2147483648);
    const cs = Math.cos(turn), sn = Math.sin(turn);
    const urban = Math.max(270, radius);
    return (x: number, y: number) => {
      const a = x * cs + y * sn, b = y * cs - x * sn;
      const bend = noise(a / 685 + 41, b / 784) * 175;
      const u = a + bend, v = b + 136 * noise(b / 670, a / 950 + 8);
      const r = Math.hypot(x - cx, y - cy) + bend;
      const outside = lfStep(urban * .8, urban * 1.35 + 540, r);
      const ridge = .87 - Math.abs(noise(u / 832, v / 1530));
      const folds = noise((u + .55 * v) / 460, (v - .42 * u) / 815 + 14);
      const spurs = noise((a - b * .32) / 198, (v + .6 * u) / 395);
      const grain = noise((x + .48 * y) / 105, (y - .48 * x) / 132 + 32);
      const local = 13 + 17 * ridge + 8 * folds + 2.5 * spurs + .66 * grain;
      const upland = (26 + 75 * ridge + 34 * folds + 15 * spurs + 5 * grain) * (1 + rough * .44);
      return Math.max(.4, local + outside * (upland - local));
    };
  }

  // Shape only the dry ground. The original river bed, lake datum and navigable coast are unchanged.
  function raiseTownBanks(fine: {
    nf: number; cf: number; dem: Float32Array; kind: Uint8Array; wd: Float32Array;
    rd: Float32Array; cd: Float32Array; lakeDistance: Float32Array | null;
  }, hills: (x: number, y: number) => number, seed: number, cx: number, cy: number,
    radius: number, bridges: { pts: ArrayLike<number> }[],
    quays: { x: number; y: number; angle: number; bw: number; bd: number }[] = []) {
    const { nf, cf, dem: base, kind, wd, rd, cd, lakeDistance } = fine;
    const dem = base.slice();
    const half = (nf - 1) * cf * .5, noise = noise2(hash32(seed, "town-banks"));
    // Sample the broad hills once per ~20 m. The last metres to the water use the full survey below.
    const cells = Math.ceil(2 * half / 20), side = cells + 1, spacing = 2 * half / cells;
    const rise = new Float32Array(side * side);
    for (let j = 0; j <= cells; j++) for (let i = 0; i <= cells; i++)
      rise[j * side + i] = hills(i * spacing - half, j * spacing - half);
    const span = Math.max(2, Math.round(39 / cf));
    for (let j = 0, k = 0; j < nf; j++) for (let i = 0; i < nf; i++, k++) {
      const d = wd[k];
      if (kind[k] || d <= Math.max(7, 1.5 * cf)) continue;
      const fx = i * cells / (nf - 1), fy = j * cells / (nf - 1);
      const ix = Math.min(cells - 1, Math.floor(fx)), iy = Math.min(cells - 1, Math.floor(fy));
      const q = iy * side + ix, tx = fx - ix, ty = fy - iy;
      const hill = (rise[q] * (1-tx) + rise[q+1] * tx) * (1-ty) +
        (rise[q+side] * (1-tx) + rise[q+side+1] * tx) * ty;
      let gain = hill;
      if (d < 610) {
        const x = i * cf - half, y = j * cf - half;
        const outside = lfStep(radius * .8, radius * 1.26 + 260, Math.hypot(x-cx, y-cy));
        const patch = noise(x / 335, y / 370) + .36 * noise(x / 111, y / 93);
        const river = rd[k] <= d + cf;
        const lake = !river && lakeDistance && lakeDistance[k] <= d + cf;
        let bank: number;
        if (river) {
          // The signed-distance curvature is positive on the cut bank, negative on point bars.
          let bend = 0;
          if (i >= span && j >= span && i + span < nf && j + span < nf) {
            bend = (rd[k-span] + rd[k+span] + rd[k-span*nf] + rd[k+span*nf] - 4*d) / (span * cf);
          }
          const cut = lfStep(-.35, .45, bend + .45 * patch);
          const bluff = (1.6 + outside * (3 + 10 * cut)) * lfStep(8, 106 - 57 * cut, d);
          const terrace = (2.5 + 9 * outside) * lfStep(105 + 34 * patch, 230 + 47 * patch, d);
          bank = bluff + terrace;
        } else {
          const cape = lfStep(-.39, .56, patch);
          const head = outside * (lake ? .53 : 1) * cape;
          const ledge = (2.6 + 33 * head) * lfStep(9, 147 - 73 * head, d);
          const dune = (1.6 + outside * 4.4) * (1-cape) * lfStep(24, 88, d) * (1-lfStep(88, 198, d));
          bank = ledge + dune + (3 + 12 * outside) * lfStep(98, 282 + 38 * patch, d);
        }
        const t = lfStep(93 + 32 * patch, 515 + 77 * patch, d);
        gain = bank + (hill - bank) * t;
      }
      // Small streams collect in shallow swales rather than damming up the whole hillside.
      if (cd[k] < 92) gain -= Math.min(gain * .43, 5.4) * (1 - lfStep(0, 92, cd[k]));
      dem[k] += gain;
    }

    // Keep both abutments on the same local rise. At a main channel that rise is zero.
    // A crossing high on a hillside should follow the hillside, not drop to the valley floor.
    const pad = Math.max(26, 2 * half / 170), reach = pad + 112;
    const index = (v: number) => Math.max(0, Math.min(nf - 1, Math.round((v + half) / cf)));
    for (const { pts } of bridges) {
      const last = pts.length - 2;
      const a = index(pts[1]) * nf + index(pts[0]), b = index(pts[last+1]) * nf + index(pts[last]);
      const level = .5 * (dem[a] - base[a] + dem[b] - base[b]) * lfStep(36, 84, Math.min(wd[a], wd[b]));
      for (const end of [0, last]) {
        const x = pts[end], y = pts[end+1];
        const x1 = index(x + reach), y1 = index(y + reach);
        for (let j = index(y - reach); j <= y1; j++) for (let i = index(x - reach); i <= x1; i++) {
          const k = j * nf + i;
          if (kind[k] || wd[k] <= Math.max(7, 1.5 * cf)) continue;
          const d = Math.hypot(i * cf - half - x, j * cf - half - y);
          const target = base[k] + level * lfStep(12, 68, wd[k]);
          dem[k] += (target - dem[k]) * (1 - lfStep(pad, reach, d));
        }
      }
    }
    // The port was sited on the survey. Fade only the decorative rise at
    // its actual rotated boundary, keeping the original grades and water.
    for (const { x, y, angle, bw, bd } of quays) {
      const a = Math.cos(angle), b = Math.sin(angle);
      const apron = Math.max(20, 2 * cf), fade = apron + Math.max(112, Math.min(240, Math.hypot(bw, bd) * .65));
      const dx = (Math.abs(a) * bw + Math.abs(b) * bd) / 2 + fade;
      const dy = (Math.abs(b) * bw + Math.abs(a) * bd) / 2 + fade;
      const endX = index(x + dx), endY = index(y + dy);
      for (let j = index(y - dy); j <= endY; j++) for (let i = index(x - dx); i <= endX; i++) {
        const k = j * nf + i;
        if (kind[k] || dem[k] === base[k]) continue;
        const u = i * cf - half - x, v = j * cf - half - y;
        const gap = Math.hypot(Math.max(0, Math.abs(a*u + b*v) - bw/2), Math.max(0, Math.abs(a*v - b*u) - bd/2));
        if (gap < fade) dem[k] = base[k] + (dem[k] - base[k]) * lfStep(apron, fade, gap);
      }
    }
    fine.dem = dem;
  }

  function shapeLand(input: any, want: { terrain?: string; kind?: string } | null): any {
    const now2 = () => typeof performance !== "undefined" ? performance.now() : 0;
    const T0 = now2();
    const f = input.frame, n = f.n, half = f.half, cell = f.cell, N = n * n;
    const seed = hash32("landform-v2", input.key.worldSeed, input.key.gridW, input.key.cityIndex);
    const R = rng(seed), notes: string[] = [], LT: Record<string, number> = {};
    let lt0 = now2();
    const lap = (k: string) => {
      const t = now2();
      LT[k] = +(t - lt0).toFixed(1);
      lt0 = t;
    };
    const E0 = input.elevation, land0 = Float32Array.from(input.land), kind0 = input.waterKind;
    const X = (i: number) => -half + i * cell;
    const bilinear = (F: ArrayLike<number>, k: number, tx: number, ty: number): number =>
      (F[k] * (1 - tx) + F[k + 1] * tx) * (1 - ty) + (F[k + n] * (1 - tx) + F[k + n + 1] * tx) * ty;
    const pbil = (F: ArrayLike<number>, x: number, y: number): number => {
      let fx = (x + half) / cell, fy = (y + half) / cell;
      fx = fx < 0 ? 0 : fx > n - 1.0001 ? n - 1.0001 : fx;
      fy = fy < 0 ? 0 : fy > n - 1.0001 ? n - 1.0001 : fy;
      const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, k = j * n + i;
      return bilinear(F, k, tx, ty);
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
    let sigma = reg.sigma > 0 ? reg.sigma : Math.max(12, (cnt ? hi - lo : 0) * 1.6 + mean * 0.05);
    const wantT = want && want.terrain && want.terrain !== "auto" ? want.terrain : null;
    if (wantT === "plain" || wantT === "river") sigma = Math.min(sigma, 40);
    if (wantT === "hill") sigma = Math.max(sigma, 160);
    if (wantT === "valley" || wantT === "mountain" || wantT === "pass") sigma = Math.max(sigma, 480);
    const special = input.city.wonderSite || input.city.workSite || input.city.naturalSite;
    const passTown = wantT === "pass" && !input.city.fort && !special;
    // 手选山口的窗口已经带有原始山脊高差。避免再以整幅高差叠加一座雪山。
    if (passTown && !reg.sigma) sigma = Math.min(650, sigma);
    if (special) {
      const lowland = ["nat-delta", "work-qanat", "work-irrigation", "work-marsh-drain", "work-polder"].includes(special.proto);
      sigma = Math.max(38, lowland ? Math.min(72, sigma) : sigma);
    }
    const Lref = cellM * 4;
    const ampAt = (L: number) => sigma * Math.pow(L / Lref, LF_HURST);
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
    const lakeLevelAt = (x: number, y: number) => lakeLevels![Math.min(n - 1, Math.max(0, Math.round((y + half) / cell))) * n + Math.min(n - 1, Math.max(0, Math.round((x + half) / cell)))];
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
    const lakeSizeAt = (x: number, y: number) => lakeSize![Math.min(n - 1, Math.max(0, Math.round((y + half) / cell))) * n + Math.min(n - 1, Math.max(0, Math.round((x + half) / cell)))];
    const passMode = wantT ? wantT === "pass" : input.city.fort?.siteType === "mountain-pass";
    const mountainGate = passMode && !!input.city.fort && !special;
    let passX = 0, passY = 0;
    let passU: number[] | null = null;
    if (passMode) {
      let ang = R() * Math.PI, bd = Infinity;
      for (const r of input.roads) for (let i = 2; i < r.pts.length; i += 2) {
        const x = r.pts[i-2], y = r.pts[i-1], dx = r.pts[i]-x, dy = r.pts[i+1]-y;
        const len2 = dx*dx+dy*dy;
        if (len2 < 1) continue;
        const t = Math.max(0,Math.min(1,-(x*dx+y*dy)/len2));
        const px = x+t*dx, py = y+t*dy, d = Math.hypot(px,py);
        if (d < bd) {
          bd = d;
          ang = Math.atan2(dy,dx);
          if (mountainGate && d < Math.min(560,half*.36)) {
            passX = px;
            passY = py;
          }
        }
      }
      passU = [Math.cos(ang), Math.sin(ang)];
      notes.push("\u5C71\u53E3\uFF1A\u9053\u8DEF\u5728\u7A97\u53E3\u4E2D\u592E\u7FFB\u8FC7\u4E00\u9053\u5C71\u810A\u7684\u57AD\u53E3\u3002");
    }
    lap("base");
    const worldRoads: ArrayLike<number>[] = input.roads.map((r: { pts: ArrayLike<number> }) => r.pts);
    const roadEnds: [number, number][] = [];
    if (!special && !input.city.heritage) for (const road of worldRoads) {
      for (const [x, y] of frameRoadEnds(road, half)) {
        if (!roadEnds.some(([u, v]) => Math.hypot(x - u, y - v) < 1)) roadEnds.push([x, y]);
      }
    }
    const rivers: any[] = [];
    let rin = input.rivers.filter((r: any) => r.pts.length >= 6);
    if (wantT === "river" && !rin.length) {
      const a = R() * Math.PI, L = half * 1.7, w = 36 + R() * 40;
      rin = [{ pts: Float32Array.from([-Math.cos(a) * L, -Math.sin(a) * L, w, Math.cos(a) * L * 0.2 + 300 * (R() - 0.5), Math.sin(a) * L * 0.2, w, Math.cos(a) * L, Math.sin(a) * L, w * 1.05]), mouth: false, synthetic: true }];
      notes.push("\u6307\u5B9A\u300C\u6CB3\u5CB8\u300D\uFF1A\u4E16\u754C\u6CB3\u7F51\u6CA1\u6709\u7ECF\u8FC7\u672C\u57CE\uFF0C\u52A0\u4E86\u4E00\u6761\u8FC7\u5883\u6CB3\u3002");
    }
    const riverAnchors: number[][] = [];
    {
      const wetW = (x: number, y: number) => pbil(land0, x, y) <= 0;
      const densify = (src: ArrayLike<number>): number[] => {
        const m = src.length / 3, out2 = [];
        const g = (k: number, o: number) => src[Math.max(0, Math.min(m - 1, k)) * 3 + o];
        const cr = (a0: number, a1: number, a2: number, a3: number, t: number) => 0.5 * (2 * a1 + (-a0 + a2) * t + (2 * a0 - 5 * a1 + 4 * a2 - a3) * t * t + (-a0 + 3 * a1 - 3 * a2 + a3) * t * t * t);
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
        const jump = (f.cellKm || 18) * 1e3 * 4, list: any[] = [];
        for (const r of rin) {
          let cur: any[] = [];
          for (let k = 0; k < r.pts.length; k += 3) {
            if (cur.length && Math.hypot(r.pts[k] - cur[cur.length - 3], r.pts[k + 1] - cur[cur.length - 2]) > jump) {
              if (cur.length >= 6) list.push({ ...r, pts: cur, mouth: false });
              cur = [];
            }
            cur.push(r.pts[k], r.pts[k + 1], r.pts[k + 2]);
          }
          if (cur.length >= 6) list.push({ ...r, pts: cur });
        }
        const dirEnd = (P2: ArrayLike<number>): number[] => {
          const n3 = P2.length, dx = P2[n3 - 3] - P2[n3 - 6], dy = P2[n3 - 2] - P2[n3 - 5], L = Math.hypot(dx, dy) || 1;
          return [dx / L, dy / L];
        };
        const dirStart = (P2: ArrayLike<number>): number[] => {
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
      const pieces: any[] = [];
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
      const nearOn = (P2: ArrayLike<number>, x: number, y: number): number[] => {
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
      const wOf = (r: { pts: ArrayLike<number> }): number => {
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
    const waterD = (x: number, y: number) => Math.min(hasSea ? pbil(seaD, x, y) : 1e9, lakeN ? pbil(lakeD, x, y) : 1e9);
    for (const [ri, r] of rin.entries()) {
      const src = r.pts, m = src.length / 3;
      let w = 0;
      for (let i = 0; i < m; i++) w = Math.max(w, src[i * 3 + 2]);
      w = Math.max(6, w);
      const cr = (a0: number, a1: number, a2: number, a3: number, t: number) => 0.5 * (2 * a1 + (-a0 + a2) * t + (2 * a0 - 5 * a1 + 4 * a2 - a3) * t * t + (-a0 + 3 * a1 - 3 * a2 + a3) * t * t * t);
      const g = (k: number, o: number) => src[Math.max(0, Math.min(m - 1, k)) * 3 + o];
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
        const inWin = (k: number) => Math.abs(axis[k * 2]) < lim && Math.abs(axis[k * 2 + 1]) < lim;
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
      const floorAt = (s: number) => fBase * (0.78 + 0.42 * nzFl(s / 1700, 3.1) + 0.12 * nzFl(s / 420, 9.7)) + basin * Math.exp(-Math.pow((s - s0) / basinL, 2));
      const floorMax = fBase * 1.32 + basin;
      const tEnd = Math.max(5 * w + 80, 240), clipLim = half * 1.12 + tEnd, inside = [];
      for (let i = 0; i < axis.length; i += 2) if (Math.abs(axis[i]) < clipLim && Math.abs(axis[i + 1]) < clipLim) inside.push(i);
      const i0 = inside.length ? Math.max(0, inside[0] - 2) : 0, i1 = inside.length ? Math.min(axis.length - 2, inside[inside.length - 1] + 2) : axis.length - 2;
      const simAxis = axis.slice(i0, i1 + 2), s00 = F.acc[i0 / 2];
      const urbanR = w <= 46 && d0 < builtR * 0.9 ? builtR : 0;
      const regAt = (x: number, y: number) => urbanR ? 0.2 + 0.8 * lfStep(urbanR * 0.75, urbanR * 1.3 + 80, Math.hypot(x, y)) : 1;
      const dampAt = (x: number, y: number) => {
        let d = regAt(x, y);
        for (const [qx, qy] of riverAnchors) d = Math.min(d, lfStep(w * 1.5, w * 2 + Math.min(450, Math.max(160, w * 4)), Math.hypot(x - qx, y - qy)));
        if (hasSea || lakeN) d = Math.min(d, lfStep(0, 160 + w * 2, waterD(x, y)));
        return d;
      };
      const sinu = 1.03 + (1 - rough) * (0.1 + 0.4 * R()) * Math.min(1, Math.max(0, (fBase - w) / (w * 5))) * (w > 120 ? 0.45 : w > 60 ? 0.8 : w < 16 ? 0.6 : 1) + rough * 0.04 * R();
      const mc = simAxis.length >= 10 ? meanderChannel(simAxis, w, { belt: (u: number) => floorAt(u + s00) - w * 0.9, sinu, seed: hash32(seed, "meander", ri), damp: dampAt, tEnd }) : { pts: Array.from(axis), scars: [] };
      const ch = simAxis.length >= 10 ? Array.from(axis.slice(0, i0)).concat(mc.pts, Array.from(axis.slice(i1 + 2))) : mc.pts;
      bendAtRoadEnds(ch, 2, w, roadEnds);
      const bank = 1.4 + confine * 1.6 + Math.min(2, w * 0.012);
      rivers.push({ F, axisPts: axis, wl, w, floorAt, floorMax, bank, mouth: r.mouth, src: r, ch, mc, regAt, line: new LfLine(ch) });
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
    const wlAt = (rv: { F: { acc: ArrayLike<number> }; wl: Float64Array }, s: number): number => {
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
        baseZ[k] = lakeLevels![k];
      }
    }
    for (const rv of rivers) {
      let WLF = new Float32Array(N);
      const band = rv.floorMax * 1.4 + cell * 3, fixW = new Uint8Array(N), act: number[] = [];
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
    const per: number[] = [];
    for (let i = 0; i < n - 1; i++) per.push(i);
    for (let j = 0; j < n - 1; j++) per.push(j * n + n - 1);
    for (let i = n - 1; i > 0; i--) per.push((n - 1) * n + i);
    for (let j = n - 1; j > 0; j--) per.push(j * n);
    const waterBase = new Uint8Array(N);
    for (let k = 0; k < N; k++) if (isBase[k]) waterBase[k] = 1;
    const dBase = lfDist(waterBase, n, n, cell);
    {
      const sp0 = 1100 + 900 * (1 - rough), outs: number[] = [];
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
      if (!waterBase.includes(1) && !outs.length) {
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
    const build = (ks2: number) => {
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
      for (let k = 0; k < N; k++) if (!Number.isFinite(Z[k])) Z[k] = Eref[k];
    };
    const landK: number[] = [];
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
    if (passU && mountainGate) {
      // The road crosses a saddle. Keep a buildable strip for both gates and
      // raise two irregular spurs on its flanks before routing streets and walls.
      const [ux,uy] = passU, zc = pbil(Z,passX,passY);
      const capacity = input.city.fort.capacity ?? input.city.population ?? 0;
      const width = Math.max(48,Math.min(99,Math.sqrt(2300+23*capacity)*.38));
      const ridge = noise2(hash32(seed,"pass-shoulders"));
      const reach = Math.min(half*.86,1290);
      for (const k of landK) {
        if (isBase[k] || dBase[k] <= cell) continue;
        const dx = X(k%n)-passX, dy = X(k/n|0)-passY;
        const along = dx*ux+dy*uy, across = dy*ux-dx*uy;
        const r = Math.hypot(dx,dy);
        if (r >= reach) continue;
        const fade = (1-lfStep(reach*.62,reach,r))*lfStep(cell,165,dBase[k]);
        const turn = lfStep(95,550,Math.abs(along));
        const side = Math.abs(across+turn*92*ridge(along/425,7));
        const gap = width + 10*ridge(along/210,across/260) + turn*.23*Math.abs(along);
        const rise = Math.max(0,side-gap);
        // Let each ridge turn and taper into the surrounding hills. Blend
        // the valley back into the surveyed ground outside the two gates.
        const folds = ridge(along/235,across/276)+.32*ridge(along/87,across/93);
        const bend = lfStep(0,430,rise);
        const crest = along + bend*(186*ridge(across/320,3)+.19*across+75*folds);
        const shoulder = Math.exp(-((crest/(164+.32*rise+56*folds))**2));
        const spur = .73*shoulder+.27*Math.exp(-((along/560)**2));
        const taper = 1-.58*lfStep(320,1120,rise-160*folds);
        const bank = (138+68*rough+54*folds)*spur*taper*lfStep(0,305+51*ridge(across/520,9),rise);
        const floor = zc - 34*(1-Math.exp(-((along/495)**2)))+.09*(Z[k]-zc);
        const cut = (1-lfStep(0,130,rise))*(1-lfStep(156,480,Math.abs(along)));
        const saddle = Z[k]+(floor-Z[k])*cut;
        const blend = 1-lfStep(156,860,Math.abs(along));
        const toe = saddle+blend*Math.max(0,floor+bank-saddle);
        Z[k] += fade*(toe-Z[k]);
        if (Math.abs(along)<175 && side<gap && fade>.75) floorMask[k]=1;
      }
    } else if (passU) {
      const zc = pbil(Z, 0, 0);
      // 独立关塞只需一块小鞍部。居民城市还需要沿谷方向连续的缓坡，
      // 按建成区半径给山口留出谷底，两侧山脊仍沿原高程抬升。
      const basin = want?.kind === "fort" || want?.kind === "pass" ? 185 : Math.max(220,builtR);
      for (const k of landK) {
        const x = X(k % n), y = X(k / n | 0);
        if (passTown) {
          const along = (x*passU[0]+y*passU[1]) / (basin*1.45);
          const across = (x*passU[1]-y*passU[0]) / (basin*.88);
          const t = lfStep(.83,1.95,Math.hypot(along,across));
          const rise = Z[k]-zc;
          const floor = Math.max(-.035*basin,Math.min(.035*basin,rise*.075));
          Z[k] = zc + floor + (rise-floor)*t;
          if (t < .5) floorMask[k] = 1;
        } else {
          const wgt = .85 * Math.exp(-(x*x+y*y)/(170*170));
          Z[k] = Z[k] * (1-wgt) + (zc+(Z[k]-zc)*.25)*wgt;
        }
      }
    }
    const H = new Float32Array(N);
    for (let k = 0; k < N; k++) {
      if (seaSrc[k]) H[k] = Math.max(-25, Math.min(E0[k], -2)) - Math.min(40, inD[k] * 0.02);
      else if (lakeSrc[k]) H[k] = lakeLevels![k] - 2 - Math.min(30, inD[k] * 0.02);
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
    const creeks: any[] = [];
    if (!input.city.deep && input.city.workSite?.proto !== "work-dam" && !["magic-ember","magic-frost"].includes(input.city.naturalSite?.proto)) {
      const pr = input.climate ? input.climate.precipMm : 760, dry3 = Math.max(0.6, Math.min(3, 760 / Math.max(120, pr))) * (pr < 300 ? 2.5 : 1);
      const threshold = (3e5 + 45e4 * (1 - rough)) * dry3 * Math.max(1, (half / 2400) ** 1.6);
      const candidates: any[] = [];
      const boundary = (k: number) => k < n || k >= N - n || k % n === 0 || k % n === n - 1;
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
      const occupied = new Uint8Array(N), heads: number[] = [];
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
        const pts: number[] = [];
        for (const k of path) {
          pts.push(X(k % n), X(k / n | 0), 1.2 + 38e-4 * Math.sqrt(threshold + A[k]));
          occupied[k] = 1;
        }
        heads.push(h);
        let P2: number[] = [];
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
          let best: any = null, bq: any = null;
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
        // 原生河网保留。格下生成的小溪只能在根谷中起流，避免横穿母树干心。
        if(input.city.treeCity) {
          const [tx,ty]=input.ancientGround.center;
          let inside=false;
          for(let i=0;i<out2.length;i+=3)if(Math.hypot(out2[i]-tx,out2[i+1]-ty)<900){inside=true;break;}
          if(inside)continue;
        }
        bendAtRoadEnds(out2, 3, 0, roadEnds);
        creeks.push({ pts: out2, end });
      }
    }
    lap("creeks");
    const fineIntervals = input.city.wonderCity?.proto === "city-canal" ? 1600 : 1150;
    const cf = Math.max(3, 2 * half / fineIntervals), nf = Math.round(2 * half / cf) + 1, NF = nf * nf, cfx = 2 * half / (nf - 1);
    const XF = (i: number) => -half + i * cfx;
    const dem = new Float32Array(NF), lvl = new Float32Array(NF).fill(-1e9), wkind = new Uint8Array(NF);
    const nzF = noise2(hash32(seed, "fine"));
    {
      const amp2 = ampAt(cell * 2), amp1 = ampAt(cell);
      const coords = new Float64Array(nf);
      for (let i = 0; i < nf; i++) coords[i] = Math.max(0, Math.min(n - 1.0001, (XF(i) + half) / cell));
      // 纵向三次插值只需要连续四行。保留横向插值的双精度，直到写入最终高程再舍入。
      const rows = Array.from({ length: 4 }, () => new Float64Array(nf));
      const rowIds = [-1, -1, -1, -1];
      const row = (index: number): Float64Array => {
        const r = Math.max(0, Math.min(n - 1, index)), slot = r % 4, out = rows[slot];
        if (rowIds[slot] === r) return out;
        const offset = r * n;
        for (let i = 0; i < nf; i++) {
          const u = coords[i] | 0, k = offset + u;
          out[i] = lfCubic(H[offset + Math.max(0, u - 1)], H[k], H[k + 1], H[offset + Math.min(n - 1, u + 2)], coords[i] - u);
        }
        rowIds[slot] = r;
        return out;
      };
      for (let j = 0; j < nf; j++) {
        const y = XF(j), v = coords[j] | 0, ty = coords[j] - v;
        const a = row(v - 1), b = row(v), c = row(v + 1), d = row(v + 2);
        for (let i = 0; i < nf; i++) {
          const x = XF(i), u = coords[i] | 0, tx = coords[i] - u, k = v * n + u;
          const fl = bilinear(floorMask, k, tx, ty), rf = Math.min(1.6, 0.35 + 0.65 * bilinear(U, k, tx, ty));
          const fine = 0.5 * (nzF(x / (cell * 1.9), y / (cell * 1.9)) * amp2 + 0.6 * nzF(x / (cell * 0.8) + 9.1, y / (cell * 0.8) - 3.3) * amp1) * (1 - 0.85 * Math.min(1, fl));
          dem[j * nf + i] = lfCubic(a[i], b[i], c[i], d[i], ty) + fine * rf;
        }
      }
    }
    if (hasSea || lakeN) {
      const SD = new Float32Array(N);
      for (let k = 0; k < N; k++) {
        const ds = hasSea ? seaD[k] : 1e9, dl = lakeN ? lakeD[k] : 1e9, d = Math.min(ds, dl);
        SD[k] = seaSrc[k] || lakeSrc[k] ? -inD[k] : d;
      }
      // Average across several source cells on long lake shores. Keep the shorter
      // kernel for small coves and the original field for sub-cell ponds.
      let SB = SD, broad = SD;
      for (let t = 0; t < (lakeN ? 14 : 3); t++) {
        const o = new Float32Array(N);
        for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
          let s2 = 0, w2 = 0;
          for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
            const ii = i + di, jj = j + dj;
            if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
            const w = (di ? 1 : 2) * (dj ? 1 : 2);
            s2 += broad[jj * n + ii] * w;
            w2 += w;
          }
          o[j * n + i] = s2 / w2;
        }
        broad = o;
        if (t === 2) SB = o;
      }
      // 世界道路的平滑折线有时切入了粗格湖岸。仅对紧挨陆地的湖岸保留路基，
      // 向内自然收拢至原岸线，禁止用跨湖桥把图框上的路口连到陆地。
      const lakeRoads = roadEnds.flatMap(([x, y]) => {
        const depth = pbil(inD, x, y);
        return lakeN && pbil(lakeD, x, y) < 1 && depth <= half * .25
          ? [{x, y, offset: depth + 3 * cell}] : [];
      });
      const nzC = noise2(hash32(seed, "coast")), flat2 = 1 - lfStep(0.12, 0.55, rough);
      const bigA = 210 + 130 * rough, amp = 95 + 170 * rough, small = 20 + 70 * rough, band = 240 + 200 * rough, shoreK = 4e-3 + 0.02 * rough;
      const mid = 70 + 60 * rough, tiny = 6 + 8 * rough, cove = 150 + 90 * rough;
      const sink = 3 + 42 * rough, sinkL = 220 + 520 * rough, lim = Math.max(band, sinkL) + amp * 1.6 + bigA * 1.3 + small + mid + cove + tiny;
      const coastWiggle = (x: number, y: number, s: number): number => {
        const wx = x + 160 * nzC(x / 900 - 4.4, y / 900 + 2.2), wy = y + 160 * nzC(x / 900 + 6.6, y / 900 - 9.9);
        const ridge = 1 - Math.abs(nzC(wx / 1500 + 13.1, wy / 1500 - 5.3));
        return s * (bigA * fbm(nzC, x / 2600 + 31.7, y / 2600 - 12.9, 2) + amp * fbm(nzC, wx / 1100, wy / 1100, 3) + mid * nzC(wx / 420 - 2.9, wy / 420 + 8.4) + small * nzC(x / 230 + 7.7, y / 230 - 3.1) + tiny * nzC(x / 70 + 1.3, y / 70 + 4.1)) - s * cove * Math.pow(Math.max(0, ridge - 0.45) / 0.55, 2);
      };
      for (let j = 0; j < nf; j++) for (let i = 0; i < nf; i++) {
        const x = XF(i), y = XF(j), k = j * nf + i;
        let sd = pbil(SB, x, y);
        if (sd > lim) continue;
        const lake = lakeN && pbil(lakeD, x, y) < (hasSea ? pbil(seaD, x, y) : 1e9);
        if (sd < -lim) {
          if (lake) {
            lvl[k] = lakeLevelAt(x, y);
            wkind[k] = 2;
          }
          continue;
        }
        if (lake) {
          const lr = lakeSizeAt(x, y);
          const smooth = lfStep(1.5 * cell, 5 * cell, lr);
          sd = lr < cell * 1.2 ? pbil(SD, x, y) : sd + (pbil(broad, x, y) - sd) * smooth;
          // Limit excursions to a fraction of the lake width. Small ripples remain
          // independent of long bends, even where the coast curves far inland.
          const width = Math.max(3, Math.min(114, .38 * lr));
          const bend = coastWiggle(x, y, .52 * Math.min(1, lr / 370));
          sd += width * Math.tanh(bend / width) + smooth * (13 * nzC(x/184, y/208) + 4 * nzC(x/68, y/83));
        }
        else sd += coastWiggle(x, y, 1);
        const base = lake ? lakeLevelAt(x, y) : 0;
        let lift = 0;
        if (lake) for (const road of lakeRoads) {
          lift = Math.max(lift, road.offset * (1 - lfStep(0, 2.6 * road.offset, Math.hypot(x - road.x, y - road.y))));
        }
        sd += lift;
        let z = dem[k] - (1 - flat2) * sink * (lake ? 0.4 : 1) * (1 - lfStep(-sinkL * 0.2, sinkL, sd));
        if (flat2 > 0) {
          const w = lfStep(0, band, Math.abs(sd)), prof = sd > 0 ? base + 0.5 + sd * shoreK : base - 0.5 + sd * shoreK * 0.5;
          let zf = prof * (1 - w) + dem[k] * w;
          if (sd > 0 && zf < base + 0.3) zf = base + 0.3 + sd * 1e-3;
          else if (sd < 0 && zf > base - 0.3) zf = base - 0.3 + sd * 1e-3;
          z = z * (1 - flat2) + zf * flat2;
        }
        if (lift > 0 && sd > 0) z = Math.max(z, base + .3 + Math.min(sd, lift) * 0.004);
        // Use this same continuous contour for the bed and the water. Re-testing
        // the coarse lake mask here used to cut terraces at each source cell.
        if (lake && sd <= 0) {
          lvl[k] = base;
          wkind[k] = 2;
          z = Math.min(z, base - .3 + sd * .003);
        }
        dem[k] = z;
      }
    }
    lap("fine");
    if (hasSea) for (let j = 0; j < nf; j++) for (let i = 0; i < nf; i++) {
      const k = j * nf + i;
      if (!wkind[k] && dem[k] < 0 && pbil(seaD, XF(i), XF(j)) < 1200 + 600 * rough) {
        lvl[k] = 0;
        wkind[k] = 1;
      }
    }
    const connectMouth = (rv: any, upstream: boolean) => {
      const [x, y, tx, ty] = rv.line.at(upstream ? 0 : rv.line.length);
      if (Math.max(Math.abs(x), Math.abs(y)) >= half) return null;
      const type = lakeN && pbil(lakeD, x, y) < (hasSea ? pbil(seaD, x, y) : Infinity) ? 2 : 1;
      const i = Math.round((x + half) / cfx), j = Math.round((y + half) / cfx);
      if (wkind[j * nf + i] === type) return null;
      const radius = Math.ceil((360 + 260 * rough + 3 * cell) / cfx), dir = upstream ? -1 : 1;
      let best: any = null, bestScore = Infinity;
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
    const channels: any[] = [], scarsAll: any[] = [];
    for (const [ri, rv] of rivers.entries()) {
      const start2 = rv.src.mouthStart ? connectMouth(rv, true) : null;
      const end = rv.mouth ? connectMouth(rv, false) : null;
      const ch = start2 || end ? [...start2 ? [start2.x, start2.y] : [], ...rv.ch, ...end ? [end.x, end.y] : []] : rv.ch;
      const line = start2 || end ? new LfLine(ch) : rv.line;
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
      const widthAt = (s: number) => {
        let b = rv.w * Math.exp(0.42 * nzC(s / (rv.w * 16), 0.5) + 0.2 * nzC(s / (rv.w * 5), 4.4) + 0.08 * nzC(s / (rv.w * 1.6), 8.1));
        if (s > mouthS - rv.w * 12) b *= 1 + Math.pow(Math.max(0, (s - (mouthS - rv.w * 12)) / (rv.w * 12)), 2) * 2.2;
        return Math.max(4, b);
      };
      const reach = rv.mouth ? Math.min(rv.w * 3 + 40, rv.w * 1.5 + 110) : Math.min(rv.w * 3 + 40, rv.w * 1.3 + 30);
      const prox = new Uint8Array(N), mark = (P2: ArrayLike<number>, r: number, bit: number) => {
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
      const scarLines = mc.scars.map((p: number[]) => new LfLine(p));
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

    if (retainBasins) fillLowlandLakes({ dem, basinGround, level: lvl, kind: wkind, n: nf, cell: cfx, urbanRadius: builtR, rain, roads: worldRoads }, lfHeap);
    if (retainBasins && input.wetland?.length === N && input.wetland.some((value: number) => value >= 0.3)) {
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
        wetness: (x: number, y: number) => pbil(input.wetland, x, y)
      });
      if (pools.count) notes.push(`\u4E16\u754C\u6E7F\u5730\u5185\u5F62\u6210${pools.count}\u7EC4\u6D45\u6C34\u6D3C\u5730\uFF0C\u5E38\u6C34\u9762\u5408\u8BA1\u7EA6${(pools.area / 1e4).toFixed(1)}\u516C\u9877\u3002`);
    }
    if (retainBasins) naturalizePonds({ dem, level: lvl, kind: wkind, n: nf, cell: cfx, seed });
    lap("basins");
    const isWater = (x: number, y: number): boolean => {
      const i = Math.round((x + half) / cfx), j = Math.round((y + half) / cfx);
      if (i < 0 || j < 0 || i >= nf || j >= nf) return false;
      const k = j * nf + i;
      return lvl[k] > -1e8 && dem[k] < lvl[k];
    };
    const creekOut: any[] = [], receivingLines: any[] = [], creekTips: number[] = [];
    for (const c of creeks) {
      let follow = function(ax: number, ay: number, bx: number, by: number, wa: number, wb: number): boolean {
        const distance4 = Math.hypot(bx - ax, by - ay);
        const steps2 = Math.max(1, Math.ceil(distance4 / (cfx * 0.7)));
        for (let j = 1; j <= steps2; j++) {
          const t = j / steps2, x = ax + t * (bx - ax), y = ay + t * (by - ay), width = wa + t * (wb - wa);
          if (isWater(x, y)) {
            // 固定真实入水口，给岸线留缺口。水面下的重叠段单独放在 creekTips。
            let land = (j - 1) / steps2, water = t;
            for (let q=0; q<7; q++) {
              const mid=(land+water)*.5;
              if (isWater(ax+mid*(bx-ax), ay+mid*(by-ay))) water=mid;
              else land=mid;
            }
            pts.push(ax+water*(bx-ax),ay+water*(by-ay),wa+water*(wb-wa));
            length += distance4 * water;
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
        let dist = Infinity, mouth: number[] | null = null;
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
        let tip = 0;
        for (let d = 1; d <= Math.max(4,cfx,w0); d++) {
          if (!isWater(ex + dx * d, ey + dy * d)) break;
          tip = d;
        }
        creekTips.push(creekOut.length, ex + dx * tip, ey + dy * tip);
      }
      creekOut.push(Float32Array.from(pts));
      const xy = [];
      for (let i = 0; i < pts.length; i += 3) xy.push(pts[i], pts[i + 1]);
      receivingLines.push(new LfLine(xy));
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
      const seen = new Uint8Array(NF), st = new Int32Array(NF), isSea = (k: number) => (wkind[k] === 1 || wkind[k] === 2) && lvl[k] > -1e8 && dem[k] < lvl[k];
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
    const fbil = (F: ArrayLike<number>, x: number, y: number): number => {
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
      const near = (d: number) => d < half * 0.55;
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

