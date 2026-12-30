  // 星球推演 · 城市生成器源码/src/validate.js
interface ValidateSite {
    half: number;
    cell: number;
    seaAt(x: number, y: number): boolean;
    fbil(field: Float32Array, x: number, y: number): number;
    wet(x: number, y: number, margin?: number): boolean;
    segDry(ax: number, ay: number, bx: number, by: number, buffer: number, step: number): boolean;
    polyDry(p: any, buffer: number, step: number): boolean;
    slopeAt(x: number, y: number): number;
    [key: string]: any;
}
interface ValidateBlock {
    terrace?: TerraceWard;
    id: number;
    poly: any;
    bbox: number[];
    [key: string]: any;
}
interface ValidateDock {
    poly: any;
    kind: string;
    [key: string]: any;
}
interface ValidateFortWall {
    pts: any;
    w: number;
    kind: string;
    [key: string]: any;
}
interface ValidateFortFeature {
    kind: string;
    x: number;
    y: number;
    s: number;
    [key: string]: any;
}
interface ValidateFort {
    walls: ValidateFortWall[];
    features: ValidateFortFeature[];
    [key: string]: any;
}
interface ValidateSkeleton {
    blocks: ValidateBlock[];
    docks: ValidateDock[];
    fort?: ValidateFort | null;
    stats: { degenerate: number; [key: string]: any };
    roads: { pts: any; w: number; cls: number; [key: string]: any }[];
    [key: string]: any;
}
interface ValidateParams {
    maxSlope: number;
    [key: string]: any;
}
interface ValidateGraph {
    x: number[];
    y: number[];
    adj: number[][];
    nodeKeep: number[];
    ea: number[];
    eb: number[];
    ew: number[];
    ecls: number[];
    ebridge: boolean[];
    alive: boolean[];
    nodeCount: number;
    degree(n: number): number;
    other(e: number, n: number): number;
    [key: string]: any;
}
interface ValidateState {
    graph: ValidateGraph;
    site: ValidateSite;
    skeleton: ValidateSkeleton;
    params: ValidateParams;
    [key: string]: any;
}
interface ValidateDetail {
    id: number;
    buildings: number;
    lotOff: any;
    lots: any;
    lotKind: any;
    partBld: Uint32Array;
    parts: any;
    lanes: any;
    stalls: any;
    partRoof: any;
    yards: any;
    trees: any;
    [key: string]: any;
}
interface ValidateReport {
    ok: boolean;
    hash: string;
    roads: { edges: number; nodes: number; components: number; unsplitCrossings: number; wetEdges: number; danglingStreets: number; bridges: number; badBridges: number; bridgeOverSea: number };
    lots: { count: number; wet: number; onRoad: number; overlaps: number };
    buildings: { count: number; parts: number; wet: number; onRoad: number; overlaps: number; steep: number; outsideBlock: number; onLane: number; stalls: number };
    blocks: { count: number; overlaps: number; degenerate: number };
    docks: { count: number; unreachable: number; dry: number };
    walls: { bldOnWall: number; roadThroughWall: number; wallInWater: number };
    ms: number;
    [key: string]: any;
}
  function convexClipRing(p: any): boolean {
    if (area(p) <= 0) return false;
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length, k = (i + 4) % p.length;
      const turn = (p[j] - p[i]) * (p[k + 1] - p[j + 1]) - (p[j + 1] - p[i + 1]) * (p[k] - p[j]);
      if (turn < 0) return false;
    }
    return true;
  }
  function blockInteriorsOverlap(a: any, b: any): boolean {
    if (!polysOverlap(a, b, 0.05)) return false;
    if (convexClipRing(b)) return Math.abs(area(clipConvex(a, b))) > 1e-6;
    if (convexClipRing(a)) return Math.abs(area(clipConvex(b, a))) > 1e-6;
    return true;
  }
  // Test a raised dwelling against the shelf under its threshold. The
  // seabed or cave floor can be far below the foundation.
  function terraceSlope(ward: TerraceWard, index: number): number {
    const home = ward.homes[index];
    if (!home) return Infinity;
    for (const rock of ward.rocks) {
      const cap = rock.rings[rock.rings.length - 1];
      if (Math.abs(cap[0].z - home.z) > .2) continue;
      if (!pointInPoly(home.x, home.y, cap.flatMap(p => [p.x, p.y]))) continue;
      let slope = 0;
      for (const p of cap) {
        const run = Math.hypot(home.x - p.x, home.y - p.y);
        slope = Math.max(slope, Math.abs(p.z - cap[0].z) / Math.max(.01,run));
      }
      return slope;
    }
    return Infinity;
  }

  function audit(st: ValidateState, details: ValidateDetail[]): ValidateReport {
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
    const checkedDecks = /* @__PURE__ */ new Set<number>();
    function checkDeck(firstEdge: number) {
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
      const near: number[] = [];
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
          const u = q.pop()!;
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
    const roadNear = (poly: any, tol: number) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < poly.length; i += 2) {
        x0 = Math.min(x0, poly[i]);
        x1 = Math.max(x1, poly[i]);
        y0 = Math.min(y0, poly[i + 1]);
        y1 = Math.max(y1, poly[i + 1]);
      }
      const near: number[] = [];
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
        const near: number[] = [];
        bm++;
        bg.query(b.bbox[0], b.bbox[1], b.bbox[2], b.bbox[3], near, bs, bm);
        for (const j of near) if (j > i && blockInteriorsOverlap(b.poly, sk.blocks[j].poly)) blockOverlaps++;
      });
    }
    let lots = 0, lotWet = 0, lotRoad = 0, lotOver = 0, parts = 0, bWet = 0, bRoad = 0, bOver = 0, steep = 0, outside = 0, onLane = 0, stalls = 0, buildings = 0;
    const pg = new Grid(30), allParts: { q: any; key: number; bb?: number[] }[] = [];
    const byId = new Map(details.map((d) => [d.id, d]));
    for (const b of sk.blocks) {
      const d = byId.get(b.id);
      if (!d) continue;
      buildings += d.buildings;
      const lp: any[] = [];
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
        let sl = b.terrace ? terraceSlope(b.terrace, d.partBld[k]) : 0;
        if (!b.terrace) for (let i = 0; i < 8; i += 2) sl = Math.max(sl, site.slopeAt(q[i], q[i + 1]));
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
        const bb = p.bb!, near: number[] = [];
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
      const wg = new Grid(40), segs: any[][] = [];
      for (const w of sk.fort.walls) {
        const P2 = w.pts;
        for (let i = 2; i < P2.length; i += 2) {
          const id = segs.length;
          segs.push([P2[i - 2], P2[i - 1], P2[i], P2[i + 1], w.w / 2, w.kind]);
          wg.insertBox(id, Math.min(P2[i - 2], P2[i]) - w.w, Math.min(P2[i - 1], P2[i + 1]) - w.w, Math.max(P2[i - 2], P2[i]) + w.w, Math.max(P2[i - 1], P2[i + 1]) + w.w);
          const margin = w.kind === "main" ? w.w / 2 : 0;
          if (!site.segDry(P2[i-2],P2[i-1],P2[i],P2[i+1],margin,1.5)) wallInWater++;
        }
      }
      const ws = new Int32Array(segs.length + 1);
      let wm = 0;
      for (const p0 of allParts) {
        if (p0.key < 0) continue;
        const bb = p0.bb!, near: number[] = [];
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
        const a = g.ea[e], b = g.eb[e], ax = g.x[a], ay = g.y[a], bx = g.x[b], by = g.y[b], near: number[] = [];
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
    const rep: ValidateReport = {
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
    rep.ok = crossings === 0 && wetEdges === 0 && badBridges === 0 && overSea === 0 && comps <= 1 && dangling === 0 && lotWet === 0 && lotRoad === 0 && lotOver === 0 && bWet === 0 && bRoad === 0 && bOver === 0 && steep === 0 && outside === 0 && onLane === 0 && blockOverlaps === 0 && dockBad === 0 && dockDry === 0 && bldOnWall === 0 && roadThroughWall === 0 && wallInWater === 0;
    rep.ms = +((typeof performance !== "undefined" ? performance.now() : 0) - t0).toFixed(1);
    void BLOCK_KIND;
    return rep;
  }
  function layoutHash(st: ValidateState, details: ValidateDetail[]): string {
    let h1 = 2166136261 >>> 0, h2 = 16777619 >>> 0;
    const mix2 = (v: number) => {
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

