  // 星球推演 · 城市生成器源码/src/archipelago-shelf.js
  var clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
  function shelfCrest(input: any, k: number, offsets: any[]) {
    const z = input.elevation[k];
    let best = 0, axis = 0;
    for (const offset of offsets) {
      const a = k + offset.index, b = k - offset.index;
      if (input.waterKind[a] !== 1 || input.waterKind[b] !== 1) continue;
      const relief = z - Math.max(input.elevation[a], input.elevation[b]);
      if (relief > best) {
        best = relief;
        axis = offset.angle + Math.PI / 2;
      }
    }
    return best > Math.max(3e-3, -z * 9e-3) ? { relief: best, axis } : null;
  }
  function exposeArchipelagoShelf(input: any, fine: any, seaLandDistance: any, channels: any[], seed: any) {
    if (!input.region?.archipelago) return 0;
    const { n, cell, half } = input.frame;
    const { nf, cf, dem, kind, level, creekDistance } = fine;
    const depthLimit = clamp(2 + (input.region.relief || 0) * 0.045, 2, 12);
    const support = Math.max(2, Math.round(400 / cell)), offsets: { index: number; angle: number }[] = [];
    for (let a = 0; a < 16; a++) {
      const angle = a * Math.PI / 16;
      offsets.push({ index: Math.round(support * Math.sin(angle)) * n + Math.round(support * Math.cos(angle)), angle });
    }
    let approach2 = Infinity, nx = 0, ny = 0;
    for (let k = 0; k < n * n; k++) {
      if (input.waterKind[k] !== 1) continue;
      const x = k % n * cell - half, y = Math.floor(k / n) * cell - half, r = Math.hypot(x, y);
      if (r > 0 && r < approach2) {
        approach2 = r;
        nx = x / r;
        ny = y / r;
      }
    }
    const candidates: any[] = [], stride = Math.max(1, Math.round(40 / cell));
    for (let j = support; j < n - support; j += stride) for (let i = support; i < n - support; i += stride) {
      const k = j * n + i, bed = input.elevation[k], offshore = seaLandDistance[k];
      if (input.waterKind[k] !== 1 || bed > 0 || bed < -depthLimit || offshore < 130 || offshore > 950) continue;
      const ridge = shelfCrest(input, k, offsets);
      if (!ridge) continue;
      const x = i * cell - half, y = j * cell - half;
      const length = clamp(50 + offshore * 0.1 + Math.min(24, ridge.relief * 10), 55, 140);
      const width = length * clamp(0.46 + ridge.relief * 0.09, 0.46, 0.7);
      if (x * nx + y * ny > 0 && Math.abs(nx * y - ny * x) < length + 150) continue;
      if (channels.some((channel: any) => channel.line.near(x, y, length + 180 + channel.w * 3))) continue;
      candidates.push({
        x,
        y,
        length,
        width,
        axis: ridge.axis,
        score: ridge.relief / (0.3 - bed),
        height: clamp(0.8 - bed * 0.13 + ridge.relief * 1.8, 0.8, 4.5)
      });
    }
    candidates.sort((a, b) => b.score - a.score);
    const noise = noise2(hash32(seed, "shelf-crest")), accepted: any[] = [];
    for (const c of candidates) {
      if (accepted.some((p) => Math.hypot(p.x - c.x, p.y - c.y) < 3 * (p.length + c.length))) continue;
      const guard = c.length + Math.max(90, cell * 4);
      if (Math.max(Math.abs(c.x), Math.abs(c.y)) + guard >= half) continue;
      const bounds = (r: number) => [
        Math.floor((c.x - r + half) / cf),
        Math.ceil((c.x + r + half) / cf),
        Math.floor((c.y - r + half) / cf),
        Math.ceil((c.y + r + half) / cf)
      ];
      const [x0, x1, y0, y1] = bounds(guard);
      let clear = true;
      for (let j = y0; j <= y1 && clear; j++) for (let i = x0; i <= x1; i++) {
        const dx = i * cf - half - c.x, dy = j * cf - half - c.y, k = j * nf + i;
        if (dx * dx + dy * dy > guard * guard) continue;
        const ck = Math.round(j * cf / cell) * n + Math.round(i * cf / cell);
        if (kind[k] !== 1 || level[k] !== 0 || dem[k] >= 0 || creekDistance[k] < 50 || input.waterKind[ck] !== 1 || dx * dx + dy * dy <= c.length * c.length && input.elevation[ck] < -depthLimit) {
          clear = false;
          break;
        }
      }
      if (!clear) continue;
      const cos = Math.cos(c.axis), sin = Math.sin(c.axis);
      const [bx, ex, by, ey] = bounds(c.length);
      for (let j = by; j <= ey; j++) for (let i = bx; i <= ex; i++) {
        const x = i * cf - half, y = j * cf - half, dx = x - c.x, dy = y - c.y, k = j * nf + i;
        const u = (dx * cos + dy * sin) / c.length, v = (-dx * sin + dy * cos) / c.width;
        const bend = 0.14 * Math.sin(u * 3.8) + 0.1 * noise(x / 70, y / 70);
        const r = Math.max(Math.hypot(dx, dy) / c.length, Math.hypot(u, v + bend) * (1 + 0.16 * noise(x / 47 + 8, y / 47 - 3)));
        if (r >= 1) continue;
        if (r < 0.55) {
          dem[k] = c.height * (1 - (r / 0.55) ** 2);
          kind[k] = 0;
          level[k] = -1e9;
        } else {
          const t = (r - 0.55) / 0.45;
          dem[k] *= t * t * (3 - 2 * t);
        }
      }
      accepted.push(c);
      if (accepted.length === 3) break;
    }
    return accepted.length;
  }
  function dressCoast(_input: unknown, fine: {
    nf: number; cf: number; dem: Float32Array; kind: Uint8Array; level: Float32Array;
  }, channels: { line: InstanceType<typeof LfLine>; w: number }[], seed: number, builtR: number, rough: number) {
    const { nf, cf, dem, kind, level } = fine, NF = nf * nf, half = (nf - 1) * cf / 2;
    const XF = (i: number) => -half + i * cf;
    const water = (k: number) => level[k] > -1e8 && dem[k] < level[k];
    const sea = new Uint8Array(NF), dry = new Uint8Array(NF), bigLake = new Uint8Array(NF);
    let seaN = 0, lakeN = 0;
    for (let k = 0; k < NF; k++) {
      if (!water(k)) dry[k] = 1;
      else if (kind[k] === 1) {
        sea[k] = 1;
        seaN++;
      } else if (kind[k] === 2) {
        bigLake[k] = 1;
        lakeN++;
      }
    }
    const open = seaN > NF * 0.02 ? sea : lakeN > NF * 0.06 ? bigLake : null;
    if (!open) return null;
    const isSea = open === sea;
    const dLand = lfDist(dry, nf, nf, cf);
    const R = rng(hash32(seed, "coast-dress")), nz = noise2(hash32(seed, "coast-dress-shape"));
    // 粗格陆地占比：岬角处小于一半
    const cs = Math.max(2, Math.round(40 / cf)), cn = Math.ceil(nf / cs), frac = new Float32Array(cn * cn);
    for (let j = 0; j < cn; j++) for (let i = 0; i < cn; i++) frac[j * cn + i] = dry[Math.min(nf - 1, j * cs) * nf + Math.min(nf - 1, i * cs)];
    const rad = Math.max(1, Math.round(260 / (cs * cf)));
    let F = frac;
    for (const axis of [1, cn]) {
      const o = new Float32Array(cn * cn);
      for (let j = 0; j < cn; j++) for (let i = 0; i < cn; i++) {
        let s = 0, c = 0;
        for (let d = -rad; d <= rad; d++) {
          const ii = axis === 1 ? i + d : i, jj = axis === 1 ? j : j + d;
          if (ii < 0 || jj < 0 || ii >= cn || jj >= cn) continue;
          s += F[jj * cn + ii];
          c++;
        }
        o[j * cn + i] = s / c;
      }
      F = o;
    }
    const landFrac = (x: number, y: number) => F[Math.min(cn - 1, Math.max(0, Math.round((y + half) / (cs * cf)))) * cn + Math.min(cn - 1, Math.max(0, Math.round((x + half) / (cs * cf))))];
    const at = (x: number, y: number) => Math.min(nf - 1, Math.max(0, Math.round((y + half) / cf))) * nf + Math.min(nf - 1, Math.max(0, Math.round((x + half) / cf)));
    let ax = 0, ay = 0, best = Infinity;
    for (let k = 0; k < NF; k += 5) if (open[k]) {
      const x = XF(k % nf), y = XF(k / nf | 0), d = x * x + y * y;
      if (d < best) {
        best = d;
        ax = x;
        ay = y;
      }
    }
    const al = Math.hypot(ax, ay) || 1;
    ax /= al;
    ay /= al;
    // 港口一侧：城心到最近水面的方向两旁留出航道
    const harborClear = (x: number, y: number, extra: number) => {
      const r = Math.hypot(x, y);
      if (r < builtR + extra) return false;
      const along = x * ax + y * ay, cross = Math.abs(x * ay - y * ax);
      return !(along > 0 && cross < builtR * 0.9 + 700 && r < builtR + al + 2200);
    };
    const mouthClear = (x: number, y: number, r: number) => !channels.some(ch => ch.line.near(x, y, r + ch.w * 2));
    const placed: { x: number; y: number; r: number }[] = [], rocks: number[] = [], reefs: number[] = [];
    const free = (x: number, y: number, r: number) => placed.every(p => Math.hypot(p.x - x, p.y - y) > p.r + r + 60);
    const stamp = (cx: number, cy: number, r: number, fn: (k: number, x: number, y: number) => void) => {
      const i0 = Math.max(1, Math.floor((cx - r + half) / cf)), i1 = Math.min(nf - 2, Math.ceil((cx + r + half) / cf));
      const j0 = Math.max(1, Math.floor((cy - r + half) / cf)), j1 = Math.min(nf - 2, Math.ceil((cy + r + half) / cf));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) fn(j * nf + i, XF(i), XF(j));
    };
    const rocky = Math.max(0, Math.min(1, rough * 1.6 + 0.15)), ms = Math.max(1, Math.min(1.8, Math.sqrt(half / 2400)));
    // —— 小岛 ——
    const wantIslets = isSea ? Math.min(4, Math.floor(0.7 + R() * 1.4 + 2.4 * rocky)) : Math.min(2, Math.floor(R() * 2.2));
    const cand: { x: number; y: number; off: number; score: number }[] = [];
    for (let t = 0; t < 900; t++) {
      const x = (R() * 2 - 1) * (half - 160), y = (R() * 2 - 1) * (half - 160), k = at(x, y);
      if (!open[k]) continue;
      const off = dLand[k];
      if (off < 70 * ms || off > (420 + 380 * rocky) * ms || !harborClear(x, y, 380) || !mouthClear(x, y, 260)) continue;
      const lf = landFrac(x, y);
      const score = (lf > 0.04 ? 1 : 0) * (0.6 - Math.abs(lf - 0.2)) + 0.5 * nz(x / 1400, y / 1400) - off / 2400 + R() * 0.35;
      cand.push({ x, y, off, score });
    }
    cand.sort((a, b) => b.score - a.score);
    let islets = 0;
    for (const c of cand) {
      if (islets >= wantIslets) break;
      const r = Math.min(c.off * 0.62, (16 + Math.pow(R(), 1.3) * (60 + 95 * rocky)) * ms);
      if (r < 12 || !free(c.x, c.y, r * 1.7)) continue;
      const top = 0.9 + R() * (1.4 + 7 * rocky), phase = R() * 40, squash = 0.62 + R() * 0.38, ang = R() * Math.PI;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      // A lake bed may sit above sea level. Only the island profile can break this water surface.
      const datum = level[at(c.x, c.y)];
      let landCells = 0;
      stamp(c.x, c.y, r * 2.65, (k, x, y) => {
        if (!open[k] || level[k] !== datum) return;
        const dx = x - c.x, dy = y - c.y, u = (dx * ca + dy * sa) / r, v = (-dx * sa + dy * ca) / (r * squash);
        const wob = 1 + 0.3 * nz(x / (r * 0.9) + phase, y / (r * 0.9) - phase) + 0.12 * nz(x / (r * 0.3) - phase, y / (r * 0.3) + 3.3);
        const rr = Math.hypot(u, v) / Math.max(0.35, wob);
        if (rr >= 1.85) return;
        const profile = datum + top * (1 - lfStep(0.12, 1, rr)) - 2.4 * lfStep(1, 1.85, rr);
        dem[k] += Math.max(0, profile - dem[k]) * (1 - lfStep(1, 1.85, rr));
        if (rr <= 1 && dem[k] >= datum) {
          open[k] = 0;
          kind[k] = 0;
          level[k] = -1e9;
          landCells++;
        }
      });
      if (landCells < 4) continue;
      placed.push({ x: c.x, y: c.y, r });
      islets++;
      const nRocks = Math.round(rocky * (2 + R() * 4) + R() * 1.5);
      for (let q = 0; q < nRocks; q++) {
        const a = R() * Math.PI * 2, d = r * (1.15 + R() * 0.8), x = c.x + Math.cos(a) * d, y = c.y + Math.sin(a) * d;
        if (open[at(x, y)] && dem[at(x, y)] < datum) rocks.push(x, y, 1.8 + R() * 3.6 * (0.6 + rocky));
      }
    }
    // —— 暗礁浅滩 ——
    const wantReefs = isSea ? Math.round(2 + 6 * rocky + R() * 3) : 0;
    let reefN = 0;
    for (let t = 0; t < 1400 && reefN < wantReefs; t++) {
      const x = (R() * 2 - 1) * (half - 80), y = (R() * 2 - 1) * (half - 80), k = at(x, y);
      if (!open[k]) continue;
      const off = dLand[k], lf = landFrac(x, y);
      if (off < 22 || off > 140 + 260 * rocky || !harborClear(x, y, 220) || !mouthClear(x, y, 140)) continue;
      if (lf > 0.55 && R() < 0.75) continue;
      const r = (9 + Math.pow(R(), 1.4) * (22 + 34 * rocky)) * ms;
      if (!free(x, y, r)) continue;
      const phase = R() * 50;
      stamp(x, y, r * 1.6, (kk: number, px: number, py: number) => {
        if (!open[kk]) return;
        const rr = Math.hypot(px - x, py - y) / (r * (1 + 0.35 * nz(px / (r * 0.7) + phase, py / (r * 0.7))));
        const profile = -0.45 - 2.7 * lfStep(0.15, 1.6, rr);
        dem[kk] += Math.max(0, profile - dem[kk]) * (1 - lfStep(0.72, 1.6, rr));
      });
      reefs.push(x, y, r);
      placed.push({ x, y, r: r * 0.6 });
      reefN++;
      if (R() < 0.35 + 0.4 * rocky) {
        const m = 1 + Math.floor(R() * (2 + 4 * rocky));
        for (let q = 0; q < m; q++) {
          const a = R() * Math.PI * 2, d = r * R() * 0.7;
          rocks.push(x + Math.cos(a) * d, y + Math.sin(a) * d, 1.4 + R() * 2.6);
        }
      }
    }
    // —— 岬角礁石：陆地伸进海里的地方，贴岸散几块 ——
    if (isSea && rocky > 0.2) {
      const want = Math.round(6 + 30 * rocky);
      let got = 0;
      for (let t = 0; t < 4000 && got < want; t++) {
        const x = (R() * 2 - 1) * (half - 40), y = (R() * 2 - 1) * (half - 40), k = at(x, y);
        if (!open[k] || dLand[k] < 3 || dLand[k] > 16 + 18 * rocky || !harborClear(x, y, 160) || !mouthClear(x, y, 60)) continue;
        if (landFrac(x, y) > 0.46) continue;
        rocks.push(x, y, 1.2 + R() * 2.8);
        got++;
      }
    }
    return { islets, reefs: Float32Array.from(reefs), rocks: Float32Array.from(rocks), water: isSea ? 1 : 2 };
  }

