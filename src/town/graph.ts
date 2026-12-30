  // 星球推演 · 城市生成器源码/src/graph.js
  var RoadGraph = class {
    x: number[] = [];
    y: number[] = [];
    adj: number[][] = [];
    nodeKeep: number[] = [];
    ea: number[] = [];
    eb: number[] = [];
    ew: number[] = [];
    ecls: number[] = [];
    ebridge: boolean[] = [];
    alive: boolean[] = [];
    ng = new Grid(30);
    eg = new Grid(40);
    estamp = new Int32Array(1 << 16);
    emark = 1;
    nstamp = new Int32Array(1 << 16);
    nmark = 1;
    snap: number;
    declare roadClear?: ((ax: number, ay: number, bx: number, by: number, margin: number) => boolean) | null;
    constructor(snap: number = 2) {
      this.snap = snap;
    }
    get nodeCount(): number {
      return this.x.length;
    }
    addNode(x: number, y: number): number {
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
    nearestNode(x: number, y: number, r: number, exclude: number = -1): number {
      const out: number[] = [];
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
    edgesNear(x0: number, y0: number, x1: number, y1: number): number[] {
      const out: number[] = [];
      this.emark++;
      this.eg.query(x0, y0, x1, y1, out, this.estamp, this.emark);
      return out.filter((e) => this.alive[e]);
    }
    pushEdge(a: number, b: number, w: number, cls: number, bridge: boolean): number {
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
    edgeBetween(a: number, b: number): number {
      for (const e of this.adj[a]) if (this.alive[e] && (this.ea[e] === b || this.eb[e] === b)) return e;
      return -1;
    }
    other(e: number, n: number): number {
      return this.ea[e] === n ? this.eb[e] : this.ea[e];
    }
    degree(n: number): number {
      let d = 0;
      for (const e of this.adj[n]) if (this.alive[e]) d++;
      return d;
    }
    removeEdge(e: number): void {
      if (!this.alive[e]) return;
      this.alive[e] = false;
      for (const n of [this.ea[e], this.eb[e]]) {
        const a = this.adj[n], i = a.indexOf(e);
        if (i >= 0) a.splice(i, 1);
      }
    }
    splitEdge(e: number, x: number, y: number): number {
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
    locate(x: number, y: number, r: number = this.snap): number {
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
    addSegment(na: number, bx: number, by: number, w: number, cls: number, bridge: boolean = false, snapEnd: number = this.snap): number {
      const ax = this.x[na], ay = this.y[na];
      let endN = this.nearestNode(bx, by, snapEnd, na);
      if (endN >= 0) {
        bx = this.x[endN];
        by = this.y[endN];
      }
      if (this.roadClear && !this.roadClear(ax, ay, bx, by, w / 2)) return na;
      const hits: { t: number; e: number; x: number; y: number }[] = [];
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
          // 拐入已有道路并沿线走到半途时，终点应拆开这条边；不能从同一路口再铺一条重合的路。
          const near = this.edgesNear(bx - 0.05, by - 0.05, bx + 0.05, by + 0.05).find((e) => {
            const a = this.ea[e], b = this.eb[e];
            return distPtSeg(bx, by, this.x[a], this.y[a], this.x[b], this.y[b]) < (this.onEdge(cur, e) ? 1e-6 : 0.02);
          });
          endN = near !== void 0 ? this.splitEdge(near, bx, by) : this.addNode(bx, by);
        }
      }
      if (endN !== cur) this.link(cur, endN, w, cls, bridge);
      return endN;
    }
    onEdge(n: number, e: number): boolean {
      return this.ea[e] === n || this.eb[e] === n;
    }
    link(a: number, b: number, w: number, cls: number, bridge: boolean): number {
      if (a === b) return -1;
      const ex = this.edgeBetween(a, b);
      if (ex >= 0) {
        if (cls < this.ecls[ex]) {
          this.ecls[ex] = cls;
          this.ew[ex] = Math.max(w, this.ew[ex]);
        }
        return ex;
      }
      if (this.roadClear && !this.roadClear(this.x[a], this.y[a], this.x[b], this.y[b], w / 2)) return -1;
      return this.pushEdge(a, b, w, cls, bridge);
    }
    /** 新边与端点处既有边的最小夹角（弧度） */
    minAngleAt(n: number, dx: number, dy: number): number {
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
    firstHit(na: number, bx: number, by: number, ignoreEdge: number = -1): { t: number; e: number; x: number; y: number } | null {
      const ax = this.x[na], ay = this.y[na];
      let best: { t: number; e: number; x: number; y: number } | null = null;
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
    clearance(x: number, y: number, r: number, skipNodes: number[]): number {
      let d = r;
      for (const e of this.edgesNear(x - r, y - r, x + r, y + r)) {
        const a = this.ea[e], b = this.eb[e];
        if (skipNodes.includes(a) || skipNodes.includes(b)) continue;
        d = Math.min(d, distPtSeg(x, y, this.x[a], this.y[a], this.x[b], this.y[b]));
      }
      return d;
    }
    /** 半边法提取所有有界面（逆时针、正面积），返回节点序列 */
    faces(): number[][] {
      const E = this.ea.length, used = new Uint8Array(E * 2), out: number[][] = [];
      const sorted = this.adj.map((list, n) => list.filter((e) => this.alive[e]).map((e) => e).sort((p, q) => {
        const op = this.other(p, n), oq = this.other(q, n);
        return Math.atan2(this.y[op] - this.y[n], this.x[op] - this.x[n]) - Math.atan2(this.y[oq] - this.y[n], this.x[oq] - this.x[n]);
      }));
      for (let e = 0; e < E; e++) {
        if (!this.alive[e]) continue;
        for (let s = 0; s < 2; s++) {
          const h0 = e * 2 + s;
          if (used[h0]) continue;
          const face: number[] = [];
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
