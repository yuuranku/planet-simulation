  // 星球推演 · 城市生成器源码/src/site.js
// 圈内待转片段提供的全局，拼装时清理
  interface TownFineTerrain {
    nf: number;
    cf: number;
    dem: Float32Array;
    depth: Float32Array;
    wd: Float32Array;
    rd: Float32Array;
    cd: Float32Array;
    kind: Uint8Array;
    lakeDistance: Float32Array | null;
    coast: ReturnType<typeof dressCoast> | null;
    realm?: {
      dominant: number; share: number;
      zone: Uint8Array; power: Uint8Array; seam: Uint8Array;
      frost?: ReturnType<typeof frostValley>;
    };
    ancient?: { ridge: Uint8Array; forest?: Uint8Array };
    deep?: {
      ridge: Uint8Array; reserve: Uint8Array; glow: Uint8Array; food: Uint8Array;
      shells: DeepFooting[]; cave: boolean; sealed: boolean; cs: number; sn: number;
    };
  }
  type FineTownSite = InstanceType<typeof Site> & { fine: TownFineTerrain };
  type DeepTownSite = FineTownSite & { fine: { deep: NonNullable<TownFineTerrain['deep']> } };
  type MagicTownSite = FineTownSite & { fine: { realm: NonNullable<TownFineTerrain['realm']> } };
  interface TownSiteInput {
    frame: { n: number; cell: number; half: number };
    elevation: Float32Array;
    land: Float32Array;
    waterKind: Uint8Array;
    fine?: TownFineTerrain | null;
    climate: TownClimate & { snowLineM: number; veg: number };
    city: {
      population: number;
      refuge?: { capacity: number; heat: number };
      deep?: { terrain: string };
      treeCity?: boolean;
      tier?: string;
      naturalSite?: { proto: string };
    };
    region?: { archipelago?: boolean };
    geo?: TownGeography;
    wetland?: Float32Array;
    spring?: { x: number; y: number; r: number; heading: number };
    hydro?: { creeks: Float32Array[] };
    navigation?: { radius: number; seed: number };
    freshLake?: Uint8Array | null;
    rivers: { shaped?: boolean; pts: ArrayLike<number> }[];
    key: { worldSeed: number; cityIndex: number };
  }
  var Site = class {
    input: TownSiteInput;
    n: number;
    cell: number;
    half: number;
    elev: Float32Array;
    land: Float32Array;
    kind: Uint8Array;
    /** 河道段：ax,ay,bx,by,wa,wb */
    rseg: Float64Array;
    rgrid: InstanceType<typeof Grid>;
    rstamp: Int32Array;
    rmark: number = 1;
    slope: Float32Array;
    shoreD: Float32Array;
    riverD: Float32Array;
    maxRiverW: number = 0;
    /** 城图用河道（世界河段 + 格下河曲），x,y,w */
    rivers: Float64Array[] = [];
    /** 精细地形与水面（先地形后城市）：dem 地面、wd 离水距离（水中为负）、rd 离河距离 */
    fine: TownFineTerrain | null = null;
    declare townHills?: (x: number, y: number) => number;
    declare hasSnow: boolean;
    declare freshD: Float32Array;
    declare landscape: ReturnType<typeof cityLandscape>;
    declare hearth?: number[];
    constructor(input: TownSiteInput) {
      this.input = input;
      const f = input.frame;
      this.n = f.n;
      this.cell = f.cell;
      this.half = f.half;
      this.elev = input.elevation;
      this.land = input.land;
      this.kind = input.waterKind;
      this.fine = input.fine || null;
      this.hasSnow = (this.fine?.dem || this.elev).some((h: number) => h > input.climate.snowLineM);
      this.rivers = input.rivers.map((r, k) => r.shaped ? Float64Array.from(r.pts) : this.meander(r.pts, hash32("river", input.key.worldSeed, input.key.cityIndex, k)));
      const segs: number[] = [];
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
    freshWaterDistance(x: number, y: number) {
      if (!this.freshD) {
        const n2 = this.n, cost = new Float32Array(n2 * n2), sources: number[] = [];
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
    meander(src: ArrayLike<number>, seed: number) {
      const pts: number[] = [], n = src.length / 3;
      if (n < 2) return Float64Array.from(src);
      const cr = (a0: number, a1: number, a2: number, a3: number, t: number) => 0.5 * (2 * a1 + (-a0 + a2) * t + (2 * a0 - 5 * a1 + 4 * a2 - a3) * t * t + (-a0 + 3 * a1 - 3 * a2 + a3) * t * t * t);
      for (let i = 0; i < n - 1; i++) {
        const g = (k: number, o: number) => src[Math.max(0, Math.min(n - 1, k)) * 3 + o];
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
      const inWin = (k: number) => Math.abs(pts[k * 3]) < lim && Math.abs(pts[k * 3 + 1]) < lim;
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
    X(i: number) {
      return -this.half + i * this.cell;
    }
    Y(j: number) {
      return -this.half + j * this.cell;
    }
    idx(x: number, y: number) {
      const i = Math.round((x + this.half) / this.cell), j = Math.round((y + this.half) / this.cell);
      if (i < 0 || j < 0 || i >= this.n || j >= this.n) return -1;
      return j * this.n + i;
    }
    bil(F: ArrayLike<number>, x: number, y: number) {
      const n = this.n;
      let fx = (x + this.half) / this.cell, fy = (y + this.half) / this.cell;
      fx = fx < 0 ? 0 : fx > n - 1.0001 ? n - 1.0001 : fx;
      fy = fy < 0 ? 0 : fy > n - 1.0001 ? n - 1.0001 : fy;
      const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, k = j * n + i;
      return (F[k] * (1 - tx) + F[k + 1] * tx) * (1 - ty) + (F[k + n] * (1 - tx) + F[k + n + 1] * tx) * ty;
    }
    elevAt(x: number, y: number) {
      return this.bil(this.elev, x, y);
    }
    slopeAt(x: number, y: number) {
      return this.bil(this.slope, x, y);
    }
    fbil(F: ArrayLike<number>, x: number, y: number) {
      const fz = this.fine!, nf = fz.nf, c = fz.cf, h = this.half;
      let fx = (x + h) / c, fy = (y + h) / c;
      fx = fx < 0 ? 0 : fx > nf - 1.0001 ? nf - 1.0001 : fx;
      fy = fy < 0 ? 0 : fy > nf - 1.0001 ? nf - 1.0001 : fy;
      const i = fx | 0, j = fy | 0, tx = fx - i, ty = fy - j, k = j * nf + i;
      return (F[k] * (1 - tx) + F[k + 1] * tx) * (1 - ty) + (F[k + nf] * (1 - tx) + F[k + nf + 1] * tx) * ty;
    }
    // 炉井近旁有可住的融雪台地，范围受人口、热源与地形共同限制。
    warmth(x: number, y: number) {
      const r=this.input.city.refuge;
      if(!r) return 0;
      if(this.hearth) { x-=this.hearth[0]; y-=this.hearth[1]; }
      const radius=Math.min(this.half*.74,130+Math.sqrt(Math.min(r.capacity*r.heat,this.input.city.population*2))*5.5);
      const d=Math.hypot((x+24*Math.sin(y/92))*.89,(y+32*Math.sin(x/80))*1.14);
      return 1-lfStep(.5*radius,1.2*radius,d);
    }
    snowAt(x: number, y: number) {
      return this.hasSnow && this.groundAt(x, y) > this.input.climate.snowLineM && this.warmth(x,y)<.16;
    }
    groundAt(x: number, y: number) {
      return this.fine ? this.fbil(this.fine.dem, x, y) : this.elevAt(x, y);
    }
    /** 带宽度的河道距离：<0 在河槽内 */
    riverDist(x: number, y: number, reach: number = 200) {
      if (this.fine) return this.fbil(this.fine.rd, x, y);
      if (!this.rseg.length) return 1e9;
      const out: number[] = [];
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
    riverWidthAt(x: number, y: number) {
      const out: number[] = [];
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
    wet(x: number, y: number, buffer: number = 0) {
      if (this.fine) return this.fbil(this.fine.wd, x, y) < buffer;
      if (this.bil(this.land, x, y) <= 0) return true;
      if (buffer > 0 && this.bil(this.shoreD, x, y) < buffer + this.cell * 0.15 && this.wetNear(x, y, buffer)) return true;
      return this.riverDist(x, y, 200) < buffer;
    }
    wetNear(x: number, y: number, r: number) {
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4;
        if (this.bil(this.land, x + Math.cos(a) * r, y + Math.sin(a) * r) <= 0) return true;
      }
      return false;
    }
    waterKindAt(x: number, y: number) {
      if (!this.fine) return this.kind[this.idx(x, y)] || 0;
      const { nf, cf, kind, wd } = this.fine;
      const i = Math.max(0, Math.min(nf - 1, Math.round((x + this.half) / cf)));
      const j = Math.max(0, Math.min(nf - 1, Math.round((y + this.half) / cf)));
      return this.fbil(wd, x, y) < 0 ? kind[j * nf + i] : 0;
    }
    // 海和静水湖泊不能按河槽架桥。港口候选仍由世界水系决定。
    seaAt(x: number, y: number) {
      const kind = this.waterKindAt(x, y);
      return kind === 1 || kind === 2 || kind === 4;
    }
    // 只将露出地面的板根设为禁建区。道路可跨浅埋细根，屋基必须让开整条根背。
    rootAt(x: number, y: number) {
      const a=this.fine?.ancient;
      return a?.forest ? this.fbil(a.ridge,x,y) : 0;
    }
    rootFree(poly: number[]) {
      if(!this.fine?.ancient?.forest)return true;
      const [x0,y0,x1,y1]=bboxOf(poly),step=Math.min(5,this.fine.cf);
      for(let j=poly.length-2,i=0;i<poly.length;j=i,i+=2) {
        const dx=poly[i]-poly[j],dy=poly[i+1]-poly[j+1],n=Math.ceil(Math.hypot(dx,dy)/step)||1;
        for(let k=0;k<n;k++)if(this.rootAt(poly[j]+dx*k/n,poly[j+1]+dy*k/n)>30)return false;
      }
      for(let y=y0+step;y<y1;y+=step)for(let x=x0+step;x<x1;x+=step) {
        if(this.rootAt(x,y)>30 && pointInPoly(x,y,poly))return false;
      }
      return true;
    }
    /** 线段是否全程在陆上（不含河槽），步长 step */
    segDry(ax: number, ay: number, bx: number, by: number, buffer: number = 0, step: number = 3) {
      const L = Math.hypot(bx - ax, by - ay), k = Math.max(1, Math.ceil(L / step));
      for (let i = 0; i <= k; i++) {
        const t = i / k;
        if (this.wet(ax + (bx - ax) * t, ay + (by - ay) * t, buffer)) return false;
      }
      return true;
    }
    /** 多边形（含边上加密点）全在陆上 */
    polyDry(p: number[], buffer: number = 0, step: number = 3) {
      if(this.fine?.ancient?.forest && !this.rootFree(p))return false;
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
    riverCrossings(ax: number, ay: number, bx: number, by: number) {
      const out: { t: number; x: number; y: number; tx: number; ty: number; w: number }[] = [];
      if (!this.rseg.length) return out;
      const ids: number[] = [];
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
      out.sort((a, b: { t: number }) => a.t - b.t);
      return out;
    }
  };
  // 寻路内核（Rust path.rs）：无回调时整表进出、堆序与 JS 逐字一致；
  // 带 canTraverse 回调的调用（湖岸 straight/clear 判定）留在 JS，两处都是低频。
  const trapMapTown: WeakMap<object, Set<() => void>> = ((globalThis as { __atlasWasmTraps?: WeakMap<object, Set<() => void>> }).__atlasWasmTraps ||= new WeakMap());
  function registerWasmTrapTown(ex: object | null | undefined, fb: () => void) {
    if (!ex || typeof ex !== 'object') return;
    let set = trapMapTown.get(ex);
    if (!set) trapMapTown.set(ex, set = new Set());
    set.add(fb);
  }
  function poisonWasmTown(ex: object | null | undefined, fb: () => void) {
    const set = ex && trapMapTown.get(ex);
    if (set) {
      trapMapTown.delete(ex);
      for (const fn of set) try { fn(); } catch (_) { }
    }
    fb();
  }
  type TownPathKernel = WebAssembly.Exports & {
      memory: WebAssembly.Memory;
      path_prepare(n: number, count: number): number;
      path_buffer(index: number): number;
      path_astar(n: number, start: number, goal: number, scale: number, limit: number): number;
      path_dijkstra(n: number, count: number): void;
  };
  let pathKernel: TownPathKernel | null = null;
  function bindTownPaths(instance: WebAssembly.Instance | null | undefined) {
    const expathKernel = instance && instance.exports;
    // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
    if (!expathKernel || !expathKernel['memory'] || ['path_astar','path_buffer','path_dijkstra','path_prepare'].some(n => typeof expathKernel[n] !== 'function')) { bindTownPathsFallback(); return; }
    pathKernel = expathKernel as TownPathKernel;
    registerWasmTrapTown(expathKernel, () => { if (pathKernel === expathKernel) bindTownPathsFallback(); });
    }
  function bindTownPathsFallback() {
    pathKernel = null;
  }
  let townPathReady: Promise<void> | undefined;
  function ensureTownPathKernel() {
    townPathReady ??= (async () => {
      try {
        const wasmUrl = new URL('../app/terrain-analysis.wasm?build=180010', self.location.href);
        const res = await fetch(wasmUrl);
        if (!res.ok) throw new Error('WASM HTTP ' + res.status);
        let loaded: WebAssembly.WebAssemblyInstantiatedSource | undefined;
        if (typeof WebAssembly.instantiateStreaming === 'function') {
          try { loaded = await WebAssembly.instantiateStreaming(res.clone()); } catch (_) { }
        }
        if (!loaded) loaded = await WebAssembly.instantiate(await res.arrayBuffer());
        const { instance } = loaded;
        bindTownPaths(instance);
        bindCostKernel(instance);
        bindTerrainPrep(instance);
      } catch {
        bindTownPathsFallback();
        bindCostKernelFallback();
        bindTerrainPrepFallback();
      }
    })();
    return townPathReady;
  }
  function astar(n: number, cost: ArrayLike<number>, start: number, goal: number, hScale: number, maxExpand: number = 4e5, canTraverse?: ((from: number, to: number) => unknown) | null) {
    if (pathKernel && !canTraverse && typeof pathKernel.path_astar === 'function') {
      const N = n * n;
      if (Number.isInteger(n) && n > 0 && cost.length === N && Number.isInteger(start) && start >= 0 && start < N && Number.isInteger(goal) && goal >= 0 && goal < N) {
        // 钳制到 u32 范围：防止 Infinity 截断为 0（必无路）或负值截断为 4294967295（行为反转）。
        const limitU32 = maxExpand <= 0 ? 0 : !Number.isFinite(maxExpand) || maxExpand >= 0xFFFFFFFF ? 0xFFFFFFFF : Math.floor(maxExpand);
        if (limitU32 === 0) return start === goal && Number.isFinite(cost[start]) ? [start] : null;
        const kernel = pathKernel;
        try {
          const { memory, path_prepare, path_buffer, path_astar } = kernel;
          if (path_prepare(n, 0)) {
            new Float32Array(memory.buffer, path_buffer(0) >>> 0, N).set(cost);
            const len = path_astar(n, start, goal, hScale, limitU32);
            if (len > 0) return Array.from(new Int32Array(memory.buffer, path_buffer(4) >>> 0, len));
            return null;
          }
        } catch (e) { poisonWasmTown(kernel, () => { if (pathKernel === kernel) bindTownPathsFallback(); }); }
      }
    }
    return astarJs(n, cost, start, goal, hScale, maxExpand, canTraverse);
  }
  function dijkstra(n: number, cost: ArrayLike<number>, sources: Iterable<number> | null | undefined) {
    if (pathKernel && typeof pathKernel.path_dijkstra === 'function') {
      const N = n * n;
      if (Number.isInteger(n) && n > 0 && cost.length === N) {
        const validSrcs: number[] = [];
        for (const s of sources || []) {
          if (Number.isInteger(s) && s >= 0 && s < N) validSrcs.push(s);
        }
        const srcs = Int32Array.from(validSrcs);
        const kernel = pathKernel;
        try {
          const { memory, path_prepare, path_buffer, path_dijkstra } = kernel;
          if (path_prepare(n, srcs.length)) {
            new Float32Array(memory.buffer, path_buffer(0) >>> 0, N).set(cost);
            new Int32Array(memory.buffer, path_buffer(5) >>> 0, srcs.length).set(srcs);
            path_dijkstra(n, srcs.length);
            return new Float32Array(memory.buffer, path_buffer(1) >>> 0, N).slice();
          }
        } catch (e) { poisonWasmTown(kernel, () => { if (pathKernel === kernel) bindTownPathsFallback(); }); }
      }
    }
    return dijkstraJs(n, cost, sources);
  }
  if (typeof self !== 'undefined') Object.assign(self, { TownPathKernel: { astar, dijkstra, buildCost, terrainPrep, bindTerrainPrep, bindTerrainPrepFallback, bindTownPaths, bindTownPathsFallback, bindCostKernel, bindCostKernelFallback, ensureTownPathKernel } });
  function astarJs(n: number, cost: ArrayLike<number>, start: number, goal: number, hScale: number, maxExpand: number = 4e5, canTraverse?: ((from: number, to: number) => unknown) | null) {
    const N = n * n, g = new Float32Array(N).fill(Infinity), from = new Int32Array(N).fill(-1), closed = new Uint8Array(N);
    const heap: number[] = [], hf: number[] = [];
    const gi = goal % n, gj = goal / n | 0;
    const h = (k2: number) => {
      const i = k2 % n, j = k2 / n | 0, dx = Math.abs(i - gi), dy = Math.abs(j - gj);
      return (Math.max(dx, dy) + 0.41421356 * Math.min(dx, dy)) * hScale;
    };
    const push = (k2: number, f: number) => {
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
      const top = heap[0], lk = heap.pop()!, lf = hf.pop()!;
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
    const path: number[] = [goal];
    let k = goal;
    while (k !== start) {
      k = from[k];
      if (k < 0) return null;
      path.push(k);
    }
    return path.reverse();
  }
  function dijkstraJs(n: number, cost: ArrayLike<number>, sources: Iterable<number> | null | undefined) {
    const N = n * n, g = new Float32Array(N).fill(Infinity), heap: number[] = [], hf: number[] = [];
    const push = (k: number, f: number) => {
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
      const top = heap[0], lk = heap.pop()!, lf = hf.pop()!;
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
    for (const s of sources || []) if (isFinite(cost[s])) {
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
  // 代价场内核（Rust cost.rs）：fbil 采样与逐格算术在 Rust 按原式复刻；
  // snowMask/realmBad/attract 三项纯判定在 JS 预计算整表（attract 含 Math.exp 留 JS 保证逐位一致）。
  type TownCostKernel = WebAssembly.Exports & {
      memory: WebAssembly.Memory;
      cost_buffer(index: number): number;
      cost_prepare(n: number, nf: number, snow: number, realm: number, attract: number, deep: number,
          sealed: number, ancient: number, creek: number): number;
      cost_run(n: number, nf: number, cf: number, half: number, cell: number, forBuild: number,
          slopeCost: number, maxSlope: number, floodBand: number, creekBand: number, snow: number,
          realm: number, attract: number, deep: number, sealed: number, ancient: number,
          ancientForest: number, creek: number): void;
  };
  let costKernel: TownCostKernel | null = null;
  function bindCostKernel(instance: WebAssembly.Instance | null) {
    const excostKernel = instance && instance.exports;
    // 模块加载成功但导出版本不对齐时走该内核的 JS 兜底（各内核兜底语义不同，统一调 Fallback）。
    if (!excostKernel || !excostKernel['memory'] || ['cost_buffer','cost_prepare','cost_run'].some(n => typeof excostKernel[n] !== 'function')) { bindCostKernelFallback(); return; }
    costKernel = excostKernel as TownCostKernel;
    registerWasmTrapTown(excostKernel, () => { if (costKernel === excostKernel) bindCostKernelFallback(); });
    }
  function bindCostKernelFallback() {
    costKernel = null;
  }
  function buildCost(site: InstanceType<typeof Site>, p: Parameters<typeof buildCostJs>[1], forBuild: boolean) {
    if (costKernel && typeof costKernel.cost_prepare === 'function') {
      const n = site.n, N = n * n, fine = site.fine;
      const isU8 = (a: unknown) => ArrayBuffer.isView(a) && (a as { BYTES_PER_ELEMENT?: unknown }).BYTES_PER_ELEMENT === 1;
      const isF32 = (a: unknown) => Object.prototype.toString.call(a) === '[object Float32Array]';
      const deep = fine?.deep && isU8(fine.deep.ridge) ? fine.deep : null;
      const sealed = !!(deep && deep.sealed && isU8(deep.reserve));
      const ancient = fine?.ancient && isU8(fine.ancient.ridge) ? fine.ancient : null;
      const creekOn = !forBuild && !!(site.input?.hydro?.creeks?.length) && isF32(fine?.cd);
      // 字段在但类型不对时整路回退 JS：JS 兜底不挑类型（直接采样加惩罚），若在此静默丢掉字段，
      // WASM 路径会少算惩罚与 JS 分叉（与 skeleton.ts 的 img 包装守卫同口径）。
      const deepBad = !!(fine?.deep && !isU8(fine.deep.ridge));
      const sealedBad = !!(fine?.deep?.sealed && !isU8(fine.deep.reserve));
      const ancientBad = !!(fine?.ancient && !isU8(fine.ancient.ridge));
      const creekBad = !forBuild && !!(site.input?.hydro?.creeks?.length) && !isF32(fine?.cd);
      const needFine = !!(deep || ancient || creekOn);
      if (Number.isInteger(n) && n > 0 && fine && Number.isInteger(fine.nf) && fine.nf > 0
        && (!needFine || (fine.nf >= 2 && Number.isFinite(fine.cf) && fine.cf > 0))
        && site.land?.length === N && site.kind?.length === N && site.slope?.length === N
        && site.riverD?.length === N && site.shoreD?.length === N
        && !deepBad && !sealedBad && !ancientBad && !creekBad
        && (!deep || deep.ridge.length === fine.nf * fine.nf)
        && (!sealed || deep.reserve.length === fine.nf * fine.nf)
        && (!ancient || ancient.ridge.length === fine.nf * fine.nf)
        && (!creekOn || fine.cd.length === fine.nf * fine.nf)) {
        const hasSnow = !!(forBuild && site.hasSnow);
        const hasRealm = !!fine.realm;
        const attractOn = !!(forBuild && p.waterAttract > 0);
        const snowMask = new Uint8Array(hasSnow ? N : 0);
        if (hasSnow) for (let k = 0; k < N; k++) snowMask[k] = site.snowAt(site.X(k % n), site.Y(k / n | 0)) ? 1 : 0;
        const realmBad = new Uint8Array(hasRealm ? N : 0);
        if (hasRealm) for (let k = 0; k < N; k++) {
          const soil = magicCover(site as MagicTownSite, site.X(k % n), site.Y(k / n | 0));
          realmBad[k] = soil === COVER['rock'] || soil === COVER['marsh'] ? 1 : 0;
        }
        const attract = new Float64Array(attractOn ? N : 0);
        if (attractOn) for (let k = 0; k < N; k++) {
          const near = Math.min(site.shoreD[k], Math.max(0, site.riverD[k]));
          attract[k] = 1 - p.waterAttract * Math.exp(-near / 350) * 0.6;
        }
        const kernel = costKernel;
        const { memory, cost_prepare, cost_buffer, cost_run } = kernel;
        try {
        if (cost_prepare(n, fine.nf, Number(hasSnow), Number(hasRealm), Number(attractOn), Number(!!deep), Number(sealed), Number(!!ancient), Number(creekOn))) {
          let buffer = memory.buffer;
          new Float32Array(buffer, cost_buffer(1) >>> 0, N).set(site.land);
          new Uint8Array(buffer, cost_buffer(2) >>> 0, N).set(site.kind);
          new Float32Array(buffer, cost_buffer(3) >>> 0, N).set(site.slope);
          new Float32Array(buffer, cost_buffer(4) >>> 0, N).set(site.riverD);
          new Float32Array(buffer, cost_buffer(5) >>> 0, N).set(site.shoreD);
          if (hasSnow) new Uint8Array(buffer, cost_buffer(6) >>> 0, N).set(snowMask);
          if (hasRealm) new Uint8Array(buffer, cost_buffer(7) >>> 0, N).set(realmBad);
          if (attractOn) new Float64Array(buffer, cost_buffer(8) >>> 0, N).set(attract);
          if (deep) new Uint8Array(buffer, cost_buffer(9) >>> 0, fine.nf * fine.nf).set(deep.ridge);
          if (sealed) new Uint8Array(buffer, cost_buffer(10) >>> 0, fine.nf * fine.nf).set(deep.reserve);
          if (ancient) new Uint8Array(buffer, cost_buffer(11) >>> 0, fine.nf * fine.nf).set(ancient.ridge);
          if (creekOn) new Float32Array(buffer, cost_buffer(12) >>> 0, fine.nf * fine.nf).set(fine.cd);
          cost_run(n, fine.nf, fine.cf, site.half, site.cell, Number(!!forBuild),
            p.slopeCost, p.maxSlope, p.floodBand, site.cell * 0.65 + p.wArterial / 2,
            Number(hasSnow), Number(hasRealm), Number(attractOn), Number(!!deep), Number(sealed),
            Number(!!ancient), Number(!!ancient?.forest), Number(creekOn));
          buffer = memory.buffer;
          return new Float32Array(buffer, cost_buffer(0) >>> 0, N).slice();
        }
        } catch (e) { poisonWasmTown(kernel, () => { if (costKernel === kernel) bindCostKernelFallback(); }); }
      }
    }
    return buildCostJs(site, p, Boolean(forBuild));
  }
  function buildCostJs(site: InstanceType<typeof Site>, p: { slopeCost: number; maxSlope: number; floodBand: number; wArterial: number; waterAttract: number }, forBuild: boolean) {
    const n = site.n, N = n * n, cost = new Float32Array(N);
    const s0 = 0.08;
    const creek = !forBuild && site.input?.hydro?.creeks?.length ? (site.fine?.cd ?? null) : null;
    const creekBand2 = site.cell * 0.65 + p.wArterial / 2;
    for (let k = 0; k < N; k++) {
      if (site.land[k] <= 0 || site.kind[k] === 4 || forBuild && site.snowAt(site.X(k % n), site.Y(k / n | 0))) {
        cost[k] = Infinity;
        continue;
      }
      const rd = site.riverD[k], s = site.slope[k];
      let c = 1 + p.slopeCost * (s / s0) * (s / s0);
      if(site.fine?.deep) {
        const d=site.fine.deep,x=site.X(k%n),y=site.Y(k/n|0);
        c+=(forBuild ? 6.2 : 4.8)*site.fbil(d.ridge,x,y)/255;
        if(d.sealed) c+=(forBuild ? 6 : 2)*site.fbil(d.reserve,x,y)/255;
      }
      if(site.fine?.ancient) {
        const height=site.fbil(site.fine.ancient.ridge,site.X(k%n),site.Y(k/n|0))/255;
        if(site.fine.ancient.forest) {
          c+=height*(forBuild?24:14);
        } else c+=height*height*(forBuild?5.1:2.7);
      }
      if (site.fine?.realm) {
        const soil = magicCover(site as MagicTownSite,site.X(k % n),site.Y(k / n | 0));
        // 选址优先选避开热缝、沼地的地块，保留沿岸交通。
        if (soil === COVER['rock'] || soil === COVER['marsh']) c += forBuild ? 1.4 : .65;
      }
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

