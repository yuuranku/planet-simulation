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

