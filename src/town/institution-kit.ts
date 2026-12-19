  // 星球推演 · 城市生成器源码/src/institution-kit.ts
  function pathQuad(a: number[], b: number[], w: number, overlap: number = 0): number[] | null {
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    if (length < 0.1) return null;
    const ox = dx / length * overlap, oy = dy / length * overlap, nx = -dy / length * w, ny = dx / length * w;
    return [
      a[0] - ox - nx,
      a[1] - oy - ny,
      b[0] + ox - nx,
      b[1] + oy - ny,
      b[0] + ox + nx,
      b[1] + oy + ny,
      a[0] - ox + nx,
      a[1] - oy + ny
    ];
  }
  var YARDS: Record<string, number> = { stone: 5, earth: 7, lawn: 2, garden: 6, water: 4 };
  function roofStyle(form: string, { culture, wood }: any): any {
    const mid = culture === "mideast";
    const main = culture === "east" ? wood ? 3 : 8 : mid ? 12 : wood ? 2 : 10;
    const wing3 = wood ? 3 : culture === "east" ? 0 : mid ? 12 : 1;
    switch (form) {
      case "hall":
        return [mid ? ROOF.flat : ROOF.hip, main];
      case "wing":
        return [mid ? ROOF.flat : ROOF.gable, wing3];
      case "tower":
        return [ROOF.tower, mid ? 12 : wood ? 3 : 15];
      case "dome":
        return [ROOF.dome, mid ? 14 : 11];
      case "flat":
        return [ROOF.flat, mid ? 12 : main];
      case "shed":
        return [mid ? ROOF.flat : ROOF.shed, wing3];
    }
  }
  function scoreKit(variant: any, frame: any, terrain: string): number {
    const minW = variant.minWidth ?? 0, minD = variant.minDepth ?? 0;
    const deficit = Math.max(0, minW - frame.W) / Math.max(minW, 1) + Math.max(0, minD - frame.D) / Math.max(minD, 1);
    const aspect = frame.W / frame.D, target = variant.aspect === "wide" ? 1.55 : variant.aspect === "deep" ? 0.68 : 1;
    const formFit = variant.aspect ? 0.14 - Math.min(0.22, Math.abs(Math.log(aspect / target)) * 0.18) : 0;
    return (deficit > 0 ? -1.2 - deficit * 2 : 0) + formFit + (variant.terrain?.includes(terrain) ? 0.29 : 0);
  }
  function narrowInstitution(variant: any, frame: any, footprint2: any, appearance: any) {
    const wide = frame.W > frame.D, long = Math.max(frame.W, frame.D), short = Math.min(frame.W, frame.D);
    const context = { ...appearance, width: 64, depth: 56 };
    const plans2: any[] = [];
    const surfaces: any[] = [];
    variant.build({
      roof(l: number, t: number, r: number, b: number, form: string, height: number = 2) {
        const w = (r - l) * context.width, d = (b - t) * context.depth;
        plans2.push({ form, height, at: wide ? (l + r) / 2 : (t + b) / 2, length: Math.max(w, d), depth: Math.min(w, d) });
      },
      court(_l: number, _t: number, _r: number, _b: number, surface: string) {
        surfaces.push(surface === "terrace" || surface === "steps" ? "stone" : surface);
      },
      wall() {
      },
      path() {
      }
    }, context);
    const roofs: any[] = [], yards: any[] = [];
    const rect = (a: number, b: number, c: number, d: number) => wide ? frame.R(a / long, b / long, c / short, d / short) : frame.R(c / short, d / short, a / long, b / long);
    const fits2 = (q: any) => q.every((v: number, i: number) => i % 2 || pointInPoly(v, q[i + 1], footprint2));
    const yard = (a: number, b: number, c: number, d: number, kind: number, surface?: string) => {
      if (b - a < 1 || d - c < 1) return;
      const poly = rect(a, b, c, d);
      if (fits2(poly)) yards.push({ poly, kind, surface: appearance.civicGround ? surface : void 0 });
    };
    const schedule = plans2.sort((a, b) => b.height - a.height || b.length - a.length).slice(0, Math.max(1, Math.floor((long - 4) / 18))).sort((a, b) => a.at - b.at);
    const occupied: any[] = [];
    const count = schedule.length, allowance = short - 4.4;
    const slot = (long - 5) / Math.max(1, count), phase = (appearance.seed >>> 15 & 7) / 7 - 0.5;
    for (const [i, plan2] of schedule.entries()) {
      const round = plan2.form === "tower" || plan2.form === "dome", hall3 = plan2.form === "hall";
      const minDepth = round ? 5.2 : hall3 ? 6.4 : plan2.form === "shed" ? 3.5 : 5;
      const d = Math.min(allowance, Math.max(minDepth, Math.min(plan2.depth, hall3 ? 13 : 10)));
      if (d < minDepth) continue;
      const span = round ? d * Math.min(1.4, Math.max(1, plan2.length / Math.max(1, plan2.depth))) : Math.min(d * 3.8, hall3 ? 34 : 24, Math.max(hall3 ? 15 : 8, plan2.length));
      const length = Math.min(slot - 4, span), center = 2.5 + slot * (i + 0.5) + phase * Math.min(4, (slot - length) * 0.4);
      const near = short - 3.4, far = Math.max(1, near - d);
      const start = center - length / 2, end = center + length / 2;
      const poly = rect(start, end, far, near);
      if (!fits2(poly)) continue;
      const [kind, tone] = roofStyle(plan2.form, context);
      roofs.push({
        poly: area(poly) > 0 ? poly : [poly[6], poly[7], poly[4], poly[5], poly[2], poly[3], poly[0], poly[1]],
        kind,
        tone,
        height: plan2.height,
        axis: wide ? 0 : 1
      });
      occupied.push([start, end]);
      yard(center - 1.25, center + 1.25, near, short - 0.8, YARDS['stone'], "walk");
    }
    let since = 0, section = 0;
    for (const [start, end] of [...occupied, [long, long]]) {
      const length = start - since, courts = Math.ceil(length / 35), step = length / courts;
      for (let i = 0; i < courts && step >= 5; i++) {
        const from = since + i * step, inset = Math.max(1.1, (step - 22) * 0.5);
        const surface = surfaces[section++ % surfaces.length] ?? "garden";
        yard(from + inset, from + step - inset, 1.6, short - 3.9, YARDS[surface]);
      }
      since = end;
    }
    yard(1.3, long - 1.3, short - 2.9, short - 0.8, YARDS['stone'], "walk");
    if (appearance.estateEntry) {
      const end = wide ? frame.P(0.5, 1 - 1.7 / short) : frame.P(1 - 1.7 / short, 1 - 1.7 / long);
      const q = pathQuad(Array.from(appearance.estateEntry), end, 1.2, 0.28);
      if (q && !roofs.some((r) => polysOverlap(q, r.poly))) yards.push({ poly: q, kind: YARDS['stone'], estateLink: true });
    }
    return { roofs, yards, walls: [] };
  }
  function buildInstitutionKit(variant: any, frame: any, footprint2: any, appearance: any): any {
    if (Math.max(frame.W, frame.D) > Math.min(frame.W, frame.D) * 3.2) return narrowInstitution(variant, frame, footprint2, appearance);
    const context = { ...appearance, width: frame.W, depth: frame.D };
    const roofs: any[] = [], yards: any[] = [], walls: any[] = [];
    const rect = (l: number, t: number, r: number, b: number) => frame.R(l, r, t, b);
    const fits2 = (q: any) => q.every((v: number, i: number) => i % 2 || pointInPoly(v, q[i + 1], footprint2));
    const paths: any[] = [];
    const hasRoof = (q: any) => roofs.some((r: any) => polysOverlap(q, r.poly));
    const builder = {
      roof(l: number, t: number, r: number, b: number, form: string, height: number = 2, axis: number = 0) {
        if ((r - l) * frame.W < 1.6 || (b - t) * frame.D < 1.6) return;
        const q = rect(l, t, r, b);
        if (!fits2(q) || hasRoof(q)) return;
        const [kind, tone] = roofStyle(form, context);
        const poly = area(q) > 0 ? q : [q[6], q[7], q[4], q[5], q[2], q[3], q[0], q[1]];
        roofs.push({ poly, kind, tone, height, axis });
      },
      court(l: number, t: number, r: number, b: number, surface: string) {
        if (r <= l || b <= t) return;
        const q = rect(l, t, r, b);
        if (!fits2(q)) return;
        const raised = surface === "terrace" || surface === "steps";
        yards.push({ poly: q, kind: raised ? YARDS['stone'] : YARDS[surface], surface: raised ? surface : void 0 });
      },
      wall(u0: number, v0: number, u1: number, v1: number) {
        const a = frame.P(u0, v0), b = frame.P(u1, v1);
        if (pointInPoly(a[0], a[1], footprint2) && pointInPoly(b[0], b[1], footprint2))
          walls.push([...a, ...b]);
      },
      path(u0: number, v0: number, u1: number, v1: number, width: number = 3) {
        const a = frame.P(u0, v0), b = frame.P(u1, v1);
        const entry = v0 > 0.95;
        const span = appearance.civicGround && entry ? Math.max(width, 3.1) : width;
        const half = Math.min(span, frame.W * 0.14, frame.D * 0.14) / 2;
        const lip = appearance.civicGround ? Math.min(.36, half * .32) : appearance.estateEntry ? .25 : 0;
        const poly = pathQuad(a, b, half, lip);
        if (poly && fits2(poly)) paths.push({ poly, a, b, entry, half });
      }
    };
    if (appearance.mainPalace) builder.court(0.035, 0.055, 0.965, 0.955, "earth");
    variant.build(builder, context);
    if (appearance.mainPalace) {
      for (const roof2 of roofs.filter((r) => r.height >= 4)) {
        const q = roof2.poly, ux = q[2] - q[0], uy = q[3] - q[1], vx = q[6] - q[0], vy = q[7] - q[1];
        const a = Math.hypot(ux, uy), b = Math.hypot(vx, vy);
        for (const [step, kind] of [[2.2, 3], [1.05, YARDS['stone']]]) {
          const dx = ux / a * step, dy = uy / a * step, ex = vx / b * step, ey = vy / b * step;
          const base = [
            q[0] - dx - ex,
            q[1] - dy - ey,
            q[2] + dx - ex,
            q[3] + dy - ey,
            q[4] + dx + ex,
            q[5] + dy + ey,
            q[6] - dx + ex,
            q[7] - dy + ey
          ];
          if (fits2(base)) yards.push({ poly: base, kind });
        }
      }
    }
    const clear = paths.filter((p) => !hasRoof(p.poly));
    if (appearance.estateEntry) {
      const from: any[] = Array.from(appearance.estateEntry), connected: any[] = [];
      const entries = clear.filter((p) => p.entry).sort((x, y) => Math.hypot(x.a[0] - from[0], x.a[1] - from[1]) - Math.hypot(y.a[0] - from[0], y.a[1] - from[1]));
      for (const entry of entries) {
        const link = pathQuad(from, entry.a, entry.half, 0.35);
        if (link && hasRoof(link)) continue;
        if (link) yards.push({ poly: link, kind: YARDS['stone'], estateLink: true });
        connected.push(entry);
        break;
      }
      for (let i = 0; i < connected.length; i++) {
        const path = connected[i];
        for (const next of clear) if (!connected.includes(next) && polysOverlap(path.poly, next.poly)) connected.push(next);
      }
      for (const p of connected) yards.push({ poly: p.poly, kind: YARDS['stone'] });
    } else for (const p of clear) yards.push({ poly: p.poly, kind: YARDS['stone'], surface: appearance.civicGround ? "walk" : void 0 });
    if (frame.W >= 31 && frame.D >= 38 && roofs.length) {
      const side = (context.seed & 1) === 0 ? 0.12 : 0.79, rear = (context.seed & 2) === 0 ? 0.18 : 0.6;
      const plot = rect(side, rear, side + 0.09, rear + 0.15);
      if (fits2(plot) && !hasRoof(plot) && !yards.some((y) => polysOverlap(y.poly, plot))) {
        if ((context.seed & 4) === 0) builder.court(side, rear, side + 0.09, rear + 0.15, "garden");
        else builder.roof(side, rear, side + 0.09, rear + 0.15, "shed", 1, 1);
      }
    }
    return { roofs, yards, walls, walks: appearance.civicGround ? paths : void 0 };
  }

