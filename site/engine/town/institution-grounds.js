"use strict";
function civicEnclosure(p, gate, halfGap) {
  const left = 0.053, right = 0.947, back = 0.065, front = 0.951;
  p.wall(left, front, left, back);
  p.wall(left, back, right, back);
  p.wall(right, back, right, front);
  p.wall(left, front, gate - halfGap, front);
  p.wall(gate + halfGap, front, right, front);
}
function civicHall(p, roof, platform, stairs, height) {
  p.roof(...roof, "hall", height, 0);
  p.court(...platform, "terrace");
  p.court(...stairs, "steps");
}
const civicWaterCourt = {
  name: "水庭侧殿",
  minWidth: 23,
  minDepth: 22,
  aspect: "wide",
  terrain: ["coast", "estuary", "river", "island", "lake"],
  build(p) {
    civicEnclosure(p, 0.38, 0.068);
    civicHall(p, [0.12, 0.158, 0.64, 0.375], [0.103, 0.138, 0.657, 0.418], [0.315, 0.412, 0.445, 0.486], 5);
    p.roof(0.728, 0.158, 0.887, 0.342, "wing", 2, 0);
    p.roof(0.106, 0.448, 0.179, 0.727, "shed", 1, 1);
    p.roof(0.725, 0.775, 0.876, 0.869, "wing", 2, 0);
    p.court(0.2, 0.453, 0.621, 0.82, "stone");
    p.court(0.66, 0.423, 0.909, 0.73, "stone");
    p.court(0.689, 0.453, 0.879, 0.678, "water");
    p.court(0.744, 0.347, 0.868, 0.419, "terrace");
    p.court(0.219, 0.842, 0.3, 0.927, "garden");
    p.court(0.475, 0.843, 0.598, 0.926, "garden");
    p.path(0.38, 0.981, 0.38, 0.79, 3.55);
    p.path(0.599, 0.718, 0.776, 0.718, 2.55);
    p.path(0.805, 0.436, 0.805, 0.401, 2.25);
    p.path(0.801, 0.728, 0.801, 0.773, 2.25);
  }
};
const civicAcademyCourts = {
  name: "讲堂与藏书并院",
  minWidth: 27,
  minDepth: 20,
  aspect: "wide",
  build(p, site) {
    civicEnclosure(p, 0.42, 0.064);
    civicHall(p, [0.17, 0.145, 0.67, 0.363], [0.155, 0.129, 0.686, 0.407], [0.354, 0.4, 0.486, 0.476], 4);
    p.roof(0.727, 0.151, 0.889, 0.422, "wing", 3, 1);
    p.roof(0.727, 0.628, 0.892, 0.802, "wing", 2, 0);
    p.roof(0.109, 0.46, 0.201, 0.766, "shed", 1, 1);
    p.court(0.223, 0.443, 0.672, 0.816, "stone");
    p.court(0.725, 0.458, 0.895, 0.595, "garden");
    p.court(0.737, 0.817, 0.875, 0.912, "earth");
    p.path(0.42, 0.983, 0.42, 0.787, 3.25);
    p.path(0.65, 0.557, 0.742, 0.557, 2.35);
    p.path(0.7, 0.553, 0.7, 0.82, 2.35);
    p.path(0.7, 0.816, 0.812, 0.816, 2.35);
    p.path(0.7, 0.444, 0.7, 0.553, 2.35);
    p.path(0.7, 0.443, 0.805, 0.443, 2.35);
    if (site.width >= 43 && site.depth >= 39) {
      p.roof(0.222, 0.846, 0.33, 0.923, "wing", 2, 0);
      p.roof(0.52, 0.846, 0.628, 0.923, "wing", 2, 0);
    } else {
      p.court(0.23, 0.844, 0.332, 0.919, "garden");
      p.court(0.52, 0.843, 0.623, 0.919, "garden");
    }
  }
};
const civicShrineCourt = {
  name: "巷口折进祠",
  minWidth: 17,
  minDepth: 19,
  build(p) {
    civicEnclosure(p, 0.73, 0.07);
    civicHall(p, [0.231, 0.14, 0.769, 0.36], [0.214, 0.12, 0.786, 0.402], [0.431, 0.397, 0.569, 0.481], 4);
    p.roof(0.108, 0.466, 0.219, 0.757, "wing", 2, 1);
    p.roof(0.789, 0.477, 0.891, 0.747, "shed", 1, 1);
    p.court(0.242, 0.448, 0.758, 0.789, "stone");
    p.court(0.225, 0.839, 0.397, 0.915, "garden");
    p.court(0.819, 0.788, 0.905, 0.917, "garden");
    p.path(0.73, 0.982, 0.73, 0.842, 3.25);
    p.path(0.73, 0.842, 0.5, 0.842, 2.8);
    p.path(0.5, 0.842, 0.5, 0.764, 2.8);
  }
};
function connectCivicStreet(plan, starts, frame, ctx, blocks, wallDistance, overlap, makeWalk, blocked) {
  const { graph, site } = ctx.st, own = ctx.b;
  const [left, top, right, bottom] = own.bbox;
  const reach = Math.min(150, Math.max(37, Math.hypot(right - left, bottom - top) + 22));
  const nearby = blocks.filter(
    (other) => other !== own && other.bbox[0] < right + reach && other.bbox[2] > left - reach && other.bbox[1] < bottom + reach && other.bbox[3] > top - reach
  );
  const options = [];
  for (const start of starts) {
    const [x, y] = start.a;
    for (const e of graph.edgesNear(x - reach, y - reach, x + reach, y + reach)) {
      if (graph.ebridge[e]) continue;
      const a = graph.ea[e], b = graph.eb[e];
      const ax = graph.x[a], ay = graph.y[a], dx = graph.x[b] - ax, dy = graph.y[b] - ay;
      const length2 = dx * dx + dy * dy;
      if (length2 < 0.1) continue;
      const nearest = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length2));
      const det = frame.fx * dy - frame.fy * dx;
      const axial = Math.abs(det) < 1e-7 ? -1 : ((ax - x) * frame.fy - (ay - y) * frame.fx) / det;
      for (const f of [nearest, axial]) {
        if (f < 0 || f > 1) continue;
        const sx = ax + dx * f - x, sy = ay + dy * f - y, distance = Math.hypot(sx, sy);
        if (distance < 0.1 || distance > reach) continue;
        const forward = (sx * frame.fx + sy * frame.fy) / distance;
        const normal = Math.abs(sx * dy - sy * dx) / (distance * Math.sqrt(length2));
        const cover = Math.max(0, graph.ew[e] / 2 - 0.9);
        const trim = f === nearest ? cover : Math.min(cover / Math.max(normal, 0.15), distance - 0.4);
        const len = Math.max(0.4, distance - trim);
        const to = [x + sx * len / distance, y + sy * len / distance];
        options.push({ start, to, score: len + (1 - forward) * 12 });
      }
    }
  }
  options.sort((a, b) => a.score - b.score);
  for (const { start, to } of options) {
    const q = makeWalk(start.a, to, start.half, 0.2);
    if (!q || blocked(q) || !site.polyDry(q, 0.18, 3)) continue;
    if ((ctx.wallSegments || []).some(([x, y, X, Y, w]) => wallDistance(q, x, y, X, Y) < w))
      continue;
    const x0 = Math.min(q[0], q[2], q[4], q[6]), x1 = Math.max(q[0], q[2], q[4], q[6]);
    const y0 = Math.min(q[1], q[3], q[5], q[7]), y1 = Math.max(q[1], q[3], q[5], q[7]);
    if (nearby.some(
      (other) => other.bbox[0] < x1 && other.bbox[2] > x0 && other.bbox[1] < y1 && other.bbox[3] > y0 && overlap(q, other.poly)
    ))
      continue;
    const yard = { poly: q, kind: 5, surface: "walk", streetLink: true };
    plan.yards.push(yard);
    return yard;
  }
  return null;
}
function civicCenter(q) {
  return [(q[0] + q[4]) * 0.5, (q[1] + q[5]) * 0.5];
}
function civicReachable(yards, start, overlap) {
  const network = [start], seen = new Set(network);
  for (const yard of network) {
    for (const next of yards) {
      if (!seen.has(next) && (next.kind === 5 || next.kind === 7) && overlap(yard.poly, next.poly, -0.11)) {
        network.push(next);
        seen.add(next);
      }
    }
  }
  return network;
}
function aroundCivicObstacles(plan, network, thresholds, clear, makeWalk) {
  const half = 0.76, margin = half + 0.38;
  const anchors = [];
  function add(x, y, distance, goal) {
    const node = { point: [x, y], distance, parent: null, goal, done: false };
    anchors.push(node);
    return node;
  }
  for (const yard of network) {
    const polygon = yard.poly, center = civicCenter(polygon);
    add(...center, 0, null);
    for (let i = 0; i < 8; i += 2) {
      const j = (i + 2) % 8;
      add(
        center[0] * 0.06 + (polygon[i] + polygon[j]) * 0.47,
        center[1] * 0.06 + (polygon[i + 1] + polygon[j + 1]) * 0.47,
        0,
        null
      );
    }
  }
  const startCount = anchors.length;
  for (const threshold of thresholds) add(...threshold.landing, Infinity, threshold);
  for (const o of [...plan.roofs, ...plan.yards.filter((y) => y.kind === 4)]) {
    const polygon = o.poly;
    for (let i = 0; i < 8; i += 2) {
      const j = (i + 2) % 8, k = (i + 6) % 8;
      const dx = polygon[i] - polygon[j], dy = polygon[i + 1] - polygon[j + 1], ex = polygon[i] - polygon[k], ey = polygon[i + 1] - polygon[k + 1];
      const a = Math.hypot(dx, dy) || 1, b = Math.hypot(ex, ey) || 1;
      add(
        polygon[i] + margin * (dx / a + ex / b),
        polygon[i + 1] + margin * (dy / a + ey / b),
        Infinity,
        null
      );
    }
  }
  for (const [x, y, X, Y] of plan.walls) {
    const length = Math.hypot(X - x, Y - y) || 1, dx = (X - x) / length, dy = (Y - y) / length;
    for (const [a, b, sign] of [
      [x, y, -1],
      [X, Y, 1]
    ])
      for (const side of [-1, 1])
        add(
          a + margin * (sign * dx - side * dy),
          b + margin * (sign * dy + side * dx),
          Infinity,
          null
        );
  }
  while (true) {
    let best = null;
    for (const n of anchors)
      if (!n.done && Number.isFinite(n.distance) && (!best || n.distance < best.distance)) best = n;
    if (!best) return null;
    best.done = true;
    if (best.goal) {
      const route = [];
      for (let cursor = best; cursor.parent; cursor = cursor.parent)
        route.push(makeWalk(cursor.parent.point, cursor.point, half, 0.12));
      return { threshold: best.goal, route: route.reverse() };
    }
    const [x, y] = best.point;
    for (let i = startCount; i < anchors.length; i++) {
      const next = anchors[i];
      if (next.done) continue;
      const distance = Math.hypot(next.point[0] - x, next.point[1] - y);
      const cost = best.distance + distance + 0.55;
      if (distance < 0.18 || cost >= next.distance) continue;
      const polygon = makeWalk(best.point, next.point, half, 0.12);
      if (!polygon || !clear(polygon)) continue;
      next.parent = best;
      next.distance = cost;
    }
  }
}
function connectCivicCourts(plan, entry, network, overlap, clear, makeWalk) {
  const courts = plan.yards.filter(
    (yard) => (yard.kind === 5 || yard.kind === 7) && yard.surface !== "walk"
  );
  for (const court of courts) {
    if (network.includes(court)) continue;
    const q = court.poly, center = civicCenter(q);
    const landings = [];
    const options = [];
    for (let i = 0; i < 8; i += 2) {
      const j = (i + 2) % 8;
      const x = (q[i] + q[j]) / 2, y = (q[i + 1] + q[j + 1]) / 2;
      const inward = Math.hypot(center[0] - x, center[1] - y);
      if (inward < 0.4) continue;
      const landing = [
        x + 0.35 * (center[0] - x) / inward,
        y + 0.35 * (center[1] - y) / inward
      ];
      landings.push({ landing });
      for (const yard of network) {
        const p = yard.poly;
        for (let k = 0; k < 8; k += 2) {
          const l = (k + 2) % 8;
          const dx = p[l] - p[k], dy = p[l + 1] - p[k + 1];
          const len2 = dx * dx + dy * dy;
          if (len2 < 0.1) continue;
          const t = Math.max(0, Math.min(1, ((x - p[k]) * dx + (y - p[k + 1]) * dy) / len2));
          const from = [p[k] + t * dx, p[k + 1] + t * dy];
          const distance = Math.hypot(landing[0] - from[0], landing[1] - from[1]);
          if (distance > 0.14) options.push({ from, landing, distance });
        }
      }
    }
    options.sort((a, b) => a.distance - b.distance);
    let route;
    for (const { from, landing } of options) {
      const walk = makeWalk(from, landing, 0.95, 0.42);
      if (walk && clear(walk)) {
        route = [walk];
        break;
      }
    }
    if (!route) route = aroundCivicObstacles(plan, network, landings, clear, makeWalk)?.route;
    if (!route?.length) continue;
    for (const poly of route) plan.yards.push({ poly, kind: 5, surface: "walk" });
    network = civicReachable(plan.yards, entry, overlap);
  }
  return network;
}
function connectCivicDoors(plan, frame, entry, clear, overlap, makeWalk) {
  const doors = [];
  let network = civicReachable(plan.yards, entry, overlap);
  const roofs = plan.roofs.slice().sort((a, b) => b.height - a.height);
  for (const roof of roofs) {
    const polygon = roof.poly, thresholds = [];
    for (let i = 0; i < 8; i += 2) {
      const j = (i + 2) % 8, dx = polygon[j] - polygon[i], dy = polygon[j + 1] - polygon[i + 1], length = Math.hypot(dx, dy);
      if (length < 1.65) continue;
      const x = (polygon[i] + polygon[j]) / 2, y = (polygon[i + 1] + polygon[j + 1]) / 2, nx = dy / length, ny = -dx / length;
      const half = Math.min(1.1, length * 0.23);
      const end = [x + nx * 0.16, y + ny * 0.16], landing = [x + nx * 0.9, y + ny * 0.9];
      const pad = makeWalk(end, landing, half, 0);
      if (pad && clear(pad))
        thresholds.push({
          end,
          landing,
          pad,
          half,
          door: [x, y, Math.atan2(dy, dx), half * 1.75],
          facing: nx * frame.fx + ny * frame.fy
        });
    }
    thresholds.sort((a, b) => b.facing - a.facing);
    let selected = thresholds.find(
      (threshold) => network.some((y) => overlap(threshold.pad, y.poly, -0.06))
    );
    if (!selected) {
      const options = [];
      for (const y of network) {
        const polygon2 = y.poly, center = civicCenter(polygon2);
        const origins = [center];
        for (let i = 0; i < 8; i += 2) {
          const j = (i + 2) % 8;
          origins.push([
            center[0] * 0.08 + (polygon2[i] + polygon2[j]) * 0.46,
            center[1] * 0.08 + (polygon2[i + 1] + polygon2[j + 1]) * 0.46
          ]);
        }
        for (const from of origins)
          for (const threshold of thresholds) {
            const distance = Math.hypot(
              from[0] - threshold.landing[0],
              from[1] - threshold.landing[1]
            );
            options.push({
              from,
              threshold,
              distance,
              score: distance + (1 - threshold.facing) * 1.1
            });
          }
      }
      options.sort((a, b) => a.score - b.score);
      for (const { from, threshold, distance } of options) {
        if (distance < 0.12) continue;
        const to = threshold.landing, d = (to[0] - from[0]) * frame.fx + (to[1] - from[1]) * frame.fy;
        const turns = [
          null,
          [from[0] + frame.fx * d, from[1] + frame.fy * d],
          [to[0] - frame.fx * d, to[1] - frame.fy * d]
        ];
        for (const turn of turns) {
          const route = [], points = turn ? [from, turn, to] : [from, to];
          let good = true;
          for (let j = 1; j < points.length; j++) {
            if (Math.hypot(points[j][0] - points[j - 1][0], points[j][1] - points[j - 1][1]) < 0.18)
              continue;
            const path = makeWalk(points[j - 1], points[j], threshold.half, 0.12);
            if (!path || !clear(path)) {
              good = false;
              break;
            }
            route.push(path);
          }
          if (!good || !route.length) continue;
          for (const poly of route) plan.yards.push({ poly, kind: 5, surface: "walk" });
          selected = threshold;
          break;
        }
        if (selected) break;
      }
    }
    if (!selected && thresholds.length) {
      const detour = aroundCivicObstacles(plan, network, thresholds, clear, makeWalk);
      if (detour) {
        for (const poly of detour.route) plan.yards.push({ poly, kind: 5, surface: "walk" });
        selected = detour.threshold;
      }
    }
    if (!selected) continue;
    doors.push(...selected.door);
    plan.yards.push({ poly: selected.pad, kind: 5, surface: "walk" });
    network = civicReachable(plan.yards, entry, overlap);
  }
  plan.doors = doors;
  const reachable = new Set(connectCivicCourts(plan, entry, network, overlap, clear, makeWalk));
  plan.yards = plan.yards.filter((y) => y.surface !== "walk" || reachable.has(y));
}
function civicGroundFinish(plan, frame, fits, overlap, makeWalk, ctx, blocks, wallDistance) {
  const pools = plan.yards.filter((y) => y.kind === 4);
  const barriers = plan.walls.map(([x, y, X, Y]) => makeWalk([x, y], [X, Y], 0.16, 0)).filter(Boolean);
  const blocked = (q) => plan.roofs.some((r) => overlap(q, r.poly)) || pools.some((p) => overlap(q, p.poly)) || barriers.some((w) => overlap(q, w));
  const clear = (q) => !blocked(q) && fits(q);
  const walks = plan.walks || [];
  delete plan.walks;
  plan.yards = plan.yards.filter((y) => y.surface !== "walk" || clear(y.poly));
  if (plan.roofs.length && !plan.yards.some((y) => y.surface === "terrace")) {
    const area = (r) => Math.abs(
      (r.poly[2] - r.poly[0]) * (r.poly[7] - r.poly[1]) - (r.poly[3] - r.poly[1]) * (r.poly[6] - r.poly[0])
    ) * (1 + 0.16 * r.height);
    addCivicPlatform(
      plan,
      plan.roofs.reduce((a, b) => area(a) > area(b) ? a : b),
      pools,
      fits,
      overlap
    );
  }
  const primary = walks.filter((w) => w.entry).map((w) => ({ a: w.a, half: w.half }));
  const secondary = [];
  if (!frame) {
    const front = ctx.b.front || [0, 1];
    frame = { fx: front[0], fy: front[1] };
  }
  for (const yard of plan.yards.filter(
    (y) => y.surface === "walk" || y.kind === 5 || y.kind === 7
  )) {
    const p = yard.poly;
    for (let i = 0; i < 8; i += 2) {
      const j = (i + 2) % 8;
      secondary.push({ a: [(p[i] + p[j]) / 2, (p[i + 1] + p[j + 1]) / 2], half: 1.05 });
    }
  }
  if (!primary.length && !secondary.length)
    for (const roof of plan.roofs) {
      const p = roof.poly;
      for (let i = 0; i < 8; i += 2) {
        const j = (i + 2) % 8, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], len = Math.hypot(dx, dy);
        if (len > 2.3)
          secondary.push({
            a: [
              (p[i] + p[j]) / 2 + dy / len * 0.45,
              (p[i + 1] + p[j + 1]) / 2 - dx / len * 0.45
            ],
            half: 0.82
          });
      }
    }
  const connect = (candidates) => connectCivicStreet(
    plan,
    candidates,
    frame,
    ctx,
    blocks,
    wallDistance,
    overlap,
    makeWalk,
    blocked
  );
  const entry = primary.length && connect(primary) || secondary.length && connect(secondary);
  if (entry) connectCivicDoors(plan, frame, entry, clear, overlap, makeWalk);
}
function addCivicPlatform(plan, major, pools, fits, overlap) {
  const q = major.poly;
  const dx = q[2] - q[0], dy = q[3] - q[1], ex = q[6] - q[0], ey = q[7] - q[1];
  const width = Math.hypot(dx, dy), depth = Math.hypot(ex, ey);
  if (width < 5 || depth < 4)
    return;
  const rim = Math.min(1.18, Math.min(width, depth) * 0.16);
  const ux = dx / width * rim, uy = dy / width * rim, vx = ex / depth * rim, vy = ey / depth * rim;
  const terrace = [
    q[0] - ux - vx,
    q[1] - uy - vy,
    q[2] + ux - vx,
    q[3] + uy - vy,
    q[4] + ux + vx,
    q[5] + uy + vy,
    q[6] - ux + vx,
    q[7] - uy + vy
  ];
  if (fits(terrace) && !plan.roofs.some((roof) => roof !== major && overlap(terrace, roof.poly)) && !pools.some((pool) => overlap(terrace, pool.poly))) {
    plan.yards.push({ poly: terrace, kind: 5, surface: "terrace" });
  }
}
const townCivicGrounds = { waterCourt: civicWaterCourt, academyCourts: civicAcademyCourts, shrineCourt: civicShrineCourt, finish: civicGroundFinish };
Object.defineProperty(globalThis, "TownCivicGrounds", { value: townCivicGrounds });
