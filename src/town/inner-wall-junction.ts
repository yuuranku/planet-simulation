  // 星球推演 · 城市生成器源码/src/inner-wall-junction.ts
  function joinInnerWallEnd(points: number[], start: boolean, fort: any, site: any, creek: ((x: number, y: number) => boolean) | undefined, bridges: any[], width: number, range: number, maxSlope: number): void {
    const i = start ? 0 : points.length - 2, j = start ? 2 : i - 2;
    const x = points[i], y = points[i + 1];
    const dx = x - points[j], dy = y - points[j + 1], step = Math.hypot(dx, dy);
    if (!step) return;
    const tx = dx / step, ty = dy / step;
    const choices: Array<{ x: number; y: number; cost: number; wall: any; index: number }> = [];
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
      if (fort.gates.some((g: any) => distPtSeg(g.x, g.y, x, y, qx, qy) < fort.wallW * 2 + width / 2)) continue;
      if (fort.features.some((f: any) => f.banks?.some(([gx, gy]: any) => distPtSeg(gx, gy, x, y, qx, qy) < fort.wallW + width / 2))) continue;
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

