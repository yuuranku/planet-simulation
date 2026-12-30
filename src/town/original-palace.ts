  // 星球推演 · 城市生成器源码/src/original-palace.ts
interface OriginalPalaceFrame {
    W: number;
    D: number;
    ox: number;
    oy: number;
    rx: number;
    ry: number;
    R(a: number, b: number, c: number, d: number): number[];
    P(a: number, z: number): [number, number];
}
interface OriginalPalaceBlock {
    id: string | number;
    imperial?: boolean;
    lakesideEntry?: boolean;
    role?: string;
    estateUse?: string;
    estateMember?: boolean;
    estateExit?: number[];
    estateEntry?: number[];
    entry?: number[];
}
interface OriginalPalaceParams {
    seed: string | number;
    axes: { culture: string };
}
interface OriginalPalaceInput {
    b: OriginalPalaceBlock;
    p: OriginalPalaceParams;
}
type OriginalPalaceBounds = [number, number, number, number];
interface OriginalPalaceRoof {
    poly: number[];
    kind: number;
    tone: number;
    height: number;
    axis: number;
    use: string;
}
interface OriginalPalaceYard {
    kind: number;
    estateLink?: boolean;
    surface?: string | undefined;
    poly: number[];
}
interface OriginalPalacePlan {
    roofs: OriginalPalaceRoof[];
    yards: OriginalPalaceYard[];
    walls: number[][];
}
  function originalPalacePlan({ b, p }: OriginalPalaceInput, _poly: unknown, F: OriginalPalaceFrame, variant: number = 0): OriginalPalacePlan {
    const { W: W2, D } = F, culture = p.axes.culture, east = culture === "east", mid = culture === "mideast";
    const imperial = !!b.imperial, seed = hash32(p.seed, "court", b.id, variant);
    const plan2: OriginalPalacePlan = { roofs: [], yards: [], walls: [] };
    const principal = mid ? ROOF.dome : ROOF.hip, ordinary = mid ? ROOF.flat : ROOF.gable;
    const form = variant % 5;
    const ceremonial = east ? imperial ? 8 : 9 : mid ? 14 : 10;
    const local = (i: number) => hash32(seed, i) % 5;
    const stone3 = 5, earth3 = 7, planting = 6, water3 = 4;
    const whole: OriginalPalaceBounds = [0, 0, 1, 1];
    function paving(a: number[], b2: number[], width: number, link: boolean = false): void {
      const dx = b2[0] - a[0], dy = b2[1] - a[1], len = Math.hypot(dx, dy);
      if (len < 0.1) return;
      const x = -dy / len * width * 0.5, y = dx / len * width * 0.5;
      plan2.yards.push({ kind: stone3, estateLink: link, surface: "walk", poly: [a[0] + x, a[1] + y, b2[0] + x, b2[1] + y, b2[0] - x, b2[1] - y, a[0] - x, a[1] - y] });
    }
    const lane = Math.min(6, Math.max(2.1, Math.min(W2, D) * 0.045));
    function plot([x0, y0, x1, y1]: OriginalPalaceBounds) {
      const w = (x1 - x0) * W2, d = (y1 - y0) * D;
      const span = (a: number, z: number, u: number, v: number) => F.R(x0 + a * (x1 - x0), x0 + u * (x1 - x0), y0 + z * (y1 - y0), y0 + v * (y1 - y0));
      const pos = (a: number, z: number) => F.P(x0 + a * (x1 - x0), y0 + z * (y1 - y0));
      const yard = (a: number, z: number, u: number, v: number, kind: number, surface?: string) => plan2.yards.push({ poly: span(a, z, u, v), kind, surface });
      const way = (a: number, z: number, u: number, v: number, width: number = lane) => paving(pos(a, z), pos(u, v), width);
      function roof2(a: number, z: number, width: number, depth: number, kind: number, tone: number, height: number, use: string): void {
        if (width < 2.7 || depth < 2.7) return;
        const dx = width / (2 * w), dy = depth / (2 * d);
        plan2.roofs.push({ poly: span(a - dx, z - dy, a + dx, z + dy), kind, tone, height, axis: width >= depth ? 0 : 1, use });
      }
      function range(a: number, z: number, u: number, v: number, use: string, i: number, kind: number = ordinary, height: number = 2): void {
        const across = (u - a) * w, deep = (v - z) * d, alongX = across >= deep;
        const length = Math.max(across, deep), thick = Math.min(across, deep, 12);
        if (thick < 3.4 || length < 6) return;
        const n = Math.max(1, Math.ceil(length / (east ? 29 : 24))), gap = n > 1 ? Math.min(3.6, length * 0.045) : 0;
        for (let k = 0; k < n; k++) {
          const f = (k + 0.5) / n, bay = length / n - gap;
          roof2(
            alongX ? a + (u - a) * f : (a + u) / 2,
            alongX ? (z + v) / 2 : z + (v - z) * f,
            alongX ? bay : thick,
            alongX ? thick : bay,
            kind,
            local(i + k),
            height,
            use
          );
        }
      }
      return { w, d, pos, yard, way, roof: roof2, range };
    }
    function entryLink(point: number[] | undefined, back: boolean = false): void {
      if (!point) return;
      const a = Math.max(0, Math.min(1, ((point[0] - F.ox) * F.rx + (point[1] - F.oy) * F.ry) / W2));
      const z = back ? 0 : 1;
      const turn = F.P(a, z);
      paving(point, turn, lane, true);
      paving(turn, F.P(0.5, z), lane, true);
    }
    function garden4(bounds: OriginalPalaceBounds): void {
      const g = plot(bounds), nw = Math.max(0.055, Math.min(0.14, 3 / g.w)), nd = Math.max(0.06, Math.min(0.15, 3 / g.d));
      const cross = [0.48, 0.55, 0.44, 0.37, 0.57][form];
      g.yard(0.075, 0.09, 0.925, 0.91, stone3);
      for (const [a, u] of [[0.09, 0.5 - nw], [0.5 + nw, 0.91]]) for (const [z, v] of [[0.12, cross - nd], [cross + nd, 0.88]])
        g.yard(a, z, u, v, planting);
      if (mid) {
        g.yard(0.12, cross - 0.02, 0.88, cross + 0.02, water3);
        g.yard(0.486, 0.24, 0.514, 0.82, water3);
        g.yard(0.44, cross - 0.05, 0.56, cross + 0.05, stone3);
      } else if (form === 2 || form === 4) {
        g.yard(0.31, cross - 0.03, 0.45, cross + 0.03, water3);
        g.yard(0.55, cross - 0.03, 0.69, cross + 0.03, water3);
      } else g.yard(0.47, cross - 0.035, 0.53, cross + 0.03, water3);
      const size = Math.min(14, g.w * 0.19, g.d * 0.16);
      g.roof(0.5, 0.16, size, size, mid ? ROOF.dome : ROOF.hip, mid ? 14 : local(6), 3, "pavilion");
      const shallow = g.w >= 54 && g.d >= 18 && g.d <= 32;
      const span = Math.min(11, g.d * (shallow ? 0.18 : 0.13));
      if (shallow || g.w > 32 && g.d > 32) {
        for (const x of shallow ? [0.17, 0.83] : form === 0 || form === 3 ? [0.1, 0.9] : form === 2 ? [0.23, 0.77] : [0.84])
          g.roof(x, cross, Math.min(form === 4 ? 19 : 9, g.w * 0.16), span, ordinary, local(5), 2, "gallery");
      }
      g.way(0.5, 1, 0.5, 0.88);
    }
    function annex(bounds: OriginalPalaceBounds, use: string, i: number, ordinal: number): void {
      const q = plot(bounds), { w, d } = q;
      const mark = local(i), side = i & 1 ? 1 : -1;
      const reception = use === "office" || use === "residence", service = use === "service";
      const family = (ordinal + form) % 5;
      const useName = use === "office" ? "council" : use === "residence" ? "residence" : service ? ["kitchen", "stable", "store"][i % 3] : "guardhouse";
      const hallX = [0.5, 0.44, 0.55, 0.5, 0.47][family], hallY = [0.22, 0.24, 0.2, 0.18, 0.25][family];
      const hw = Math.min(w * [0.55, 0.46, 0.51, 0.59, 0.47][family], reception ? 39 : 26), hd = Math.min(d * 0.22, Math.max(5, hw * 0.43), reception ? 15 : 11);
      q.yard(0.19, 0.29, 0.81, 0.87, reception ? stone3 : earth3);
      q.way(0.5, 1, 0.5, 0.52);
      q.way(0.5, 0.52, hallX, 0.52);
      q.way(hallX, 0.52, hallX, hallY + hd / (2 * d));
      q.roof(
        hallX,
        hallY,
        hw,
        hd,
        reception ? principal : ordinary,
        reception ? east ? mark : mid ? 12 : local(i + 2) : mark,
        reception ? 4 : 3,
        useName
      );
      if (w < 23 || d < 19) return;
      if (reception) {
        const sideUse = use === "office" ? "archive" : "household";
        if (family === 1 || family === 4) {
          q.range(0.08, 0.41, 0.29, 0.59, sideUse, i + 1);
          q.range(0.07, 0.69, 0.4, 0.86, use === "residence" ? "household" : "chancery", i + 2);
        } else q.range(0.075, 0.39, 0.26, family === 3 ? 0.71 : 0.87, sideUse, i + 1);
        if (use === "residence") {
          q.yard(0.66, 0.59, 0.86, 0.8, planting);
          const pavilionD = Math.min(10, 0.14 * d);
          q.roof(0.8, 0.47, Math.min(10, 0.2 * w), pavilionD, mid ? ROOF.dome : ROOF.hip, mark, 2, "pavilion");
          const door2 = 0.47 + pavilionD / (2 * d), walk = door2 + 1.25 / d;
          q.way(0.5, walk, 0.8, walk, 2.2);
          q.way(0.8, walk, 0.8, door2, 2.2);
        } else if (family === 2 || family === 4) {
          q.range(0.69, 0.49, 0.92, 0.64, "chancery", i + 3);
          q.yard(0.72, 0.69, 0.91, 0.84, planting);
        } else q.range(0.74, family === 1 ? 0.54 : 0.43, 0.92, 0.84, "chancery", i + 3);
      } else if (service) {
        q.range(0.06, 0.4, 0.29, 0.91, useName === "stable" ? "stable" : "store", i + 5);
        q.range(0.71, 0.57, 0.93, 0.9, useName === "kitchen" ? "bakehouse" : "workshop", i + 6);
        q.yard(0.65, 0.34, 0.88, 0.48, earth3);
      } else {
        q.range(0.06, 0.4, 0.23, family === 1 ? 0.72 : 0.88, "barracks", i + 4);
        q.range(0.77, 0.4, 0.94, 0.76, "armoury", i + 3);
        if (w > 44 && d > 38) q.roof(0.5 + side * 0.39, 0.17, Math.min(8, 0.11 * w), Math.min(8, 0.15 * d), ROOF.tower, mark, 4, "watch");
      }
      if (d >= 27 && w >= 23) {
        const gate = Math.min(0.18, Math.max(2.9, lane * 0.6) / w);
        for (const [a, z] of [[0.028, 0.5 - gate], [0.5 + gate, 0.972]])
          plan2.walls.push([...q.pos(a, 0.96), ...q.pos(z, 0.96)]);
        for (const x of [0.028, 0.972]) plan2.walls.push([...q.pos(x, 0.96), ...q.pos(x, 0.055)]);
        plan2.walls.push([...q.pos(0.028, 0.055), ...q.pos(0.972, 0.055)]);
        if (w >= 32 && d >= 31 && (family === 0 || family === 3 || reception)) {
          for (const x of [0.5 - gate - 0.055, 0.5 + gate + 0.055]) q.roof(x, 0.92, Math.min(7, w * 0.092), Math.min(6, d * 0.066), ordinary, mark, 2, "gatehouse");
        }
      }
    }
    function flankCourt(bounds: OriginalPalaceBounds, forApproach: boolean): OriginalPalaceBounds {
      const q = plot(bounds), [x0, y0, x1, y1] = bounds;
      const core = forApproach ? imperial ? 126 : 94 : imperial ? 157 : 119;
      if (q.w < core + 71 || q.d < 50) return bounds;
      const cut = (q.w - core) / (2 * W2), margin = lane / W2, midY = y0 + (y1 - y0) * (forApproach ? 0.48 : 0.53);
      const left = x0 + cut, right = x1 - cut;
      for (const [a, z, sign] of [[x0, left - margin, -1], [right + margin, x1, 1]]) {
        const rearUse = forApproach ? "office" : sign < 0 ? "office" : "residence";
        functionalWing([a, y0, z, midY - lane / (2 * D)], rearUse);
        functionalWing([a, midY + lane / (2 * D), z, y1 - lane / D], forApproach ? "guard" : sign < 0 ? "guard" : "office");
        const street = sign < 0 ? left - margin * 0.5 : right + margin * 0.5;
        for (const [door2, streetY] of [[midY - lane / (2 * D), midY], [y1 - lane / D, y1]]) {
          paving(F.P((a + z) * 0.5, door2), F.P((a + z) * 0.5, streetY), lane);
          paving(F.P((a + z) * 0.5, streetY), F.P(street, streetY), lane);
        }
        paving(F.P(street, midY), F.P(street, y1), lane);
        paving(F.P(street, y1), F.P((x0 + x1) * 0.5, y1), Math.min(lane, q.d * 0.045));
      }
      return [left, y0, right, y1];
    }
    function commonYard(bounds: OriginalPalaceBounds, use: string): void {
      const q = plot(bounds), { w, d } = q, guard = use === "guard";
      const division = guard ? [0.29, 0.24, 0.34, 0.28, 0.31][form] : [0.39, 0.33, 0.38, 0.3, 0.35][form];
      const apron = guard ? 0.83 : 0.88, hw = Math.min(guard ? 33 : 27, w * 0.38), hd = Math.min(guard ? 14 : 11, d * 0.16);
      const gap = Math.min(0.12, Math.max(3.6, lane * 0.7) / w);
      const wall = (a: number, z: number, u: number, v: number) => plan2.walls.push([...q.pos(a, z), ...q.pos(u, v)]);
      wall(0.035, 0.96, 0.5 - gap, 0.96);
      wall(0.5 + gap, 0.96, 0.965, 0.96);
      wall(0.035, 0.96, 0.035, 0.055);
      wall(0.965, 0.96, 0.965, 0.055);
      wall(0.035, 0.055, 0.965, 0.055);
      q.yard(0.18, division, 0.82, apron, earth3);
      q.way(0.5, 1, 0.5, 0.21 + hd / (2 * d));
      q.roof(0.5, 0.21, hw, hd, guard ? principal : ordinary, guard && east ? 9 : local(2), guard ? 4 : 3, guard ? "guardhouse" : "kitchen");
      if (guard) {
        for (const [a, u] of [[0.08, 0.19], [0.81, 0.92]]) {
          q.range(a, division + 0.05, u, 0.82, "barracks", 6, ordinary, 2);
          q.yard(a, 0.86, u, 0.93, planting);
          const x = (a + u) / 2;
          q.roof(x, 0.17, Math.min(11, w * 0.11), Math.min(11, d * 0.12), ROOF.tower, local(2), 5, "watch");
        }
        q.range(0.24, 0.06, 0.42, 0.114, "armoury", 4);
        q.range(0.58, 0.06, 0.76, 0.114, "armoury", 5);
        q.yard(0.27, division + 0.1, 0.4, 0.66, stone3);
        q.yard(0.6, division + 0.1, 0.73, 0.66, stone3);
      } else {
        q.range(0.075, 0.15, 0.225, 0.85, "store", 2);
        q.range(0.23, 0.73, 0.45, 0.85, "store", 2);
        q.yard(0.23, division + 0.07, 0.4, 0.72, stone3);
        const rows = Math.max(1, Math.min(5, Math.floor(d / 36)));
        for (let j = 0; j < rows; j++) {
          const z = division + 0.07 + j * (0.83 - division) / rows;
          q.range(0.59, z, 0.91, z + Math.min(0.115, 10 / d), "stable", 5 + j);
        }
        q.yard(0.725, 0.075, 0.91, 0.15, planting);
        const oven = Math.min(9, w * 0.105, d * 0.1);
        q.roof(0.83, 0.25, oven, oven, mid ? ROOF.dome : ROOF.hip, local(3), 2, "bakehouse");
      }
      for (const sign of [-1, 1]) {
        const gateW = Math.min(12, w * 0.11), gx = 0.5 + sign * (gap + gateW / (2 * w));
        q.roof(gx, 0.92, gateW, Math.min(8, d * 0.08), east ? ROOF.hip : ordinary, local(guard ? 2 : 1), 3, "gatehouse");
      }
    }
    function apartments(bounds: OriginalPalaceBounds): void {
      const q = plot(bounds), { w, d } = q, axis = [0.47, 0.45, 0.54, 0.5, 0.55][form];
      const cross = [0.49, 0.41, 0.46, 0.54, 0.43][form], hallY = 0.26, rear = 0.065;
      const hw = Math.min(43, w * 0.42), hd = Math.min(16, d * 0.19);
      q.yard(0.18, 0.12, 0.82, 0.89, stone3);
      const side = 0.865;
      q.way(0.5, 1, 0.5, 0.85);
      q.way(0.5, 0.85, side, 0.85);
      q.way(side, 0.85, side, rear);
      q.way(side, rear, 0.5, rear);
      q.way(0.5, rear, 0.5, 0);
      q.way(0.5, 0.85, axis, 0.85);
      q.way(axis, 0.85, axis, hallY + hd / (2 * d));
      q.roof(axis, hallY, hw, hd, principal, east ? form === 1 ? 8 : 9 : mid ? 12 : 10, 4, "residence");
      for (const [a, u] of [[0.1, axis - 0.075], [axis + 0.075, 0.81]]) {
        const cols = Math.max(1, Math.round((u - a) * w / 47));
        for (let j = 0; j < cols; j++) {
          const left = a + (u - a) * j / cols, right = a + (u - a) * (j + 1) / cols;
          const x = (left + right) / 2;
          q.roof(x, cross, Math.min((right - left) * w * 0.86, 34), Math.min(d * 0.1, 12), ordinary, local(j + 2), 3, "household");
          q.yard(left + 0.018, 0.57, right - 0.018, 0.75, planting);
          if (d > 74 && (j + form) % 2 === 0) q.range(left, 0.77, right, 0.82, "gallery", 3, ROOF.shed, 1);
        }
      }
      if (w > 68) {
        q.range(0.07, 0.12, 0.16, 0.34, "household", 7);
        q.range(0.77, 0.12, 0.81, 0.34, "archive", 5);
      }
      const gap = Math.min(0.1, Math.max(3.6, lane * 0.65) / w);
      for (const z of [0.87, 0.1]) {
        for (const [a, u] of [[0.06, 0.5 - gap], [0.5 + gap, 0.83]]) plan2.walls.push([...q.pos(a, z), ...q.pos(u, z)]);
      }
    }
    function functionalWing(bounds: OriginalPalaceBounds, use: string): void {
      if (use === "garden") {
        garden4(bounds);
        return;
      }
      if (use === "forecourt") bounds = flankCourt(bounds, true);
      const q = plot(bounds);
      if (use === "forecourt") {
        const shallow = q.w >= 54 && q.d >= 18 && q.d <= 30;
        const wingX = [0.11, 0.16, 0.1, 0.12, 0.18][form], start = [0.18, 0.23, 0.12, 0.19, 0.29][form], end = [0.81, 0.74, 0.69, 0.79, 0.78][form];
        q.yard(wingX + 0.04, 0.04, 0.96 - wingX, 0.96, stone3);
        q.way(0.5, 0, 0.5, 1);
        for (const x of [wingX, 1 - wingX]) {
          q.range(x - 0.052, start, x + 0.052, end, "gallery", 5);
          if (!shallow && q.w > 32 && q.d > 27) q.roof(x, 0.91, Math.min(10, q.w * 0.14), Math.min(10, q.d * 0.11), principal, ceremonial, 3, "guardhouse");
          if (form === 1 || form === 4) q.yard(x - 0.043, 0.09, x + 0.043, 0.17, planting);
          if (form === 2 || form === 4) q.range(x - 0.071, 0.035, x + 0.071, 0.11, "vestibule", 4, ordinary, 2);
          if (!shallow && form === 3) q.yard(x < 0.5 ? 0.23 : 0.62, 0.27, x < 0.5 ? 0.38 : 0.77, 0.46, earth3);
        }
        // 宽而浅的前庭把值房退到仪道两侧，保留完整的穿堂通道。
        if (shallow) {
          for (const x of [0.33, 0.67]) {
            q.roof(x, 0.73, Math.min(q.w * 0.15, 14), q.d * 0.2, principal, ceremonial, 3, "guardhouse");
            q.yard(x - 0.08, 0.19, x + 0.08, 0.46, planting);
            q.way(x, 0.63, x, 0.54);
            q.way(x, 0.54, 0.5, 0.54);
          }
        } else if (q.w > 40 && q.d > 30) {
          const halfGap = Math.min(0.13, Math.max(4, lane) / q.w), threshold = form === 2 ? 0.48 : 0.51;
          for (const s of [-1, 1]) {
            const gateX = 0.5 + s * (halfGap + 0.075);
            const width = Math.min(q.w * 0.13, 14), depth = Math.min(q.d * 0.105, 11);
            q.roof(gateX, threshold, width, depth, east ? ROOF.hip : mid ? ROOF.dome : ROOF.tower, ceremonial, 4, "gatehouse");
            plan2.walls.push([...q.pos(0.5 + s * halfGap, threshold), ...q.pos(0.5 + s * 0.41, threshold)]);
            q.yard(s < 0 ? 0.22 : 0.63, 0.66, s < 0 ? 0.37 : 0.78, 0.83, planting);
            q.yard(s < 0 ? 0.22 : 0.63, 0.18, s < 0 ? 0.37 : 0.78, 0.38, planting);
          }
        }
        return;
      }
      if (q.w >= 45 && q.d >= 45) {
        if (use === "guard" || use === "service") {
          commonYard(bounds, use);
          return;
        }
        if (use === "residence") {
          apartments(bounds);
          return;
        }
      }
      const nx = Math.max(1, Math.ceil(q.w / 89)), ny = Math.max(1, Math.ceil(q.d / 102));
      const [x0, y0, x1, y1] = bounds, dx = (x1 - x0) / nx, dy = (y1 - y0) / ny;
      const walk = Math.min(lane / 2, dx * W2 * 0.065, dy * D * 0.033), trunk = x0 + walk / W2;
      for (let j = 0; j < ny; j++) {
        const edge = y0 + (j + 1) * dy - walk / D;
        const cut = (k: number) => x0 + (k === 0 || k === nx ? k : k + ((j + k + form) % 3 - 1) * 0.21) * dx;
        const lastDoor = (cut(nx - 1) + x1) * 0.5;
        if (nx > 1 || ny > 1) paving(F.P(trunk, edge), F.P(lastDoor, edge), walk * 2);
        for (let i = 0; i < nx; i++) {
          const s = i + j * nx;
          annex([cut(i) + walk / W2, y0 + j * dy + walk / D, cut(i + 1) - walk / W2, edge], use, (seed % 13 + variant + s) % 23, s);
        }
      }
      if (ny > 1) paving(F.P(trunk, y0 + dy - walk / D), F.P(trunk, y1 - walk / D), walk * 2);
      paving(F.P((x0 + x1) / 2, y1), F.P((x0 + x1) / 2, y1 - walk / D), lane);
      if (use === "residence" && b.estateExit && bounds === whole) {
        const side = x0 + walk / W2, front = y1 - walk / D, rear = y0 + walk / D;
        paving(F.P(0.5, front), F.P(side, front), walk * 2);
        paving(F.P(side, front), F.P(side, rear), walk * 2);
        paving(F.P(side, rear), F.P(0.5, rear), walk * 2);
        paving(F.P(0.5, rear), F.P(0.5, y0), walk * 2);
      }
    }
    function audience(bounds: OriginalPalaceBounds): void {
      bounds = flankCourt(bounds, false);
      const q = plot(bounds), { w, d } = q;
      if (w < 25 || d < 25) {
        const width = Math.min(w * [0.78, 0.69, 0.74, 0.81, 0.72][form], 19);
        const depth = Math.min(d * 0.51, Math.max(3.2, width * 0.57), 10), hallY2 = 0.34;
        q.yard(0.1, 0.45, 0.9, 0.93, stone3);
        q.roof(0.5, hallY2, width, depth, principal, ceremonial, imperial ? 4 : 3, "audience");
        q.way(0.5, 1, 0.5, hallY2 + depth / (2 * d), Math.min(lane, w * 0.22));
        return;
      }
      const broad = Math.min(w * [0.53, 0.46, 0.59, 0.51, 0.55][form], imperial ? 68 : 50), deep = Math.min(d * 0.24, broad * 0.49, imperial ? 28 : 22);
      const level = imperial ? 6 : 5;
      const hallY = (east ? 0.46 : mid ? 0.4 : 0.37) + [0, 0.048, -0.022, 0.03, 0.065][form];
      const hallFront = hallY + deep / (2 * d);
      q.yard(0.18, hallY, 0.82, 0.95, stone3);
      for (const [offset, kind] of east ? [[3, earth3], [1.9, stone3], [0.75, earth3]] : [[1.5, earth3]]) {
        const dx = Math.min(offset, w * 0.023) / w, dy = Math.min(offset, d * 0.022) / d;
        q.yard(0.5 - broad / (2 * w) - dx, hallY - deep / (2 * d) - dy, 0.5 + broad / (2 * w) + dx, hallFront + dy, kind, "terrace");
      }
      if (east && d > 40) {
        for (let step = 0; step < 3; step++) {
          const z = hallFront + (2 + step * 1.1) / d;
          q.yard(0.5 - Math.min(0.11, 6 / w), z, 0.5 + Math.min(0.11, 6 / w), z + 0.75 / d, step % 2 ? earth3 : stone3, "steps");
        }
      }
      q.way(0.5, 1, 0.5, hallFront);
      if (mid && broad >= 21) {
        const dome2 = Math.min(deep, broad * 0.4);
        q.roof(0.5, hallY, dome2, dome2, ROOF.dome, 14, level, "audience");
        const wing3 = (broad - dome2) / 2;
        for (const sign of [-1, 1]) q.roof(0.5 + sign * (dome2 + wing3) / (2 * w), hallY, wing3, deep * 0.77, ROOF.flat, 12, 4, "salon");
      } else q.roof(0.5, hallY, broad, deep, principal, ceremonial, level, "audience");
      const backSize = Math.min(15, w * 0.22, d * 0.13);
      if (east) {
        if (d >= 47) {
          q.roof(0.5, 0.24, backSize, backSize * 0.85, ROOF.hip, ceremonial, level - 1, "council");
          if (imperial || form === 0 || form === 4) q.roof(0.5, 0.112, Math.min(broad * 0.74, w * 0.47), Math.min(14, d * 0.11), ROOF.hip, ceremonial, level - 1, "inner-hall");
        }
        for (const x of [0.16, 0.84]) {
          const wingDepth = Math.min(11, d * 0.12);
          q.range(x - 0.045, Math.max(form === 1 ? 0.62 : 0.54, hallY + wingDepth / (2 * d) + 0.025), x + 0.045, form === 2 ? 0.73 : 0.81, "gallery", 3, ROOF.gable, 2);
          q.roof(x, 0.89, Math.min(w * 0.17, 18), Math.min(d * 0.1, 10), ROOF.hip, ceremonial, 3, "guardhouse");
          q.roof(x, hallY, Math.min(18, w * 0.16, (0.34 * w - broad / 2) * 2 - 1), wingDepth, ROOF.hip, form === 1 ? 9 : ceremonial, 4, "side-hall");
          if (d >= 38) q.roof(x, 0.23, Math.min(12, w * 0.14), Math.min(10, d * 0.12), ROOF.hip, local(2), 3, "archive");
          if (d >= 30) q.roof(x, 0.085, Math.min(8, w * 0.12), Math.min(8, d * 0.105), ROOF.tower, local(2), 4, "watch");
        }
      } else {
        for (const sign of [-1, 1]) {
          const width = Math.min(w * 0.12, mid ? 13 : 17), x = 0.5 + sign * (broad - width) / (2 * w);
          const length = Math.min(d * [0.43, 0.33, 0.46, 0.37, 0.4][form], mid ? 52 : 61);
          q.roof(x, hallFront + length / (2 * d), width, length, mid ? ROOF.flat : ROOF.hip, mid ? 12 : local(4), 3, "gallery");
          if (d > 46) q.roof(0.5 + sign * 0.19, 0.115, Math.min(w * 0.26, 26), Math.min(d * 0.14, 13), ordinary, local(2), 3, sign < 0 ? "council" : "chancery");
        }
      }
      const aisle = east ? 0.035 : 0.125;
      const passage = Math.min(lane, 3.6, w * 0.045, d * 0.031);
      for (const x of [aisle, 1 - aisle]) {
        q.way(x, 0.989, x, 0.014, passage);
        q.way(x, 0.989, 0.5, 0.989, passage);
        q.way(x, 0.014, 0.5, 0.014, passage);
      }
      if (w > 68 && d > 54 && !east) {
        for (const x of [0.061, 0.939])
          q.range(x - 0.025, 0.19, x + 0.025, form === 1 ? 0.46 : 0.39, x < 0.5 ? "archive" : "vestibule", 4);
      }
      if (east && w >= 43 && d >= 37) {
        for (const sign of [-1, 1]) {
          const hole = Math.min(0.1, 5 / w);
          plan2.walls.push([...q.pos(0.5 + sign * hole, 0.93), ...q.pos(0.5 + sign * 0.44, 0.93)]);
          q.roof(0.5 + sign * (hole + 0.057), 0.93, Math.min(w * 0.105, 12), Math.min(d * 0.075, 8), ROOF.hip, ceremonial, 4, "gatehouse");
        }
      }
    }
    if (b.lakesideEntry) {
      const q = plot(whole), axis = east ? form % 2 ? 0.38 : 0.62 : 0.5;
      const pavilionW = Math.min(east ? 18 : mid ? 15 : 20, W2 * (east ? 0.34 : 0.42));
      const pavilionD = Math.min(east ? 10 : mid ? 14 : 11, D * 0.29);
      const hallY = 0.23, door2 = hallY + pavilionD / (2 * D), walk = Math.min(3, D * 0.11);
      q.yard(axis - pavilionW / W2 * 0.58, 0.04, axis + pavilionW / W2 * 0.58, door2 + 0.045, stone3, "terrace");
      q.roof(
        axis,
        hallY,
        pavilionW,
        pavilionD,
        mid ? ROOF.dome : east ? ROOF.hip : ROOF.gable,
        mid ? 14 : east ? 9 : local(6),
        3,
        "pavilion"
      );
      q.way(0.5, 0.96, 0.5, 0.64, walk);
      q.way(0.5, 0.64, axis, 0.64, walk);
      q.way(axis, 0.64, axis, door2, walk);
      if (mid) {
        for (const [a, u] of [[0.07, 0.43], [0.57, 0.93]]) for (const [z, v] of [[0.46, 0.6], [0.7, 0.9]])
          q.yard(a, z, u, v, planting);
        q.way(0.07, 0.64, 0.93, 0.64, walk);
      } else if (east) {
        const side = axis > 0.5 ? 0.19 : 0.81;
        q.yard(side - 0.12, 0.18, side + 0.12, 0.51, planting);
        q.yard(axis > 0.5 ? 0.08 : 0.6, 0.72, axis > 0.5 ? 0.4 : 0.92, 0.9, planting);
        q.yard(axis > 0.5 ? 0.72 : 0.07, 0.52, axis > 0.5 ? 0.93 : 0.28, 0.83, planting);
        if (W2 > 36) {
          q.range(side - 0.1, 0.58, side + 0.1, 0.7, "gallery", 4, ROOF.gable, 2);
          q.way(side + (side < 0.5 ? 0.1 : -0.1), 0.64, 0.5, 0.64, walk);
        }
      } else {
        for (const [a, u] of [[0.09, 0.42], [0.58, 0.91]]) q.yard(a, 0.71, u, 0.9, planting);
        q.way(0.14, 0.64, 0.86, 0.64, walk);
        for (const x of [0.14, 0.86]) {
          q.yard(x - 0.065, 0.21, x + 0.065, 0.41, planting);
          if (W2 > 37) q.roof(x, 0.52, Math.min(9, W2 * 0.14), Math.min(7, D * 0.19), ROOF.hip, local(2), 2, "gallery");
        }
      }
      return plan2;
    }
    if (b.role === "palace-wing") functionalWing(whole, b.estateUse || "office");
    else if (b.estateMember || Math.min(W2, D) < 56) audience(whole);
    else {
      const rear = D > 95 ? 0.35 : 0.29;
      const x = W2 > 115 ? 0.21 : 0;
      audience([x, rear, 1 - x, 1]);
      garden4([x, 0, 1 - x, rear - 0.016]);
      if (x) {
        functionalWing([0.01, 0.02, x - 0.015, 0.65], "residence");
        functionalWing([1 - x + 0.015, 0.02, 0.99, 0.65], "office");
        functionalWing([0.01, 0.66, x - 0.015, 0.96], "guard");
        functionalWing([1 - x + 0.015, 0.66, 0.99, 0.96], "service");
        for (const [u, doorX] of [[x - 7e-3, (x - 5e-3) / 2], [1 - x + 7e-3, 1 - (x - 5e-3) / 2]]) {
          paving(F.P(u, 0.97), F.P(u, 0.03), lane);
          paving(F.P(u, 0.97), F.P(0.5, 0.97), lane);
          for (const z of [0.65, 0.96]) {
            paving(F.P(doorX, z), F.P(doorX, z + 5e-3), lane);
            paving(F.P(doorX, z + 5e-3), F.P(u, z + 5e-3), lane);
          }
        }
      }
      paving(F.P(x, rear - 8e-3), F.P(1 - x, rear - 8e-3), lane);
      paving(F.P(0.5, rear + 0.014 * (1 - rear)), F.P(0.5, rear - 0.02), lane);
    }
    entryLink(b.estateEntry || b.entry);
    if (b.estateExit) {
      entryLink(b.estateExit, true);
      if (b.role !== "palace-wing") paving(F.P(0.5, 0), F.P(0.5, 0.014), lane);
    }
    return plan2;
  }

