  // 星球推演 · 城市生成器源码/src/harbor-access.ts
  // 小港镇的码头常在最后一排房屋以外。沿与市心连通的街道寻找近岸落脚点。
  function portLandingCandidates(site: InstanceType<typeof Site>, g: InstanceType<typeof RoadGraph>, marketNode: number, market: number[], limit: number) {
    const candidates: { nd: number; d: number; angle: number }[] = [];
    const live = liveMarketNode(g, marketNode, market[0], market[1]);
    for (const nd of connectedNodes(g, live)) {
      if (!g.degree(nd)) continue;
      const x = g.x[nd], y = g.y[nd];
      const gap = site.bil(site.shoreD, x, y), centre = Math.hypot(x - market[0], y - market[1]);
      if (gap > limit || centre > 900) continue;
      const h = site.cell;
      const dx = site.bil(site.shoreD, x + h, y) - site.bil(site.shoreD, x - h, y);
      const dy = site.bil(site.shoreD, x, y + h) - site.bil(site.shoreD, x, y - h);
      const angle = Math.atan2(dy, dx);
      for (const turn of [0, -1, 1, -2, 2]) {
        candidates.push({ nd, d: gap + centre * 0.25 + 25 * Math.abs(turn), angle: angle + turn * Math.PI / 12 });
      }
    }
    return candidates;
  }
  function roadTouchesDock(g: any, poly: number[], radius: number): boolean {
    const [x0, y0, x1, y1] = bbox(poly);
    for (const e of g.edgesNear(x0 - radius, y0 - radius, x1 + radius, y1 + radius)) {
      if (g.ebridge[e]) continue;
      const a = g.ea[e], b = g.eb[e];
      if (distPolySeg(poly, g.x[a], g.y[a], g.x[b], g.y[b]) <= g.ew[e] / 2 + 0.05) return true;
    }
    return false;
  }
  function reachableDocks(docks: {poly: number[]}[], touchesRoad: (poly: number[]) => boolean): Set<number> {
    const reached = /* @__PURE__ */ new Set<number>();
    const queue2: number[] = [];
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

