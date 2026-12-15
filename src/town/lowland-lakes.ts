  // 星球推演 · 城市生成器源码/src/lowland-lakes.ts
  function wetlandBasin(reach: number, cell: number, size: number, random: () => number, noise: (x: number, y: number) => number) {
    const offset = random() * 190;
    const bend = size * (0.22 + 0.52 * random());
    const sinuosity = 1.8 + 2.4 * random();
    const phase = random() * 2 * Math.PI;
    const breadth = (1 - size) * 0.22 + 0.37 + 0.28 * random();
    const shoreGrain = Math.max(cell * 4, reach * (0.14 + random() * 0.12));
    const shelves = Array.from({ length: 2 }, () => {
      const count = Math.floor(size * (0.6 + 1.6 * random()));
      return Array.from({ length: count }, (_, i) => ({
        along: ((i + 0.19 + 0.62 * random()) / count * 2 - 1) * 0.86,
        width: 0.09 + random() * 0.18,
        intrusion: 0.14 + 0.36 * random(),
        lean: (random() - 0.5) * 0.45
      }));
    });
    return (u: number, v: number, groundRise: number) => {
      const grain = noise(offset + u * 1.7, v * 2.4);
      const along = u + size * (0.16 * grain + 0.09 * Math.sin(v * 3.4 + phase));
      const center = bend * (Math.sin(along * sinuosity + phase) * 0.56 + noise(offset, along * 2.1) * 0.52);
      const across = v - center;
      const side = across < 0 ? 0 : 1;
      let width = breadth * (1 + (0.1 + size * 0.61) * noise(offset + 18 * side, along * 3.05));
      for (const spur of shelves[side]) {
        const dist = (along - spur.along - spur.lean * Math.abs(across)) / spur.width;
        width *= 1 - spur.intrusion * Math.exp(-dist * dist);
      }
      const rim = Math.hypot(along, across / Math.max(width, cell * 2.2 / reach));
      const transition = Math.min(1, rim * rim);
      const detail = noise(offset + u * reach / shoreGrain, v * reach / shoreGrain - 14);
      const texture = (0.16 + 0.28 * size) * grain + (0.04 + 0.13 * size) * detail;
      return rim + transition * (texture + 0.2 * groundRise);
    };
  }
  function formWetlandPools(site: any) {
    const { dem, level, kind, n, cell, wetness } = site;
    const half = (n - 1) * cell / 2;
    const radius = Math.min(half * 0.9, Math.max(520, site.urbanRadius * 2.3 + 400));
    const ringIn = Math.min(radius * 0.72, Math.max(160, site.urbanRadius * 0.95 + 60));
    const span = Math.max(48, Math.min(175, radius * 0.14));
    const roadLines = site.roads || [];
    const roadGap = (x: number, y: number, r: number) => {
      for (const P2 of roadLines) for (let i = 2; i < P2.length; i += 2) if (distPtSeg(x, y, P2[i - 2], P2[i - 1], P2[i], P2[i + 1]) < r) return false;
      return true;
    };
    const noise = noise2(hash32(site.seed, "wetland-surface"));
    const random = rng(hash32(site.seed, "wetland-belt"));
    const at2 = (x: number, y: number) => Math.round((half + y) / cell) * n + Math.round((half + x) / cell);
    const candidates: { x: number; y: number; score: number; wet: number; dx: number; dy: number }[] = [];
    for (let i = 0; i < 300; i++) {
      const angle = random() * Math.PI * 2;
      const distance4 = ringIn + (radius - ringIn) * Math.sqrt(random());
      const x = Math.cos(angle) * distance4, y = Math.sin(angle) * distance4;
      const wet = wetness(x, y), k = at2(x, y), z = dem[k];
      if (wet < 0.3 || kind[k]) continue;
      const east = dem[at2(x + span * 0.65, y)], west = dem[at2(x - span * 0.65, y)];
      const south = dem[at2(x, y + span * 0.65)], north = dem[at2(x, y - span * 0.65)];
      const relief = Math.max(east, west, south, north, z) - Math.min(east, west, south, north, z);
      if (relief > 3 + span * 0.019) continue;
      const hollow = (east + west + south + north) * 0.25 - z;
      const score = wet * 2 + Math.max(-1, Math.min(1, hollow)) * 0.8 - relief * 0.12 + 0.55 * noise(x / (radius * 0.75), y / (radius * 0.75)) + 0.2 * (1 - (distance4 - ringIn) / Math.max(1, radius - ringIn)) + random() * 0.35;
      candidates.push({ x, y, score, wet, dx: east - west, dy: south - north });
    }
    candidates.sort((a, b) => b.score - a.score);
    const maxWet = candidates.reduce((best, c) => Math.max(best, c.wet), 0);
    const maxCount = Math.min(5, Math.round(1 + maxWet * Math.min(4, 2 + radius / 600)));
    const maxArea = Math.PI * radius * radius * (0.022 + 0.065 * maxWet);
    const centerClearance = ringIn;
    const centers: { x: number; y: number; r: number }[] = [];
    let area2 = 0;
    for (const c of candidates) {
      if (centers.length >= maxCount || area2 > maxArea) break;
      const local = rng(hash32(site.seed, "pool", Math.round(c.x), Math.round(c.y)));
      const size = ((site.seed >>> 4) / 268435456 + centers.length * 0.618034 + local() * 0.17) % 1;
      const reach = span * (0.38 + 0.99 * size);
      const bound = reach * 2.05;
      if (Math.hypot(c.x, c.y) < reach + centerClearance || Math.max(Math.abs(c.x), Math.abs(c.y)) + bound > half - cell) continue;
      if (centers.some((o) => Math.hypot(c.x - o.x, c.y - o.y) < 1.6 * (o.r + reach) + cell * 2)) continue;
      if (!roadGap(c.x, c.y, reach * 2.2 + 30)) continue;
      const confidence = Math.min(1, Math.hypot(c.dx, c.dy) / (span * 0.024));
      const contour = Math.atan2(c.dy, c.dx) + Math.PI * 0.5;
      const belt = noise(c.x / (span * 2.1) + 7, c.y / (span * 2.1) - 2) * Math.PI + (local() - 0.5) * Math.PI;
      const difference = 2 * (contour - belt);
      const bearing = belt + 0.5 * Math.atan2(Math.sin(difference), Math.cos(difference)) * confidence;
      const tx = Math.cos(bearing), ty = Math.sin(bearing);
      const basin = wetlandBasin(reach, cell, size, local, noise);
      const centerElevation2 = dem[at2(c.x, c.y)];
      const reliefScale = 0.6 + reach * 9e-3;
      const shoreDistance = (x: number, y: number, z: number) => {
        const dx = x - c.x, dy = y - c.y;
        const rise = Math.max(-1, Math.min(1, (z - centerElevation2) / reliefScale));
        return basin((dx * tx + dy * ty) / reach, (-dx * ty + dy * tx) / reach, rise);
      };
      const i0 = Math.max(1, Math.floor((c.x - bound + half) / cell));
      const i1 = Math.min(n - 2, Math.ceil((c.x + bound + half) / cell));
      const j0 = Math.max(1, Math.floor((c.y - bound + half) / cell));
      const j1 = Math.min(n - 2, Math.ceil((c.y + bound + half) / cell));
      const stride = i1 - i0 + 3;
      const wetCells = new Uint8Array(stride * (j1 - j0 + 3));
      const cells: { k: number; local: number; d: number }[] = [];
      let deepest = -1, minDistance = Infinity;
      let bottom = Infinity, high = -Infinity, openArea = 0, blocked = false;
      for (let j = j0; j <= j1 && !blocked; j++) {
        for (let i = i0; i <= i1; i++) {
          const x = i * cell - half, y = j * cell - half;
          const k = j * n + i;
          const d = shoreDistance(x, y, dem[k]);
          if (d >= 1.13) continue;
          if (kind[k] || site.ground[k] - dem[k] > 0.18 || wetness(x, y) < 0.25 || Math.hypot(x, y) < centerClearance) {
            blocked = true;
            break;
          }
          bottom = Math.min(bottom, dem[k]);
          high = Math.max(high, dem[k]);
          if (high - bottom > 3 + reach * 0.017) {
            blocked = true;
            break;
          }
          const local2 = (j - j0 + 1) * stride + i - i0 + 1;
          if (d < 0.84) {
            wetCells[local2] = 1;
            openArea += cell * cell;
            if (d < minDistance) {
              minDistance = d;
              deepest = local2;
            }
          }
          cells.push({ k, local: local2, d });
        }
      }
      const minimumArea = Math.max(900, cell * cell * 15);
      if (blocked || openArea < minimumArea) continue;
      const queue2 = new Int32Array(wetCells.length);
      const neighbors = [-stride, -1, 1, stride];
      queue2[0] = deepest;
      wetCells[deepest] = 2;
      let tail = 1;
      for (let head = 0; head < tail; head++) {
        for (const step of neighbors) {
          const next = queue2[head] + step;
          if (wetCells[next] !== 1) continue;
          wetCells[next] = 2;
          queue2[tail++] = next;
        }
      }
      openArea = tail * cell * cell;
      if (openArea < minimumArea || area2 + openArea > maxArea) continue;
      const surface = bottom - 0.12, depth = Math.min(2.6, 0.65 + reach * 9e-3);
      for (const { k, local: local2, d } of cells) {
        if (d < 0.84) {
          if (wetCells[local2] !== 2) continue;
          const floor = Math.max(0, d / 0.84) ** 1.65;
          dem[k] = surface - Math.max(1e-3, depth * (1 - floor));
          level[k] = surface;
          kind[k] = 4;
        } else {
          const x = (d - 0.84) / 0.29, blend = x * x * (3 - 2 * x);
          const bank = depth * 1.65 / 0.84 * 0.29 * x * (1 - x) ** 2;
          dem[k] = surface + Math.max(1e-3, bank + (dem[k] - surface) * blend);
          level[k] = surface;
        }
      }
      area2 += openArea;
      centers.push({ x: c.x, y: c.y, r: reach });
    }
    return { count: centers.length, area: area2 };
  }
  function fillLowlandLakes(t: any, makeHeap: any) {
    const { n, cell, dem } = t;
    const stride = Math.max(2, Math.round(15 / cell));
    const m = Math.floor((n - 1) / stride) + 1;
    const size = m * m, height = new Float32Array(size), spill = new Float32Array(size).fill(Infinity);
    const heap = makeHeap(size);
    const wet = (k: number) => t.kind[k] > 0 && dem[k] < t.level[k];
    for (let y = 0; y < m; y++) for (let x = 0; x < m; x++) {
      const k = y * m + x, f = y * stride * n + x * stride;
      height[k] = t.basinGround[f];
      if (x === 0 || y === 0 || x === m - 1 || y === m - 1 || wet(f)) {
        spill[k] = height[k];
        heap.push(k, spill[k]);
      }
    }
    while (heap.size()) {
      const level = heap.topV(), k = heap.pop(), y = Math.floor(k / m), x = k % m;
      for (let j = Math.max(0, y - 1); j <= Math.min(m - 1, y + 1); j++) {
        for (let i = Math.max(0, x - 1); i <= Math.min(m - 1, x + 1); i++) {
          const q = j * m + i;
          if (spill[q] !== Infinity) continue;
          spill[q] = Math.max(height[q], level);
          heap.push(q, spill[q]);
        }
      }
    }
    const seeds: any[] = [];
    const half = (n - 1) * cell / 2;
    const sampledNeighbors = [-m - 1, -m, -m + 1, -1, 1, m - 1, m, m + 1];
    const freeboard = Math.max(0.08, 0.25 - (t.rain - 520) / 2e3);
    for (let y = 2; y < m - 2; y++) for (let x = 2; x < m - 2; x++) {
      const k = y * m + x, level = spill[k] - freeboard, depth = level - height[k];
      if (depth < 0.16) continue;
      let minimum = true;
      for (const d of sampledNeighbors) {
        if (height[k + d] < height[k] || height[k + d] === height[k] && d < 0) minimum = false;
      }
      if (!minimum) continue;
      const distance5 = Math.hypot(x * stride * cell - half, y * stride * cell - half);
      const ur = Math.max(300, t.urbanRadius), affinity = distance5 < ur * 0.85 ? 0.18 : 1 / (1 + Math.abs(distance5 - ur * 1.4) / ur);
      seeds.push({ k: y * stride * n + x * stride, level, score: Math.min(3, depth) * affinity });
    }
    seeds.sort((a, b) => b.score - a.score);
    const seen = new Uint8Array(n * n), centers: number[] = [];
    const maxCells = Math.floor(95e3 / (cell * cell));
    const queue2 = new Int32Array(maxCells + 1);
    const fineNeighbors = [-n - 1, -n, -n + 1, -1, 1, n - 1, n, n + 1];
    const distance4 = (a: number, b: number) => cell * Math.hypot(a % n - b % n, Math.floor(a / n) - Math.floor(b / n));
    const roadLines = t.roads || [];
    const nearRoad = (q: number, r: number) => {
      const x = q % n * cell - half, y = Math.floor(q / n) * cell - half;
      for (const P2 of roadLines) for (let i = 2; i < P2.length; i += 2) if (distPtSeg(x, y, P2[i - 2], P2[i - 1], P2[i], P2[i + 1]) < r) return true;
      return false;
    };
    for (const seed of seeds.slice(0, 100)) {
      const { k, level } = seed;
      if (nearRoad(k, 30)) continue;
      if (centers.some((other: number) => distance4(k, other) < 150)) continue;
      if (dem[k] >= level) continue;
      queue2[0] = k;
      seen[k] = 1;
      let length = 1, closed = true;
      for (let p = 0; p < length && closed; p++) {
        const f = queue2[p], i = f % n, j = Math.floor(f / n);
        if (!i || !j || i === n - 1 || j === n - 1 || wet(f) || t.basinGround[f] >= level) {
          closed = false;
          break;
        }
        for (const d of fineNeighbors) {
          const next = f + d;
          if (seen[next] || dem[next] >= level) continue;
          if (length >= maxCells) {
            closed = false;
            break;
          }
          seen[next] = 1;
          queue2[length++] = next;
        }
      }
      const valid = closed && length * cell * cell >= 2400;
      for (let i = 0; i < length; i++) {
        const q = queue2[i];
        seen[q] = 0;
        if (valid) {
          t.level[q] = level;
          t.kind[q] = 4;
        }
      }
      if (valid) centers.push(k);
      if (centers.length === 3) break;
    }
  }
  /** 湖塘整形：去掉细条与钩状支汊（形态学开运算），岸线按低频噪声起伏成湾和岬，湖底改成由岸向心渐深的碗形 */
  function naturalizePonds(t: any) {
    const { dem, level: lvl, kind, n, cell } = t, NN = n * n, half = (n - 1) * cell / 2;
    const noise = noise2(hash32(t.seed, "pond-shore"));
    const isW = (k: number) => kind[k] === 4 && lvl[k] > -1e8 && dem[k] < lvl[k];
    const seen = new Uint8Array(NN), st = new Int32Array(NN);
    let kept = 0, removed = 0;
    for (let k0 = 0; k0 < NN; k0++) {
      if (seen[k0] || !isW(k0)) continue;
      let top = 0, cnt = 0, i0 = n, i1 = 0, j0 = n, j1 = 0, lv = 0;
      const comp: number[] = [];
      st[top++] = k0;
      seen[k0] = 1;
      while (top) {
        const k = st[--top], i = k % n, j = k / n | 0;
        comp.push(k);
        cnt++;
        lv += lvl[k];
        if (i < i0) i0 = i;
        if (i > i1) i1 = i;
        if (j < j0) j0 = j;
        if (j > j1) j1 = j;
        for (const q of [i > 0 ? k - 1 : -1, i < n - 1 ? k + 1 : -1, j > 0 ? k - n : -1, j < n - 1 ? k + n : -1]) {
          if (q < 0 || seen[q] || !isW(q)) continue;
          seen[q] = 1;
          st[top++] = q;
        }
      }
      const level = lv / cnt, area = cnt * cell * cell, R = Math.sqrt(area / Math.PI);
      const rOpen = Math.max(2.6 * cell, Math.min(26, R * 0.36));
      const amp = Math.max(cell * 0.8, Math.min(14, R * 0.16));
      const pad = Math.ceil((rOpen + amp) / cell) + 3;
      const a0 = Math.max(0, i0 - pad), a1 = Math.min(n - 1, i1 + pad), b0 = Math.max(0, j0 - pad), b1 = Math.min(n - 1, j1 + pad);
      const w = a1 - a0 + 1, h = b1 - b0 + 1, M = w * h;
      const out = new Uint8Array(M);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) out[j * w + i] = 1;
      for (const k of comp) out[((k / n | 0) - b0) * w + k % n - a0] = 0;
      const dIn = lfDist(out, w, h, cell);
      const core = new Uint8Array(M);
      let coreN = 0;
      for (let q = 0; q < M; q++) if (dIn[q] > rOpen) {
        core[q] = 1;
        coreN++;
      }
      const toCore = coreN ? lfDist(core, w, h, cell) : null;
      const nm = new Uint8Array(M);
      let nmN = 0;
      if (toCore) for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const q = j * w + i, k = (j + b0) * n + i + a0, x = (i + a0) * cell - half, y = (j + b0) * cell - half;
        const wobble = amp * (0.75 * noise(x / Math.max(30, R * 0.7) + 3.1, y / Math.max(30, R * 0.7) - 1.7) + 0.35 * noise(x / Math.max(14, R * 0.25) - 8.3, y / Math.max(14, R * 0.25) + 5.2));
        if (toCore[q] > rOpen + wobble) continue;
        if (kind[k] && kind[k] !== 4 || dem[k] > level + 1.4 && out[q]) continue;
        nm[q] = 1;
        nmN++;
      }
      const minArea = Math.max(1600, cell * cell * 30);
      if (nmN * cell * cell < minArea) {
        for (const k of comp) {
          dem[k] = Math.max(dem[k], level + 0.06);
          lvl[k] = -1e9;
          kind[k] = 0;
        }
        removed++;
        continue;
      }
      const land = new Uint8Array(M);
      for (let q = 0; q < M; q++) land[q] = nm[q] ? 0 : 1;
      const dShore = lfDist(land, w, h, cell), dWater = lfDist(nm, w, h, cell);
      const depthMax = Math.max(0.7, Math.min(3.6, 0.5 + R * 0.014));
      const reach = Math.max(cell * 2, R * 0.55);
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const q = j * w + i, k = (j + b0) * n + i + a0;
        if (nm[q]) {
          const s = Math.min(1, dShore[q] / reach), bowl = s * s * (3 - 2 * s);
          dem[k] = Math.min(level - 0.05, level - 0.06 - depthMax * bowl);
          lvl[k] = level;
          kind[k] = 4;
        } else if (dWater[q] < cell * 4.5) {
          if (kind[k] === 4) {
            lvl[k] = -1e9;
            kind[k] = 0;
          }
          if (!kind[k]) dem[k] = Math.max(dem[k], level + 0.05 + dWater[q] * 0.012);
        }
      }
      kept++;
    }
    // 第二遍：整形后仍是碎片或细长条的水面不留
    seen.fill(0);
    for (let k0 = 0; k0 < NN; k0++) {
      if (seen[k0] || !isW(k0)) continue;
      let top = 0;
      const comp: number[] = [];
      st[top++] = k0;
      seen[k0] = 1;
      let i0 = n, i1 = 0, j0 = n, j1 = 0;
      while (top) {
        const k = st[--top], i = k % n, j = k / n | 0;
        comp.push(k);
        if (i < i0) i0 = i;
        if (i > i1) i1 = i;
        if (j < j0) j0 = j;
        if (j > j1) j1 = j;
        for (const q of [i > 0 ? k - 1 : -1, i < n - 1 ? k + 1 : -1, j > 0 ? k - n : -1, j < n - 1 ? k + n : -1]) {
          if (q < 0 || seen[q] || !isW(q)) continue;
          seen[q] = 1;
          st[top++] = q;
        }
      }
      const w = i1 - i0 + 3, h = j1 - j0 + 3, out = new Uint8Array(w * h).fill(1);
      for (const k of comp) out[((k / n | 0) - j0 + 1) * w + k % n - i0 + 1] = 0;
      const dIn = lfDist(out, w, h, cell);
      let thick = 0;
      for (const v of dIn) if (v < 1e8 && v > thick) thick = v;
      const area = comp.length * cell * cell;
      if (area >= Math.max(1600, cell * cell * 30) && thick >= Math.max(2.5 * cell, 9) && area / (thick * thick) < 34) continue;
      let lv = 0;
      for (const k of comp) lv += lvl[k];
      lv /= comp.length;
      for (const k of comp) {
        dem[k] = Math.max(dem[k], lv + 0.06);
        lvl[k] = -1e9;
        kind[k] = 0;
      }
      removed++;
    }
    return { kept, removed };
  }
  function mappedLakeLevels(source: any, elevation: any, n: number) {
    const level = new Float32Array(source.length).fill(NaN);
    const queue2 = new Int32Array(source.length);
    let end = 0;
    function neighbors(k: number, visit: any) {
      const x = k % n, y = Math.floor(k / n);
      for (let j = Math.max(0, y - 1); j <= Math.min(n - 1, y + 1); j++)
        for (let i = Math.max(0, x - 1); i <= Math.min(n - 1, x + 1); i++) visit(j * n + i);
    }
    for (let k = 0; k < source.length; k++) {
      if (!source[k] || !Number.isNaN(level[k])) continue;
      const start = end;
      let sum = 0;
      queue2[end++] = k;
      level[k] = 0;
      for (let p = start; p < end; p++) {
        const f = queue2[p];
        sum += elevation[f];
        neighbors(f, (q: number) => {
          if (source[q] && Number.isNaN(level[q])) {
            queue2[end++] = q;
            level[q] = 0;
          }
        });
      }
      for (let p = start; p < end; p++) level[queue2[p]] = sum / (end - start);
    }
    for (let p = 0; p < end; p++) {
      const f = queue2[p];
      neighbors(f, (q: number) => {
        if (Number.isNaN(level[q])) {
          level[q] = level[f];
          queue2[end++] = q;
        }
      });
    }
    return level;
  }

