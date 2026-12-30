  // 星球推演 · 城市生成器源码/src/castle-grounds.ts
  var PLANS = [
    { axis: 0.54, hall: 0.53, back: 0.24, throat: 0.66, mirror: false },
    { axis: 0.55, hall: 0.62, back: 0.3, throat: 0.63, mirror: true },
    { axis: 0.51, hall: 0.55, back: 0.35, throat: 0.69, mirror: false },
    { axis: 0.59, hall: 0.63, back: 0.24, throat: 0.59, mirror: false },
    { axis: 0.52, hall: 0.58, back: 0.3, throat: 0.67, mirror: true }
  ];
  function strip(a: ArrayLike<number>, b: ArrayLike<number>, width: number): number[] | null {
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    if (length < 0.1) return null;
    const tx = dx / length, ty = dy / length, nx = -ty * width * 0.5, ny = tx * width * 0.5;
    return [
      a[0] - tx * 0.15 + nx,
      a[1] - ty * 0.15 + ny,
      b[0] + tx * 0.15 + nx,
      b[1] + ty * 0.15 + ny,
      b[0] + tx * 0.15 - nx,
      b[1] + ty * 0.15 - ny,
      a[0] - tx * 0.15 - nx,
      a[1] - ty * 0.15 - ny
    ];
  }
  // Courtyard paving and roof access share the gate's connected pavement network.
  function finishCastleWalks(gate: any, boundary: any, frame: any, site: any, roofs: any[], yards: any[], walls: any[], lanes: any[], sidePassage?: any) {
    const bounds = (poly: any) => {
      let l = Infinity,
        t = Infinity,
        r = -Infinity,
        b = -Infinity;
      for (let i = 0; i < poly.length; i += 2) {
        l = Math.min(l, poly[i]);
        r = Math.max(r, poly[i]);
        t = Math.min(t, poly[i + 1]);
        b = Math.max(b, poly[i + 1]);
      }
      return [l, t, r, b];
    };
    const overlaps = (a: any, b: any, margin: number = 0) =>
      a[2] + margin >= b[0] && b[2] + margin >= a[0] && a[3] + margin >= b[1] && b[3] + margin >= a[1];
    const obstacle = (poly: any) => ({ poly, box: bounds(poly) });
    const blocked = roofs
      .map((r) => r.poly)
      .concat(yards.filter((y) => y.kind === 4).map((y) => y.poly))
      .map(obstacle);
    const fences = walls.map(obstacle);
    const safe = (q: any) => {
      if (!q) return false;
      const box = bounds(q);
      for (let i = 0; i < q.length; i += 2) {
        const j = (i + 2) % q.length;
        if (
          !pointInPoly(q[i], q[i + 1], boundary) ||
          !pointInPoly((q[i] + q[j]) * 0.5, (q[i + 1] + q[j + 1]) * 0.5, boundary)
        )
          return false;
      }
      return (
        !blocked.some((o) => overlaps(box, o.box) && polysOverlap(q, o.poly, 0)) &&
        !fences.some((o) => overlaps(box, o.box, 0.25) && (distPolySeg as any)(q, ...o.poly) < 0.25) &&
        (!site || site.polyDry(q, 0.15, 4))
      );
    };
    const mid = (q: any, i: number, j: number) => [(q[i] + q[j]) / 2, (q[i + 1] + q[j + 1]) / 2];
    const stroke = (q: any) => ({ poly: q, box: bounds(q), a: mid(q, 0, 6), b: mid(q, 2, 4) });
    const distance = (p: any, q: any) => Math.hypot(p[0] - q[0], p[1] - q[1]);
    const on = (p: any, s: any) => {
      const x = s.b[0] - s.a[0],
        y = s.b[1] - s.a[1];
      const t = Math.max(0, Math.min(1, ((p[0] - s.a[0]) * x + (p[1] - s.a[1]) * y) / (x * x + y * y || 1)));
      return [s.a[0] + x * t, s.a[1] + y * t];
    };
    const touches = (s: any, t: any) =>
      overlaps(s.box, t.box, 0.18) &&
      (polysOverlap(s.poly, t.poly, 0) ||
        (distPolySeg as any)(s.poly, ...t.a, ...t.b) < 0.18 ||
        (distPolySeg as any)(t.poly, ...s.a, ...s.b) < 0.18);
    const available = lanes.filter(safe).map(stroke),
      network: any[] = [],
      pending = available.slice();
    // Every retained spur must be reachable from the street-side landing.
    function flood() {
      for (let i = pending.length - 1; i >= 0; i--) {
        const s = pending[i];
        if ((distPolySeg as any)(s.poly, ...gate, ...gate) < 0.35 || network.some((t) => touches(s, t))) {
          network.push(s);
          pending.splice(i, 1);
          i = pending.length;
        }
      }
    }
    flood();
    const maxLink = Math.min(105, Math.max(15, Math.sqrt(Math.abs(area(boundary))) * 0.48));
    function connect(stops: any, width: number) {
      // The final short leg approaches a facade squarely. Check its entire width.
      const candidates: any[] = [];
      for (const [target, door] of stops) {
        const foot = door && distance(target, door) > 0.15 ? strip(target, door, width) : null;
        if (foot && !safe(foot)) continue;
        const ways = network.length ? network : [{ a: gate, b: gate }];
        const nearest: any[] = [];
        for (const s of ways) {
          const start = on(target, s),
            d = distance(target, start);
          if (d <= maxLink) nearest.push({ start, target, foot, d });
        }
        nearest.sort((a, b) => a.d - b.d);
        candidates.push(...nearest.slice(0, 5));
      }
      candidates.sort((a, b) => a.d - b.d);
      for (const { start, target, foot, d } of candidates) {
        if (d < 0.25 && network.length) {
          if (foot) network.push(stroke(foot));
          return true;
        }
        const dx = target[0] - start[0],
          dy = target[1] - start[1];
        const along = dx * frame.rx + dy * frame.ry;
        const corners = [
          [start[0] + along * frame.rx, start[1] + along * frame.ry],
          [target[0] - along * frame.rx, target[1] - along * frame.ry]
        ];
        for (const vertices of [[start, target], ...corners.map((c) => [start, c, target])]) {
          const pieces: any[] = [];
          for (let i = 1; i < vertices.length; i++) {
            if (distance(vertices[i - 1], vertices[i]) < 0.12) continue;
            pieces.push(strip(vertices[i - 1], vertices[i], width));
          }
          if (!pieces.length || !pieces.every(safe)) continue;
          for (const q of pieces) network.push(stroke(q));
          if (foot) network.push(stroke(foot));
          return true;
        }
      }
      return false;
    }
    // Reconnect curtain walks and internal ward lanes before laying short paths to doors.
    for (const s of available) {
      if (!pending.includes(s)) continue;
      const to = [s.a, s.b, mid(s.poly, 0, 4)].map((p: any) => [p, null]);
      if (connect(to, 2.4)) flood();
    }
    const priority = ["entrance-porch", "great-hall", "keep", "residence", "chapel", "kitchen", "stable"];
    const rank = (r: any) => {
      const i = priority.indexOf(r.use);
      return i < 0 ? priority.length : i;
    };
    const unresolved = [];
    function connectRoof(roof: any, trySides: boolean = false) {
      const poly = roof.poly,
        stops: any[] = [],
        width = rank(roof) < 3 ? 2.65 : 1.85,
        sign = Math.sign(area(poly));
      const box = bounds(poly);
      if (network.some((s) => overlaps(s.box, box, 0.8) && (distPolySeg as any)(poly, ...s.a, ...s.b) < 0.26))
        return true;
      for (let i = 0; i < poly.length; i += 2) {
        const j = (i + 2) % poly.length,
          dx = poly[j] - poly[i],
          dy = poly[j + 1] - poly[i + 1],
          len = Math.hypot(dx, dy);
        if (len < width + 1) continue;
        const x = (dy * sign) / len,
          y = (-dx * sign) / len;
        for (const t of trySides && len > width * 3 ? [0.22, 0.5, 0.78] : [0.5]) {
          const p = [poly[i] + dx * t, poly[i + 1] + dy * t];
          stops.push([
            [p[0] + x * (width * 0.6 + 1), p[1] + y * (width * 0.6 + 1)],
            [p[0] + x * 0.22, p[1] + y * 0.22]
          ]);
        }
      }
      if (connect(stops, width)) return true;
      if (!trySides) return false;
      // In narrow wings the courtyard may be hidden behind a neighbouring roof.
      // Try the clear side of nearby building corners before adding a short approach.
      const w = 1.45,
        pivots: any[] = [];
      for (const o of blocked) {
        if (!overlaps(box, o.box, 30)) continue;
        const p = o.poly,
          sign = Math.sign(area(p));
        for (let i = 0; i < p.length; i += 2) {
          const prev = (i + p.length - 2) % p.length,
            next = (i + 2) % p.length;
          const ax = p[i] - p[prev],
            ay = p[i + 1] - p[prev + 1],
            bx = p[next] - p[i],
            by = p[next + 1] - p[i + 1];
          const al = Math.hypot(ax, ay),
            bl = Math.hypot(bx, by);
          if (al && bl)
            pivots.push([
              p[i] + (ay / al + by / bl) * sign * (w * 0.5 + 0.55),
              p[i + 1] - (ax / al + bx / bl) * sign * (w * 0.5 + 0.55)
            ]);
        }
      }
      const turns: any[] = [];
      for (const [target, door] of stops) {
        const foot = strip(target, door, w);
        if (!safe(foot)) continue;
        for (const pivot of pivots) {
          const d = distance(pivot, target);
          if (d < 0.8 || d > 34) continue;
          const end = strip(pivot, target, w);
          if (safe(end))
            turns.push({
              pivot,
              end,
              foot,
              d: d + Math.min(...network.map((s) => distance(on(pivot, s), pivot)))
            });
        }
      }
      turns.sort((a, b) => a.d - b.d);
      const tried = new Set<any>();
      for (const turn of turns) {
        if (tried.has(turn.pivot)) continue;
        tried.add(turn.pivot);
        if (connect([[turn.pivot, null]], w)) {
          network.push(stroke(turn.end), stroke(turn.foot));
          return true;
        }
        if (tried.size >= 48) break;
      }
      return false;
    }
    for (const roof of roofs.slice().sort((a, b) => rank(a) - rank(b)))
      if (!connectRoof(roof)) unresolved.push(roof);
    for (const roof of unresolved) connectRoof(roof, true);
    flood();
    // A branch already on the same paved court needs no second strip of stones.
    const courtFloors = yards.filter((y) => y.kind === 5 || y.kind === 7).map((y) => y.poly);
    const designed = new Set(available.map((s) => s.poly));
    const walks = network
      .filter(
        (s) =>
          designed.has(s.poly) ||
          !courtFloors.some((q) => s.poly.every((x: number, i: number) => i % 2 || pointInPoly(x, s.poly[i + 1], q)))
      )
      .map((s) => ({ poly: s.poly, kind: 5, surface: "walk" }));
    return {
      roofs,
      yards: [...yards, ...walks],
      walls,
      sidePassage: network.some((s) => s.poly === sidePassage) ? sidePassage : undefined
    };
  }

  // Store the same gate aperture used by the wall painter and the walkable approach.
  function connectCastleGate(layout: any, block: any, fort: any, sideGate: any, site: any): void {
    const seat = block.entry || block.gatePoint;
    const gates = (fort?.features || []).filter((f: any) => f.seatGate && f.access);
    const primary =
      seat &&
      gates.find(
        (f: any) =>
          Math.min(
            Math.hypot(f.access[4] - seat[0], f.access[5] - seat[1]),
            Math.hypot(f.x - seat[0], f.y - seat[1])
          ) < 0.25
      );
    const approaches = [
      primary || (block.seatAccess ? { access: block.seatAccess, s: 6 } : null),
      sideGate
    ].filter(Boolean);
    for (const gate of approaches) {
      const a = gate.access;
      const width = gate.passageWidth || Math.min(4.6, Math.max(2.2, gate.s * 0.36));
      const points = [a.slice(0, 2), a.slice(2, 4), a.slice(4, 6)];
      const approach = [strip(points[0], points[1], width), strip(points[1], points[2], width)].filter(Boolean);
      if (!approach.length || !approach.every((poly) => site.polyDry(poly, 0.15, 4))) continue;
      for (const poly of approach) layout.yards.push({ poly, kind: 5, surface: "walk", streetLink: true });
      if (!Number.isFinite(gate.x)) continue;
      gate.passageWidth = width;
      for (const wall of fort.walls) {
        if (wall.kind !== "citadel" && !block.stronghold) continue;
        for (let i = 2; i < wall.pts.length; i += 2) {
          if (distPtSeg(gate.x, gate.y, wall.pts[i - 2], wall.pts[i - 1], wall.pts[i], wall.pts[i + 1]) > 0.3)
            continue;
          wall.openings ||= [];
          if (!wall.openings.some((g: any) => g.edge === i / 2 - 1 && Math.hypot(g.x - gate.x, g.y - gate.y) < 0.25))
            wall.openings.push({ edge: i / 2 - 1, x: gate.x, y: gate.y, width });
        }
      }
    }
  }
  function lordSeatPlan(block: any, poly: any, F: any, wood: boolean, culture: string): any {
    const roofs: { poly: number[]; use: string; kind: number; tone: number; height: number; axis: number }[] = [],
      yards: { poly: number[]; kind: number }[] = [],
      walls: number[][] = [],
      lanes: number[][] = [];
    const { W: W2, D } = F, variant = block.kitVariant ?? 0;
    const { axis, hall: hall3, back, throat, mirror } = PLANS[variant] ?? PLANS[0];
    const reflect = (u: number) => mirror ? 1 - u : u;
    const P2 = (u: number, v: number): any => F.P(reflect(u), v);
    const rect = (l: number, r: number, t: number, b: number): any => F.R(Math.min(reflect(l), reflect(r)), Math.max(reflect(l), reflect(r)), t, b);
    const origin = F.P(0, 0);
    const local = ([x, y]: any): any => [reflect(((x - origin[0]) * F.rx + (y - origin[1]) * F.ry) / W2), ((x - origin[0]) * F.fx + (y - origin[1]) * F.fy) / D];
    const inside = (q: any) => q.every((x: number, i: number) => i % 2 || pointInPoly(x, q[i + 1], poly) && pointInPoly((x + q[(i + 2) % q.length]) * 0.5, (q[i + 1] + q[(i + 3) % q.length]) * 0.5, poly));
    const plot = (q: any, kind: number) => {
      if (Math.abs(area(q)) > 1 && inside(q)) yards.push({ poly: q, kind });
    };
    const court2 = (l: number, r: number, t: number, b: number, kind: number) => plot(rect(l, r, t, b), kind);
    const walk = (a: any, b: any, width: number) => {
      const q = strip(a, b, width);
      if (!q || !inside(q) || roofs.some((r) => polysOverlap(r.poly, q))) return;
      lanes.push(q);
      return q;
    };
    const mid = culture === "mideast", east = culture === "east";
    const principal = mid ? ROOF.flat : ROOF.hip, range = mid ? ROOF.flat : ROOF.gable;
    const masonry = wood ? 3 : mid ? 12 : 15, accent = east ? 8 : mid ? 12 : 10;
    const put = (q: any, use: string, kind: number, tone: number, height: number, axis2: number = 0) => {
      if (Math.abs(area(q)) < 4 || !inside(q) || lanes.some((a) => polysOverlap(q, a)) || roofs.some((r) => polysOverlap(q, r.poly))) return false;
      if (area(q) < 0) q = [q[6], q[7], q[4], q[5], q[2], q[3], q[0], q[1]];
      roofs.push({ poly: q, use, kind, tone, height, axis: axis2 });
      return true;
    };
    const roof2 = (u: number, v: number, w: number, d: number, use: string, kind: number, tone: number, height: number) => {
      if (Math.min(w, d) < 2) return false;
      return put(F.RM(reflect(u), v, w, d), use, kind, tone, height, d > w ? 1 : 0);
    };
    const gate = block.entry ?? P2(0.5, 0.985);
    const small = Math.min(W2, D) < 54 || W2 * D < 4400;
    const approachWidth = Math.max(1.45, Math.min(7, W2 * 0.056, D * 0.08));
    if (small && Math.min(W2, D) < 14) {
      const wide2 = W2 >= D, long = wide2 ? W2 : D, short = wide2 ? D : W2;
      const [gu, gv] = local(gate), station = wide2 ? gu : gv;
      const side = station < 0.5 ? 1 : -1;
      const run = side > 0 ? (1 - station) * long : station * long;
      const len = Math.min(25, long * 0.67, Math.max(long * 0.34, run - 2.4));
      const depth2 = Math.min(10, short - 0.65, len * 0.75);
      const center = side > 0 ? 0.98 - len / (2 * long) : 0.02 + len / (2 * long);
      const at2 = (s: number): any => wide2 ? P2(s, 0.5) : P2(0.5, s);
      const u = wide2 ? center : 0.5, v = wide2 ? 0.5 : center;
      roof2(u, v, wide2 ? len : depth2, wide2 ? depth2 : len, "great-hall", principal, accent, 4);
      court2(0.015, 0.985, 0.035, 0.965, 7);
      walk(gate, at2(center - side * (len / 2 + 0.22) / long), Math.max(1.35, Math.min(2.3, short * 0.22)));
      return finishCastleWalks(gate, poly, F, block.pathSite, roofs, yards, walls, lanes);
    }
    if (small) {
      const towered = !block.seatAccess && Math.min(W2, D) >= 18;
      const u = towered ? 0.62 : 0.5, v = 0.32;
      const w = Math.min(32, W2 * (towered ? 0.52 : 0.78)), d = Math.min(15, D * 0.29, w * 1.2);
      const threshold = P2(u, v + (d * 0.5 + 0.22) / D);
      court2(0.07, 0.93, v + d / (2 * D), 0.97, 7);
      const join = P2(u, 0.77);
      walk(gate, join, approachWidth);
      walk(join, threshold, approachWidth);
      roof2(u, v, w, d, "great-hall", principal, accent, 5);
      if (towered) {
        const size = Math.min(17, W2 * 0.2, D * 0.24);
        roof2(0.18, 0.3, size, size, "keep", ROOF.tower, masonry, 7);
      }
      if (W2 >= 20 && D >= 21) {
        roof2(0.14, 0.69, Math.min(8, W2 * 0.18), Math.min(17, D * 0.26), "kitchen", range, 2, 2);
        roof2(0.85, 0.74, Math.min(7, W2 * 0.16), Math.min(15, D * 0.21), "guardhouse", range, 3, 2);
        court2(0.68, 0.92, 0.48, 0.57, 6);
      }
      return finishCastleWalks(gate, poly, F, block.pathSite, roofs, yards, walls, lanes);
    }
    const wide = W2 >= 120 && D >= 105, spacious = W2 >= 195 && D >= 150;
    const length = Math.min(W2 * 0.44, spacious ? 83 : 52), depth = Math.min(D * 0.16, Math.max(10, length * 0.31), 26);
    const front = back + depth / (2 * D);
    const porchDepth = Math.min(6.2, depth * 0.29);
    const entrance = P2(hall3, front + (porchDepth + 0.25) / D);
    const bend = P2(axis, throat), inner = P2(hall3, throat), shoulder = 0.21;
    const lip = P2(axis, 0.83);
    walk(gate, lip, approachWidth);
    walk(lip, bend, approachWidth);
    walk(bend, inner, approachWidth);
    walk(inner, entrance, approachWidth);
    court2(0.13, 0.88, front - 5e-3, throat, 5);
    court2(0.14, 0.88, throat, 0.935, 7);
    const serviceApron = P2(0.165, 0.82), serviceJoin = P2(axis, 0.82);
    walk(serviceJoin, serviceApron, Math.min(4, approachWidth));
    walk(serviceApron, P2(0.165, front + 0.06), Math.min(4, approachWidth));
    let sidePassage;
    if (block.sideAccess) {
      const landing = block.sideAccess.slice(4, 6), [, v] = local(landing);
      const y = Math.max(front + 0.045, Math.min(0.89, v)), target = P2(axis, y);
      sidePassage = walk(landing, target, 4.8);
      if (sidePassage) walk(target, P2(axis, throat), 4.8);
    }
    plot(F.RM(reflect(hall3), back, length + 4, depth + 4), 3);
    roof2(hall3, back, length, depth, "great-hall", principal, accent, 6);
    roof2(hall3, front + porchDepth / (2 * D), Math.min(12, length * 0.22), porchDepth, "entrance-porch", principal, accent, 3);
    const crossW = Math.min(15, W2 * 0.09), crossD = depth + Math.min(15, D * 0.07);
    roof2(hall3 + (length + crossW) / (2 * W2), back - 0.015, crossW, crossD, "solar", principal, 2, 5);
    roof2(hall3 - (length + crossW) / (2 * W2), back + 0.012, crossW * 0.93, depth * 0.82, "pantry", range, 3, 3);
    const stoop = front + porchDepth / D;
    court2(hall3 - Math.min(7.6 / W2, 0.075), hall3 + Math.min(7.6 / W2, 0.075), stoop, stoop + 1.7 / D, 3);
    const keepSize = Math.min(31, W2 * 0.17, D * 0.17);
    const ku = hall3 - (length / 2 + crossW + 1.8 + keepSize / 2) / W2;
    roof2(ku, back - 0.035, keepSize, keepSize, "keep", ROOF.tower, masonry, 8);
    const rearRoof = Math.min(18, D * 0.085), rear = 0.075, ru = Math.min(0.78, hall3 + 0.095);
    court2(0.46, 0.91, 0.035, Math.max(0.13, back - 0.07), 6);
    const resW = Math.min(55, W2 * 0.3);
    roof2(ru, rear, resW, rearRoof, "residence", principal, 2, 4);
    if (wide) {
      const roomD = Math.min(24, D * 0.105), roomW = Math.min(12, W2 * 0.07);
      for (const side of [-1, 1]) {
        const chamberU = ru + side * (resW - roomW) / (2 * W2);
        roof2(chamberU, rear + (roomD + rearRoof) / (2 * D), roomW, roomD, "chamber", range, 2 + (side > 0 ? 1 : 0), 3);
      }
      const rearGarden = rear + (rearRoof * 0.5 + roomD) / D;
      for (const side of [-1, 1]) {
        const u = ru + side * resW * 0.21 / W2;
        plot(F.RM(reflect(u), rear + (rearRoof * 0.5 + roomD * 0.54) / D, resW * 0.22, roomD * 0.58), mid ? 4 : 6);
      }
      if (spacious) {
        for (const side of [-1, 1]) {
          const a = P2(ru + side * roomD * 0.36 / W2, rearGarden + 0.025);
          const b = P2(ru + side * (resW * 0.5 + roomW) / W2, rearGarden + 0.025);
          const q = strip(a, b, 1.8);
          if (q && inside(q) && !roofs.some((r) => polysOverlap(r.poly, q))) walls.push([...a, ...b]);
        }
      }
    }
    const privateLane = back - depth / (2 * D) - 0.013;
    const rearDoor = rear + rearRoof / (2 * D);
    if (privateLane > rearDoor) {
      walk(P2(hall3, privateLane), P2(ru, privateLane), 3.1);
      walk(P2(ru, privateLane), P2(ru, rearDoor), 3.1);
      walk(P2(hall3, privateLane), P2(hall3, back - depth / (2 * D)), 3.1);
    }
    const chapelU = 0.86, chapelV = front + 0.125;
    const chapelW = Math.min(15, W2 * 0.12), chapelD = mid ? Math.min(20, chapelW * 1.35, D * 0.14) : Math.min(27, D * 0.15);
    roof2(chapelU, chapelV, chapelW, chapelD, "chapel", mid ? ROOF.dome : ROOF.gable, mid ? 14 : 1, 4);
    if (wide) {
      if (!mid) roof2(chapelU, chapelV - chapelD / (2 * D) - 3.9 / D, 7.8, 7.8, "chapel-tower", ROOF.tower, 1, 5);
      else roof2(chapelU, chapelV + (chapelD + 11.2) / (2 * D), chapelW * 0.92, 8, "prayer-porch", ROOF.flat, 12, 2);
    }
    walk(P2(hall3, chapelV), P2(chapelU - chapelW / (2 * W2), chapelV), 3.2);
    const kitchenW = Math.min(16, W2 * 0.135), kitchenD = Math.min(30, D * 0.15);
    if (wide) {
      const butteryDoor = P2(hall3 - (length / 2 + crossW + 0.3) / W2, back + 0.012);
      const alleyU = 0.165, elbowV = front + 0.018;
      walk(P2(alleyU, front + 0.06), P2(alleyU, elbowV), 3.2);
      walk(P2(alleyU, elbowV), P2(local(butteryDoor)[0] - 0.025, elbowV), 3.2);
      walk(P2(local(butteryDoor)[0] - 0.025, elbowV), P2(local(butteryDoor)[0] - 0.025, back + 0.012), 3.2);
      walk(P2(local(butteryDoor)[0] - 0.025, back + 0.012), butteryDoor, 3.2);
    }
    roof2(0.165 - (kitchenW / 2 + 2.7) / W2, front + 0.12, kitchenW, kitchenD, "kitchen", range, 3, 3);
    roof2(0.165 - (kitchenW / 2 + 2.7) / W2, front + 0.12 + (kitchenD * 0.5 + 6) / D, Math.min(9, W2 * 0.1), 9, "bakehouse", mid ? ROOF.dome : ROOF.hip, 4, 2);
    court2(0.05, shoulder, front + 0.02, throat - 0.025, 7);
    const lodgeW = Math.min(11, W2 * 0.1), lodgeD = Math.min(17, D * 0.115);
    for (const side of [-1, 1]) {
      const ou = axis + side * (approachWidth * 0.5 + 2 + lodgeW * 0.5) / W2;
      if (roof2(ou, 0.838, lodgeW, lodgeD, "guardhouse", range, side > 0 ? 1 : 3, 3)) {
        const threshold = P2(ou - side * lodgeW / (2 * W2), 0.838);
        walk(lip, P2(local(threshold)[0] - side * 0.23 / W2, 0.838), 2.5);
      }
    }
    const attach2 = (l: number, r: number, t: number, b: number, use: string, alongDepth: boolean, height: number, offset: number) => {
      if (r <= l || b <= t) return;
      const long = alongDepth ? D : W2, short = alongDepth ? W2 : D;
      const span = (alongDepth ? b - t : r - l) * long;
      const thickness = Math.min((alongDepth ? r - l : b - t) * short, wide ? 15 : 11);
      if (thickness < 4.1 || span < 7) return;
      const count = Math.max(1, Math.round(span / (use === "stable" ? 36 : 27))), step = span / count;
      for (let i = 0; i < count; i++) {
        const len = Math.min(step - 1.8, (use === "stable" ? 4 : 3.2) * thickness);
        const station = (alongDepth ? t : l) + (i + 0.5) * step / long;
        roof2(
          alongDepth ? (l + r) / 2 : station,
          alongDepth ? station : (t + b) / 2,
          alongDepth ? thickness : len,
          alongDepth ? len : thickness,
          use,
          range,
          (offset + i % 3) % 6,
          height
        );
      }
    };
    attach2(0.065, 0.245, throat + 0.07, 0.89, "guardhouse", true, 3, 1);
    attach2(0.77, 0.91, throat + 0.055, 0.91, "stable", true, 2, 2);
    attach2(0.59, 0.91, 0.9, 0.97, "grooms", false, 2, 3);
    attach2(0.065, 0.34, 0.905, 0.97, "storehouse", false, 2, 1);
    if (wide) {
      attach2(0.22, 0.41, 0.06, 0.145, "household", false, 3, 1);
      attach2(0.81, 0.94, 0.08, 0.2, "chamber", true, 3, 2);
      attach2(0.17, 0.35, front + 0.045, front + 0.16, "buttery", false, 2, 2);
      attach2(0.19, 0.35, throat - 0.085, throat - 0.025, "clerk", false, 3, 1);
      const well = Math.min(8, W2 * 0.045, D * 0.05);
      plot(F.RM(reflect(0.73), 0.8, well + 3, well + 3), 5);
      plot(F.RM(reflect(0.73), 0.8, well, well), 4);
    }
    if (spacious) {
      const galleryTop = front + 0.055, galleryBottom = throat - 0.075;
      attach2(0.36, 0.39, galleryTop, galleryBottom, "gallery", true, 2, 2);
      attach2(0.71, 0.74, galleryTop, galleryBottom, "gallery", true, 2, 3);
      for (const [l, r] of [[0.23, 0.33], [0.76, 0.83]]) {
        court2(l, r, galleryTop + 0.03, chapelV - 0.015, 6);
        court2(l, r, chapelV + 0.026, galleryBottom - 0.015, 6);
      }
      attach2(0.21, 0.37, throat + 0.045, 0.78, "saddlery", false, 2, 4);
      attach2(0.59, 0.77, throat + 0.045, 0.78, "marshal", false, 3, 3);
      for (const [l, r] of [[0.27, 0.385], [0.65, 0.75]]) court2(l, r, 0.855, 0.895, 6);
    }
    const insideWall = insetEdges(poly, Array(poly.length / 2).fill(4.2))?.inner;
    const walkWidth = Math.min(3.8, W2 * 0.04, D * 0.05);
    const walkway = insideWall && insetEdges(insideWall, Array(insideWall.length / 2).fill(walkWidth))?.perVertex;
    if (insideWall && walkway) {
      const n = insideWall.length, sign = Math.sign(area(insideWall));
      for (let i = 0; i < n; i += 2) {
        const j = (i + 2) % n, q = [insideWall[i], insideWall[i + 1], insideWall[j], insideWall[j + 1], walkway[j], walkway[j + 1], walkway[i], walkway[i + 1]];
        if (inside(q) && isSimple(q) && !roofs.some((r) => polysOverlap(q, r.poly))) lanes.push(q);
        const dx = insideWall[j] - insideWall[i], dy = insideWall[j + 1] - insideWall[i + 1], L = Math.hypot(dx, dy);
        const ux = dx / L, uy = dy / L, nx = -uy * sign, ny = ux * sign;
        const at2 = (s: number, d: number) => [insideWall[i] + ux * s + nx * d, insideWall[i + 1] + uy * s + ny * d];
        const patch = (l: number, r: number, t: number, b: number) => [...at2(l, t), ...at2(r, t), ...at2(r, b), ...at2(l, b)];
        const count = Math.floor((L - 7) / (wide ? 39 : 29)), step = (L - 7) / count;
        for (let k = 0; k < count; k++) {
          const s = 3.5 + k * step, e = s + step - 2, m = (s + e) / 2, [u, v] = local(at2(m, 9));
          const depth2 = Math.min(42, 0.15 * Math.min(W2, D), step * 0.93);
          const lot = patch(s, e, walkWidth + 0.65, depth2);
          if (depth2 < 13 || !inside(lot) || lanes.some((a) => polysOverlap(a, lot)) || (distPolySeg as any)(lot, ...gate, ...lip) < approachWidth / 2 || roofs.some((r) => polysOverlap(lot, r.poly))) continue;
          const priv = v < front + 0.015, service = !priv && u < axis, garden4 = priv ? k % 3 !== 0 : k % 4 === 1;
          const h = Math.min(12, depth2 * 0.37), backRoof = patch(s + 2, e - (garden4 ? Math.min(14, step * 0.32) : 5), depth2 - h - 1, depth2 - 1);
          const use = priv ? "household" : service ? "storehouse" : "barracks";
          if (!put(backRoof, use, range, (i / 2 + k + variant) % 6, priv ? 3 : 2)) continue;
          plot(lot, priv ? 2 : 7);
          if (garden4) plot(patch(e - step * 0.3, e - 0.8, walkWidth + 2, depth2 - 1), 6);
          else put(patch(e - 8, e - 0.7, walkWidth + 2, depth2 - h - 2), service ? "workshop" : "guardhouse", range, (i + k + 1) % 6, 2, 1);
          walk(at2(m, walkWidth * 0.8), at2(m, depth2 - h - 1), 2.8);
          if (spacious && (k + i / 2) % 3 !== 1) {
            const d0 = depth2 + 3, d1 = d0 + Math.min(46, step * 1.1), [cx, cy] = local(at2(m, (d0 + d1) / 2));
            const outsideCourt = cx < 0.15 || cx > 0.86 || cy < 0.04 || cy > 0.93;
            const close = patch(s + 0.5, e - 1, d0, d1);
            const entryPath = strip(at2(e + 0.5, walkWidth * 0.65), at2(e + 0.5, d0 + 7), 2.5);
            if (outsideCourt && inside(close) && entryPath && inside(entryPath) && !lanes.some((a) => polysOverlap(a, close)) && !roofs.some((r) => polysOverlap(r.poly, close) || polysOverlap(r.poly, entryPath))) {
              const backRange = patch(s + 2, e - 3, d1 - 10, d1 - 1);
              const use2 = priv ? "household" : service ? "workshop" : "barracks";
              if (put(backRange, use2, range, (i + k + 3) % 6, priv ? 3 : 2)) {
                plot(close, priv ? 5 : 7);
                put(patch(s + 2, s + 10, d0 + 3, d1 - 10), priv ? "chamber" : service ? "kiln-house" : "armoury", range, (i + k + 1) % 6, 2, 1);
                if (priv) plot(patch(m - 3, e - 4, d0 + 13, d1 - 13), 6);
                else put(patch(e - 11, e - 2, d0 + 13, d1 - 12), service ? "storehouse" : "guardhouse", range, (i + k + 5) % 6, 2, 1);
                lanes.push(entryPath);
                walk(at2(e + 0.5, d0 + 7), at2(m, d0 + 7), 2.5);
                walk(at2(m, d0 + 7), at2(m, d1 - 10 - 0.2), 2.5);
              }
            }
          }
        }
      }
    }
    if (wide) {
      const y = throat + 0.012, left = axis - Math.max(0.033, 4.5 / W2), right = axis + Math.max(0.033, 4.5 / W2);
      for (const [l, r] of [[0.2, left], [right, 0.8]]) {
        const a = P2(l, y), b = P2(r, y);
        const q = strip(a, b, 1.4);
        if (q && inside(q) && !lanes.some((l2) => polysOverlap(l2, q)) && !roofs.some((r2) => polysOverlap(r2.poly, q))) walls.push([...a, ...b]);
      }
    }
    if (W2 * D > 9600 && Math.min(W2, D) > 55) {
      const bounds = (q: any) => {
        const box3 = [Infinity, Infinity, -Infinity, -Infinity];
        for (let i = 0; i < q.length; i += 2) {
          box3[0] = Math.min(box3[0], q[i]);
          box3[1] = Math.min(box3[1], q[i + 1]);
          box3[2] = Math.max(box3[2], q[i]);
          box3[3] = Math.max(box3[3], q[i + 1]);
        }
        return box3;
      };
      const obstacle = (poly2: any) => ({ poly: poly2, box: bounds(poly2) });
      const blocks = [
        ...roofs.map((r) => r.poly),
        ...lanes,
        ...yards.filter((y) => y.kind === 4 || y.kind === 6).map((y) => y.poly),
        rect(0.38, 0.73, front - 0.02, throat + 0.01)
      ].map(obstacle);
      const roofsAndBeds = [...roofs.map((r) => r.poly), ...yards.filter((y) => y.kind === 4 || y.kind === 6).map((y) => y.poly)].map(obstacle);
      const hits = (q: any, obstacles: any[]) => {
        const b = bounds(q);
        return obstacles.some((o) => !(b[0] > o.box[2] || b[2] < o.box[0] || b[1] > o.box[3] || b[3] < o.box[1]) && polysOverlap(q, o.poly));
      };
      const routes = lanes.map((q) => [(q[0] + q[6]) / 2, (q[1] + q[7]) / 2, (q[2] + q[4]) / 2, (q[3] + q[5]) / 2]);
      const nearest = (at2: any, edge: any) => {
        const [x, y, u, v] = edge, dx = u - x, dy = v - y;
        const f = Math.max(0, Math.min(1, ((at2[0] - x) * dx + (at2[1] - y) * dy) / (dx * dx + dy * dy || 1)));
        return [x + f * dx, y + f * dy];
      };
      const edges = Array.from({ length: poly.length / 2 }, (_, i) => [poly[2 * i], poly[2 * i + 1], poly[(2 * i + 2) % poly.length], poly[(2 * i + 3) % poly.length]]);
      const box2 = bounds(poly), spacing = Math.max(9, Math.max(box2[2] - box2[0], box2[3] - box2[1]) / 25);
      const limit = Math.min(22, Math.max(5, Math.round(Math.abs(area(poly)) / 5800)));
      const sites: any[] = [];
      for (let y = box2[1] + spacing / 2; y < box2[3]; y += spacing) for (let x = box2[0] + spacing / 2; x < box2[2]; x += spacing) {
        if (!pointInPoly(x, y, poly)) continue;
        const [u, v] = local([x, y]);
        if (u > 0.32 && u < 0.78 && v > 0.04 && v < 0.95) continue;
        let depth2 = Infinity, angle = 0;
        for (const edge of edges) {
          const [a, b] = nearest([x, y], edge), d = Math.hypot(x - a, y - b);
          if (d < depth2) {
            depth2 = d;
            angle = Math.atan2(edge[3] - edge[1], edge[2] - edge[0]);
          }
        }
        if (depth2 < 13) continue;
        sites.push({ x, y, u, v, angle, priority: Math.abs(depth2 - Math.min(61, Math.min(W2, D) * 0.25)) });
      }
      sites.sort((a, b) => a.priority - b.priority);
      let count = 0;
      for (const [width, depth2] of [[66, 45], [46, 33], [33, 23], [24, 18]]) {
        for (const s of sites) {
          if (count >= limit) break;
          const ux = Math.cos(s.angle), uy = Math.sin(s.angle);
          const at2 = (u: number, v: number) => [s.x + ux * u - uy * v, s.y + uy * u + ux * v];
          const lot = [...at2(-width / 2, -depth2 / 2), ...at2(width / 2, -depth2 / 2), ...at2(width / 2, depth2 / 2), ...at2(-width / 2, depth2 / 2)];
          if (!inside(lot) || hits(lot, blocks) || walls.some(([a, b, c, d]: any) => distPolySeg(lot, a, b, c, d) < 1)) continue;
          let door2: any, access: any, facade = 1, dist = Infinity;
          for (const end of [-1, 1]) {
            const step = at2(0, end * depth2 / 2);
            for (const route of routes) {
              const connection = nearest(step, route), d = Math.hypot(step[0] - connection[0], step[1] - connection[1]);
              if (d > Math.min(57, width * 1.2) || d >= dist || d < 0.3) continue;
              const path = strip(connection, step, 3);
              if (!path || !inside(path) || hits(path, roofsAndBeds) || walls.some(([a, b, c, d2]: any) => distPolySeg(path, a, b, c, d2) < 0.25)) continue;
              if ((-(connection[0] - step[0]) * uy + (connection[1] - step[1]) * ux) * end < -0.1) continue;
              door2 = step;
              access = path;
              facade = end;
              dist = d;
            }
          }
          if (!door2 || !access) continue;
          const A = (u: number, v: number): any => at2((u - 0.5) * width, (0.5 - v) * depth2 * facade);
          const Q = (l: number, r: number, t: number, b: number) => [...A(l, t), ...A(r, t), ...A(r, b), ...A(l, b)];
          const priv = s.v < back + 0.085, work = !priv && s.u < axis, orchard = priv && count % 3 !== 0;
          const use = priv ? "household" : work ? "kitchen-store" : "stable";
          const main = orchard ? Q(0.1, 0.43, 0.69, 0.91) : Q(0.1, 0.89, 0.69, 0.94);
          if (!put(main, use, range, (variant + count + 1) % 6, 3)) continue;
          plot(lot, priv ? 2 : work ? 7 : 5);
          const extra = orchard ? Q(0.5, 0.89, 0.72, 0.9) : Q(0.09, 0.26, 0.23, 0.665);
          if (orchard) plot(extra, 6);
          else put(extra, work ? "workshop" : "grooms", range, (variant + count + 3) % 6, 2, 1);
          if (orchard) {
            plot(Q(0.12, 0.43, 0.11, 0.61), 6);
            plot(Q(0.57, 0.89, 0.11, 0.61), 6);
          } else if (!priv && !work) {
            plot(Q(0.55, 0.91, 0.12, 0.62), 7);
            for (const [a, b] of [[A(0.55, 0.14), A(0.55, 0.61)], [A(0.55, 0.61), A(0.9, 0.61)]]) walls.push([...a, ...b]);
          } else {
            plot(Q(0.55, 0.88, 0.14, 0.52), 6);
            if (width >= 40) put(Q(0.55, 0.88, 0.54, 0.665), "storehouse", range, (count + 3) % 6, 2);
          }
          lanes.push(access);
          walk(door2, A(0.5, orchard ? 0.66 : 0.68), 2.7);
          blocks.push(obstacle(lot), obstacle(access));
          roofsAndBeds.push(obstacle(lot));
          count++;
        }
      }
    }
    return finishCastleWalks(gate, poly, F, block.pathSite, roofs, yards, walls, lanes, sidePassage);
  }

