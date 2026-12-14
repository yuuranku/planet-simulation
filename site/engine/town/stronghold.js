"use strict";
var plans = {
  keep: {
    ratio: 1.1,
    face: 3,
    corners: [[-0.92, -0.91], [0.67, -1], [1, -0.53], [1, 0.84], [-0.8, 1], [-1, 0.47]],
    note: "小型堡寨：一座主塔与紧凑内院，入口顺最近的可通行道路。"
  },
  bailey: {
    ratio: 1.35,
    face: 3,
    corners: [[-0.9, -1], [0.71, -0.95], [1, -0.52], [0.91, 0.8], [-0.72, 1], [-1, 0.38]],
    note: "平地围院堡：连接乡路的外院承接运输，主堡与守备院在较深处。"
  },
  terrace: {
    ratio: 1.03,
    face: 4,
    corners: [[-0.85, -0.92], [0.8, -1], [1, -0.52], [1, 0.38], [0.62, 0.94], [-0.62, 0.94], [-1, 0.48], [-1, -0.55]],
    note: "前后院堡：入口通前院，守备厅和主塔沿内院轴线布置，两翼设置营舍。"
  },
  courtyard: {
    ratio: 1.08,
    face: 3,
    corners: [[-0.89, -1], [0.88, -1], [1, -0.59], [1, 0.91], [-0.62, 1], [-1, 0.52]],
    note: "围廊院堡：堡门通中庭，营舍贴围院两翼，主塔立在院落深处。"
  },
  ridge: {
    ratio: 0.31,
    face: 5,
    corners: [[-0.63, -1], [0.45, -0.96], [0.87, -0.59], [0.73, 0.04], [1, 0.62], [0.58, 1], [-0.56, 0.94], [-0.97, 0.44], [-0.71, -0.23]],
    note: "坡脊长堡：沿干燥高地展开，从入口沿狭长堡地依次进入外院、守备院与主塔。"
  },
  // —— 按真实堡垒原型补充的平地形制 ——
  junbao: {
    ratio: 1.12,
    face: 2,
    square: true,
    corners: [[-1, -1], [1, -1], [1, 1], [-1, 1]],
    note: "军堡：方正土城，四角筑角台、墙上列马面，单门外加瓮城；门内丁字街通守备署，营房成排，前院留校场。"
  },
  post: {
    ratio: 1,
    face: 2,
    square: true,
    corners: [[-1, -1], [1, -1], [1, 1], [-1, 1]],
    note: "墩堡：小方围院贴着一座烽墩，兵房靠墙，一门对路。"
  },
  castrum: {
    ratio: 1.42,
    face: 8,
    square: true,
    corners: [[-1, -0.74], [-0.94, -0.9], [-0.74, -1], [0.74, -1], [0.94, -0.9], [1, -0.74], [1, 0.74], [0.94, 0.9], [0.74, 1], [-0.74, 1], [-0.94, 0.9], [-1, 0.74]],
    note: "罗马式营堡：圆角长方形（纸牌形），正门大道直通中央的司令部，横街分前后，两侧成对的长条营房与粮仓。"
  },
  castle: {
    ratio: 1.08,
    face: 2,
    square: true,
    corners: [[-1, -1], [1, -0.94], [1, 1], [-0.96, 1]],
    note: "四边形城堡：幕墙四角立圆塔，双塔门楼守入口，大厅、礼拜堂与厨房马厩贴内墙而建，主塔守一角。"
  },
  qasr: {
    ratio: 1,
    face: 2,
    square: true,
    corners: [[-1, -1], [1, -1], [1, 1], [-1, 1]],
    note: "方堡（卡斯尔）：四角与墙中立半圆塔，单门夹在两塔之间；房间沿四墙一圈围住中庭，庭中有蓄水池与小礼拜室。"
  },
  motte: {
    ratio: 1.3,
    face: 4,
    corners: [[-0.62, -1], [0.38, -0.96], [0.92, -0.62], [1, 0.1], [0.72, 0.82], [0, 1], [-0.72, 0.84], [-1, 0.22], [-0.95, -0.55]],
    note: "土丘外庭堡：木栅围出卵形外庭，后部堆土丘，丘顶木塔另围一圈栅栏。"
  },
  rock: {
    ratio: 0.89,
    face: 3,
    corners: [[-0.75, -1], [0.44, -0.9], [0.97, -0.56], [0.78, 0.56], [0.15, 1], [-0.57, 0.83], [-1, 0.2], [-0.92, -0.5]],
    note: "台地堡：围墙在坡肩收转，主塔靠较稳的高处，入口取可步行的坡面。"
  }
};
function nearestRoad(roads, x, y) {
  let best = null;
  for (const road of roads) for (let i = 2; i < road.pts.length; i += 2) {
    const ax = road.pts[i - 2], ay = road.pts[i - 1], bx = road.pts[i], by = road.pts[i + 1];
    const t = projSeg(x, y, ax, ay, bx, by);
    const qx = ax + (bx - ax) * t, qy = ay + (by - ay) * t;
    const distance4 = Math.hypot(qx - x, qy - y);
    const cost = distance4 + (road.cls === "trunk" ? 0 : road.cls === "regional" ? 15 : 35);
    if (!best || cost < best.cost) best = { x: qx, y: qy, distance: distance4, cost, ang: Math.atan2(by - ay, bx - ax) };
  }
  return best;
}
function dry(site, points, buffer) {
  return site.polyDry(points, buffer, 6);
}
function planStronghold(site, CP, M, input, p) {
  const capacity = p.capacity;
  const { power } = seatScale("castle", input.city.realm, capacity, p.builtArea);
  const ground = site.groundAt(M[0], M[1]);
  const target = Math.min(site.half * site.half * 0.42, (1500 + capacity * 31) * (0.78 + 0.58 * power));
  const radius = Math.min(site.half * 0.47, 620), step = Math.max(24, site.cell);
  const gridRadius = Math.floor(radius / step) * step;
  const candidates = [];
  for (let dy = -gridRadius; dy <= gridRadius; dy += step) for (let dx = -gridRadius; dx <= gridRadius; dx += step) {
    const x = M[0] + dx, y = M[1] + dy, d = Math.hypot(dx, dy);
    if (site.cityIsland && !site.cityIsland[site.idx(x, y)]) continue;
    if (d > radius || site.snowAt(x, y) || site.wet(x, y, 9) || site.slopeAt(x, y) > 0.25) continue;
    const road = nearestRoad(input.roads, x, y);
    const h = site.groundAt(x, y), difference = Math.max(-75, Math.min(110, h - ground));
    const score = 0.105 * d + (road?.distance || 0) * 0.09 + site.slopeAt(x, y) * 72 - difference * 0.63;
    candidates.push({ x, y, h, road, score });
  }
  candidates.sort((a, b) => a.score - b.score);
  const buffer = Math.max(2.5, CP.wallW / 2);
  const pointDry = (x, y, b) => !site.wet(x, y, b) && (!site.fine?.cd || site.fbil(site.fine.cd, x, y) > b);
  const fam = p.axes.culture, trad = p.tradition || fam, mat = p.axes.material;
  const timber = mat === "wood" || ["wood", "log", "halfTimber", "bambooThatch"].includes(p.materialKey);
  const levelPlan = fam === "east" ? "junbao" : fam === "mideast" || trad === "iranian" || trad === "southasian" || trad === "swahili" ? "qasr" : trad === "mediterranean" ? "castrum" : timber ? capacity < 900 ? "motte" : "bailey" : capacity < 1e3 ? "castle" : capacity < 2200 ? "castrum" : "bailey";
  const smallPlan = fam === "east" || fam === "mideast" || levelPlan === "qasr" ? "post" : "keep";
  const variants = [levelPlan, smallPlan, "ridge", "rock"];
  let fallback = null, fallbackFraction = 1;
  for (const fraction of [1, 0.78, 0.57, 0.4, 0.27]) {
    let best = null, bestD = null;
    for (const { x, y, h, road, score } of candidates.slice(0, 32)) {
      const relief = p.axes.terrain === "hill" || p.axes.terrain === "mountain" || p.axes.terrain === "valley";
      const natural = road && road.distance > 6 ? Math.atan2(road.y - y, road.x - x) : (road?.ang ?? 0) + Math.PI / 2;
      for (const kind of variants) {
        const plan2 = plans[kind];
        if ((kind === "keep" || kind === "post") && capacity > 1100 && fraction > 0.4 || kind === "ridge" && !relief && p.axes.terrain === "plain") continue;
        const footprint2 = target * fraction, a0 = Math.sqrt(footprint2 * plan2.ratio) / 2, b0 = footprint2 / (4 * a0);
        for (let i = 0; i < 8; i++) {
          const angle = natural + i * Math.PI / 4, ox = Math.cos(angle), oy = Math.sin(angle);
          const W2 = (u, v) => [x + oy * u * a0 + ox * v * b0, y - ox * u * a0 + oy * v * b0];
          const points = plan2.corners.flatMap(([u, v]) => {
            if (kind !== "ridge" && kind !== "rock") return W2(u, v);
            const [px, py] = W2(u, v), drop = Math.max(0, h - site.groundAt(px, py));
            const stay = Math.max(0.78, 1 - drop * 9e-3 - Math.max(0, site.slopeAt(px, py) - 0.22) * 0.35);
            return W2(u * stay, v * stay);
          });
          if (!dry(site, points, buffer)) continue;
          const slope = Math.min(0.26, p.maxSlope);
          let grade = 0, heights = 0, valid = true;
          for (const v of [-0.7, -0.35, 0, 0.35, 0.7]) for (const u of [-0.57, 0, 0.57]) {
            const [px, py] = W2(u, v);
            if (!pointInPoly(px, py, points)) continue;
            if (!pointDry(px, py, buffer) || site.slopeAt(px, py) > slope * 1.5) valid = false;
            grade += site.slopeAt(px, py);
            heights += Math.abs(site.groundAt(px, py) - h);
          }
          if (!valid) continue;
          const lateralProbe = Math.max(2.4, Math.min(270, radius * 0.4) / a0);
          const rearProbe = Math.max(1.65, Math.min(210, radius * 0.34) / b0);
          const [rearX, rearY] = W2(0, -rearProbe), [leftX, leftY] = W2(-lateralProbe, 0), [rightX, rightY] = W2(lateralProbe, 0);
          const sideDrop = h - Math.min(site.groundAt(leftX, leftY), site.groundAt(rightX, rightY));
          const rearDrop = h - site.groundAt(rearX, rearY), rim = Math.max(sideDrop, rearDrop);
          const waterAtFoot = site.wet(leftX, leftY, 7) || site.wet(rightX, rightY, 7) || site.wet(rearX, rearY, 7);
          const desired = capacity < 220 && rim < 12 ? smallPlan : relief && sideDrop > 7 && sideDrop > rearDrop * 1.25 + 3 ? "ridge" : relief && rim > 14 ? "rock" : levelPlan;
          if (kind !== desired && fraction > 0.4 && ((kind === "keep" || kind === "post") && capacity > 500 || kind === "ridge" && sideDrop < 6)) continue;
          const f = plan2.face * 2, n = (f + 2) % points.length;
          const [ax, ay, bx, by] = [points[f], points[f + 1], points[n], points[n + 1]];
          const len = Math.hypot(bx - ax, by - ay);
          if (len < CP.wallW * 2 + 7) continue;
          const gateNormalX = (by - ay) / len, gateNormalY = -(bx - ax) / len;
          const gts = plan2.square ? [0.5] : road ? [Math.min(0.68, Math.max(0.32, projSeg(road.x, road.y, ax, ay, bx, by))), 0.5] : [0.5];
          for (const t of gts) {
            const gx = ax + (bx - ax) * t, gy = ay + (by - ay) * t, reach = Math.max(24, site.cell * 1.45);
            const cx = gx - gateNormalX * (CP.wallW + 9), cy = gy - gateNormalY * (CP.wallW + 9);
            const lx = gx + gateNormalX * reach, ly = gy + gateNormalY * reach;
            if (!pointInPoly(cx, cy, points) || !dry(site, [cx, cy, lx, ly], Math.max(3, p.wArterial * 0.34))) continue;
            const roadX = road?.x ?? lx + gateNormalX * 40, roadY = road?.y ?? ly + gateNormalY * 40;
            const rx = roadX - lx, ry = roadY - ly, length = Math.hypot(rx, ry), lead = Math.max(14, site.cell * 0.75);
            let approach2 = null;
            for (const a of [length > 2 ? Math.atan2(ry, rx) : angle, Math.atan2(gateNormalY, gateNormalX)]) {
              const dx = Math.cos(a), dy = Math.sin(a), ex = lx + dx * lead, ey = ly + dy * lead;
              if (dx * gateNormalX + dy * gateNormalY < 0.1 || !dry(site, [lx, ly, ex, ey], 3) || site.slopeAt(ex, ey) > p.maxSlope) continue;
              approach2 = [ex, ey];
              break;
            }
            if (!approach2) continue;
            const roadPenalty = road ? Math.hypot(road.x - approach2[0], road.y - approach2[1]) * 0.11 : 0;
            const value = score + roadPenalty + grade * 8 + heights * 0.06 + (kind === desired ? 0 : 34) + (1 - (ox * gateNormalX + oy * gateNormalY)) * 8;
            const wantIt = kind === desired;
            if (best && value >= best.value && !(wantIt && (!bestD || value < bestD.value))) continue;
            const inner = insetEdges(points, Array(points.length / 2).fill(CP.wallW / 2 + 2));
            if (!inner || area(inner.inner) < 340 || !dry(site, inner.inner, 0.5)) continue;
            const cand = { value, x, y, kind, capacity, culture: p.axes.culture, note: plan2.note, points, court: inner.inner, gate: {
              x: gx,
              y: gy,
              ox: gateNormalX,
              oy: gateNormalY,
              reach,
              exitX: approach2[0],
              exitY: approach2[1],
              depart: reach + lead,
              fixed: true,
              main: true,
              courtX: cx,
              courtY: cy
            } };
            if (wantIt && (!bestD || value < bestD.value)) bestD = cand;
            if (!best || value < best.value) best = cand;
          }
        }
      }
    }
    if (bestD) return bestD;
    if (best && !fallback) {
      fallback = best;
      fallbackFraction = fraction;
    }
    if (fallback && fraction < fallbackFraction * 0.6) return fallback;
  }
  return fallback;
}
function addStrongholdCourt(fort, blocks) {
  const { court: court2, gate, kind, x, y } = fort.stronghold;
  const old = blocks.filter((b) => !pointInPoly((b.bbox[0] + b.bbox[2]) / 2, (b.bbox[1] + b.bbox[3]) / 2, court2));
  blocks.splice(0, blocks.length, ...old);
  for (let i = 0; i < blocks.length; i++) blocks[i].id = i;
  blocks.push({
    id: blocks.length,
    kind: BLOCK_KIND.civic,
    role: "castle",
    stronghold: kind,
    capacity: fort.stronghold.capacity,
    culture: fort.stronghold.culture,
    gatePoint: [gate.x, gate.y],
    gateDepth: Math.hypot(gate.courtX - gate.x, gate.courtY - gate.y),
    poly: Float32Array.from(court2),
    edgeCls: new Uint8Array(court2.length / 2).fill(255),
    front: [gate.ox, gate.oy],
    area: area(court2),
    bbox: bbox(court2),
    density: 1,
    wealth: 0.5
  });
  if (fort.gates.includes(gate)) {
    const entrance = fort.features.find((f) => f.kind === "gatehouse" && Math.hypot(f.x - gate.x, f.y - gate.y) < 0.1);
    if (entrance) {
      entrance.seatGate = true;
      entrance.access = [gate.x + gate.ox * gate.reach, gate.y + gate.oy * gate.reach, gate.x, gate.y, gate.courtX, gate.courtY];
    }
  }
  fort.features.push({ kind: "keep", seatKeep: true, x, y, s: Math.min(22, Math.sqrt(area(court2)) * 0.14), ang: Math.atan2(gate.oy, gate.ox) });
  return { role: "castle", text: "主堡", x, y, kind: "landmark" };
}
