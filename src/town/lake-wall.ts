  // 星球推演 · 城市生成器源码/src/lake-wall.ts
  function cityMask(poly: any, n: number, x0: number, y0: number, cell: number): Uint8Array {
    const rows: number[][] = Array.from({ length: n }, () => []);
    for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
      const ax = poly[j], ay = poly[j + 1], bx = poly[i], by = poly[i + 1];
      const start = Math.max(1, Math.ceil((Math.min(ay, by) - y0) / cell));
      const end = Math.min(n - 1, Math.ceil((Math.max(ay, by) - y0) / cell));
      for (let row = start; row < end; row++) {
        rows[row].push(ax + (bx - ax) * (y0 + row * cell - ay) / (by - ay));
      }
    }
    const mask = new Uint8Array(n * n);
    for (let j = 1; j < n - 1; j++) {
      const cuts = rows[j].sort((a, b) => a - b);
      for (let k = 0; k + 1 < cuts.length; k += 2) {
        const start = Math.max(1, Math.min(n - 1, Math.ceil((cuts[k] - x0) / cell)));
        const end = Math.max(1, Math.min(n - 1, Math.ceil((cuts[k + 1] - x0) / cell)));
        mask.fill(1, j * n + start, j * n + end);
      }
    }
    return mask;
  }
  function routeWallPastLakes(poly: any, site: any, reserve: number, center: any): any {
    const fine = site.fine, field = fine?.lakeDistance;
    if (!fine || !field) return poly;
    const cell = fine.cf, half = site.half;
    const contact = reserve + cell * 0.75;
    const bank = reserve + cell * 3.5;
    const seeds: number[] = [];
    for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
      const dx = poly[i] - poly[j], dy = poly[i + 1] - poly[j + 1];
      const steps2 = Math.max(1, Math.ceil(Math.hypot(dx, dy) / (cell * 0.65)));
      for (let k = 0; k < steps2; k++) {
        const x = poly[j] + dx * k / steps2, y = poly[j + 1] + dy * k / steps2;
        if (site.fbil(field, x, y) >= contact) continue;
        seeds.push(Math.round((x + half) / cell), Math.round((y + half) / cell));
      }
    }
    if (!seeds.length) return poly;
    const [left, top, right, bottom] = bbox(poly);
    const padding = bank + Math.max(80, 0.15 * Math.max(right - left, bottom - top));
    const ix0 = Math.max(0, Math.floor((left + half - padding) / cell));
    const iy0 = Math.max(0, Math.floor((top + half - padding) / cell));
    const ix1 = Math.min(fine.nf - 1, Math.ceil((right + half + padding) / cell));
    const iy1 = Math.min(fine.nf - 1, Math.ceil((bottom + half + padding) / cell));
    const width = ix1 - ix0 + 1, height = iy1 - iy0 + 1, n = Math.max(width, height);
    const x0 = ix0 * cell - half, y0 = iy0 * cell - half;
    const mask = cityMask(poly, n, x0, y0, cell);
    const seen = new Uint8Array(n * n), visited = new Int32Array(n * n);
    for (let s = 0; s < seeds.length; s += 2) {
      const start = (seeds[s + 1] - iy0) * n + seeds[s] - ix0;
      if (seen[start]) continue;
      let count = 1, inside = 0, touchesEdge = false;
      seen[start] = 1;
      visited[0] = start;
      for (let q = 0; q < count; q++) {
        const k = visited[q], x = k % n, y = Math.floor(k / n);
        inside += mask[k];
        if (x === 0 || y === 0 || x === width - 1 || y === height - 1) touchesEdge = true;
        for (let oy = -1; oy <= 1; oy++) for (let ox = -1; ox <= 1; ox++) {
          const nx = x + ox, ny = y + oy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const next = ny * n + nx;
          if (seen[next] || field[(iy0 + ny) * fine.nf + ix0 + nx] >= bank) continue;
          seen[next] = 1;
          visited[count++] = next;
        }
      }
      const side = Number(!touchesEdge && inside * 2 > count);
      for (let q = 0; q < count; q++) mask[visited[q]] = side;
    }
    let best: any = null, bestArea = 0, bestContains = false;
    for (const contour of marching(mask, n, 0.5)) {
      if (contour.length < 8) continue;
      const pts = douglas(contour, 1.12).slice(0, -2).map((v, i) => (i % 2 ? y0 : x0) + v * cell);
      if (pts.length < 6) continue;
      const contains = pointInPoly(center[0], center[1], pts), size = Math.abs(area(pts));
      if (!best || contains && !bestContains || contains === bestContains && size > bestArea) {
        best = pts;
        bestArea = size;
        bestContains = contains;
      }
    }
    return best && area(best) < 0 ? reverseRing(best) : best || [];
  }
  // 粗网格的城廓可能正好沿着河槽延伸。用精细水岸重取干地边界，只在
  // 两岸都有足够街区、确实能架桥时合并两岸。跨河处随后再截墙、设水门。
  function bankWallRing(poly: any, site: any, center: any, width: number, span: any): any {
    const fine = site.fine;
    if (!fine) return poly;
    const step = fine.cf, reserve = width / 2 + 5 + 2 * step;
    const samples = resampleRing(poly, step);
    let wet = false, creekRun = 0, nearCreek = false;
    for (let i = 0; i < samples.length; i += 2) {
      const x = samples[i], y = samples[i+1];
      if (site.wet(x,y,width/2 + 2)) wet = true;
      creekRun = fine.cd && site.fbil(fine.cd,x,y) < width/2 + 2 ? creekRun + step : 0;
      if (creekRun > 55) nearCreek = true;
    }
    if (!wet && !nearCreek) return poly;
    const [left, top, right, bottom] = bbox(poly);
    const radius = span || nearCreek ? Math.max(12, span * .5) + reserve + 3 * step : 0;
    const pad = Math.ceil(radius / step) + 4;
    const x0 = left - pad * step, y0 = top - pad * step;
    const n = Math.ceil(Math.max(right - left, bottom - top) / step) + pad * 2 + 1;
    const mask = cityMask(poly, n, x0, y0, step);
    for (let k = 0; k < mask.length; k++) if (mask[k]) {
      const x = x0 + k % n * step, y = y0 + Math.floor(k/n) * step;
      if (site.wet(x,y,reserve) || nearCreek && site.fbil(fine.cd,x,y) < reserve) mask[k] = 0;
    }
    // 先剔除宽度不足以容纳墙身与巡道的细岬，再闭合可跨越的河道。
    const lane = Math.max(2 * step, width + 6);
    const inland = lfDist(mask.map(v => 1-v), n, n, step);
    const core = Uint8Array.from(inland, d => Number(d > lane));
    // 河汊之间孤立的小块干地容不下街坊，不从它向两岸接墙。
    if (radius) {
      const minimum = Math.min(2e4, Math.abs(area(poly)) * .02) / (step*step);
      for (let k = 0; k < core.length; k++) {
        if (core[k] !== 1) continue;
        const group = [k];
        core[k] = 2;
        for (let i = 0; i < group.length; i++) {
          const a = group[i];
          for (const b of [a-1,a+1,a-n,a+n]) if (core[b] === 1) {
            group.push(b);
            core[b] = 2;
          }
        }
        if (group.length < minimum) for (const j of group) core[j] = 0;
      }
    }
    const distance = lfDist(core, n, n, step);
    const land = distance.map(d => Number(d <= lane));
    if (radius) {
      const outside = distance.map(d => Number(d > lane + radius));
      const inside = lfDist(outside, n, n, step);
      for (let k = 0; k < land.length; k++) if (!land[k] && inside[k] > radius) {
        const x = x0 + k % n * step, y = y0 + Math.floor(k/n) * step;
        if (span && site.riverDist(x,y) < reserve + 2 * step ||
            nearCreek && site.fbil(fine.cd,x,y) < reserve + 2 * step) land[k] = 1;
      }
    }
    let best: any = null, score = 0;
    for (const line of marching(blur(blur(land,n),n), n, .5)) {
      if (line.length < 8) continue;
      const q = douglas(line, 1.2).slice(0,-2).map((v,i) => (i%2 ? y0 : x0) + v * step);
      const size = Math.abs(area(q));
      if (size <= score || !isSimple(q) || !pointInPoly(center[0], center[1], q) && size < Math.abs(area(poly)) * .6) continue;
      best = q;
      score = size;
    }
    if (!best || score < Math.abs(area(poly)) * .35) return poly;
    const routed: any = ringOrient(best);
    routed.corners = douglas(closeRing(routed), Math.max(step * 3, Math.sqrt(score) * .018)).slice(0,-2);
    return routed;
  }
  function reverseRing(poly: any): number[] {
    const result: number[] = [];
    for (let i = poly.length - 2; i >= 0; i -= 2) result.push(poly[i], poly[i + 1]);
    return result;
  }
  function encloseLakePockets(ring: any, site: any, clearance: number, slopeLimit: number): any {
    const fine = site.fine;
    if (!fine?.lakeDistance || ring.length < 8) return ring;
    const field = fine.lakeDistance, cf = fine.cf;
    const cityArea = Math.abs(area(ring)), circumference = perimeter(ring);
    const pitch = Math.max(cf, clearance, circumference / 460);
    const nearBank = clearance + cf * 6;
    const points: number[] = [], original: boolean[] = [];
    for (let i = 0; i < ring.length; i += 2) {
      const j = (i + 2) % ring.length, dx = ring[j] - ring[i], dy = ring[j + 1] - ring[i + 1];
      const steps2 = Math.max(1, Math.ceil(Math.hypot(dx, dy) / pitch));
      for (let k = 0; k < steps2; k++) {
        points.push(ring[i] + dx * k / steps2, ring[i + 1] + dy * k / steps2);
        original.push(k === 0);
      }
    }
    const size = points.length / 2, twice = points.concat(points);
    const lengths = new Float64Array(size * 2), near = new Uint32Array(size * 2 + 1);
    const bank = Array.from({ length: size }, (_, i) => site.fbil(field, points[i * 2], points[i * 2 + 1]) < nearBank);
    if (!bank.some(Boolean)) return ring;
    for (let i = 0; i < size * 2; i++) {
      if (i) lengths[i] = lengths[i - 1] + Math.hypot(twice[2 * i] - twice[2 * i - 2], twice[2 * i + 1] - twice[2 * i - 1]);
      near[i + 1] = near[i] + Number(bank[i % size]);
    }
    const orient = Math.sign(area(ring)), maxLength = circumference * 0.29;
    const candidates = [];
    for (let i = 0; i < size; i++) for (let j = i + 3; j < i + size && lengths[j] - lengths[i] <= maxLength; j++) {
      const arc = lengths[j] - lengths[i];
      if (near[j + 1] - near[i] < 3 || arc < pitch * 6) continue;
      const chord = Math.hypot(twice[2 * j] - twice[2 * i], twice[2 * j + 1] - twice[2 * i + 1]);
      if (chord < cf || chord > arc * 0.56 || chord > Math.sqrt(cityArea) * 0.4) continue;
      candidates.push({ i, j, gain: arc - chord });
    }
    candidates.sort((a, b) => b.gain - a.gain);
    const removed = new Uint8Array(size), used = new Uint8Array(size);
    for (const { i, j } of candidates) {
      if (used[i] || used[j % size]) continue;
      const ax = twice[2 * i], ay = twice[2 * i + 1], dx = twice[2 * j] - ax, dy = twice[2 * j + 1] - ay;
      if (pointInPoly(ax + dx * 0.5, ay + dy * 0.5, ring)) continue;
      const pocket = twice.slice(2 * i, 2 * j + 2), annex = -orient * area(pocket);
      if (annex < 8 * cf * cf || annex > 0.045 * cityArea) continue;
      let safe = true;
      const steps2 = Math.ceil(Math.hypot(dx, dy) / Math.max(1, cf * 0.4));
      for (let k = 0; k <= steps2 && safe; k++) {
        const x = ax + dx * k / steps2, y = ay + dy * k / steps2;
        safe = site.fbil(field, x, y) >= clearance && !site.wet?.(x, y, clearance) && (!fine.cd || site.fbil(fine.cd, x, y) > clearance) && (!site.slopeAt || site.slopeAt(x, y) <= slopeLimit);
      }
      if (!safe) continue;
      for (let k = i; k <= j && safe; k++) {
        const x = twice[k * 2], y = twice[k * 2 + 1];
        safe = !used[k % size] && !site.wet?.(x, y, 0) && (!fine.cd || site.fbil(fine.cd, x, y) > clearance);
      }
      if (!safe) continue;
      for (let k = 0; k < size && safe; k++) {
        const end = (k + 1) % size;
        if (k === i || k === j % size || end === i || end === j % size) continue;
        safe = !segX(ax, ay, ax + dx, ay + dy, points[2 * k], points[2 * k + 1], points[2 * end], points[2 * end + 1], 0);
      }
      if (!safe || !lakePocket(pocket, site, field)) continue;
      for (let k = i; k <= j; k++) {
        used[k % size] = 1;
        if (k !== i && k !== j) removed[k % size] = 1;
      }
    }
    if (!removed.some(Boolean)) return ring;
    const result = points.filter((_, i) => !removed[i >> 1] && (original[i >> 1] || used[i >> 1]));
    return isSimple(result) ? result : ring;
  }
  function lakePocket(pocket: any, site: any, field: any): boolean {
    const { cf, nf, kind } = site.fine;
    const [left, top, right, bottom] = bbox(pocket);
    const x0 = Math.max(0, Math.floor((left + site.half) / cf) - 1), y0 = Math.max(0, Math.floor((top + site.half) / cf) - 1);
    const w = Math.min(nf - 1, Math.ceil((right + site.half) / cf) + 1) - x0 + 1;
    const h = Math.min(nf - 1, Math.ceil((bottom + site.half) / cf) + 1) - y0 + 1;
    const n = Math.max(w, h), mask = cityMask(pocket, n, x0 * cf - site.half, y0 * cf - site.half, cf);
    let total = 0, water3 = 0, seed = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * n + x, f = (y + y0) * nf + x + x0;
      if (!mask[k]) continue;
      if (kind && (kind[f] === 1 || kind[f] === 3)) return false;
      total++;
      mask[k] = Number(field[f] === 0);
      if (mask[k]) {
        water3++;
        seed = k;
      }
    }
    if (water3 < 2 || water3 <= total * 0.25) return false;
    const pending = [seed];
    mask[seed] = 0;
    let connected = 0;
    while (pending.length) {
      const k = pending.pop() as number;
      connected++;
      for (const next of [k - 1, k + 1, k - n, k + n]) if (mask[next]) {
        pending.push(next);
        mask[next] = 0;
      }
    }
    return connected === water3;
  }

