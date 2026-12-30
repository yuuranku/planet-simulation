  // 星球推演 · 城市生成器源码/src/harbor-fleet.ts
interface HarborFleetSite {
    half: number;
    wet(x: number, y: number, margin?: number): boolean;
}
interface HarborFleetStrip {
    line: number[];
    reaches: number[];
}
interface HarborFleetDock {
    poly: Float32Array | number[];
    kind?: string;
}
interface HarborFleetPier {
    i: number;
    len: number;
    start: number;
    wp: number;
    x: number;
    y: number;
}
interface HarborFleet {
    site: HarborFleetSite;
    bridges: BerthBridge[];
    docks: HarborFleetDock[];
    line: number[];
    nrm: number[];
    reaches: number[];
    apronBuilt: Uint8Array;
    apron(i: number): number;
    alongBank(i: number): boolean;
    berthLocations: HarborFleetPier[];
    form: string;
    waterKind: number;
    population: number;
    seed: number;
    fishery: number;
    deep: boolean;
}
interface HarborFleetVessel {
    x: number;
    y: number;
    angle: number;
    length: number;
    beam: number;
    kind: number;
}
interface HarborFleetMoorContext {
    site: HarborFleetSite;
    bridges: BerthBridge[];
    docks: HarborFleetDock[];
}
  var BOAT_STRIDE = 6;
  var SKIFF = 0;
  var FERRY = 1;
  var FISHING = 2;
  var LIGHTER = 3;
  var COASTER = 4;
  var dimensions = [
    [5.5, 8.5, 0.23],
    [9, 14, 0.32],
    [9, 16, 0.28],
    [13, 23, 0.23],
    [18, 29, 0.27]
  ];
  var fleets = {
    landing: [SKIFF, FERRY, FERRY, SKIFF, FISHING],
    fishing: [FISHING, FISHING, FISHING, SKIFF, FERRY],
    inland: [LIGHTER, FERRY, LIGHTER, FISHING, SKIFF],
    seaport: [COASTER, LIGHTER, FISHING, COASTER, SKIFF, FERRY],
    cargo: [COASTER, COASTER, LIGHTER, COASTER, LIGHTER, FISHING, SKIFF]
  };
  function withinBerthStrip(h: HarborFleetStrip, i: number, x: number, y: number): boolean {
    const n = h.reaches.length;
    let nearest = Infinity, margin = -Infinity;
    for (let k = Math.max(0, i - 4); k < Math.min(n - 1, i + 4); k++) {
      const ax = h.line[2 * k], ay = h.line[2 * k + 1];
      const dx = h.line[2 * k + 2] - ax, dy = h.line[2 * k + 3] - ay;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const ox = x - ax - t * dx, oy = y - ay - t * dy, d2 = ox * ox + oy * oy;
      if (d2 >= nearest) continue;
      nearest = d2;
      const reach = h.reaches[k] + t * (h.reaches[k + 1] - h.reaches[k]);
      margin = reach - Math.sqrt(d2);
    }
    return margin >= 0.35;
  }
  function moor(h: HarborFleetMoorContext, boats: number[], moorings: number[][], v: HarborFleetVessel, inside: (px: number, py: number) => boolean): boolean {
    const { x, y, angle, length, beam, kind } = v, tx = Math.cos(angle), ty = Math.sin(angle);
    const hull = hullBounds(x, y, tx, ty, length, beam);
    if (!clearOfBridge(hull, h.bridges) || h.docks.some((d) => satDepth(d.poly, hull) > 0)) return false;
    const berth = hullBounds(x, y, tx, ty, length + 2, beam + 1.2);
    if (moorings.some((other) => satDepth(other, berth) > 0)) return false;
    const sections = Math.ceil(length / 4);
    for (let k = 0; k <= sections; k++) {
      const offset = length * (k / sections - 0.5);
      for (const across of [-beam / 2, 0, beam / 2]) {
        const px = x + tx * offset - ty * across, py = y + ty * offset + tx * across;
        if (!h.site.wet(px, py, -0.35) || !inside(px, py)) return false;
      }
    }
    boats.push(x, y, angle, length, beam, kind);
    moorings.push(berth);
    return true;
  }
  function planHarborFleet(h: HarborFleet): number[] {
    const random = rng(hash32(h.seed, "moored-vessels"));
    const boats: number[] = [], moorings: number[][] = [];
    const n = h.reaches.length;
    // Prefer seagoing vessels at the long freight piers, leaving shallower
    // slips for fishing and ferry boats. All candidates still pass moor().
    const sea = h.waterKind === 1;
    const busy = h.deep && h.population >= 8000;
    const limit = Math.min(38, Math.max(1, Math.ceil(Math.sqrt(h.population) / (busy ? 9 : 12))));
    function tryMoor(i: number, pier: HarborFleetPier | undefined, side: number = 1) {
      const cargo = pier && pier.wp >= 6 && pier.len - pier.start >= 23;
      const profile = h.form === "landing" ? fleets.landing :
        !sea ? h.population >= 4600 ? fleets.inland : fleets.landing :
        cargo && (busy || h.population >= 11000) ? fleets.cargo :
        h.fishery >= 5 || h.population < 8000 ? fleets.fishing : fleets.seaport;
      const nx = h.nrm[i * 2], ny = h.nrm[i * 2 + 1];
      const tx = pier ? nx : -ny, ty = pier ? ny : nx;
      const berthGap = 0.7 + random() * 0.45;
      const begin = random.int(profile.length);
      const tried = /* @__PURE__ */ new Set<number>();
      for (let j = 0; j < profile.length; j++) {
        const kind = profile[(begin + j) % profile.length];
        if (tried.has(kind)) continue;
        tried.add(kind);
        const [minLength, maxLength, ratio] = dimensions[kind];
        const available = pier ? pier.len - Math.max(pier.start, h.apron(i)) - 2.5 : maxLength;
        const top = Math.min(maxLength, available);
        if (top < minLength) continue;
        const length = minLength + random() * (top - minLength);
        const beam = length * ratio * (0.94 + 0.12 * random());
        let x: number, y: number;
        if (pier) {
          const room = Math.max(0, available - length);
          const offset = pier.len - 1.25 - length / 2 - random() * room;
          const cross = side * (pier.wp / 2 + beam / 2 + berthGap);
          x = pier.x + nx * offset - ny * cross;
          y = pier.y + ny * offset + nx * cross;
        } else {
          const run = Math.max(1, Math.ceil(length / 20));
          let frontage = i >= run && i + run < n;
          for (let k = i - run; frontage && k < i + run; k++) frontage = !!h.apronBuilt[k];
          if (!frontage) continue;
          const offset = h.apron(i) + beam / 2 + berthGap;
          x = h.line[i * 2] + nx * offset;
          y = h.line[i * 2 + 1] + ny * offset;
        }
        const angle = Math.atan2(ty, tx) + (random() < 0.5 ? 0 : Math.PI);
        if (moor(h, boats, moorings, { x, y, angle, length, beam, kind }, (px, py) => withinBerthStrip(h, i, px, py))) return;
      }
    }
    const berths: { i: number; pier?: HarborFleetPier; side?: number }[] = [];
    for (const pier of h.berthLocations) {
      if (h.alongBank(pier.i)) continue;
      berths.push({ i: pier.i, pier, side: 1 }, { i: pier.i, pier, side: -1 });
    }
    for (let i = 1; i < n - 1; i++) {
      if (!h.apronBuilt[i - 1] || !h.apronBuilt[i]) continue;
      berths.push({ i });
      i += h.alongBank(i) ? 1 + random.int(3) : 3 + random.int(4);
    }
    for (let k = berths.length - 1; k > 0; k--) {
      const j = random.int(k + 1);
      [berths[k], berths[j]] = [berths[j], berths[k]];
    }
    berths.sort((a, b) => Number(!!b.pier) - Number(!!a.pier));
    for (const b of berths) {
      if (boats.length / BOAT_STRIDE >= limit) break;
      tryMoor(b.i, b.pier, b.side);
    }
    return boats;
  }
  function planLandingFleet(site: HarborFleetSite, docks: HarborFleetDock[], bridges: BerthBridge[], seed: number): number[] {
    const random = rng(hash32(seed, "ferry-landings"));
    const boats: number[] = [], moorings: number[][] = [];
    for (const dock of docks) {
      const q = dock.poly;
      const rx = (q[0] + q[6]) / 2, ry = (q[1] + q[7]) / 2;
      const dx = (q[2] + q[4]) / 2 - rx, dy = (q[3] + q[5]) / 2 - ry;
      const span = Math.hypot(dx, dy);
      if (span < 4) continue;
      const nx = dx / span, ny = dy / span, tx = -ny, ty = nx;
      const width = Math.hypot(q[6] - q[0], q[7] - q[1]);
      const line: number[] = [], reaches: number[] = [];
      for (let k = -3; k <= 3; k++) {
        const ax = rx + tx * k * 10, ay = ry + ty * k * 10;
        let d = -20;
        while (d < 25 && !site.wet(ax + nx * d, ay + ny * d)) d++;
        const x = ax + nx * d, y = ay + ny * d;
        line.push(x, y);
        reaches.push(d === -20 || d >= 25 ? 0 : berthReach(site, x, y, nx, ny));
      }
      const first = random() < 0.5 ? 1 : -1;
      const kinds = random() < 0.65 ? [FERRY, SKIFF] : [SKIFF, FERRY];
      for (const kind of kinds) {
        const [min, max, ratio] = dimensions[kind], length = min + random() * (max - min);
        const beam = length * ratio;
        const at2 = Math.min(span - 1.1, Math.max(4.8, span * 0.7));
        let moored = false;
        for (const side of [first, -first]) {
          const along = side * (width / 2 + length / 2 + 0.6);
          const x = rx + tx * along + nx * at2, y = ry + ty * along + ny * at2;
          const angle = Math.atan2(-side * ty, -side * tx);
          moored = moor(
            { site, bridges, docks },
            boats,
            moorings,
            { x, y, angle, length, beam, kind },
            (px: number, py: number) => withinBerthStrip({ line, reaches }, 3, px, py)
          );
          if (moored) break;
        }
        if (moored) break;
      }
    }
    return boats;
  }

