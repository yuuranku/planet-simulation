  // 星球推演 · 城市生成器源码/src/fort-wards.ts
  function strip2(ax: number, ay: number, bx: number, by: number, halfWidth: number): number[] | null {
    const dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
    if (len < 0.5) return null;
    const nx = -dy / len * halfWidth, ny = dx / len * halfWidth;
    return [ax - nx, ay - ny, bx - nx, by - ny, bx + nx, by + ny, ax + nx, ay + ny];
  }
  function finishFortWard(layout: any, block: any, poly: number[], wood: boolean): any {
    const [gx, gy] = block.gatePoint;
    const [ox, oy] = block.front;
    const allowed = (q: any) => q.every((x: any, i: number) => i % 2 || pointInPoly(x, q[i + 1], poly));
    const clear = (q: any) => allowed(q) && !layout.roofs.some((r: any) => polysOverlap(r.poly, q, 0));
    const entry = [gx - ox * block.gateDepth, gy - oy * block.gateDepth];
    const courts = layout.yards.filter((y: any) => !y.surface && (y.kind === 5 || y.kind === 7));
    const entrances = courts.flatMap((y: any) => {
      const q = y.poly, x = (q[0] + q[4]) / 2, yy = (q[1] + q[5]) / 2;
      return [[x, yy], ...q.flatMap((v: number, i: number) => i % 2 ? [] : [[v * 0.86 + x * 0.14, q[i + 1] * 0.86 + yy * 0.14]])];
    }).sort((a: any, b: any) => Math.hypot(a[0] - gx, a[1] - gy) - Math.hypot(b[0] - gx, b[1] - gy));
    const approach2 = block.stronghold !== "motte" && entrances.map(([x, y]: any) => strip2(entry[0], entry[1], x, y, 2.2)).find((q: any) => q && clear(q));
    if (approach2) layout.yards.push({ poly: approach2, kind: 5 });
    if (block.capacity < 240 || area(poly) < 5500 || ["junbao", "post", "castrum", "castle", "qasr"].includes(block.stronghold)) return layout;
    const rim = insetEdges(poly, Array(poly.length / 2).fill(4.5))?.inner;
    if (!rim) return layout;
    const ranges = layout.roofs, tone = wood ? 3 : block.culture === "east" ? 8 : block.culture === "mideast" ? 12 : 4;
    for (let i = 0; i < rim.length; i += 2) {
      const j = (i + 2) % rim.length, ax = rim[i], ay = rim[i + 1], dx = rim[j] - ax, dy = rim[j + 1] - ay;
      const length = Math.hypot(dx, dy), ux = dx / length, uy = dy / length;
      const lane = strip2(ax, ay, rim[j], rim[j + 1], 1.65);
      if (!lane || !clear(lane)) continue;
      if (block.stronghold !== "motte") layout.yards.push({ poly: lane, kind: 5 });
      const nx = -uy, ny = ux, F = (u: number, v: number) => [ax + ux * u + nx * v, ay + uy * u + ny * v];
      const t = projSeg(gx, gy, ax, ay, rim[j], rim[j + 1]);
      const gateEdge = Math.hypot(gx - ax - dx * t, gy - ay - dy * t) < block.gateDepth + 4;
      const service = gateEdge || block.stronghold === "ridge";
      const motte = block.stronghold === "motte";
      const unit3 = motte ? Math.min(17, length * .52) : service ? 18 : 25, depth = motte ? 7 : service ? 7.5 : 9.5;
      const count = motte ? Number(length > 20) : Math.floor((length - 12) / (unit3 + 5));
      for (let k = 0; k < count; k++) {
        const c = length * (k + 0.5) / count, half = unit3 / 2;
        const q = [...F(c - half, 3.3), ...F(c + half, 3.3), ...F(c + half, 3.3 + depth), ...F(c - half, 3.3 + depth)];
        if (motte && (layout.yards.some((y: any) => y.surface && polysOverlap(y.poly, q, 1)) || layout.roofs.some((r: any) => polysOverlap(r.poly, q, 2)))) continue;
        if (!clear(q) || distPolySeg(q, gx, gy, entry[0], entry[1]) < 5 || approach2 && polysOverlap(q, approach2, 0) || layout.walls.some((w: any) => distPolySeg(q, w[0], w[1], w[2], w[3]) < 1.5)) continue;
        ranges.push({
          poly: q,
          kind: block.culture === "mideast" ? ROOF.flat : service ? ROOF.gable : ROOF.hip,
          tone,
          height: service ? 2 : 3,
          axis: 0
        });
      }
    }
    return layout;
  }
  function watchCourt(F: any, block: any, poly: number[], wood: boolean): any {
    const { W: W2, D } = F, roofs: any[] = [], yards: any[] = [], walls: any[] = [];
    const [gx, gy] = block.gatePoint, [ox, oy] = block.front;
    const entry = [gx - ox * block.gateDepth, gy - oy * block.gateDepth];
    const gateU = ((entry[0] - F.ox) * F.rx + (entry[1] - F.oy) * F.ry) / W2;
    const mirror = gateU > 0.5;
    const reflect = (u: number) => mirror ? 1 - u : u;
    const P2 = (u: number, v: number) => F.P(reflect(u), v);
    const rect = (l: number, r: number, t: number, b: number) => F.R(Math.min(reflect(l), reflect(r)), Math.max(reflect(l), reflect(r)), t, b);
    const inside = (q: any) => q.every((n: any, i: number) => i % 2 || pointInPoly(n, q[i + 1], poly));
    const floor = (q: any, kind: number) => {
      if (inside(q)) yards.push({ poly: q, kind });
    };
    const roof2 = (u: number, v: number, w: number, d: number, kind: number, tone: number, height: number, use: string) => {
      const q = F.RM(reflect(u), v, w, d);
      if (!inside(q) || distPolySeg(q, gx, gy, entry[0], entry[1]) < 2 || roofs.some((r: any) => polysOverlap(q, r.poly, 0))) return;
      roofs.push({ poly: q, kind, tone, height, use, axis: w >= d ? 0 : 1 });
    };
    const path = (a: any, b: any, width: number) => {
      const q = strip2(a[0], a[1], b[0], b[1], width / 2);
      if (q && !roofs.some((r: any) => polysOverlap(q, r.poly, 0))) floor(q, 5);
    };
    const east = block.culture === "east", mid = block.culture === "mideast";
    const local = mid ? ROOF.flat : ROOF.gable, range = east ? ROOF.hip : local;
    const stocked = W2 >= 25 && D >= 25;
    const tower2 = Math.min(18, W2 * 0.25, D * 0.27);
    roof2(0.75, 0.23, tower2, tower2, ROOF.tower, wood ? 3 : mid ? 2 : 15, 7, "keep");
    const hallW = Math.min(stocked ? 26 : 19, W2 * 0.39), hallD = Math.min(12, D * 0.22);
    roof2(0.36, 0.31, hallW, hallD, range, east ? 3 : mid ? 2 : 1, 4, "great-hall");
    const lodgeW = Math.min(10, W2 * 0.18), lodgeD = Math.min(15, D * 0.22);
    roof2(0.18, 0.74, lodgeW, lodgeD, local, 4, 2, "guardhouse");
    if (stocked) {
      roof2(0.18, 0.52, Math.min(10, W2 * 0.16), Math.min(10, D * 0.15), mid ? ROOF.dome : ROOF.hip, 2, 2, "kitchen");
      roof2(0.8, 0.66, Math.min(9, W2 * 0.16), Math.min(22, D * 0.34), local, 0, 2, "stable");
      if (block.capacity >= 175) roof2(0.79, 0.89, Math.min(14, W2 * 0.24), Math.min(7, D * 0.1), ROOF.shed, 5, 2, "storehouse");
    }
    floor(rect(0.245, 0.69, 0.44, 0.79), 7);
    floor(rect(0.57, 0.73, 0.53, 0.81), 5);
    if (stocked) {
      floor(rect(0.7, 0.947, 0.46, 0.86), 7);
      const fence2 = (u: number, v: number, x: number, y: number) => walls.push([...P2(u, v), ...P2(x, y)]);
      fence2(0.94, 0.47, 0.94, 0.86);
      fence2(0.94, 0.86, 0.71, 0.86);
      fence2(0.94, 0.47, 0.72, 0.47);
      const size = Math.min(3.8, W2 * 0.078, D * 0.08);
      floor(F.RM(reflect(0.61), 0.64, size + 2, size + 2), 5);
      floor(F.RM(reflect(0.61), 0.64, size, size), 4);
      floor(rect(0.04, 0.225, 0.1, 0.29), 6);
    }
    const yardDoor = P2(0.48, 0.755), cross = P2(0.48, 0.49);
    path(entry, yardDoor, 3.3);
    path(yardDoor, cross, 3.3);
    for (const [u, doorV] of [[0.36, 0.31 + hallD / (2 * D)], [0.75, 0.23 + tower2 / (2 * D)]]) {
      const turn = P2(u, 0.49);
      path(cross, turn, 2.4);
      path(turn, P2(u, doorV + 0.25 / D), 2.4);
    }
    path(yardDoor, P2(0.18 + lodgeW / (2 * W2) + 0.012, 0.74), 2.2);
    if (stocked) path(P2(0.48, 0.705), P2(0.8 - Math.min(9, W2 * 0.16) / (2 * W2) - 0.012, 0.705), 2.4);
    return { roofs, yards, walls };
  }

