  // 星球推演 · 城市生成器源码/src/capital-courts.ts
  function planCapitalCourts(poly: number[], front: number[], firstId: number, imperial: boolean, culture: string, form: number = 0, gate: [number, number] | null = null): any {
    const ox = -front[1], oy = front[0], dx = -front[0], dy = -front[1];
    const U = (x: number, y2: number) => x * ox + y2 * oy, V = (x: number, y2: number) => x * dx + y2 * dy;
    const W2 = (u: number, v2: number): [number, number] => [ox * u + dx * v2, oy * u + dy * v2];
    const local: number[] = [];
    for (let i = 0; i < poly.length; i += 2) local.push(U(poly[i], poly[i + 1]), V(poly[i], poly[i + 1]));
    const [l, t, r, b] = bbox(local), width = r - l, depth = b - t;
    if (width < 168 || depth < 190 || area(poly) < 32e3) return null;
    const y = (f: number) => t + depth * f;
    const street = Math.max(4.5, Math.min(8, Math.min(width, depth) * 0.024));
    const avenue = street * (imperial ? 1.8 : 1.5);
    const offset = culture === "east" ? [0, 0, -0.035, 0.035, -0.045][form] : [-0.035, 0.045, -0.055, 0.06, -0.06][form];
    const center = (l + r) / 2 + width * offset;
    const half = width * (culture === "east" ? 0.25 : culture === "mideast" ? 0.27 : 0.285);
    const left = center - half, right = center + half;
    const gateU = gate ? U(...gate) : (l + r) / 2;
    const apron = t + Math.min(18, depth * 0.064);
    const publicCourt2 = y(imperial ? 0.285 : culture === "west" ? 0.25 : 0.24);
    const threshold = y(imperial ? 0.585 : 0.565);
    const innerStreet = threshold + street * 0.9;
    const gardenAt = y(culture === "mideast" ? 0.77 : imperial ? 0.82 : 0.81);
    const parts: any[] = [], paving: any[] = [], innerGates: any[] = [], innerWalls: any[] = [];
    const clipped = (x0: number, y0: number, x1: number, y1: number) => clipConvex(poly, [...W2(x0, y0), ...W2(x1, y0), ...W2(x1, y1), ...W2(x0, y1)]);
    const pave = (x0: number, y0: number, x1: number, y1: number) => {
      const p = clipped(x0, y0, x1, y1);
      if (p.length >= 6 && area(p) > 1) paving.push(p);
    };
    const h = (a: number, b2: number, v2: number, w: number = street) => pave(Math.min(a, b2) - w / 2, v2 - w / 2, Math.max(a, b2) + w / 2, v2 + w / 2);
    const v = (u: number, a: number, b2: number, w: number = street) => pave(u - w / 2, Math.min(a, b2) - w / 2, u + w / 2, Math.max(a, b2) + w / 2);
    const put = (x0: number, y0: number, x1: number, y1: number, use: string, side: string, lane: number, axis?: number): any => {
      const m = street * 0.73;
      const shape = clipped(x0 + m, y0 + m, x1 - m, y1 - m);
      if (shape.length < 6 || area(shape) < 270) return null;
      const [cx, cy] = centroid(shape), cu = U(cx, cy), cv = V(cx, cy);
      const along = axis ?? (side === "front" ? cu : cv);
      const curb = side === "front" ? W2(along, lane) : W2(lane, along);
      const target = side === "front" ? W2(along, cv) : W2(cu, along);
      const edgeFrom = (a: [number, number], z: [number, number]): [number, number] | null => {
        let nearest = Infinity;
        for (let i = 0; i < shape.length; i += 2) {
          const j = (i + 2) % shape.length, hit = segX(...a, ...z, shape[i], shape[i + 1], shape[j], shape[j + 1]);
          if (hit) nearest = Math.min(nearest, hit[0]);
        }
        if (!Number.isFinite(nearest)) return null;
        return [a[0] + (z[0] - a[0]) * nearest, a[1] + (z[1] - a[1]) * nearest];
      };
      const entry = edgeFrom(curb, target);
      if (!entry) return null;
      if (side === "front") v(along, lane, V(...entry), street * 0.81);
      else h(lane, U(...entry), along, street * 0.81);
      const face = side === "front" ? front : side === "left" ? [-ox, -oy] : [ox, oy];
      const part: any = {
        id: firstId + parts.length,
        poly: Float32Array.from(shape),
        face: Float32Array.from(shape),
        area: area(shape),
        bbox: bbox(shape),
        edgeCls: new Uint8Array(shape.length / 2).fill(1),
        kind: BLOCK_KIND.civic,
        role: use === "palace" ? "palace" : "palace-wing",
        density: 0.7,
        wealth: 0.86,
        front: face,
        estateMember: true,
        estateCulture: culture,
        estateEntry: entry,
        imperial
      };
      if (use === "palace") {
        part.entry = entry;
        part.kitPreferred = form;
      } else part.estateUse = use;
      if (side === "front" && axis !== void 0 && (use === "forecourt" || use === "palace" || use === "residence")) {
        const exit = edgeFrom(W2(along, y1 + street), target);
        if (exit) {
          part.estateExit = exit;
          v(along, V(...exit), y1, street * 0.81);
        }
      }
      parts.push(part);
      return part;
    };
    const palace = put(left, publicCourt2, right, threshold, "palace", "front", publicCourt2, center);
    if (!palace) return null;
    put(left, apron, right, publicCourt2, "forecourt", "front", apron, center);
    const householdAxis = center + half * (culture === "mideast" ? 0.32 : culture === "west" ? -0.21 : 0);
    put(left, innerStreet, right, gardenAt, "residence", "front", innerStreet, householdAxis);
    put(left, gardenAt, right, b, "garden", "front", gardenAt, householdAxis);
    v(gateU, t, apron, avenue);
    h(Math.min(gateU, left), Math.max(gateU, right), apron);
    h(left, right, publicCourt2, avenue);
    const officeEnd = y(imperial ? 0.455 : 0.425);
    v(left, apron, officeEnd);
    v(right, apron, innerStreet);
    h(left, right, innerStreet);
    v(left, innerStreet, gardenAt);
    h(left, right, gardenAt, street * 0.85);
    v(center, threshold, innerStreet, street * 0.81);
    put(l, t, left, publicCourt2, "guard", "right", left);
    put(l, publicCourt2, left, threshold, "office", "right", left, officeEnd);
    put(right, t, r, publicCourt2, imperial ? "guard" : "office", "left", right);
    if (imperial) {
      const dispatch = y(0.425);
      put(right, publicCourt2, r, dispatch, "office", "left", right);
      put(right, dispatch, r, threshold, "service", "left", right);
    } else put(right, publicCourt2, r, threshold, "service", "left", right);
    if (culture === "mideast") {
      put(l, innerStreet, left, b, "garden", "right", left, gardenAt);
    } else {
      put(l, innerStreet, left, gardenAt, "residence", "right", left);
      put(l, gardenAt, left, b, imperial ? "garden" : "residence", "front", gardenAt);
    }
    put(right, innerStreet, r, gardenAt, "service", "left", right);
    put(right, gardenAt, r, b, imperial ? "residence" : "garden", "front", gardenAt);
    for (const part of parts) {
      if (!part.estateUse) continue;
      const [x0, y0] = part.estateEntry, eu = U(x0, y0), ev = V(x0, y0);
      if (ev < innerStreet) continue;
      if (part.estateUse === "service") v(right, innerStreet, ev);
      if (ev > gardenAt && Math.abs(eu - center) > half) h(eu, eu < center ? left : right, gardenAt, street * 0.85);
    }
    const crosses: number[] = [];
    for (let i = 0; i < local.length; i += 2) {
      const j = (i + 2) % local.length;
      if (local[i + 1] > threshold === local[j + 1] > threshold) continue;
      crosses.push(local[i] + (local[j] - local[i]) * (threshold - local[i + 1]) / (local[j + 1] - local[i + 1]));
    }
    if (crosses.length >= 2) {
      const start = Math.min(...crosses), end = Math.max(...crosses), wallWidth = imperial ? 2.6 : 2;
      const wall = (a: number, b2: number) => {
        if (b2 - a > 1) innerWalls.push({ kind: "palace", closed: false, pts: Float32Array.from([...W2(a, threshold), ...W2(b2, threshold)]), w: wallWidth });
      };
      let last = start;
      for (const [u, privateDoor] of [[center, true], [right, false]] as Array<[number, boolean]>) {
        const s = street * (privateDoor ? 1.28 : 0.98);
        if (u - s < start || u + s > end) continue;
        wall(last, u - s * 0.55);
        const [x, y2] = W2(u, threshold);
        innerGates.push({ kind: "gatehouse", courtGate: privateDoor ? "private" : "service", x, y: y2, s, ang: Math.atan2(dy, dx) });
        last = u + s * 0.55;
      }
      wall(last, end);
    }
    return { parts, paving, palace, innerWalls, innerGates };
  }
  function capitalCourtForm({ terrain, culture }: any, seed: number, formal: boolean = false): number {
    if (culture === "east" && (formal || terrain === "plain")) return (seed & 3) === 0 ? 1 : 0;
    if (["valley", "hill", "mountain", "pass"].includes(terrain)) return 2;
    if (["river", "estuary", "coast", "lake"].includes(terrain)) return seed & 1 ? 3 : 4;
    return seed & 1 ? 1 : 4;
  }

