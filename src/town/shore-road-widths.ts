  // 星球推演 · 城市生成器源码/src/shore-road-widths.ts
interface ShoreRoadGraph {
    degree(corner: number): number;
    adj: number[][];
    alive: boolean[];
    ebridge: boolean[];
    ew: ArrayLike<number>;
    ea: ArrayLike<number>;
    x: ArrayLike<number>;
    y: ArrayLike<number>;
    other(e: number, tip: number): number;
    splitEdge(e: number, x: number, y: number): number;
    edgeBetween(a: number, b: number): number;
}

  function shoreApproachWidths(g: ShoreRoadGraph, bends: Iterable<readonly [number, number]>): Map<number, [number, number]> {
    const widths = /* @__PURE__ */ new Map<number, [number, number]>();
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
        const pair: [number, number] = widths.get(e) || [wide, wide];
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
