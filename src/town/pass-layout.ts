  // 星球推演 · 城市生成器源码/src/pass-layout.js
  var PASS_FORMS: Record<string, string> = {
    single: "\u72ED\u8C37\u5939\u9053\u5173",
    double: "\u524D\u540E\u95E8\u5939\u9053\u5173",
    terraced: "\u4E32\u53F0\u5939\u9053\u5173",
    flank: "\u5355\u4FA7\u5173\u5821",
    bend: "\u5F2F\u9053\u4FA7\u5173\u5821",
    stepped: "\u5BBD\u8C37\u9519\u9662\u5173\u57CE"
  };
  function passForm(type: string, width: number, rise: number, curvature: number): string {
    if (type === "stepped") return "stepped";
    if (type === "flank") return curvature > 9 ? "bend" : "flank";
    if (rise > 5.5) return "terraced";
    return width >= 58 ? "double" : "single";
  }
  var BANK_WEIGHTS: Record<string, number[][]> = {
    single: [[0.72, 0.79, 0.79, 0.72], [0.72, 0.79, 0.79, 0.72]],
    double: [[1.02, 0.72, 0.72, 1.02], [1.02, 0.72, 0.72, 1.02]],
    terraced: [[0.73, 1.14, 0.74, 0.7], [0.72, 0.76, 1.13, 0.73]],
    stepped: [[1.26, 1.26, 0.8, 0.8], [0.8, 0.8, 1.26, 1.26]]
  };
  function dry2(site: any, x: number, y: number, clearance: number): boolean {
    return !site.wet(x, y, clearance) && (!site.fine?.cd || site.fbil(site.fine.cd, x, y) > clearance);
  }
  function walkable(site: any, a: number[], b: number[], width: number, maxSlope: number): boolean {
    const intervals = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 4));
    for (let j = 0; j <= intervals; j++) {
      const t = j / intervals, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t;
      if (!dry2(site, x, y, width) || site.slopeAt(x, y) > maxSlope) return false;
    }
    return true;
  }
  function pickPassAxis(site: any, input: any, p: any, origin: number[]): any {
    const candidates: any[] = [];
    const reach = Math.min(560, site.half * 0.36);
    for (const r of input.roads) {
      const points = r.pts, roadRank = r.cls === "trunk" ? 0 : r.cls === "regional" ? 1 : 2;
      for (let i = 2; i < points.length; i += 2) {
        const ax = points[i - 2], ay = points[i - 1], bx = points[i], by = points[i + 1];
        const length = Math.hypot(bx - ax, by - ay);
        if (length < 1) continue;
        const ux2 = (bx - ax) / length, uy2 = (by - ay) / length;
        const close = projSeg(0, 0, ax, ay, bx, by);
        const step = Math.min(0.5, 28 / length);
        for (let j = -8; j <= 8; j++) {
          const t = close + j * step;
          if (t < 0 || t > 1) continue;
          const x = ax + (bx - ax) * t, y = ay + (by - ay) * t, d = Math.hypot(x, y);
          if (site.cityIsland && !site.cityIsland[site.idx(x, y)]) continue;
          if (d > reach || site.snowAt(x, y) || !dry2(site, x, y, 10) || site.slopeAt(x, y) > p.maxSlope) continue;
          const z = site.groundAt(x, y);
          const along = [site.groundAt(x + ux2 * 130, y + uy2 * 130), site.groundAt(x - ux2 * 130, y - uy2 * 130)];
          const reachSide = input.city.fort?.siteType === "mountain-pass" ? 195 : 105;
          const shoulder = Math.min(site.groundAt(x - uy2 * reachSide, y + ux2 * reachSide), site.groundAt(x + uy2 * reachSide, y - ux2 * reachSide)) - z;
          const score = Math.min(60, z - Math.max(...along)) * 0.42 + Math.min(55, shoulder) * 0.34 - d * 0.045 - site.slopeAt(x, y) * 46 - roadRank * 7;
          candidates.push({ x, y, ux: ux2, uy: uy2, points, score });
        }
      }
    }
    if (candidates.length) {
      candidates.sort((a, b) => b.score - a.score);
      const [best] = candidates, nearby = [best];
      for (const candidate of candidates) {
        if (nearby.some((q) => Math.hypot(q.x - candidate.x, q.y - candidate.y) < 36 && Math.abs(q.ux * candidate.ux + q.uy * candidate.uy) > 0.97)) continue;
        nearby.push(candidate);
        if (nearby.length === 10) break;
      }
      return { ...best, alternatives: nearby.slice(1) };
    }
    let ux = 1, uy = 0, cost = Infinity;
    for (let i = 0; i < 8; i++) {
      const x = Math.cos(i * Math.PI / 8), y = Math.sin(i * Math.PI / 8);
      const q = [1, -1].reduce((n, sign) => {
        const a = origin[0] + sign * x * 56, b = origin[1] + sign * y * 56;
        return n + (dry2(site, a, b, 10) ? site.slopeAt(a, b) : 10);
      }, 0);
      if (q < cost) {
        ux = x;
        uy = y;
        cost = q;
      }
    }
    return { x: origin[0], y: origin[1], ux, uy, points: [] };
  }
  function layoutPass(site: any, axis: any, p: any, wallWidth: number): any {
    for (const candidate of [axis, ...axis.alternatives || []]) {
      const layout = fitPass(site, candidate, p, wallWidth);
      if (layout) return layout;
    }
    return null;
  }
  function fitPass(site: any, axis: any, p: any, wallWidth: number): any {
    const { x, y, ux, uy, points } = axis;
    const W2 = (u: number, v: number) => [x + ux * u - uy * v, y + uy * u + ux * v];
    const routeV = (u: number) => {
      let best = 0, distance4 = Infinity;
      for (let j = 2; j < points.length; j += 2) {
        const ax = points[j - 2] - x, ay = points[j - 1] - y, bx = points[j] - x, by = points[j + 1] - y;
        const a = ax * ux + ay * uy, b = bx * ux + by * uy;
        if (u < a && u < b || u > a && u > b || Math.abs(b - a) < 1) continue;
        const t = (u - a) / (b - a), v = -(ax + (bx - ax) * t) * uy + (ay + (by - ay) * t) * ux;
        if (Math.abs(v) < distance4) {
          best = v;
          distance4 = Math.abs(v);
        }
      }
      return Math.max(-42, Math.min(42, best));
    };
    const localSlope = Math.min(0.25, p.maxSlope * 0.9);
    const probe = Math.max(16, p.wArterial * 0.85);
    const targetRadius = Math.sqrt(p.builtArea);
    const shoulderLimit = Math.max(134, targetRadius * 0.58);
    const shoulder = (u: number, sign: number) => {
      const v = routeV(u), z = site.groundAt(...W2(u, v));
      let far = probe;
      for (let d = probe + 8; d <= shoulderLimit; d += 8) {
        const [a, b] = W2(u, v + sign * d);
        if (!dry2(site, a, b, wallWidth * 0.4) || site.slopeAt(a, b) > localSlope || Math.abs(site.groundAt(a, b) - z) > 12 + d * 0.15) break;
        far = d;
      }
      return far;
    };
    const left = Math.min(...[-46, 0, 46].map((u) => shoulder(u, -1)));
    const right = Math.min(...[-46, 0, 46].map((u) => shoulder(u, 1)));
    const type = p.routeGate || site.input?.city.fort?.siteType === "mountain-pass" ? "strait" : Math.max(left, right) >= 48 && Math.min(left, right) < Math.max(left, right) * 0.49 ? "flank" : Math.min(left, right) >= 67 ? "stepped" : "strait";
    const halfLength = Math.max(35, targetRadius * (type === "flank" ? 0.48 : 0.55));
    const sample = [-halfLength, -halfLength / 2, 0, halfLength / 2, halfLength];
    const heights = sample.map((u) => site.groundAt(...W2(u, routeV(u))));
    const curve = sample.map(routeV);
    const form = passForm(type, left + right, Math.max(...heights) - Math.min(...heights), Math.max(...curve) - Math.min(...curve));
    const wallMargin = wallWidth * 0.4, lane = p.wStreet / 2 + 1;
    const gateFor = (u: number, v: number, du: number, dv: number) => {
      const [gx, gy] = W2(u, v), len = Math.hypot(du, dv);
      const ox = (ux * du - uy * dv) / len, oy = (uy * du + ux * dv) / len;
      const reach = Math.max(22, p.wArterial * 2);
      const start = [gx, gy];
      for (const turn of [0, 0.35, -0.35, 0.68, -0.68]) {
        const px = gx + ox * reach, py = gy + oy * reach;
        const exitX = px + 24 * (ox * Math.cos(turn) - oy * Math.sin(turn));
        const exitY = py + 24 * (oy * Math.cos(turn) + ox * Math.sin(turn));
        if (!walkable(site, start, [px, py], lane, p.maxSlope * 1.45) || !walkable(site, [px, py], [exitX, exitY], lane, p.maxSlope * 1.45)) continue;
        return { x: gx, y: gy, ox, oy, reach, exitX, exitY, depart: reach + 24, fixed: true, main: true, secondary: false };
      }
      return null;
    };
    for (const factor of [1, 0.82, 0.64]) {
      const a = halfLength * factor, b = Math.sqrt(p.builtArea) * (p.routeGate ? .42 : .36) * factor;
      let leftBank: number[][], rightBank: number[][], street: number[][];
      let gates: ReturnType<typeof gateFor>[], entrance: number[][] | undefined;
      if (type === "flank") {
        const side = right > left ? 1 : -1, front = routeV(0) + side * Math.max(22, p.wStreet * 2.3);
        const rear = front + side * Math.min(b, Math.max(left, right) * 0.77);
        const gateU = -a * 0.12;
        const roadShift = (u: number) => form === "bend" ? (routeV(u) - routeV(gateU)) * 0.55 : 0;
        const frontBank = form === "bend" ? [W2(-a, front + roadShift(-a)), W2(gateU, front), W2(a * 0.87, front + roadShift(a * 0.87))] : [W2(-a, front), W2(a * 0.87, front)];
        const backBank = [W2(-a * 0.64, rear + roadShift(-a * 0.64)), W2(a * 0.23, rear + side * 6 + roadShift(a * 0.23)), W2(a, rear + roadShift(a))];
        [leftBank, rightBank] = side > 0 ? [frontBank, backBank] : [backBank, frontBank];
        gates = [gateFor(gateU, front, 0, -side)];
        const middle = (front + rear) * 0.5;
        street = [W2(gateU, front), W2(gateU, middle), W2(a * 0.32, rear + roadShift(a * 0.32) - side * (p.wStreet + wallWidth))];
        // 浅窄的侧堡放不下双排营舍和环道。门内横街接纵向营巷，给左右两翼各留一排房。
        if (Math.abs(rear - front) < wallWidth + 2 * (p.wStreet + 12)) {
          const along = (u: number): number[] => W2(u, middle + roadShift(u));
          const aisle = [along(-a * 0.62), street[1], along(a * 0.65)];
          if (walkable(site, street[0], street[1], lane, p.maxSlope * 1.5) &&
              aisle.slice(1).every((to, i) => walkable(site, aisle[i], to, lane, p.maxSlope * 1.5))) {
            entrance = street.slice(0, 2);
            street = aisle;
          }
        }
      } else {
        const sections = [-a, -a * 0.42, a * 0.32, a];
        const [leftWeights, rightWeights] = BANK_WEIGHTS[form];
        leftBank = sections.map((u, i) => W2(u, routeV(u) - Math.max(probe, Math.min(shoulder(u, -1), b * leftWeights[i]))));
        rightBank = sections.map((u, i) => W2(u, routeV(u) + Math.max(probe, Math.min(shoulder(u, 1), b * rightWeights[i]))));
        street = sections.map((u, i) => W2(u, routeV(u) + (type === "stepped" ? i === 1 ? -0.24 * Math.min(b, shoulder(u, -1)) : i === 2 ? 0.24 * Math.min(b, shoulder(u, 1)) : 0 : 0)));
        gates = [
          gateFor(-a, routeV(-a), -1, (routeV(-a - 36) - routeV(-a)) / 36),
          gateFor(a, routeV(a), 1, (routeV(a + 36) - routeV(a)) / 36)
        ];
      }
      const poly = [...leftBank, ...rightBank.slice().reverse()].flat();
      if (area(poly) < 0) {
        const pairs: number[] = [];
        for (let j = poly.length - 2; j >= 0; j -= 2) pairs.push(poly[j], poly[j + 1]);
        poly.splice(0, poly.length, ...pairs);
      }
      if (gates.some(gate => !gate) || !isSimple(poly) || area(poly) < 800 || !site.polyDry(poly, wallMargin, 5) || !street.every((pt, i) => !i || walkable(site, street[i - 1], pt, lane, p.maxSlope * 1.5))) continue;
      const drive = insetEdges(poly, Array(poly.length / 2).fill(wallWidth / 2 + p.wStreet / 2 + 5));
      if (!drive || Math.abs(area(drive.inner)) < 300) continue;
      return {
        type,
        form,
        label: PASS_FORMS[form],
        poly,
        gates,
        street,
        entrance,
        drive: drive.inner,
        compact: !!entrance || type !== "flank" && (p.capacity < 1250 || Math.min(left, right, b) < 41),
        wings: type === "flank" || p.routeGate ? [] : [[leftBank[type === "stepped" ? 1 : 2], -uy, ux, -1], [rightBank[2], -uy, ux, 1]],
        frame: { cx: x, cy: y, ux, uy, a, b }
      };
    }
    return null;
  }
  function planPassStreets(plan2: any, site: any, p: any, g: any): void {
    const road = plan2.drive, width = p.wStreet;
    const append = (line: any, w: number, cls: number) => {
      let nd = -1;
      for (let i = 2; i < line.length; i += 2) {
        const a2 = [line[i - 2], line[i - 1]], b = [line[i], line[i + 1]];
        if (!walkable(site, a2, b, w / 2, p.maxSlope * 1.6)) {
          nd = -1;
          continue;
        }
        if (nd < 0) nd = g.locate(...a2, 1.6);
        nd = g.addSegment(nd, ...b, w, cls, false, 1.6);
      }
    };
    // 两道门之间太窄时只留过境街，街边直接分院，避免环路占完谷底。
    if (!plan2.compact) append([...road, road[0], road[1]], width, 1);
    if (plan2.entrance) append(plan2.entrance.flat(), p.wArterial, 0);
    append(plan2.street.flat(), p.wArterial, 0);
    if (plan2.compact) return;
    const { cx, cy, ux, uy, a } = plan2.frame;
    const crossCount = Math.min(4, Math.floor(a / 52));
    if (p.capacity >= 1200 && crossCount > 0) {
      const base = p.axes.culture === "east" ? 0 : 0.11;
      for (let k = 0; k < crossCount; k++) {
        const u = a * ((k + 1) / (crossCount + 1) * 2 - 1 + base);
        const hits: any[] = [];
        for (let i = 0; i < road.length; i += 2) {
          const j = (i + 2) % road.length, du = (road[j] - road[i]) * ux + (road[j + 1] - road[i + 1]) * uy;
          if (Math.abs(du) < 0.1) continue;
          const t = (u - (road[i] - cx) * ux - (road[i + 1] - cy) * uy) / du;
          if (t < 0 || t >= 1) continue;
          hits.push([road[i] + (road[j] - road[i]) * t, road[i + 1] + (road[j + 1] - road[i + 1]) * t]);
        }
        if (hits.length !== 2 || Math.hypot(hits[0][0] - hits[1][0], hits[0][1] - hits[1][1]) < width * 5) continue;
        if (walkable(site, hits[0], hits[1], width / 2, p.maxSlope * 1.5)) append(hits.flat(), width, 2);
      }
    }
    if (plan2.type === "flank") {
      const start: [number, number] = plan2.street.at(-1);
      let best: any = null;
      for (let i = 0; i < road.length; i += 2) {
        const j = (i + 2) % road.length, t = projSeg(...start, road[i], road[i + 1], road[j], road[j + 1]);
        const x = road[i] + (road[j] - road[i]) * t, y = road[i + 1] + (road[j + 1] - road[i + 1]) * t;
        const d = Math.hypot(start[0] - x, start[1] - y);
        if (d < 3 || best && d >= best.d || !pointInPoly(x + (start[0] - x) * 0.05, y + (start[1] - y) * 0.05, plan2.poly)) continue;
        if (walkable(site, start, [x, y], width / 2, p.maxSlope * 1.6)) best = { x, y, d };
      }
      if (best) append([...start, best.x, best.y], width, 1);
    }
  }
  function fitPassLanes(fort: { poly: number[]; wallW: number; gates: { x: number; y: number }[]; inside(x: number, y: number): boolean },
      g: InstanceType<typeof RoadGraph>, p: { wStreet: number; wArterial: number; wLane: number }): boolean {
    // 以关墙面积与周长估算谷底宽度。营巷只延伸到门下，不改关外引道。
    const width = 2 * Math.abs(area(fort.poly)) / perimeter(fort.poly);
    if (width >= fort.wallW + p.wArterial + 2 * (p.wStreet + 11)) return false;
    const inside = (n: number): boolean => fort.inside(g.x[n], g.y[n]) ||
      fort.gates.some(gate => Math.hypot(gate.x - g.x[n], gate.y - g.y[n]) < 0.05);
    for (let e = 0; e < g.ea.length; e++) {
      if (!g.alive[e] || g.ebridge[e]) continue;
      const a = g.ea[e], b = g.eb[e];
      if (!inside(a) || !inside(b) || !fort.inside((g.x[a] + g.x[b]) / 2, (g.y[a] + g.y[b]) / 2)) continue;
      g.ew[e] = Math.min(g.ew[e], g.ecls[e] === 0 ? p.wStreet : Math.max(3, p.wLane));
    }
    return true;
  }
  function passFrontage(block: any, minArea: number, maxArea: number, site: any): any {
    const p = block.poly;
    let best: any = null;
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length, x = p[i], y = p[i + 1];
      const dx = p[j] - x, dy = p[j + 1] - y, w = Math.hypot(dx, dy);
      if (block.edgeCls[i / 2] === 255 || w < 14 || w > 90) continue;
      const nx = -dy / w, ny = dx / w;
      for (const depth of [14, 18, 22, 26, 32, 40]) {
        const a = x + nx * depth, b = y + ny * depth;
        const front = clipHalf(p, a, b, -nx, -ny), back = clipHalf(p, a, b, nx, ny);
        // 一条分界线应只交两次，每个交点在前后两块地各出现一次。
        // 横穿院落凹口会分出孤块，单环裁剪会把它们跨过邻院连起来。
        if (front.length + back.length !== p.length + 8) continue;
        const frontArea = area(front), backArea = area(back);
        if (frontArea < minArea || frontArea > maxArea || backArea < 260 || Math.abs(frontArea + backArea - block.area) > 0.1 || !isSimple(front) || !isSimple(back) || !site.polyDry(front, 0.3, 4)) continue;
        const score = frontArea - Math.abs(w - depth) * 3;
        if (best && score <= best.score) continue;
        const parcel = (poly: any, area2: number, face: any) => {
          const edgeCls = Uint8Array.from({ length: poly.length / 2 }, (_, k) => {
            const l = (k + 1) % (poly.length / 2);
            for (let u = 0; u < p.length; u += 2) {
              const v = (u + 2) % p.length;
              if (distPtSeg(poly[k * 2], poly[k * 2 + 1], p[u], p[u + 1], p[v], p[v + 1]) < 0.05 && distPtSeg(poly[l * 2], poly[l * 2 + 1], p[u], p[u + 1], p[v], p[v + 1]) < 0.05) return block.edgeCls[u / 2];
            }
            return 255;
          });
          return { ...block, poly: Float32Array.from(poly), face, edgeCls, area: area2, bbox: bbox(poly) };
        };
        best = {
          score,
          lot: parcel(front, frontArea, Float32Array.from(front)),
          remainder: parcel(back, backArea, block.face)
        };
      }
    }
    return best;
  }

