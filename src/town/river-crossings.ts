  // 星球推演 · 城市生成器源码/src/river-crossings.ts
interface RiverCrossingHit {
    t: number;
    x: number;
    y: number;
    tx: number;
    ty: number;
    w: number;
}
interface RiverCrossingSite {
    riverCrossings(ax: number, ay: number, bx: number, by: number): RiverCrossingHit[];
    wet(x: number, y: number): boolean;
    seaAt(x: number, y: number): boolean;
    [key: string]: any;
}
interface LandingGate {
    x: number;
    y: number;
    ox: number;
    oy: number;
    depart?: number;
    waterfront?: boolean;
    w?: number;
}
interface LandingFort {
    wall: string;
    gates: LandingGate[];
    wings: number[][];
    ring: number[];
    wallW: number;
    features: Record<string, unknown>[];
    hasMainWall(x: number, y: number, w: number): boolean;
    inside(x: number, y: number): boolean;
}
interface FerryDock {
    poly: number[];
    kind: string;
    [key: string]: any;
}
interface FerryBridge {
    x: number;
    y: number;
    [key: string]: any;
}
  function avenueCrossing(site: RiverCrossingSite, a: number[], b: number[], maxSpan: number, roadWidth: number): { a: number[]; b: number[]; x: number; y: number; w: number } | null {
    const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    if (length < 6 || length > maxSpan + 2 * roadWidth + 16) return null;
    const hits = site.riverCrossings(a[0], a[1], b[0], b[1]);
    const hit = hits[0];
    if (!hit || hits.some((h) => Math.hypot(h.x - hit.x, h.y - hit.y) > 3) || Math.abs(dx * hit.ty - dy * hit.tx) < length * 0.5) return null;
    if (!bridgeAvoidsOpenWater(site as any, ...(a as [number, number]), ...(b as [number, number]))) return null;
    let wetLength = 0, leftChannel = false;
    const steps2 = Math.ceil(length / 2);
    for (let i = 0; i < steps2; i++) {
      const t = (i + 0.5) / steps2, x = a[0] + t * dx, y = a[1] + t * dy;
      if (site.wet(x, y)) {
        if (leftChannel) return null;
        wetLength += length / steps2;
      } else if (wetLength) leftChannel = true;
    }
    return wetLength > 0 && wetLength <= maxSpan ? { a, b, x: hit.x, y: hit.y, w: wetLength } : null;
  }
  function landingAccess(fort: LandingFort | null | undefined, ax: number, ay: number, bx: number, by: number): boolean | { x: number; y: number; ox: number; oy: number; waterfront: boolean } {
    if (!fort || fort.wall === "open") return true;
    const dx = bx - ax, dy = by - ay, length = Math.hypot(dx, dy);
    for (const gate of fort.gates) {
      if (!gate.depart) continue;
      const gx = ax - gate.x, gy = ay - gate.y, forward = gx * gate.ox + gy * gate.oy;
      if (forward >= -1 && forward < gate.depart && Math.abs(gx * gate.oy - gy * gate.ox) < 3 && Math.abs(dx * gate.oy - dy * gate.ox) > length * 0.15) return false;
    }
    for (const wing3 of fort.wings) for (let i = 2; i < wing3.length; i += 2)
      if (segX(ax, ay, bx, by, wing3[i - 2], wing3[i - 1], wing3[i], wing3[i + 1], 0)) return false;
    let found: boolean | { x: number; y: number; ox: number; oy: number; waterfront: boolean } = true, crossed = false;
    const ring = fort.ring;
    for (let i = 2; i < ring.length; i += 2) {
      const sx = ring[i - 2], sy = ring[i - 1], tx = ring[i] - sx, ty = ring[i + 1] - sy;
      const hit = segX(ax, ay, bx, by, sx, sy, ring[i], ring[i + 1], 0);
      if (!hit) continue;
      const t = hit[0], x = ax + dx * t, y = ay + dy * t;
      if (crossed) return false;
      crossed = true;
      if (fort.gates.some((g) => Math.hypot(g.x - x, g.y - y) <= fort.wallW * (g.waterfront ? 0.25 : 0.35) && Math.abs((dx * g.ox + dy * g.oy) / length) >= 0.65)) continue;
      if (fort.wall === "rect" || fort.gates.some((g) => g.waterfront || Math.hypot(g.x - x, g.y - y) < 65) || !fort.hasMainWall(x, y, fort.wallW * 0.8) || !fort.inside(ax, ay) || fort.inside(bx, by) || (1 - t) * length < fort.wallW * 0.5 + 2 || Math.abs(dx * ty - dy * tx) < length * Math.hypot(tx, ty) * 0.65) return false;
      const tl = Math.hypot(tx, ty) || 1;
      let ox = ty / tl, oy = -tx / tl;
      if (fort.inside(x + ox * 6, y + oy * 6)) {
        ox = -ox;
        oy = -oy;
      }
      found = { x, y, ox, oy, waterfront: true };
    }
    return found;
  }
  function installSideGate(fort: LandingFort, gate: LandingGate): void {
    fort.gates.push(gate);
    fort.features.push({ kind: "gatehouse", x: gate.x, y: gate.y, s: fort.wallW * 1.6, main: false, ang: Math.atan2(gate.oy, gate.ox) });
  }
  function ferryLanding(site: RiverCrossingSite, docks: FerryDock[], bridges: FerryBridge[]): number {
    const piers: { x: number; y: number; dx: number; dy: number; index: number }[] = docks.flatMap(({ poly, kind }, index) => {
      if (!kind.endsWith("-river")) return [];
      const x = (poly[2] + poly[4]) / 2, y = (poly[3] + poly[5]) / 2;
      const dx = x - (poly[0] + poly[6]) / 2, dy = y - (poly[1] + poly[7]) / 2;
      const length = Math.hypot(dx, dy);
      return length ? [{ x, y, dx: dx / length, dy: dy / length, index }] : [];
    });
    for (let i = 0; i < piers.length; i++) for (let j = i + 1; j < piers.length; j++) {
      const a = piers[i], b = piers[j], dx = b.x - a.x, dy = b.y - a.y, span = Math.hypot(dx, dy);
      if (span < 6 || span > 400 || a.dx * dx + a.dy * dy < span * 0.65 || b.dx * dx + b.dy * dy > -span * 0.65) continue;
      const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
      if (bridges.some((bridge) => Math.hypot(bridge.x - cx, bridge.y - cy) < Math.max(150, span * 1.5)) || !site.riverCrossings(a.x, a.y, b.x, b.y).length) continue;
      const samples = Math.ceil(span / 3);
      let openWater = true;
      for (let k = 0; k <= samples; k++) {
        const x = a.x + dx * k / samples, y = a.y + dy * k / samples;
        if (!site.wet(x, y) || site.seaAt(x, y)) {
          openWater = false;
          break;
        }
      }
      if (openWater) return a.index;
    }
    return -1;
  }
