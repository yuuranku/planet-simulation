"use strict";
var now = () => typeof performance !== "undefined" ? performance.now() : Date.now();
const magicGroundNames = ["", "大漩涡", "永燃火原", "霜魂冰原", "结晶荒原", "古灵森林", "虚空裂隙", "魔瘴沼泽", "禁魔区"];
function frostValley(input, angle, seed) {
  const { n, half } = input.frame, { dem } = input.fine;
  let east = 0, south = 0, count = 0;
  for (let j = 1; j < n - 1; j += 3) for (let i = 1; i < n - 1; i += 3) {
    const k = j * n + i;
    if (input.waterKind[k] || input.waterKind[k + 1] || input.waterKind[k + n]) continue;
    east += input.elevation[k] - input.elevation[k + 1];
    south += input.elevation[k] - input.elevation[k + n];
    count++;
  }
  const bias = 0.012 * input.frame.cell * count;
  const heading = Math.atan2(south + bias * Math.sin(angle), east + bias * Math.cos(angle));
  const basis = siteBasis(heading), random = rng(hash32(seed, "ice-stream"));
  const wide = (0.55 + 0.23 * random()) * (random() < 0.5 ? -1 : 1), along = 0.76 + 0.15 * random();
  const drift = noise2(hash32(seed, "rime")), ice = new Uint8Array(dem.length), moraine = new Uint8Array(dem.length), blue = new Uint8Array(dem.length);
  function section(k, x, y, grain, fleck) {
    const a = basis.along(x, y), b = basis.cross(x, y);
    const u = a * along / half + 0.048 * drift(a / 450, b / 620) + 6e-3 * grain;
    const v = b * wide / half + 0.079 * drift(a / 650 + 2, b / 580) + 0.011 * grain + 3e-3 * fleck;
    const g = glacierSection(u, v, 1, true);
    const { margin, head, flowBand, fall, lane } = g;
    const merge = lfStep(5e-3, 0.28, Math.abs(g.branch - g.main));
    const firn = clamp(0.86 * head + 0.14 * fall + 0.18 * grain, 0, 1);
    const glacier = g.ice;
    let crack = 0;
    if (glacier > 0) {
      const rime = drift(2.7 * u, lane * 7 + 0.34 * grain);
      const bend = lane * lane * 0.57 - 0.14 * lane + 0.15 * grain, stress = clamp(fall + 0.38 * lfStep(0.47, 0.83, Math.abs(lane)), 0, 1);
      const slit = drift(24 * u + bend, 1.02 * lane + 0.018 * fleck) + 0.16 * grain + 0.045 * fleck;
      const rim2 = lfStep(0.08, 0.34, slit) * (1 - lfStep(0.34, 0.51, slit));
      crack = (1 - lfStep(0.022, 0.15, Math.abs(slit))) * stress * glacier * merge * lfStep(-0.33, 0.47, drift(5 * u, 4 * lane) + 0.32 * grain + 0.35 * fall);
      const trace = drift(7 * u + 2, 23 * lane + 0.68 * grain);
      blue[k] = 255 * clamp((0.55 + merge * (0.12 * flowBand + 0.31 * rime + 0.135 * trace - 0.15 * rim2 * stress) - 0.13 * fleck) * (1 - firn), 0, 1);
    }
    ice[k] = 255 * glacier;
    moraine[k] = 255 * clamp(g.moraine * (0.72 + 0.47 * grain + 0.42 * fleck), 0, 1);
    const escarpment = lfStep(0.9, 2.25, margin);
    const ridge = 1 - Math.abs(drift(a / 414 + grain * 0.1, b / 276) + 0.22 * grain + 0.07 * fleck);
    const peak = bell((margin - 1.93) / 1.61);
    const rim = escarpment * (11 + 9 * peak + (13 + 17 * peak) * ridge * ridge + 10 * grain + 4 * fleck);
    const layers = glacier * (8 - 5 * margin + 4 * fall + 3 * g.moraine - 4 * crack);
    return { relief: Math.max(0, 17 - 16 * u + 12 * head + layers + rim), cut: crack };
  }
  return { section, ice, moraine, blue };
}
function siteRift(input) {
  const site = input.city.naturalSite;
  return site?.proto === "magic-rift" && self.RegionNaturals.riftField(
    noise2(hash32(site.id, "landform")),
    input.magicSurface.phase ?? 0
  );
}
function sculptMagicGround(input) {
  const src = input.magicSurface, f = input.fine;
  if (!src || f.realm) return;
  const { n, cell, half } = input.frame, { nf, cf, dem, kind, depth, wd, cd } = f;
  const seed = hash32(input.key.worldSeed, src.seed, "realm", input.frame.gx, input.frame.gy);
  const noise = noise2(seed), angle = src.phase ?? seed % 6283 * 1e-3;
  const ca = Math.cos(angle), sa = Math.sin(angle);
  const landmark = input.city.naturalSite?.proto, atSite = landmark?.startsWith("magic-");
  const [eyeX, eyeY] = src.eye || [0, 0];
  const zone = new Uint8Array(dem.length), power = new Uint8Array(dem.length), seam = new Uint8Array(dem.length);
  const counts = new Float64Array(9);
  const rift = siteRift(input);
  const frost = landmark === "magic-frost" && src.zone.includes(3) ? frostValley(input, angle, seed) : null;
  const fault = src.zone.includes(2) ? new Float32Array(dem.length) : null;
  const town = input.city.population > 0;
  let dominant = 0;
  for (let j = 0; j < nf; ++j) for (let i = 0; i < nf; ++i) {
    const k = j * nf + i, x = i * cf - half, y = j * cf - half;
    const a = ca * x + sa * y, b = ca * y - sa * x;
    const bend = noise(a / 275 + 1.3, b / 239 + 4.2), fold = noise(a / 540 + 12, b / 404 - 7);
    const u = clamp((x + half + 42 * bend) / cell, 0, n - 1.001), v = clamp((y + half + 39 * fold) / cell, 0, n - 1.001);
    const q = (v | 0) * n + (u | 0), tu = u % 1, tv = v % 1;
    const z = src.zone[q + (tu >= 0.5 ? 1 : 0) + (tv >= 0.5 ? n : 0)];
    if (!z || (z === 1 ? kind[k] !== 1 : kind[k] || depth[k] > 0)) continue;
    const Z = src.zone, S = src.strength;
    const top = (Z[q] === z ? S[q] * (1 - tu) : 0) + (Z[q + 1] === z ? S[q + 1] * tu : 0);
    const bottom = (Z[q + n] === z ? S[q + n] * (1 - tu) : 0) + (Z[q + n + 1] === z ? S[q + n + 1] * tu : 0);
    const strength = ((1 - tv) * top + tv * bottom) / 255;
    const grain = noise(a / 91 + 19, b / 79 - 9), fleck = noise(a / 31 - 3, b / 34 + 11);
    const exposure = clamp(0.84 + 0.37 * bend + 0.26 * fold + 0.18 * grain + 0.07 * fleck, 0.12, 1.12);
    let intensity = Math.min(1, Math.sqrt(strength) * exposure);
    if (z === 1) {
      const dx = x - eyeX, dy = y - eyeY, r = Math.hypot(dx, dy) / half;
      const theta = Math.atan2(dy, dx) + angle;
      const phase = theta * 5 + (src.spin || 1) * Math.log1p(7 * r) * (17 + 2.75 * ca) + 1.37 * bend + 0.47 * grain + 0.11 * fleck;
      const strand = 0.5 + 0.5 * Math.cos(phase * 2 + theta + fold * 3);
      const spiral = Math.pow(0.5 + 0.5 * Math.sin(phase), 4) * (0.61 + 0.39 * strand);
      const drop = intensity * (180 * bell(r / 0.24) + 34 * spiral) * lfStep(5, 115, -wd[k]);
      dem[k] -= drop;
      depth[k] += drop;
      seam[k] = 255 * spiral;
    } else {
      const U = a + 82 * fold + 31 * bend + 9 * grain, V = b + 62 * bend - 42 * fold + 11 * grain + 3 * fleck;
      const ridge = 0.5 + 0.5 * Math.cos(V / 49 + U / 204 + 1.7 * grain);
      const fracture = noise(U / 246, V / 207) + 0.19 * grain + 0.06 * fleck;
      const broken = Math.abs(fracture);
      let cut = 0, relief = 0;
      switch (z) {
        case 2:
          fault[k] = fracture;
          cut = 1 - lfStep(8e-3, 0.105, broken);
          relief = 17 * lfStep(0.1, 0.58, broken) + 5 * grain + 2 * fleck - 5 * cut;
          break;
        case 3: {
          if (frost) {
            const g = frost.section(k, x, y, grain, fleck);
            intensity = Math.sqrt(strength);
            relief = g.relief;
            cut = g.cut;
            break;
          }
          const band = Math.sin(V / 52 + 0.65 * grain + U / 690);
          cut = (1 - lfStep(0.035, 0.28, Math.abs(Math.sin(U / 38 + V / 185 + 1.9 * grain)))) * lfStep(-0.6, 0.5, band);
          relief = 12 + 8 * band + 4 * ridge + 4 * fold - 5 * cut;
          break;
        }
        case 4:
          cut = Math.pow(Math.max(0, 1 - 1.1 * broken), 3) * lfStep(-0.45, 0.35, grain);
          relief = 7 * ridge + 21 * cut + 4 * fleck;
          break;
        case 5:
          cut = lfStep(-0.42, 0.48, bend + 0.52 * grain);
          relief = 7 * fold + 4 * cut + 2 * grain;
          break;
        case 6: {
          const wall = rift && rift(x, y, cf);
          cut = wall ? wall.cut : 0;
          relief = (wall ? wall.height * 0.76 : 0) + 6 * grain + 4 * fold;
          break;
        }
        case 7:
          cut = 1 - lfStep(-0.46, 0.23, grain + 0.52 * bend + 0.33 * fleck);
          relief = 1.9 * grain + 1.2 * fleck - 2.6 * cut;
          break;
        case 8:
          cut = 1 - lfStep(0.04, 0.24, broken);
          relief = 8 * fold + 3 * grain + 2 * ridge - 3.8 * cut;
          break;
      }
      const bank = Math.min(wd[k], cd[k]);
      const clear = lfStep(6, z === 3 && frost ? 180 : 94, bank);
      const core = town ? 0.065 + 0.38 * lfStep(0.15, 0.76, Math.hypot(x, y) / half) : atSite ? 1.3 : 0.56;
      const dz = relief * intensity * clear * core;
      dem[k] += dz;
      if (depth[k] > -900) depth[k] = Math.min(-1e-3, depth[k] - dz);
      intensity *= z === 2 ? 0.22 + 0.78 * lfStep(2, 34 + 12 * grain, bank) : 0.61 + 0.39 * lfStep(1, 32, bank);
      seam[k] = 255 * cut * clear;
    }
    zone[k] = z;
    power[k] = 255 * intensity;
    counts[z] += power[k];
    if (counts[z] > counts[dominant]) dominant = z;
  }
  if (!dominant) return;
  f.realm = { zone, power, seam, dominant, eyeX, eyeY, share: counts[dominant] / (255 * dem.length) };
  if (counts[2]) f.realm.fault = fault;
  if (frost) f.realm.frost = frost;
  const read = fineSampler(input);
  input.wetland = input.wetland.slice();
  for (let j = 0; j < n; ++j) for (let i = 0; i < n; ++i) {
    const x = i * cell - half, y = j * cell - half, q = j * n + i;
    const k = Math.round(j * cell / cf) * nf + Math.round(i * cell / cf);
    if (!zone[k]) continue;
    input.elevation[q] = read(dem, x, y);
    const h = power[k] / 255;
    if (zone[k] === 7) input.wetland[q] = Math.max(input.wetland[q], h * (0.5 + 0.5 * seam[k] / 255));
    else if (zone[k] === 2 || zone[k] === 3 || zone[k] === 8) input.wetland[q] *= 1 - h;
  }
}
function magicCover(site, x, y) {
  const { nf, cf, realm } = site.fine;
  const k = clamp(Math.round((y + site.half) / cf), 0, nf - 1) * nf + clamp(Math.round((x + site.half) / cf), 0, nf - 1);
  const h = realm.power[k] / 255, seam = realm.seam[k] / 255;
  switch (realm.zone[k]) {
    case 2:
      return h > 0.66 || h * seam > 0.25 ? COVER.rock : h > 0.44 ? COVER.barren : 0;
    case 3:
      return h > 0.68 || h * seam > 0.31 ? COVER.rock : h > 0.46 ? COVER.barren : 0;
    case 4:
      return h * (0.65 + 0.75 * seam) > 0.47 ? COVER.rock : 0;
    case 5:
      return h * (0.84 + 0.6 * seam) > 0.54 ? COVER.forest : 0;
    case 6:
      return h * seam > 0.09 || h > 0.84 ? COVER.rock : 0;
    case 7:
      return h * (0.48 + 0.73 * seam) > 0.46 ? COVER.marsh : 0;
    case 8:
      return h * (0.83 + 0.45 * seam) > 0.65 ? COVER.barren : 0;
    default:
      return 0;
  }
}
function deepDensity(city) {
  return 12e3 + 27e3 * lfStep(1e3, 16500, city.population);
}
function sculptDeepCity(input) {
  const d = input.city.deep, f = input.fine;
  if (!d || f.deep) return;
  const { half, n, cell } = input.frame, { nf, cf, dem, kind, depth, wd } = f, read = fineSampler(input);
  const cave = d.kind === "cave", sealed = !cave && !d.aquatic;
  const seed = hash32(d.seed, d.kind, "bed"), noise = noise2(seed), R = rng(seed);
  const phase = d.directions[0] ?? R() * Math.PI * 2, cs = Math.cos(phase), sn = Math.sin(phase);
  const radius = clamp(Math.sqrt(input.city.population / deepDensity(input.city) / Math.PI) * 1e3, 96, half * 0.48);
  const shells = [], count = sealed ? d.domes : 0;
  if (count) {
    const core = count >= 5 || count === 1;
    if (core) shells.push({ x: 0, y: 0, r: radius * (count === 1 ? 1.32 : 0.55) });
    const ring = count - shells.length, offset = ring === 2 ? 0.56 : ring === 3 ? 0.69 : ring === 4 ? 0.77 : 0.91;
    for (let i = 0; i < ring; i++) {
      const angle = phase + i * Math.PI * 2 / ring;
      shells.push({ x: Math.cos(angle) * radius * offset, y: Math.sin(angle) * radius * offset, r: radius * 1.29 / Math.sqrt(count) });
    }
  }
  const ridge = new Uint8Array(dem.length), food = new Uint8Array(dem.length), glow = new Uint8Array(dem.length);
  const reserve = new Uint8Array(dem.length), pillars = [];
  if (cave) {
    const number = d.geology === 3 ? 28 : d.geology === 2 ? 21 : 15;
    for (let i = 0; i < number; i++) {
      const angle = phase + Math.PI * 2 * (i + R() * 0.62) / number, dist = radius * (0.68 + R() * 0.86);
      if (d.directions.some((a) => Math.cos(angle - a) > 0.984)) continue;
      pillars.push({ x: Math.cos(angle) * dist, y: Math.sin(angle) * dist, r: clamp(radius * (0.04 + 0.095 * R()), 28, 132) });
    }
  }
  const columns = new Float32Array(dem.length);
  for (const p of pillars) {
    const scale = p.r / cf, dist = 1.35 * scale, x = (p.x + half) / cf, y = (p.y + half) / cf;
    const axis = phase + 1.2 * noise(p.x / 227, p.y / 227), dx = Math.cos(axis) / scale, dy = Math.sin(axis) / scale;
    for (let i = Math.max(0, Math.floor(y - dist)); i <= Math.min(nf - 1, y + dist); i++) for (let j = Math.max(0, Math.floor(x - dist)); j <= Math.min(nf - 1, x + dist); j++) {
      const k = i * nf + j;
      const u = (j - x) * dx + (i - y) * dy, v = (i - y) * dx - (j - x) * dy;
      const edge = Math.max(Math.abs(u), 1.33 * Math.abs(v), 0.79 * Math.abs(u + v), 0.71 * Math.abs(u - 1.37 * v));
      const cut = edge + 0.17 * noise(j / scale * 1.6, i / scale * 1.6) + 0.055 * noise(j * 0.14, i * 0.14);
      const column = 0.24 * (1 - lfStep(0.76, 1.21, cut)) + 0.76 * (1 - lfStep(0.41, 0.85, cut));
      columns[k] = Math.max(columns[k], column);
    }
  }
  for (let j = 0; j < nf; j++) for (let i = 0; i < nf; i++) {
    const k = j * nf + i;
    if (kind[k] || depth[k] > 0) continue;
    const x = i * cf - half, y = j * cf - half, r = Math.hypot(x, y);
    const a = x * cs + y * sn, b = y * cs - x * sn;
    const cloud = noise(a / 320, b / 287), band = noise(a / 153 + 11, b / 81), grain = noise(x / 31, y / 36 + 8);
    const outside = lfStep(radius * 0.7, radius * 1.73 + 135, r), clear = lfStep(4, 48, wd[k]);
    let stone, bloom, height;
    const bedding = noise((a + 51 * cloud + 9 * band) / 576 + 3.4, (b + 48 * cloud) / 344 - 6.2) + 0.24 * cloud + 0.12 * band + 0.027 * grain;
    if (cave) {
      const lip = 0.6 * lfStep(0.08, 0.24, bedding) + 0.28 * lfStep(0.27, 0.45, bedding) + 0.12 * lfStep(0.52, 0.69, bedding);
      stone = Math.max(lip * outside, columns[k] * (0.92 + 0.23 * grain));
      bloom = lfStep(0.15, 0.7, cloud + 0.56 * band + 0.22 * grain + d.ore * 3e-3);
      height = (23 + 39 * outside) * stone + (0.24 + outside) * (cloud * 6 + band * 1.4 + grain * 0.31);
    } else {
      const tide = d.flow / 100, abyss = clamp(-d.level / 5600, 0, 1);
      const shelf = bedding + (d.geology === 3 ? 0.19 : 0);
      const coral = 0.47 * lfStep(-0.09, 0.18, shelf) + 0.39 * lfStep(0.24, 0.39, shelf) + 0.14 * lfStep(0.49, 0.73, shelf);
      const channel = lfStep(0.12, 0.67, -shelf);
      stone = coral * (0.26 + 0.72 * outside);
      bloom = lfStep(0.1, 0.75, cloud - 0.44 * band + 0.68 * grain + 0.4 * coral);
      height = (0.12 + outside) * (24 * stone + 3 * cloud + band * (0.9 + tide) - channel * (9 + 8 * abyss));
      if (sealed) {
        let min = Infinity;
        for (const q of shells) min = Math.min(min, Math.hypot(x - q.x, y - q.y) - q.r);
        const away = lfStep(-15, 46, min);
        reserve[k] = 255 * away;
        stone *= away;
        height = height * away + (0.9 + 0.24 * band) * (1 - away);
      }
    }
    const dz = height * clear;
    dem[k] += dz;
    if (depth[k] > -900) depth[k] = Math.min(-1e-3, depth[k] - dz);
    ridge[k] = clamp(255 * stone * clear, 0, 255);
    glow[k] = 255 * bloom * clear;
    food[k] = 255 * clamp(0.23 + d.food * 6e-3 + cloud * 0.43 - band * 0.28 + grain * 0.1 - stone * 0.54, 0, 1) * clear;
  }
  f.deep = { ridge, glow, food, reserve, shells, cave, sealed, cs, sn };
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    if (input.land[k] > 0) input.elevation[k] = read(dem, i * cell - half, j * cell - half);
  }
  input.landform.notes = [cave ? "承顶岩柱之间挖出街巷，地热与渗水滋养菌田。" : sealed ? "海床上的穹室共用密封进出口，通廊沿本层航路展开。" : "潮流在海床刻出波纹，居民依礁台营建。"];
  if (cave) input.landform.kind = input.rivers.length ? "river" : input.waterKind.includes(2) ? "estuary" : "valley";
}
function cityBubbles(deep, blocks, roads) {
  if (deep.cave || !blocks.length) return [];
  const groups = (deep.sealed ? deep.shells : [{ x: 0, y: 0 }]).map(({ x, y }) => ({ x, y, lots: [] }));
  for (const b of blocks) {
    const [x, y] = centroidOf(b.poly);
    let best, dist = Infinity;
    for (const g of groups) {
      const l = (g.x - x) ** 2 + (g.y - y) ** 2;
      if (l < dist) {
        best = g;
        dist = l;
      }
    }
    best.lots.push({ x, y, poly: b.poly });
  }
  for (const g of groups) if (!g.lots.length) {
    let src, index, d = Infinity;
    for (const p of groups) if (p.lots.length > 1) p.lots.forEach(({ x, y }, i) => {
      const l = (g.x - x) ** 2 + (g.y - y) ** 2;
      if (l < d) {
        d = l;
        src = p;
        index = i;
      }
    });
    if (src) g.lots.push(src.lots.splice(index, 1)[0]);
  }
  const bubbles = [];
  for (const { lots } of groups) {
    if (!lots.length) continue;
    let l = Infinity, t = Infinity, r = -Infinity, b = -Infinity;
    for (const { poly } of lots) for (let i = 0; i < poly.length; i += 2) {
      l = Math.min(l, poly[i]);
      r = Math.max(r, poly[i]);
      t = Math.min(t, poly[i + 1]);
      b = Math.max(b, poly[i + 1]);
    }
    const q = { x: (l + r) / 2, y: (t + b) / 2, r: 0, gates: [] };
    for (const { poly } of lots) for (let i = 0; i < poly.length; i += 2)
      q.r = Math.max(q.r, Math.hypot(q.x - poly[i], q.y - poly[i + 1]));
    q.r += deep.sealed ? 16 : 28;
    bubbles.push(q);
  }
  for (const q of bubbles) for (const { pts: [x, y, u, v] } of roads) {
    const dx = u - x, dy = v - y, ax = x - q.x, ay = y - q.y, a = dx * dx + dy * dy;
    const b = dx * ax + dy * ay, k = b * b - a * (ax * ax + ay * ay - q.r * q.r);
    if (k <= 0) continue;
    for (const s of [(-b - Math.sqrt(k)) / a, (-b + Math.sqrt(k)) / a]) {
      if (s < 0 || s > 1) continue;
      const gx = x + s * dx, gy = y + s * dy;
      if (bubbles.some((o) => o !== q && (gx - o.x) ** 2 + (gy - o.y) ** 2 < (o.r + 7) ** 2)) continue;
      const angle = Math.atan2(gy - q.y, gx - q.x);
      if (!q.gates.some((t) => Math.cos(t - angle) > Math.cos(16 / q.r))) q.gates.push(angle);
    }
  }
  return bubbles;
}
function deepLandscape(site, blocks, roads, fields, seed) {
  const deep = site.fine.deep, half = site.half;
  const bubbles = cityBubbles(deep, blocks, roads);
  const n = Math.min(961, Math.ceil(2 * half / 6) + 1), step = 2 * half / (n - 1), mask = new Uint8Array(n * n);
  for (const b of blocks) rasterPoly(mask, n, step, half, b.poly, 1);
  for (const road of roads) rasterLine(mask, n, step, half, ...road.pts, road.w / 2 + 2, 1);
  const { pts, off, tone } = fields;
  for (let i = 0; i < tone.length; i++)
    rasterPoly(mask, n, step, half, pts.subarray(2 * off[i], i + 1 < off.length ? 2 * off[i + 1] : pts.length), 1);
  const dist = lfDist(mask, n, n, step), rnd = rng(hash32(seed, "colonies")), noise = noise2(hash32(seed, "patches"));
  const spacing = Math.max(15, half / 168), colonies = [];
  for (let j = -half + 20; j < half - 20; j += spacing) for (let i = -half + 20; i < half - 20; i += spacing) {
    const x = i + spacing * rnd(), y = j + spacing * rnd();
    if (x > half - 20 || y > half - 20) continue;
    const ridge = site.fbil(deep.ridge, x, y) / 255, wet = site.fbil(deep.food, x, y) / 255;
    const bloom = site.fbil(deep.glow, x, y) / 255;
    const patch = noise(x / 134, y / 134) + 0.6 * noise(x / 47, y / 47);
    const growth = 0.52 * patch + 0.36 * bloom + 0.21 * wet + 0.13 * ridge;
    if (rnd() > 0.04 + clamp(growth - 0.18, 0, 0.88)) continue;
    const r = (6 + 9 * rnd()) * (0.8 + 0.54 * clamp(growth, 0, 1));
    const cell = Math.round((x + half) / step) + n * Math.round((y + half) / step);
    if (dist[cell] < r + step || site.wet(x, y, r + 2) || bubbles.some((q) => (q.x - x) ** 2 + (q.y - y) ** 2 < (q.r + r + 5) ** 2)) continue;
    const local = noise(x / 89 + 7, y / 94 - 5) + rnd() * 0.46;
    const kind = ridge > 0.3 ? bloom > 0.5 ? 1 : 0 : wet > 0.61 && local < 0.65 ? 2 : local < -0.16 ? 0 : local < 0.19 ? 3 : local < 0.55 ? 5 : bloom > 0.58 ? 4 : 1;
    colonies.push(x, y, r, kind * 6 + rnd.int(6));
  }
  return { cave: deep.cave, sealed: deep.sealed, shells: deep.sealed ? bubbles : [], shield: deep.sealed ? null : bubbles[0], colonies: Float32Array.from(colonies) };
}
function sculptAncientGround(input) {
  const src = input.ancientGround, f = input.fine;
  if (!src || f.ancient) return;
  const { n, cell, half } = input.frame, { nf, cf, kind, dem, depth, wd, cd } = f;
  const root = src.kind === "root", read = fineSampler(input);
  const noise = noise2(hash32(input.key.worldSeed, "ancient", input.frame.gx, input.frame.gy));
  const theta = Math.atan2(-src.center[1], -src.center[0]), ca = Math.cos(theta), sa = Math.sin(theta);
  const bankAt = (x, y) => lfStep(1, 18, read(wd, x, y));
  const data = root ? self.TreeGround.build(src, half, nf, cf, false, bankAt, { rng, hash32, noise2 }) : { ridge: new Uint8Array(dem.length) };
  const { ridge } = data;
  for (let j = 0; j < nf; j++) for (let i = 0; i < nf; i++) {
    const k = j * nf + i, x = i * cf - half, y = j * cf - half;
    const bank = lfStep(7, 58, Math.min(wd[k], cd[k]));
    if (!root && !bank || kind[k] || depth[k] > 0) {
      ridge[k] = 0;
      continue;
    }
    const grain = noise(x / 73, y / 66), fold = noise(x / 241 - 10, y / 232 + 4);
    let dz;
    if (root) {
      const h = ridge[k] / 255;
      dz = h * (14 + 6 * fold + 2 * grain) + bank * (1.8 * fold + grain) * data.forest[k] / 255;
    } else {
      const a = x * ca + y * sa, b = y * ca - x * sa;
      const layer = a + 78 * fold + 22 * grain + 4 * noise(b / 30, a / 27);
      const terrace = Math.pow(0.5 + 0.5 * Math.sin(layer / 29), 3);
      const rock = bank * terrace * clamp(0.62 + 0.43 * fold + 0.28 * grain, 0.12, 1);
      ridge[k] = 255 * rock;
      dz = rock * 10 + bank * (4 * fold + 1.8 * grain);
    }
    dz *= input.city.population > 0 ? 0.34 + 0.66 * lfStep(0.12, 0.65, Math.hypot(x, y) / half) : 1;
    dem[k] += dz;
    if (depth[k] > -900) depth[k] = Math.min(-1e-3, depth[k] - dz);
  }
  f.ancient = data;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    if (input.land[k] > 0) input.elevation[k] = read(dem, i * cell - half, j * cell - half);
  }
}
function analyse(input, site) {
  if (input.magicSurface) sculptMagicGround(input);
  if (input.ancientGround) sculptAncientGround(input);
  if (input.city.deep) sculptDeepCity(input);
  site = site || new Site(input);
  const n = site.n, c = site.cell, builtR0 = Math.sqrt(Math.min(Math.PI * 2800 * 2800, input.city.population / 11e3 * 1e6) / Math.PI);
  let waterNear = 1e9, riverNear = 1e9, riverW = 0, lo = Infinity, hi = -Infinity, ss = 0, sn = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, x = site.X(i), y = site.Y(j), d = Math.hypot(x, y);
    if (site.land[k] <= 0) {
      if (d < waterNear) waterNear = d;
      continue;
    }
    const rd = site.riverD[k];
    if (rd < 0 && d < riverNear) {
      riverNear = d;
      riverW = site.riverWidthAt(x, y);
    }
    if (d < builtR0 * 1.2) {
      const e = site.elev[k];
      lo = Math.min(lo, e);
      hi = Math.max(hi, e);
      ss += site.slope[k];
      sn++;
    }
  }
  void c;
  return { site, stats: { waterNear, riverNear, riverW, relief: isFinite(hi - lo) ? hi - lo : 0, slopeMean: sn ? ss / sn : 0, builtR: builtR0 } };
}
function moatClearance(moats) {
  const segments = [], grid = new Grid(72);
  for (const moat of moats) {
    if (!moat.water) continue;
    const pts = moat.pts, half = moat.w / 2;
    for (let i = 0; i < (moat.closed === false ? pts.length - 2 : pts.length); i += 2) {
      const j = (i + 2) % pts.length;
      const x = pts[i], y = pts[i + 1], x1 = pts[j], y1 = pts[j + 1];
      grid.insertBox(segments.length, Math.min(x, x1) - half, Math.min(y, y1) - half, Math.max(x, x1) + half, Math.max(y, y1) + half);
      segments.push([x, y, x1, y1, half]);
    }
  }
  const hits = [], stamp = new Int32Array(segments.length);
  let mark = 0;
  return (x, y, x1, y1, pad) => {
    if (!segments.length) return true;
    hits.length = 0;
    grid.query(Math.min(x, x1) - pad, Math.min(y, y1) - pad, Math.max(x, x1) + pad, Math.max(y, y1) + pad, hits, stamp, ++mark);
    return hits.every((i) => {
      const [a, b, c, d, half] = segments[i];
      return distSegSeg(x, y, x1, y1, a, b, c, d) >= half + pad;
    });
  };
}
function addMoatCrossings(g, moats, spans) {
  for (const moat of moats) {
    if (!moat.water) continue;
    const pts = moat.pts, count = pts.length / 2;
    const half = moat.w / 2 + 2;
    for (let i = 0; i < (moat.closed === false ? count - 1 : count); i++) {
      const j = (i + 1) % count;
      const x = pts[2 * i], y = pts[2 * i + 1], x1 = pts[2 * j], y1 = pts[2 * j + 1];
      const len = Math.hypot(x1 - x, y1 - y);
      if (len < 1e-6) continue;
      const ux = (x1 - x) / len, uy = (y1 - y) / len;
      const edges = g.edgesNear(Math.min(x, x1) - half, Math.min(y, y1) - half, Math.max(x, x1) + half, Math.max(y, y1) + half);
      for (const e of edges) {
        if (g.ebridge[e]) continue;
        const a = g.ea[e], b = g.eb[e], rx = g.x[a] - x, ry = g.y[a] - y;
        const dx = g.x[b] - g.x[a], dy = g.y[b] - g.y[a];
        let lo = 0, hi = 1;
        const clip = (at2, delta, min, max) => {
          if (Math.abs(delta) < 1e-8) return at2 >= min && at2 <= max;
          const t0 = (min - at2) / delta, t1 = (max - at2) / delta;
          lo = Math.max(lo, Math.min(t0, t1));
          hi = Math.min(hi, Math.max(t0, t1));
          return hi > lo;
        };
        const add = (from, to) => {
          if (to - from < 1e-6) return;
          if (!spans.has(e)) spans.set(e, []);
          spans.get(e).push([from, to]);
        };
        if (clip(rx * ux + ry * uy, dx * ux + dy * uy, 0, len) && clip(-rx * uy + ry * ux, -dx * uy + dy * ux, -half, half)) add(lo, hi);
        if (i === 0 && moat.closed === false) continue;
        const d2 = dx * dx + dy * dy;
        if (d2 < 1e-8) continue;
        const t = -(rx * dx + ry * dy) / d2;
        const gap = half * half - (rx + t * dx) ** 2 - (ry + t * dy) ** 2;
        if (gap > 0) {
          const dt = Math.sqrt(gap / d2);
          add(Math.max(0, t - dt), Math.min(1, t + dt));
        }
      }
    }
  }
}
function straightenMoatCrossings(g, moats, fort, site) {
  for (const m of moats) {
    if (!m.water) continue;
    const P = m.pts, n = P.length / 2, segs = m.closed !== false ? n : n - 1, half = m.w / 2;
    const near = (x, y) => {
      let best = null;
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % n, ax = P[i * 2], ay = P[i * 2 + 1], bx = P[j * 2], by = P[j * 2 + 1];
        const t = projSeg(x, y, ax, ay, bx, by), qx = ax + (bx - ax) * t, qy = ay + (by - ay) * t, d = Math.hypot(qx - x, qy - y);
        if (!best || d < best.d) best = { d, qx, qy, t, i, tx: bx - ax, ty: by - ay };
      }
      return best;
    };
    const crosses = (ax, ay, bx, by) => {
      for (let i = 0; i < segs; i++) {
        const j = (i + 1) % n;
        if (segX(ax, ay, bx, by, P[i * 2], P[i * 2 + 1], P[j * 2], P[j * 2 + 1], 1e-9)) return true;
      }
      return false;
    };
    const kind = new Int8Array(g.nodeCount);
    const info = [];
    for (let nd = 0; nd < g.nodeCount; nd++) {
      if (!g.degree(nd)) continue;
      const q = near(g.x[nd], g.y[nd]);
      info[nd] = q;
      if (!q || q.d > half + 60) continue;
      const wd = fort?.dWall ? fort.dWall(g.x[nd], g.y[nd], 400) : 400;
      kind[nd] = q.d < half - 1.5 ? 2 : wd < q.d || fort?.inside?.(g.x[nd], g.y[nd]) ? 1 : 3;
    }
    const seen = new Uint8Array(g.nodeCount), jobs = [];
    for (let nd = 0; nd < g.nodeCount; nd++) {
      if (kind[nd] !== 2 || seen[nd]) continue;
      const comp = [nd], edges = /* @__PURE__ */ new Set(), inner = /* @__PURE__ */ new Set(), outer = /* @__PURE__ */ new Set();
      seen[nd] = 1;
      for (let k = 0; k < comp.length; k++) for (const e of g.adj[comp[k]]) {
        if (!g.alive[e]) continue;
        edges.add(e);
        const o = g.other(e, comp[k]);
        if (kind[o] === 2) {
          if (!seen[o]) {
            seen[o] = 1;
            comp.push(o);
          }
        } else if (kind[o] === 1) inner.add(o);
        else outer.add(o);
      }
      jobs.push({ edges: [...edges], inner: [...inner], outer: [...outer], water: comp });
    }
    for (let e = 0; e < g.ea.length; e++) {
      if (!g.alive[e]) continue;
      const a = g.ea[e], b = g.eb[e];
      if (kind[a] === 2 || kind[b] === 2 || !crosses(g.x[a], g.y[a], g.x[b], g.y[b])) continue;
      const ia = kind[a] === 1, ib = kind[b] === 1;
      if (ia === ib) continue;
      jobs.push({ edges: [e], inner: [ia ? a : b], outer: [ia ? b : a], water: [] });
    }
    for (const job of jobs) {
      if (!job.inner.length || !job.outer.length || job.inner.length > 2) continue;
      const I = job.inner[0], q = info[I];
      if (!q) continue;
      const tl = Math.hypot(q.tx, q.ty) || 1, tx = q.tx / tl, ty = q.ty / tl;
      const oblique = (ax, ay, bx, by) => {
        const l = Math.hypot(bx - ax, by - ay) || 1;
        return Math.abs(((bx - ax) * tx + (by - ay) * ty) / l) > 0.34;
      };
      if (job.inner.length === 1 && job.outer.length === 1) {
        const O = job.outer[0];
        const straight = !oblique(g.x[I], g.y[I], g.x[O], g.y[O]) && job.water.every((w2) => distPtSeg(g.x[w2], g.y[w2], g.x[I], g.y[I], g.x[O], g.y[O]) < 3);
        if (straight) continue;
      }
      let w = 0, cls = 2;
      for (const e of job.edges) {
        w = Math.max(w, g.ew[e]);
        cls = Math.min(cls, g.ecls[e]);
      }
      const widthTo = /* @__PURE__ */ new Map();
      for (const e of job.edges) for (const nd of [g.ea[e], g.eb[e]]) if (kind[nd] !== 2) widthTo.set(nd, [g.ew[e], g.ecls[e]]);
      const ports = [];
      for (const nd of job.inner) {
        const qi = info[nd];
        let nx = qi.qx - g.x[nd], ny = qi.qy - g.y[nd];
        const d = Math.hypot(nx, ny);
        if (d < 0.5 || d > half + 40 || qi.t <= 0.01 || qi.t >= 0.99) {
          ports.length = 0;
          break;
        }
        nx /= d;
        ny /= d;
        const qx = qi.qx + nx * (half + 5), qy = qi.qy + ny * (half + 5);
        if (crosses(qx, qy, qx + nx * 4, qy + ny * 4) || !site.segDry(g.x[nd], g.y[nd], qx, qy, w / 2, 2)) {
          ports.length = 0;
          break;
        }
        ports.push([nd, qx, qy]);
      }
      if (!ports.length) continue;
      const links = job.outer.map((O) => {
        let best = null;
        for (const pt of ports) {
          const d = Math.hypot(pt[1] - g.x[O], pt[2] - g.y[O]);
          if (!crosses(pt[1], pt[2], g.x[O], g.y[O]) && site.segDry(pt[1], pt[2], g.x[O], g.y[O], w / 2, 2) && (!best || d < best.d)) best = { pt, d };
        }
        return best && [O, best.pt];
      });
      if (links.some((l) => !l)) continue;
      for (const e of job.edges) g.removeEdge(e);
      const portNode = /* @__PURE__ */ new Map();
      for (const [nd, qx, qy] of ports) {
        const [pw, pc] = widthTo.get(nd) || [w, cls];
        portNode.set(nd, g.addSegment(nd, qx, qy, Math.max(pw, w * 0.9), Math.min(pc, cls), false, 4));
      }
      for (const [O, pt] of links) {
        const from = portNode.get(pt[0]), [ow, oc] = widthTo.get(O) || [w, cls];
        if (Math.hypot(g.x[from] - g.x[O], g.y[from] - g.y[O]) > 0.5) g.addSegment(from, g.x[O], g.y[O], ow, oc, false, 0.05);
      }
    }
  }
}
function spanWaterCrossings(g, creeks, moats) {
  const spans = creekBridgeSpans(g, creeks);
  addMoatCrossings(g, moats, spans);
  for (const [e, runs] of spans) {
    const a = g.ea[e], b = g.eb[e], ax = g.x[a], ay = g.y[a], dx = g.x[b] - ax, dy = g.y[b] - ay;
    runs.sort((u, v) => u[0] - v[0]);
    const merged = [];
    for (const run of runs) {
      const last = merged[merged.length - 1];
      if (last && last[1] >= run[0] - 1e-3) last[1] = Math.max(last[1], run[1]);
      else merged.push(run);
    }
    g.removeEdge(e);
    let node2 = a;
    const nodeAt = (t) => t < 1e-3 ? a : t > 0.999 ? b : g.addNode(ax + dx * t, ay + dy * t);
    for (const [from, to] of merged) {
      const start = nodeAt(from), end = nodeAt(to);
      if (node2 !== start) g.pushEdge(node2, start, g.ew[e], g.ecls[e], false);
      if (start !== end) g.pushEdge(start, end, g.ew[e], g.ecls[e], true);
      node2 = end;
    }
    if (node2 !== b) g.pushEdge(node2, b, g.ew[e], g.ecls[e], false);
  }
}
function trimDeadEnds(g) {
  const ends = [];
  for (let n = 0; n < g.nodeCount; n++) {
    if (g.degree(n) === 1) ends.push(n);
  }
  for (const end of ends) {
    let node2 = end;
    while (g.degree(node2) === 1) {
      const edge = g.adj[node2][0];
      if (!g.ebridge[edge] && (g.nodeKeep[node2] || g.ecls[edge] === 0)) break;
      const next = g.other(edge, node2);
      g.removeEdge(edge);
      node2 = next;
    }
  }
}
const COAST_WORKS = /* @__PURE__ */ new Set(["work-seawall", "work-polder", "work-coast-defense", "work-breakwater"]);
const CANAL_WORKS = /* @__PURE__ */ new Set(["work-grand-canal", "work-isthmus-canal"]);
const RIDGE_WORKS = /* @__PURE__ */ new Set(["work-great-wall", "work-beacon-line"]);
const RIVER_WORKS = /* @__PURE__ */ new Set(["work-irrigation", "work-marsh-drain", "work-dam", "work-bridge", "work-levee", "work-aqueduct", ...CANAL_WORKS]);
const SITE_CROSSINGS = /* @__PURE__ */ new Set(["work-bridge", "work-imperial-road", "work-plank-road", "work-railway", "work-aqueduct"]);
const mixNumber = (a, b, t) => a + (b - a) * t;
const bell = (x) => Math.exp(-x * x);
const acrossFrame = (heading) => Math.atan(clamp(Math.tan(heading), -0.78, 0.78));
function siteBasis(heading) {
  const c = Math.cos(heading), s = Math.sin(heading);
  return {
    along: (x, y) => c * x + s * y,
    cross: (x, y) => c * y - s * x,
    point: (a, b) => [c * a - s * b, s * a + c * b]
  };
}
function fineSampler(input) {
  const { nf, cf } = input.fine, half = input.frame.half;
  return (field, x, y) => {
    const u = clamp((x + half) / cf, 0, nf - 1), v = clamp((y + half) / cf, 0, nf - 1);
    const i = Math.min(nf - 2, Math.floor(u)), j = Math.min(nf - 2, Math.floor(v)), k = j * nf + i;
    return mixNumber(mixNumber(field[k], field[k + 1], u - i), mixNumber(field[k + nf], field[k + nf + 1], u - i), v - j);
  };
}
function siteRiverLine(rivers, reach) {
  let best = null;
  for (const river of rivers) {
    const points = [];
    for (let i = 0; i < river.pts.length; i += 3) points.push(river.pts[i], river.pts[i + 1]);
    const line = new LfLine(points);
    const near = line.near(0, 0, reach);
    if (!near) continue;
    const width = mixNumber(river.pts[near.i * 3 + 2], river.pts[near.i * 3 + 5], near.t);
    const score = near.d - Math.min(200, width) * 0.35;
    if (!best || score < best.score) best = { river, line, near, width, score };
  }
  return best;
}
function siteRiverPoints(line, widthAt) {
  return {
    shaped: true,
    mouth: false,
    pts: Float32Array.from(line.P.flatMap((x, i) => i % 2 ? [x, widthAt(line.acc[i >> 1])] : [x]))
  };
}
function siteWaterDistances(fine) {
  const { nf: n, cf: cell, kind } = fine;
  const toWater = lfDist(kind, n, n, cell);
  const toLand = lfDist(kind.map((k) => Number(k === 0)), n, n, cell);
  const toRiver = lfDist(kind.map((k) => Number(k === 3)), n, n, cell);
  fine.wd = toWater.map((d, k) => kind[k] ? -toLand[k] : d);
  fine.rd = toRiver.map((d, k) => kind[k] === 3 ? -toLand[k] : d);
  const lakes = kind.map((k) => Number(k === 2 || k === 4));
  fine.lakeDistance = lakes.some(Boolean) ? lfDist(lakes, n, n, cell) : null;
}
function glacierSection(a, b, h, frost = false) {
  const u = a / h, v = b / h;
  const axis = 0.12 * Math.sin(3.8 * u + 0.3) + 0.038 * Math.sin(7 * u);
  const head = bell((u + 0.55) / 0.34), taper = lfStep(0.14, 0.68, u);
  const cross = (v - axis) / (0.135 + 0.16 * head - 0.046 * taper);
  const sideAxis = axis + 0.94 * Math.max(0, -u - 0.02);
  const side = (v - sideAxis) / (0.086 + 0.064 * bell((u + 0.48) / 0.22));
  const main = Math.hypot(cross, Math.max(0, u - 0.22) / 0.42, Math.max(0, -u - 0.65) / 0.37);
  const branch = Math.hypot(side, Math.max(0, u + 0.1) / 0.18, Math.max(0, -u - 0.52) / 0.27);
  const margin = Math.min(main, branch) + 0.022 * Math.sin(23 * u + 7 * v) + 0.011 * Math.sin(51 * u - 5 * v);
  const ice = 1 - lfStep(0.94, 1.075, margin);
  const lane = branch < main ? side : cross;
  const flowBand = Math.sin(23 * lane + 2.3 * Math.sin(u * 5) + 0.65 * Math.sin(13 * lane + u * 7));
  const shear = lfStep(0.52, 0.94, Math.abs(lane)) * 0.52;
  const fall = bell((u + 0.1) / 0.13) + 0.76 * bell((u - 0.39) / 0.105);
  let fissure = 0;
  if (!frost) {
    const slit = Math.abs(Math.sin(97 * u + 16 * u * u + 3.1 * lane * lane + 1.4 * Math.sin(27 * u - 3 * lane) + 0.8 * Math.sin(13 * v + 4 * u)));
    const cracks = 1 - lfStep(0.045, 0.28, slit);
    fissure = ice * cracks * clamp(shear + fall, 0, 1) * lfStep(-0.14, 0.53, Math.sin(11 * lane + 19 * u) + 0.65 * Math.cos(7 * lane - 26 * u));
  }
  const seam = Math.abs(cross - (0.24 - 0.36 * u + 0.1 * Math.sin(4.5 * u) + 0.045 * Math.sin(19 * u)));
  const moraine = (1 - lfStep(0.025, 0.13, seam)) * lfStep(-0.25, -0.04, u) + 0.86 * lfStep(0.78, 1.02, margin) + 0.52 * taper * lfStep(0.2, 1, main);
  return { ice, margin, main, cross, fissure, moraine, flowBand, head, fall, lane, branch };
}
function cloudIsles(h, heading, seed) {
  const rnd = rng(hash32(seed, "cloud-isles")), islands = [];
  const slant = 0.32 * Math.sin(heading) + rnd() * 0.46 - 0.23;
  function place(x, y, r) {
    if (Math.abs(x) + r * 1.45 > h || y - r * 1.04 < -h || y + r * 1.98 > h) return false;
    if (islands.some((q) => Math.hypot(x - q.x, (y - q.y + 0.26 * (r - q.r)) * 0.93) < (r + q.r) * 1.06)) return false;
    const grain = hash32(seed, "sky-rock", islands.length), field = noise2(grain);
    const n = Math.max(38, Math.round(r * 0.35)), phase = rnd() * 6.28;
    const tilt = slant * 0.63 + (rnd() - 0.5) * 0.36, aspect = 0.45 + 0.22 * rnd(), root = 0.31 + 0.25 * rnd();
    const north = [], south = [], toe = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n * 2 - 1, sideScale = Math.pow(1 - u * u, 0.46);
      const rough = (t) => field(u * 3.4, t) * 0.14 + field(u * 9, t) * 0.052 + field(u * 25, t) * 0.019;
      const spine = u * tilt + 0.079 * Math.sin(u * 4 + phase) + 0.055 * Math.cos(8 * u - phase);
      const bank = 0.84 + 0.21 * Math.cos(6 * u + phase) + 0.08 * Math.sin(u * 12 + phase);
      north.push(r * (spine - sideScale * Math.max(0.14, aspect * bank + rough(3))));
      south.push(r * (spine + sideScale * Math.max(0.14, aspect * bank + rough(10))));
      const base = sideScale * (root + 0.093 * Math.sin(6 * u - phase) + 0.072 * Math.cos(u * 13) + rough(27));
      toe.push(Math.max(south[i] + r * sideScale * 0.085, r * (aspect * 0.83 + u * tilt * 0.65 + base - 0.1 * Math.abs(u))));
    }
    const island = { x, y, r, grain, north, south, toe };
    if (r > 125 && (!islands.length || rnd() < 0.41)) {
      const prefer = n * (0.31 + 0.38 * rnd()), margin = Math.ceil(n * 0.112);
      const channel = Math.min(12, Math.max(3.6, r * (0.017 + 0.016 * rnd()))), mouth = Math.ceil(n * channel / r);
      let best = -Infinity, index, back, front;
      for (let j = Math.ceil(n * 0.255); j <= n * 0.745; j++) {
        let lo = -Infinity, hi = Infinity, steep = 0;
        for (let i = j - margin; i <= j + margin; i++) {
          lo = Math.max(lo, north[i]);
          hi = Math.min(hi, south[i]);
          if (Math.abs(j - i) <= mouth) steep = Math.max(steep, Math.abs(south[i] - south[j]));
        }
        const score = hi - lo - 2.2 * steep - r * 1.55 * Math.abs(j - prefer) / n;
        if (score > best) {
          best = score;
          index = j;
          back = lo;
          front = hi;
        }
      }
      const dx = r * (2 * index / n - 1);
      const fallSeed = rng(hash32(grain, "pool")), span = front - back;
      const poolY = back + span * (0.35 + 0.09 * fallSeed()), poolRY = Math.min(r * (0.083 + 0.07 * fallSeed()), span * 0.215);
      const poolRX = Math.min(r * (0.095 + 0.064 * fallSeed()), poolRY * 1.54);
      const lipY = south[index] - 0.018 * r;
      for (let i = index - margin; i <= index + margin; i++) {
        const d = (i - index) * 2 * r / n;
        const f = 1 - lfStep(1.05, 3.4, Math.max(0, Math.abs(d) - 2 * r / n) / channel);
        south[i] += f * (lipY + 0.17 * channel * Math.sin(d / channel * 2) - south[i]);
        toe[i] = Math.max(toe[i], south[i] + r * 0.075);
      }
      const drop = Math.max(south[index] + 0.75 * r, Math.max(...toe) + r * (0.28 + 0.26 * rnd()));
      const drift = r * (rnd() - 0.5) * 0.11;
      if (span > r * 0.285) island.fall = {
        dx,
        lip: south[index],
        drop: Math.min(h - y - 85, drop),
        drift,
        poolY,
        poolRX,
        poolRY,
        channel,
        bend: r * (fallSeed() - 0.5) * 0.168
      };
    }
    islands.push(island);
    return true;
  }
  place((rnd() - 0.5) * 0.14 * h, -h * (0.09 + 0.075 * rnd()), h * (0.25 + 0.042 * rnd()));
  const major = 5 + rnd.int(3);
  for (let i = 1; i < major; i++) {
    const r = h * (0.089 + 0.07 * rnd());
    for (let k = 0; k < 38; k++) {
      const x = h * (rnd() - 0.5) * 1.55, y = h * (rnd() - 0.5) * 1.47 + x * slant;
      if (place(x, y, r)) break;
    }
  }
  const parents = islands.slice();
  for (const q of parents) for (let i = 0; i < 1 + rnd.int(3); i++) {
    const r = (0.17 + 0.35 * rnd()) * Math.min(212, q.r);
    for (let k = 0; k < 15; k++) {
      const a = rnd() * 2 * Math.PI, d = (q.r + r) * (1.14 + 0.45 * rnd());
      if (place(q.x + Math.cos(a) * d, q.y + Math.sin(a) * d, r)) break;
    }
  }
  return islands;
}
function leyRelief(fine, h, angles, seed) {
  const { nf: n, cf, dem, depth, wd, cd, kind } = fine;
  const R = rng(seed), N = noise2(seed), strength = new Float32Array(dem.length);
  const core = h * 0.124, points = [];
  const stamps = (x, y, r, amp) => {
    const a = (x + h) / cf, b = (y + h) / cf, z = 2 * r / cf;
    for (let j = Math.max(0, Math.floor(b - z)); j <= Math.min(n - 1, b + z); j++) {
      const row = (j - b) ** 2;
      for (let i = Math.max(0, Math.floor(a - z)); i <= Math.min(n - 1, a + z); i++) {
        const t = 1 - ((i - a) ** 2 + row) / (z * z);
        if (t > 0) strength[j * n + i] = Math.max(strength[j * n + i], t * t * t * amp);
      }
    }
  };
  const paths = [];
  function trace(x0, y0, a, len, width, branch) {
    const ux = Math.cos(a), uy = Math.sin(a), off = R() * 24, sub = R() * 0.32 + 0.3;
    const step = Math.max(cf * 0.75, 2.5);
    let fork = false, line = [];
    for (let u = 0; u < len; u += step) {
      const t = u / len;
      const side = lfStep(0, core, u) * width * (2.9 * N(u / 340, off) + 1.25 * N(u / 135, off + 5) + 0.29 * N(u / 53, off + 8));
      const x = x0 + ux * u - uy * side, y = y0 + uy * u + ux * side;
      if (Math.max(Math.abs(x), Math.abs(y)) >= h - cf) break;
      const r = width * (0.91 + 0.52 * N(x / 94, y / 89) - 0.44 * t);
      const amp = (branch ? 0.76 : 1) * (1 - lfStep(0.78, 1, t));
      stamps(x, y, r, amp);
      const k = Math.round((y + h) / cf) * n + Math.round((x + h) / cf);
      const clear = kind[k] === 1 || Math.min(wd[k], cd[k]) > 14;
      if (clear && Math.hypot(x, y) > core * 0.6 && amp > 0.18 && N(x / 91, y / 113) + 0.17 * N(x / 21, y / 19) > -0.31) {
        line.push(x, y);
        if (!branch && R() < 0.026) points.push(x, y, r);
      } else if (line.length) {
        if (line.length > 6) paths.push(line);
        line = [];
      }
      if (!branch && !fork && t > sub) {
        fork = true;
        trace(x, y, a + (R() < 0.5 ? -1 : 1) * (0.45 + R() * 0.65), len * (0.2 + R() * 0.23), width * 0.52, true);
      }
    }
    if (line.length > 6) paths.push(line);
  }
  const dirs = angles.slice().sort((a, b) => a - b);
  for (let i = 0; i < dirs.length; i++) {
    const next = dirs[(i + 1) % dirs.length] + (i === dirs.length - 1 ? 2 * Math.PI : 0);
    const prev = dirs[(i + dirs.length - 1) % dirs.length] - (i === 0 ? 2 * Math.PI : 0);
    trace(0, 0, 0.58 * dirs[i] + 0.21 * (prev + next), h * (0.88 + R() * 0.37), h * (0.027 + R() * 0.022), false);
  }
  const strata = new Uint8Array(dem.length);
  for (let k = 0; k < dem.length; k++) {
    const x = k % n * cf - h, y = Math.floor(k / n) * cf - h;
    const f = N(x / 110, y / 112), micro = N(x / 24, y / 23);
    const r = Math.hypot(x, y) / core + 0.21 * f + 0.05 * micro;
    const lobe = bell((r - 1) / 0.24), neck = bell((r - 0.6) / 0.19);
    const s = strength[k], edge = Math.min(1, (h - Math.max(Math.abs(x), Math.abs(y))) / 86);
    const clear = kind[k] === 1 ? lfStep(0, 32, -wd[k]) : lfStep(2, 40, Math.min(wd[k], cd[k]));
    const power = edge * clear;
    const rel = (29 * lobe + 13 * neck - 25 * bell(r / 0.69) + 25 * s - 42 * s ** 3 + 5 * s * f + 3 * micro * s) * power;
    const dz = kind[k] ? Math.min(depth[k] * 0.45, rel) : rel;
    dem[k] += dz;
    if (kind[k] || depth[k] > -900) depth[k] = kind[k] ? depth[k] - dz : Math.min(-0.01, depth[k] - dz);
    strata[k] = 255 * clamp((s * (0.84 + 0.3 * f + 0.21 * micro) + 0.72 * neck + 0.37 * lobe + 0.7 * bell(r / 0.34)) * power, 0, 1);
  }
  fine.ley = { paths, points, degree: angles.length };
  fine.mineral = strata;
}
function refineSiteTerrain(input, meta) {
  const fine = input.fine, { nf: n, cf: cell, dem, depth, kind } = fine;
  const { half } = input.frame, id = meta.proto === "magic-fall" ? "nat-waterfall" : meta.proto, natural = meta.geoMeta;
  const heading = natural?.heading ?? meta.heading ?? meta.entryHeading ?? 0;
  const seed = hash32(input.key.worldSeed, input.key.cityIndex, "site-landform");
  const noise = noise2(seed), warp = noise2(hash32(seed, "warp")), read = fineSampler(input);
  const datum = read(dem, 0, 0), h = half;
  const sea = kind.includes(1), dry = kind.includes(0);
  const distortion = (x, y) => fbm(warp, x / 510 + 4.2, y / 510 - 7.7, 3);
  const ridged = (x, y) => {
    const ridge = (a, b) => 1 - Math.hypot(noise(a, b), 0.13);
    return 0.67 * ridge(x, y) ** 2 + 0.24 * ridge(x * 2.1 + 7, y * 2.1) ** 2 + 0.09 * ridge(x * 4.3, y * 4.3 - 8) ** 2 - 0.5;
  };
  const edgeFade = (x, y) => (1 - lfStep(h * 0.77, h, Math.abs(x))) * (1 - lfStep(h * 0.77, h, Math.abs(y)));
  const visit = (angle, fn) => {
    const basis = siteBasis(angle);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = i * cell - h, y = j * cell - h;
      fn(j * n + i, basis.along(x, y), basis.cross(x, y), x, y);
    }
  };
  let edited = false, waterChanged = false;
  function flood(k, z, level, type) {
    const old = kind[k];
    dem[k] = z;
    depth[k] = level - z;
    kind[k] = depth[k] > 0 ? type : 0;
    waterChanged ||= old !== kind[k];
  }
  const drySculpt = (angle, profile, strength = 1) => {
    edited = true;
    visit(angle, (k, a, b, x, y) => {
      if (kind[k]) return;
      const edge = edgeFade(x, y);
      if (!edge) return;
      const fade = edge * lfStep(0, 82, fine.wd[k]);
      const u = a + 105 * distortion(a, b), v = b + 92 * distortion(b + 800, a - 320);
      dem[k] += profile(u, v, dem[k]) * fade * strength;
    });
  };
  const nearRiver = siteRiverLine(input.rivers, h * 0.68);
  if (id === "magic-crater") {
    drySculpt(heading, (a, b) => {
      const r = Math.hypot(a, b * 0.93) / h;
      return 66 * bell((r - 0.37) / 0.073) - 72 * bell(r / 0.29) + 9 * ridged(a / 120, b / 150);
    });
  } else if (id === "magic-hub") {
    leyRelief(fine, h, meta.leyAngles, seed);
    edited = true;
  } else if (id === "magic-isle") {
    const isles = fine.isles = cloudIsles(h, heading, seed);
    for (const q of isles) {
      const f2 = q.fall;
      if (!f2) continue;
      const x = q.x + f2.dx + f2.drift, y = q.y + f2.drop;
      const radius = Math.min(15 + f2.channel * 4.6, read(fine.wd, x, y) * 0.46);
      if (radius < 2 * cell) {
        const range = 6, u = Math.round((x + h) / cell), v = Math.round((y + h) / cell);
        let best = Infinity;
        for (let j = Math.max(0, v - range); j <= Math.min(n - 1, v + range); j++) for (let i = Math.max(0, u - range); i <= Math.min(n - 1, u + range); i++) {
          if (!kind[j * n + i]) continue;
          const du = i * cell - h - x, dv = j * cell - h - y, d = du * du + dv * dv;
          if (d < best) {
            best = d;
            f2.drift = i * cell - h - q.x - f2.dx;
            f2.drop = j * cell - h - q.y;
          }
        }
        continue;
      }
      const level = read(dem, x, y) - 0.9;
      const reach = Math.ceil(2.2 * radius / cell);
      const ix = Math.round((x + h) / cell), iy = Math.round((y + h) / cell);
      for (let j = Math.max(0, iy - reach); j <= Math.min(n - 1, iy + reach); j++) for (let i = Math.max(0, ix - reach); i <= Math.min(n - 1, ix + reach); i++) {
        const k = j * n + i;
        if (kind[k]) continue;
        const u = (i * cell - h - x) / radius, v = (j * cell - h - y) / radius;
        const d = Math.hypot(u + 0.17 * v, v * 1.27) + 0.135 * noise(u * 2 + x, v * 2 + y) + 0.046 * noise(u * 6, v * 6);
        if (d > 1.85) continue;
        const z = mixNumber(level + 5 * Math.tanh((d - 1) * 1.8), dem[k], lfStep(1.17, 1.85, d));
        if (d < 1.17) flood(k, z, level, 2);
        else dem[k] = z;
        edited = true;
      }
    }
  } else if (id === "magic-spring") {
    let cx = 0, cy = 0, best = -Infinity;
    for (let j = 0; j < n; j += 5) for (let i = 0; i < n; i += 5) {
      const k = j * n + i, x = i * cell - h, y = j * cell - h;
      if (kind[k] || Math.abs(x) > h * 0.42 || Math.abs(y) > h * 0.42) continue;
      const score = Math.min(183, fine.wd[k]) - 0.49 * Math.hypot(x, y);
      if (score > best) {
        best = score;
        cx = x;
        cy = y;
      }
    }
    if (best === -Infinity) return;
    if (read(fine.wd, 0, 0) > 181) cx = cy = 0;
    const rand = rng(seed), top = read(dem, cx, cy) - 0.8;
    let angle = heading, slope = -Infinity;
    for (let i = 0; i < 16; i++) {
      const a = heading + i * Math.PI / 8, dx = Math.cos(a), dy = Math.sin(a);
      const x = cx + 310 * dx, y = cy + 310 * dy;
      const score = top - read(dem, x, y) + 0.5 * (top - read(dem, cx + 157 * dx, cy + 157 * dy)) - 0.11 * Math.max(0, 130 - read(fine.wd, x, y)) + rand() * 2;
      if (score > slope) {
        slope = score;
        angle = a;
      }
    }
    const spring = fine.spring = new Uint8Array(n * n), side = rand() < 0.5 ? -1 : 1;
    const step = clamp(slope / 5, 2.6, 13), lips = [];
    for (let u = rand.range(76, 108); u < 355; u += rand.range(51, 86))
      lips.push({ u, drop: step * rand.range(0.7, 1.2), gap: rand.range(-0.53, 0.53), arc: rand.range(0.12, 0.38) });
    input._siteStyle = { proto: id, cx, cy };
    const B = siteBasis(angle);
    visit(0, (k, a, b, x, y) => {
      const dx = x - cx, dy = y - cy;
      if (kind[k] || Math.abs(dx) > 670 || Math.abs(dy) > 670 || fine.wd[k] < 10) return;
      const t = B.along(dx, dy), r = B.cross(dx, dy);
      if (t < -360 || t > 650 || Math.abs(r) > 465) return;
      const grit = noise(dx / 12, dy / 12), fold = warp(dx / 46, dy / 42);
      const u = t + 24 * noise(dx / 100, dy / 85) + 7 * fold + 1.8 * grit;
      const v = r + side * (0.19 * t + 37 * Math.sin(t / 61)) + 31 * warp(dx / 81, dy / 90) + 11 * noise(dx / 25, dy / 31) + 3 * grit;
      const width = 91 + 54 * bell((u - 151) / 82) + 34 * bell((u + 45) / 84) - 50 * lfStep(225, 395, u);
      const head = Math.max(0, -u - 15) / 135, end = Math.max(0, u - 312) / 93;
      const bank = (Math.hypot(v / width, head, end) - 1) * width;
      if (bank > 140) return;
      let level = top, shore = bank;
      for (const lip of lips) {
        const offset = u - lip.u + lip.arc * v * v / width + 6 * fold;
        const cut = Math.abs(v - lip.gap * width) - 9 + 1.2 * grit;
        const crest = 10 + 0.24 * lip.drop + 3 * grit - Math.abs(offset);
        const wall = Math.min(crest, cut), blend = Math.max(0, 1 - Math.abs(wall - shore) / 24);
        shore = Math.max(shore, wall) + 6 * blend * blend;
        level -= lip.drop * lfStep(-9, 10, offset);
      }
      const dry2 = fine.wd[k] - 10;
      shore = Math.max(shore, 22 - dry2);
      const fade = (1 - lfStep(18, 140, bank)) * lfStep(0, 21, dry2) * edgeFade(x, y);
      if (!fade) return;
      const vent = bell((u + 12) / 38) * bell((v - 15 * side) / 29);
      const basin = 2.9 + 2.8 * bell(u / 98) + 10.5 * vent + 0.5 * fold + 0.24 * grit;
      const rim = 1.55 * bell((shore - 5) / 4) + 1.12 * bell((shore - 17 - 3 * fold) / 5);
      const bed = shore < 0 ? basin * Math.tanh(shore / 25) : 2.2 * Math.tanh(shore / 10) + rim + 0.41 * fold + 0.18 * grit;
      const z = mixNumber(dem[k], level + bed, fade);
      if (fade === 1) flood(k, z, level, 2);
      else dem[k] = z;
      spring[k] = Math.round(255 * fade * (1 - lfStep(21, 95, bank)));
      edited = true;
    });
  } else if (id === "fort-sea") {
    const offshore = kind.some((v, k) => v === 1 && fine.wd[k] < -270 && Math.max(Math.abs(k % n * cell - h), Math.abs(Math.floor(k / n) * cell - h)) < h - 235);
    if (!offshore) {
      edited = true;
      visit(meta.entryHeading || heading, (k, u, v) => {
        const shore = h * 0.29 + 45 * Math.sin(v / 260) + 30 * noise(v / 250, 2);
        const z = clamp((u - shore) * 0.13, -36, 22);
        flood(k, z, 0, 1);
      });
    }
  } else if (CANAL_WORKS.has(id)) {
    edited = true;
    const isthmus = id === "work-isthmus-canal";
    const near = meta.junction ? null : nearRiver?.near, axis = near ? Math.atan2(near.ty, near.tx) : heading, B = siteBasis(axis);
    const offset = near ? B.cross(...nearRiver.line.at(near.s)) : 0;
    const center = clamp(offset, -h * 0.28, h * 0.28);
    const breadth = isthmus ? 57 : 39, lockHalf = isthmus ? 110 : 85;
    const reach = lockHalf + 74;
    const lateral = (u) => {
      const t = lfStep(reach, reach + h * 0.46, Math.abs(u));
      return center + t * (h * 0.1 * Math.sin(u / (h * 0.62)) + h * 0.075 * noise(u / 415, 2.9));
    };
    const coastWidth = (u) => breadth + (isthmus ? h * 0.37 * lfStep(h * 0.55, h * 1.12, Math.abs(u)) : 14 * lfStep(reach, reach + 180, Math.abs(u)));
    const xy = B.point(0, center);
    const stage = read(dem, ...xy) + Math.max(0, read(depth, ...xy));
    const mouth = -h * 0.35;
    if (meta.junction) {
      const diff = meta.junction.angle - axis;
      const skew = clamp(Math.cos(diff) / (Math.sin(diff) || 1e-3), -0.72, 0.72);
      const width = clamp(meta.junction.width / 2, 56, 132);
      const course = (v) => mouth + v * skew + 45 * Math.sin(v / 172) + 18 * noise(v / 90, 4);
      visit(axis, (k, u, v) => {
        const bank = Math.abs(u - course(v)) - width * (1 + 0.11 * noise(v / 104, u / 123));
        const z = stage + 7 * Math.tanh(bank / 24) + lfStep(25, 200, bank) * (4 * noise(u / 147, v / 135) + 5);
        flood(k, z, stage, 3);
      });
      input.rivers = [];
      const channel = [];
      for (let v = -h * 1.55; v < h * 1.55; v += 12) channel.push(...B.point(course(v), v), width * 2);
      input.rivers.push({ pts: Float32Array.from(channel), shaped: true, mouth: false });
    }
    visit(axis, (k, u, v) => {
      if (meta.junction && u < mouth) return;
      const dist = Math.abs(v - lateral(u)), bank = coastWidth(u), buffer = 1 - lfStep(bank + 28, bank + 140, dist);
      if (!buffer) return;
      const level = stage - 38e-5 * u;
      const z = level + clamp((dist - bank) * 0.34, -8, 6);
      const local = mixNumber(dem[k], z, buffer);
      if (dist <= bank + 27) flood(k, z, level, isthmus && Math.abs(u) > h * 0.8 ? 1 : 3);
      else if (!kind[k]) dem[k] = local;
    });
    const samples = [];
    for (let u = meta.junction ? mouth : -1.52 * h; u <= 1.52 * h; u += 12) samples.push(...B.point(u, lateral(u)));
    const line = new LfLine(samples);
    input.rivers = [siteRiverPoints(line, (s) => 2 * coastWidth(B.along(...line.at(s)))), ...meta.junction ? input.rivers : []];
    input._lock = { x: xy[0], y: xy[1], angle: axis, width: 2 * breadth, lockHalf };
  } else if (id === "nat-delta") {
    edited = true;
    const basis = siteBasis(heading), shore = h * 0.46;
    const parent = nearRiver?.line;
    const axis = [];
    if (parent) for (let i = 0; i < parent.P.length; i += 2) {
      const x = parent.P[i], y = parent.P[i + 1];
      if (Math.hypot(x, y) < h * 1.45) axis.push([basis.along(x, y), basis.cross(x, y)]);
    }
    axis.sort((a, b) => a[0] - b[0]);
    const main = (a) => {
      let b = 35 * fbm(noise, a / 370, 4.3, 3) + 56 * Math.sin(a / 310 + 0.4);
      if (axis.length >= 2) {
        let wSum = 0, vSum = 0, nearest = 3.2;
        const bw = 260;
        for (let i = 0; i < axis.length; i++) {
          const d = Math.abs(a - axis[i][0]) / bw;
          if (d >= 3.2) continue;
          nearest = Math.min(nearest, d);
          const w = Math.exp(-0.5 * d * d) * lfStep(3.2, 2.7, d);
          wSum += w;
          vSum += w * axis[i][1];
        }
        if (wSum > 0) b += clamp(vSum / wSum, -h * 0.44, h * 0.44) * lfStep(3.2, 1.5, nearest);
      }
      return b;
    };
    const mainW = clamp(natural.widthM, 65, 154);
    const fanRng = rng(hash32(seed, "distributaries"));
    const spreadScale = (0.86 + 0.22 * fanRng()) * (fanRng() < 0.5 ? -1 : 1);
    const reaches = [
      { start: -h * 1.46, spread: 0, width: mainW, mouth: shore + h * 0.53 },
      { start: -h * 0.58, spread: -0.46, width: mainW * 0.69, mouth: shore + h * 0.48 },
      { start: -h * 0.39, spread: 0.27, width: mainW * 0.57, mouth: shore + h * 0.47 },
      { start: -h * 0.12, parent: 2, spread: 0.55, width: mainW * 0.42, mouth: shore + h * 0.5 },
      { start: -h * 0.04, parent: 1, spread: -0.2, width: mainW * 0.25, mouth: shore + h * 0.41 },
      { start: h * 0.11, parent: 1, spread: -0.66, width: mainW * 0.21, mouth: shore + h * 0.43 }
    ];
    if (mainW < 114 || fanRng() < 0.3) reaches.pop();
    for (const reach of reaches.slice(1)) {
      reach.spread *= spreadScale;
      reach.start += h * 0.13 * (fanRng() - 0.5);
    }
    const side = (r, a) => {
      if (!r.spread) return main(a);
      const parent2 = r.parent ? side(reaches[r.parent], a) : main(a);
      const t = lfStep(r.start, shore + h * 0.035, a);
      const sweep = 114 * fbm(noise, a / 250, 4 + r.spread * 17, 3) + 33 * Math.sin(a / 101 + 11 * r.spread);
      return mixNumber(parent2, main(a) + h * r.spread + sweep, t);
    };
    const widthAt = (r, a) => r.width * mixNumber(1, r.spread ? 0.72 : 0.44, lfStep(-h * 0.47, shore, a)) * (0.92 + 0.24 * noise(a / 165, 19 + r.spread * 4));
    const seaLevel = (a) => 5 * (1 - lfStep(-h * 0.6, shore, a));
    const step = 4, start = -Math.SQRT2 * h - step, count = Math.ceil(-2 * start / step) + 1;
    const mouthMid = main(shore);
    const stations = reaches.map((r) => ({
      b: Float32Array.from({ length: count }, (_, i) => side(r, start + i * step)),
      w: Float32Array.from({ length: count }, (_, i) => widthAt(r, start + i * step))
    }));
    visit(heading, (k, a, b, x, y) => {
      const wx = a + 113 * distortion(a, b), wy = b + 87 * distortion(b, a + 820);
      const lateral = (b - mouthMid) / h;
      const lobes = 0.1 * Math.cos(12 * lateral + 0.7) + 0.042 * Math.sin(28 * lateral + wx / 310);
      const coast = shore - a + h * (lobes - 0.33 * lateral * lateral) + 184 * fbm(noise, wx / 385, wy / 402, 4) + 29 * noise(wx / 94, wy / 102);
      const inland = lfStep(75, h * 0.88, coast);
      const intertidal = bell((coast + 20) / 104);
      const bars = 4.6 * fbm(noise, wx / 83, wy / 151, 3) + 2.3 * noise(wx / 44, wy / 80);
      const flats = 17 * Math.tanh(coast / 206) + 2.8 * ridged(wx / 155, wy / 190) + intertidal * bars;
      const z = flats + inland * clamp(dem[k] - datum, -5, 22) * 0.55;
      let level = seaLevel(a), type = 3;
      let valley = 0;
      const d = (a - start) / step, i = Math.floor(d), t = d - i;
      for (const [j, r] of reaches.entries()) {
        const s = stations[j], mid = mixNumber(s.b[i], s.b[i + 1], t), width = mixNumber(s.w[i], s.w[i + 1], t);
        const off = Math.abs(b - mid), radius = width / 2;
        const weight = lfStep(r.start - 55, r.start + 28, a) * (1 - lfStep(r.mouth - 18, r.mouth + 100, a));
        const bank = (1 - lfStep(radius * 0.54, radius + Math.max(32, width * 0.8), off)) * weight;
        if (!bank) continue;
        const bed = level + 5.2 * Math.tanh((off - radius) / Math.max(5, radius * 0.72));
        valley = Math.max(valley, Math.max(0, z - bed) * bank);
      }
      if (z < 0) {
        level = 0;
        type = 1;
      }
      flood(k, z - valley, level, type);
    });
    input.rivers = reaches.map((r) => {
      const xy = [];
      for (let a = r.start; a < r.mouth; a += 16) xy.push(...basis.point(a, side(r, a)));
      xy.push(...basis.point(r.mouth, side(r, r.mouth)));
      const line = new LfLine(xy);
      return siteRiverPoints(line, (s) => widthAt(r, basis.along(...line.at(s))));
    });
  } else if (id === "nat-reef") {
    const reefs = [...fine.coast?.reefs || []], sampleEvery = Math.max(4, Math.round(42 / cell));
    edited = true;
    visit(heading, (k, a, b, x, y) => {
      if (kind[k] !== 1) return;
      const fade = edgeFade(x, y);
      if (!fade) return;
      const u = a + 125 * distortion(a, b), v = b + 95 * distortion(b + 360, a);
      const center = 0.14 * h * Math.sin(u / (h * 0.44)) + 0.06 * h * Math.sin(6 * u / h);
      const cross = (v - center) / h;
      const seaShelf = bell((cross + 0.02) / 0.57) * (0.82 + 0.18 * bell(u / (h * 0.79)));
      const passage = bell((u / h + 0.24 + 0.15 * cross) / 0.094);
      const outer = bell((cross - 0.23 - 0.053 * Math.sin(5 * u / h)) / 0.105) * (1 - 0.88 * passage);
      const inner = bell((cross + 0.26 + 0.1 * Math.sin(4 * u / h)) / 0.15) * (0.62 + 0.3 * Math.sin(7 * u / h + 0.45));
      const patch = clamp(0.77 + 0.32 * noise(u / 140, v / 86) + 0.14 * noise(u / 54, v / 47), 0.28, 1.16);
      const shoal = clamp((outer + inner) * patch, 0, 1);
      const shelfDepth = 48 - 30 * seaShelf - 17 * shoal + 4 * noise(u / 150, v / 130);
      const z = mixNumber(dem[k], Math.max(dem[k], -Math.max(0.6, shelfDepth)), fade);
      flood(k, z, 0, 1);
      if (k % n % sampleEvery === 0 && Math.floor(k / n) % sampleEvery === 0 && depth[k] < 19 && shoal > 0.51) {
        reefs.push(x, y, (11 + 13 * shoal) * fade);
      }
    });
    input._siteStyle = { proto: id };
    fine.coast = { ...fine.coast, reefs: Float32Array.from(reefs) };
  } else if (id === "nat-strait" || COAST_WORKS.has(id) || meta.roadPolicy === "water") {
    const strait = id === "nat-strait", waterWonder = meta.roadPolicy === "water";
    let nativeBank = dry && (sea || waterWonder && (kind.includes(2) || kind.includes(3)));
    if (nativeBank && COAST_WORKS.has(id)) {
      let seaSamples = 0, landSamples = 0;
      for (let k = 0; k < kind.length; k += 37) {
        if (kind[k] === 1) seaSamples++;
        if (kind[k] === 0) landSamples++;
      }
      nativeBank = Math.min(seaSamples, landSamples) >= 0.16 * kind.length / 37;
    }
    if (strait || !nativeBank) {
      edited = true;
      const angle = strait ? heading : natural?.seaHeading ?? heading;
      visit(angle, (k, a, b, x, y) => {
        const u = a + 150 * distortion(a, b), v = b + 120 * distortion(b + 820, a);
        const bend = 105 * fbm(noise, v / 440, u / 640, 4) + 24 * noise(v / 135 + 7, u / 168);
        const throat = clamp(natural?.widthM / 2 || 100, h * 0.085, h * 0.18);
        const headland = h * 0.27 * lfStep(0, h * 0.74, Math.abs(u + (v > 0 ? h * 0.11 : -h * 0.08)));
        const bank = strait ? Math.abs(v + bend + h * 0.087 * Math.sin(u / (h * 0.34))) - throat - headland : -u + bend + h * 0.09;
        const apron = strait ? 68 : id === "work-polder" ? 25 : 49;
        const coast = apron * Math.tanh(bank / 235) + 8 * ridged(u / 280, v / 210) * lfStep(22, 240, bank);
        const transition = strait ? 0.92 : 1 - lfStep(h * 0.32, h * 1.16, -u) * Number(dry);
        const z = strait ? coast + lfStep(0, 210, bank) * (39 + 25 * noise(u / 205, v / 240) + 28 * bell((u / h + 0.21 * Math.sign(v)) / 0.27)) : mixNumber(dem[k], coast, transition);
        flood(k, z, 0, 1);
      });
    }
  } else if (id === "work-causeway") {
    edited = true;
    input.rivers = [];
    const level = datum + Math.max(0, read(depth, 0, 0));
    visit(heading, (k, a, b, x, y) => {
      const bend = 42 * Math.sin(b / 153) + 22 * noise(a / 124, b / 148);
      const beach = Math.abs(a - bend) - (h * 0.305 + 92 * lfStep(20, 530, Math.abs(b)) + 29 * noise(x / 161, y / 107));
      const bank = 12 * Math.tanh(beach / 112) + lfStep(30, 210, beach) * (6 + 4 * noise(x / 180, y / 150));
      flood(k, level + bank, level, 2);
    });
  } else if (RIVER_WORKS.has(id) || id === "nat-canyon" || id === "nat-waterfall" || id === "work-plank-road") {
    const plank = id === "work-plank-road";
    const width = clamp(meta.riverW || natural?.widthM || (id === "work-isthmus-canal" ? 93 : plank ? 66 : 64), 22, 250);
    const canal = CANAL_WORKS.has(id), nativeLine = nearRiver?.line;
    const river = nativeLine && (!canal || clippedSiteAxis(nativeLine, h)) ? nativeLine : null;
    const native = !!river;
    let line = river;
    if (line && (id === "nat-canyon" || id === "nat-waterfall" || id === "work-dam" || plank)) {
      const P0 = line.P;
      const atBorder = (x, y) => Math.max(Math.abs(x), Math.abs(y)) >= h * 1.02;
      const startIn = !atBorder(P0[0], P0[1]);
      const endIn = !atBorder(P0[P0.length - 2], P0[P0.length - 1]);
      if (startIn || endIn) {
        const ext = [];
        const extendEnd = (x0, y0, dx, dy) => {
          const L = Math.hypot(dx, dy) || 1;
          const ux = dx / L, uy = dy / L, nx = -uy, ny = ux;
          const pts = [];
          for (let d = 28; d <= h * 1.85; d += 28) {
            const wig = (45 * fbm(noise, (x0 + ux * d) / 340, (y0 + uy * d) / 340, 3) + 22 * Math.sin(d / 240)) * lfStep(0, 180, d);
            const px = x0 + ux * d + nx * wig, py = y0 + uy * d + ny * wig;
            pts.push(px, py);
            if (Math.max(Math.abs(px), Math.abs(py)) > h * 1.48) break;
          }
          return pts;
        };
        if (startIn) {
          const pre = extendEnd(P0[0], P0[1], P0[0] - P0[2], P0[1] - P0[3]);
          for (let i = pre.length - 2; i >= 0; i -= 2) ext.push(pre[i], pre[i + 1]);
        }
        for (let i = 0; i < P0.length; i++) ext.push(P0[i]);
        if (endIn) {
          const nP = P0.length;
          const suf = extendEnd(P0[nP - 2], P0[nP - 1], P0[nP - 2] - P0[nP - 4], P0[nP - 1] - P0[nP - 3]);
          for (let i = 0; i < suf.length; i++) ext.push(suf[i]);
        }
        line = new LfLine(ext);
      }
    }
    if (!line) {
      const basis = siteBasis(id === "work-aqueduct" ? heading + Math.PI / 2 : heading);
      const pts = [];
      for (let a = -1.55 * h; a <= 1.55 * h + 20; a += 20) {
        pts.push(...basis.point(a, (plank ? 115 : 145) * fbm(noise, a / 440, 6.1, 4) + (plank ? 42 : 47) * Math.sin(a / 390)));
      }
      line = new LfLine(pts);
    }
    const center = line.near(0, 0, h * 0.83);
    const off = center?.s ?? line.length / 2;
    const centerPoint = line.at(off);
    if (id === "nat-canyon") input._canyonCenter = centerPoint.slice(0, 2);
    if (id === "nat-waterfall") {
      const [x, y] = centerPoint;
      const back = line.at(off - 76), front = line.at(off + 76);
      input._waterfall = { x, y, heading: Math.atan2(front[1] - back[1], front[0] - back[0]) };
    }
    const naturalLevel = read(dem, ...centerPoint) + Math.max(0, read(depth, ...centerPoint));
    const riverW = clamp(nearRiver?.width || width, 24, 230);
    const dam = id === "work-dam", pool = dam && (meta.now === "active" || meta.now === "decay");
    if (dam) {
      const radiusAt = (s) => riverW * (0.5 + (pool ? 1.22 : 0) * lfStep(32, 210, off - s) * (1 - lfStep(h * 0.52, h * 0.95, off - s))) * (1 + 0.08 * noise(s / 132, 7));
      const reach = Math.min(0.78 * h, riverW * 2.2 + 100);
      visit(heading, (k, a, b, x, y) => {
        const q = line.near(x, y, reach);
        if (!q || kind[k] === 1 || kind[k] === 2) return;
        const radius = radiusAt(q.s), level = naturalLevel - 2e-3 * (q.s - off);
        const bed = level + 8 * Math.tanh((q.d - radius) / Math.max(10, radius * 0.29));
        if (q.d <= radius) flood(k, Math.min(bed, kind[k] ? dem[k] : level), level, 3);
        else if (!kind[k]) dem[k] = mixNumber(dem[k], bed, 1 - lfStep(radius, radius + 72, q.d));
      });
      edited = true;
      const shaped = siteRiverPoints(line, (s) => 2 * radiusAt(s));
      input.rivers = [shaped, ...input.rivers.filter((r) => r !== nearRiver?.river)];
    }
    const canyon = id === "nat-canyon", waterfall = id === "nat-waterfall";
    const widthAt = (s) => riverW * (1 + 0.15 * noise((s - off) / 205, 9.1));
    if (!dam && (!native || canyon || waterfall || canal || plank)) {
      edited = true;
      const reach = canyon || waterfall ? h * 1.45 : plank ? h * 0.95 : Math.min(h * 0.66, Math.max(riverW * 2.6, 230));
      const drop = clamp(natural?.reliefM || (plank ? 155 : 130), 65, 260);
      const fallsFrame = waterfall && siteBasis(input._waterfall.heading);
      if (waterfall) input._siteStyle = { proto: id, baseZ: naturalLevel };
      if (plank) input._siteStyle = { proto: id, baseZ: naturalLevel };
      if (canyon) input._siteStyle = { proto: "nat-canyon", baseZ: naturalLevel, relief: drop };
      if (plank) input._plankRiver = { line, off, widthAt, riverW };
      visit(heading, (k, a, b, x, y) => {
        if (kind[k] === 1 || kind[k] === 2) return;
        const q = line.near(x, y, reach);
        if (!q && !canyon && !waterfall) return;
        const bankWiggle = 1 + 0.13 * fbm(noise, x / 128, y / 145, 3);
        if (canyon) {
          const qFull = q || line.near(x, y, h * 2.8);
          const dist = qFull ? qFull.d : h * 1.5;
          const bank2 = (qFull ? widthAt(qFull.s) : riverW) * 0.5 * bankWiggle;
          const wallSpan = Math.max(155, Math.min(265, riverW * 2.2));
          const rawDist = dist + 28 * fbm(noise, x / 140, y / 140, 3) + 12 * noise(x / 52, y / 52);
          const norm = clamp((rawDist - bank2 * 0.95) / wallSpan, 0, 1);
          const stepped = norm * 0.62 + (Math.floor(norm * 3) + lfStep(0.16, 0.84, norm * 3 % 1)) / 3 * 0.38;
          const sideGully = Math.max(0, ridged(x / 195 + 3.1, y / 195 - 2.4) - 0.18) * 32 * lfStep(0.25, 0.85, norm);
          const plateau = drop * 1.05 * stepped + (18 + 26 * ridged(x / 230, y / 230)) * lfStep(0.18, 0.75, norm) - sideGully;
          const level2 = naturalLevel - (qFull ? (qFull.s - off) * 12e-4 : 0);
          const bed2 = level2 + 5.2 * Math.tanh((dist - bank2) / Math.max(8, bank2 * 0.45));
          const zTarget = dist <= bank2 * 1.15 ? bed2 : level2 + 5.5 + plateau;
          const z2 = mixNumber(dem[k] + plateau * 0.55, zTarget, 0.86);
          if (dist <= bank2 + cell * 0.8) flood(k, Math.min(z2, bed2), level2, 3);
          else {
            dem[k] = Math.max(level2 + 1.5, z2);
            if (kind[k] === 3) {
              kind[k] = 0;
              depth[k] = 0;
              waterChanged = true;
            }
          }
          return;
        }
        if (waterfall) {
          if (!q) return;
          const along = fallsFrame.along(x - centerPoint[0], y - centerPoint[1]);
          const cross = fallsFrame.cross(x - centerPoint[0], y - centerPoint[1]);
          const lip = -16 * bell(cross / 79) + 6 * Math.sin(cross / 36) + 3 * Math.sin(cross / 17);
          const position = along - lip;
          const bank2 = (riverW * 0.5 + Math.max(0, 108 - riverW * 0.5) * bell(along / 212)) * (1 + 0.052 * fbm(noise, x / 118, y / 126, 3)) + 29 * bell((along - 72) / 106);
          const shoulder = Math.max(0, q.d - bank2), distance = lfStep(0, 225, shoulder);
          const shelter = 1 - lfStep(15, 390 + 45 * noise(x / 201, y / 187), shoulder);
          if (!shelter) return;
          const shelf = position + distance * (42 * noise(x / 164, y / 160) + 18 * noise(x / 71, y / 80));
          const upper = 1 - lfStep(-12 - distance * 105, 48 + distance * 128, shelf);
          const shift = drop * (upper - 0.43) * (1 - lfStep(95, 590, Math.abs(along)));
          const level2 = naturalLevel - along * 2e-3 + shift;
          const bed2 = level2 + (7 + riverW * 0.018) * Math.tanh((q.d - bank2) / Math.max(9, bank2 * 0.29));
          const bluff = (40 + 19 * noise(x / 95, y / 87)) * lfStep(0, 60, shoulder) * bell((position - 51) / 155);
          const plain = dem[k] + (shift + bluff) * shelter;
          const z2 = mixNumber(plain, bed2, 1 - lfStep(0, 49, shoulder));
          if (q.d <= bank2 + cell || kind[k] === 3 && shoulder < 64) flood(k, z2, level2, 3);
          else dem[k] = z2;
          return;
        }
        if (plank) {
          const bank2 = widthAt(q.s) * 0.5 * bankWiggle;
          const side = q.side;
          const wallStart = bank2 + 12;
          const rockDetail = 18 * ridged(x / 145, y / 165) + 7 * fbm(noise, x / 72, y / 72, 3);
          const cliffH = side < 0 ? drop * 1.05 * lfStep(wallStart, wallStart + 115, q.d) + rockDetail * lfStep(wallStart, wallStart + 80, q.d) : drop * 0.58 * lfStep(bank2 + 26, bank2 + 240, q.d) + rockDetail * 0.65 * lfStep(bank2 + 26, bank2 + 160, q.d);
          const ledgeMask = side < 0 ? bell((q.d - (bank2 + 18)) / 14) : 0;
          const level2 = naturalLevel - (q.s - off) * 12e-4;
          const bed2 = level2 + 6 * Math.tanh((q.d - bank2) / Math.max(7, bank2 * 0.45));
          const baseZ = mixNumber(dem[k], level2 + 4 + cliffH, 0.82);
          const z2 = mixNumber(baseZ, level2 + 22, ledgeMask * 0.55);
          if (q.d <= bank2 + cell * 0.6) flood(k, Math.min(z2, bed2), level2, 3);
          else {
            dem[k] = Math.max(level2 + 2, z2);
            if (kind[k] === 3) {
              kind[k] = 0;
              depth[k] = 0;
              waterChanged = true;
            }
          }
          return;
        }
        const s = q.s - off;
        const bank = widthAt(q.s) * 0.5 * bankWiggle;
        if (native && !canal) return;
        const level = naturalLevel - s * 1e-3;
        const bed = level + (5.7 + riverW * 0.017) * Math.tanh((q.d - bank) / Math.max(9, bank * 0.55));
        const influence = 1 - lfStep(bank, bank + Math.max(75, riverW * 0.98), q.d);
        if (influence <= 0) return;
        const z = mixNumber(dem[k], bed, influence);
        if (kind[k] === 3) flood(k, Math.min(dem[k], z), Math.max(level, dem[k] + depth[k]), 3);
        else if (q.d <= bank + cell) flood(k, z, level, 3);
        else dem[k] = z;
      });
      if (!native || canal || canyon || waterfall || plank) {
        const shaped = siteRiverPoints(line, widthAt);
        if (canyon || waterfall || plank) {
          input.rivers = [shaped];
        } else {
          if (native || canal) input.rivers = input.rivers.filter((r) => r.pts.length !== shaped.pts.length || r.pts[0] !== shaped.pts[0] || r.pts[1] !== shaped.pts[1]);
          input.rivers.unshift(shaped);
        }
      }
    }
  } else if (id === "nat-forest" && natural?.isIce) {
    edited = true;
    input._siteStyle = { proto: "nat-glacier", heading, baseZ: datum };
    visit(heading, (k, a, b, x, y) => {
      if (kind[k] === 1) return;
      const { ice, margin, fissure, head, fall } = glacierSection(a, b, h);
      if (kind[k] !== 0) {
        kind[k] = 0;
        waterChanged = true;
      }
      depth[k] = -1e3;
      const u = a / h, v = b / h;
      const trough = 34 - 92 * u + 22 * (1 - lfStep(-0.23, -0.04, u));
      const lobe = (cx, cy, rx, ry) => bell(Math.hypot((u - cx) / rx, (v - cy) / ry));
      const mountains = 217 * lobe(-0.53, -0.46, 0.38, 0.33) + 168 * lobe(-0.11, 0.49, 0.36, 0.32) + 154 * lobe(0.43, -0.39, 0.42, 0.26) + 128 * lobe(-0.68, 0.53, 0.46, 0.27) + 86 * lobe(0.56, 0.32, 0.32, 0.28);
      const ridge = 1 - Math.abs(noise(a / 186 + 2, b / 136));
      const outside = dem[k] + mountains * (0.79 + 0.21 * ridge) + 19 * lobe(-0.34, 0, 0.8, 0.8);
      const crown = ice * (16 - 6 * Math.min(1, margin)) + 5 * fall - 3.4 * fissure;
      const valley = 1 - lfStep(0.87, 1.86, margin);
      dem[k] = mixNumber(dem[k], mixNumber(outside, datum + trough + crown, valley), edgeFade(x, y));
    });
  } else if (id === "city-oasis") {
    edited = true;
    const r = clamp(Math.sqrt(input.city.population) * 4, 94, 235);
    const off = 1.73 * r, H = siteBasis(heading);
    const [x, y] = H.point(off, 0);
    const level = read(dem, x, y) - 3;
    input.spring = { x, y, r, heading, name: input.city.oasis.name };
    input._siteStyle = { proto: "nat-oasis", baseZ: level };
    visit(heading, (k, a, b, X, Y) => {
      if (kind[k] === 1 || kind[k] === 3) return;
      const u = (a - off) / r, v = b / r;
      if (Math.abs(u) > 3.3 || Math.abs(v) > 4.5) return;
      const edge = Math.hypot(
        (u + 0.14 * Math.sin(2 * v) + 0.09 * noise(X / 54, Y / 63)) / 0.73,
        (v + 0.16 * noise(Y / 100, X / 87)) / 1.53
      ) - 1;
      const lateral = Math.abs(v) - 1.46 - 0.23 * Math.sin(2 * u);
      const channel = Math.hypot(Math.max(0, -2.14 - u, u), lateral) * r - 3.4;
      const margin = Math.min(edge * r, channel);
      const z = level + clamp(margin * 0.109, -5, 5) + noise(X / 86, Y / 94) * lfStep(5, 48, margin) * 1.8;
      const fade = 1 - lfStep(r * 0.94, r * 1.62, margin);
      if (fade > 0) flood(k, mixNumber(dem[k], z, fade), level, 2);
    });
    input.wonderCitySeat = [0, 0];
  } else if (id === "nat-oasis") {
    edited = true;
    input._siteStyle = { proto: id, baseZ: datum };
    visit(heading, (k, a, b, x, y) => {
      if (kind[k] === 1) return;
      const u = a + 45 * distortion(a, b), v = b + 32 * distortion(b + 601, a);
      const spine = 70 * Math.sin(u / (h * 0.21)) + 36 * noise(u / 140, 2.9);
      const radius = Math.hypot(u / (h * 0.57), (v - spine) / (h * (0.145 + 0.038 * Math.cos(4 * u / h))));
      const dunes = Math.pow(0.5 + 0.5 * Math.cos(v / 44 + u / 105 + 2 * distortion(a, b)), 3) * 29;
      const shore = 12 * Math.tanh((radius - 1) * 1.4) + 2.8 * noise(u / 98, v / 70);
      const z = mixNumber(datum - 6 + shore, dem[k] + dunes, lfStep(1.06, 2.65, radius));
      if (radius < 2.65) flood(k, z, datum - 6, 2);
      else if (!kind[k]) dem[k] += dunes * edgeFade(x, y);
    });
  } else if (id === "nat-summit" || id === "nat-volcano" || id === "nat-mesa" || id === "nat-rift") {
    edited = true;
    const lift = clamp((natural.reliefM || 260) * 1.05, 260, 480);
    if (id === "nat-volcano") {
      const craterR = clamp(h * 0.125, 105, 145);
      const rimR = craterR * 1.25;
      let peakZ = datum + 380;
      visit(heading, (k, a, b, x, y) => {
        if (kind[k]) return;
        const wetFade = lfStep(0, 78, fine.wd[k]);
        const u = a + 92 * distortion(a, b), v = b + 84 * distortion(b + 720, a - 290);
        const r = Math.hypot(u, v), ang = Math.atan2(v, u);
        const rangeRidge = (78 + 52 * ridged(u / 310, v / 290)) * bell((v + 120 * fbm(noise, u / 480, 2.3, 3)) / (h * 0.56));
        const spokes = (0.5 + 0.5 * Math.cos(ang * 5 + 1.4 * fbm(noise, u / 260, v / 260, 2))) * 68 * lfStep(rimR * 0.9, rimR * 2.2, r) * (1 - lfStep(h * 0.65, h * 1.15, r));
        const satPeak1 = 155 * bell(Math.hypot(u + h * 0.48, v - h * 0.34) / (h * 0.28)) * (0.72 + 0.45 * ridged(u / 170, v / 170));
        const satPeak2 = 128 * bell(Math.hypot(u - h * 0.52, v + h * 0.38) / (h * 0.25)) * (0.72 + 0.45 * ridged(u / 160 + 4, v / 160));
        const gully = Math.sin(ang * 11 + 2.1 * fbm(noise, u / 130, v / 130, 2)) * 18 * lfStep(rimR, rimR * 2.8, r) * (1 - lfStep(h * 0.55, h * 0.95, r));
        const coneR = Math.hypot(a + 58 * distortion(a, b) + 18 * fbm(noise, a / 95, b / 95, 3), b + 54 * distortion(b + 410, a - 180) + 18 * fbm(noise, a / 95 + 4.7, b / 95 - 2.9, 3));
        const craterJitter = 1 + 0.24 * fbm(noise, Math.cos(ang) * 2.4 + 3.1, Math.sin(ang) * 2.4 - 1.7, 3) + 0.11 * ridged(a / 110, b / 110);
        const locCraterR = craterR * craterJitter, locRimR = rimR * craterJitter;
        const cone = (365 + 78 * ridged(u / 185, v / 185)) * Math.pow(Math.max(0, 1 - coneR / (h * 0.88)), 1.38);
        const rimLift = (44 + 22 * ridged(a / 88, b / 88)) * bell((coneR - locRimR) / (craterR * 0.44));
        const craterCut = 225 * (1 - lfStep(locCraterR * 0.55, locRimR * 1.06, coneR));
        const addZ = (rangeRidge + spokes + satPeak1 + satPeak2 + cone + gully + rimLift - craterCut) * wetFade;
        dem[k] += addZ;
        if (dem[k] > peakZ) peakZ = dem[k];
      });
      input._siteStyle = { proto: "nat-volcano", baseZ: datum, peakZ, craterR, rimR };
    } else if (id === "nat-summit") {
      let peakZ = datum;
      const ridges = [
        [-0.73, -0.25, 0.15, -0.43, -0.14, 0.63],
        [-0.43, -0.14, 0.63, -0.22, -0.06, 0.56],
        [-0.22, -0.06, 0.56, -0.055, -0.015, 1.1],
        [-0.055, -0.015, 1.1, 0.12, 0.11, 0.65],
        [0.12, 0.11, 0.65, 0.37, 0.19, 0.81],
        [0.37, 0.19, 0.81, 0.69, 0.4, 0.21],
        [-0.055, -0.015, 1.1, -0.17, 0.19, 0.66],
        [-0.17, 0.19, 0.66, -0.39, 0.46, 0.25],
        [-0.39, 0.46, 0.25, -0.47, 0.68, 0.08],
        [-0.055, -0.015, 1.1, 0.025, -0.24, 0.56],
        [0.025, -0.24, 0.56, 0.21, -0.57, 0.18],
        [-0.43, -0.14, 0.63, -0.38, -0.43, 0.23],
        [0.37, 0.19, 0.81, 0.46, -0.18, 0.36],
        [0.46, -0.18, 0.36, 0.63, -0.44, 0.12]
      ].map(([x, y, z, X, Y, Z]) => ({ x, y, z, dx: X - x, dy: Y - y, dz: Z - z, l: (X - x) ** 2 + (Y - y) ** 2 }));
      visit(heading, (k, a, b, x, y) => {
        if (kind[k]) return;
        const u = a / h + 0.055 * distortion(a, b) + 8e-3 * noise(a / 75, b / 63), v = b / h + 0.053 * distortion(b + 377, a) + 8e-3 * noise(a / 82 + 3, b / 67);
        let crest = 0;
        for (const arm of ridges) {
          const t = clamp(((u - arm.x) * arm.dx + (v - arm.y) * arm.dy) / arm.l, 0, 1);
          const off = Math.hypot(u - arm.x - t * arm.dx, v - arm.y - t * arm.dy);
          const z = arm.z + t * arm.dz;
          const spine = z * Math.exp(-off / (0.082 + 0.13 * z));
          const dv = spine - crest, blend = Math.max(0, 0.043 - Math.abs(dv));
          crest = Math.max(crest, spine) + blend * blend / 0.172;
        }
        const foot = 0.22 * bell(Math.hypot(u / 0.86, v / 0.65));
        const field = fbm(noise, a / 185 + 1, b / 128, 3);
        const rib = 1 - Math.min(1, Math.abs(field) * 2.2);
        const texture = (15 * noise(a / 195, b / 144) + 5 * noise(a / 64 + 4, b / 58) + 22 * rib * rib) * (0.35 + 0.8 * crest);
        dem[k] += (lift * (1.58 * crest + foot) + texture) * lfStep(0, 78, fine.wd[k]) * edgeFade(x, y);
        peakZ = Math.max(peakZ, dem[k]);
      });
      input._siteStyle = { proto: id, baseZ: datum, peakZ };
    } else if (id === "nat-mesa") {
      const topElev = clamp(lift * 0.85, 210, 310);
      visit(heading, (k, a, b, x, y) => {
        if (kind[k]) return;
        const u = a / h + 0.047 * distortion(a, b), v = b / h + 0.047 * distortion(b + 431, a);
        const r = Math.pow(Math.pow(Math.abs((u + 0.055) / 0.59), 3.6) + Math.pow(Math.abs((v - 0.09 * u) / 0.37), 3.6), 1 / 3.6);
        const notch = 0.32 * bell((u + 0.1) / 0.093) * lfStep(0.03, 0.32, v) + 0.24 * bell((u - 0.24) / 0.076) * lfStep(0.04, 0.31, -v);
        const lip = (1 - r - notch) * 0.37 + 0.014 * noise(a / 73, b / 81);
        const butte = (1 - Math.hypot((u - 0.79) / 0.092, (v + 0.255) / 0.13)) * 0.11;
        const edge = Math.max(lip, butte), outlier = butte > lip;
        const mantle = 0.28 * lfStep(-0.22, 0.016, edge);
        const bench = 0.19 * lfStep(-0.088, -0.055, edge);
        const face = 0.41 * lfStep(-0.029, 5e-3, edge), cap = 0.12 * lfStep(5e-3, 0.017, edge);
        const relief = topElev * (outlier ? 0.73 : 1);
        const wash = bell((v - 0.02 - 0.09 * Math.sin(5 * u) - 0.045 * Math.sin(12 * u)) / 0.038) * lfStep(-0.52, 0.42, u);
        const top = datum + relief + 13 * u + 6 * noise(a / 131, b / 141) - 8 * wash;
        const rise = relief * (mantle + bench + face + cap);
        const z = mixNumber(dem[k] + rise, top, lfStep(0.016, 0.062, edge));
        dem[k] = mixNumber(dem[k], z, edgeFade(x, y) * lfStep(0, 65, fine.wd[k]));
      });
      input._siteStyle = { proto: id, baseZ: datum, topZ: datum + topElev };
    } else {
      visit(heading, (k, a, b, x, y) => {
        if (kind[k]) return;
        const u = a / h, phase = noise(5, 9), axis = h * (0.085 * Math.sin(3.7 * u + phase) + 0.055 * Math.sin(6 * u));
        const v = (b - axis) / h;
        const gully = bell((u + 0.28 + 0.44 * v) / 0.14) + 0.7 * bell((u - 0.53 - 0.32 * v) / 0.11);
        const left = -0.17 - 0.08 * Math.sin(4 * u + 0.2) - 0.11 * gully;
        const right = 0.23 + 0.07 * Math.cos(3 * u - 1) + 0.13 * gully;
        const low = lfStep(left - 0.14, left + 0.085, v) * (1 - lfStep(right - 0.11, right + 0.27, v));
        const toe = (24 + 12 * noise(a / 145, b / 170)) * bell((v - right + 0.06) / 0.21);
        dem[k] += (-lift * 0.56 * low + toe + 18 * noise(a / 270, b / 220)) * lfStep(0, 82, fine.wd[k]);
      });
      input._siteStyle = { proto: "nat-rift", baseZ: datum, relief: lift };
    }
  } else if (id === "work-tunnel" || RIDGE_WORKS.has(id)) {
    const tunnel = id === "work-tunnel", ang = acrossFrame(heading), basis = siteBasis(ang);
    const z = (a, b) => read(dem, ...basis.point(a, b));
    const relief = tunnel ? z(0, 0) - Math.max(z(-h * 0.62, 0), z(h * 0.62, 0)) : (z(-h * 0.43, 0) + z(h * 0.43, 0) - z(0, -h * 0.6) - z(0, h * 0.6)) / 2;
    if (relief < (tunnel ? 78 : 47)) drySculpt(ang, (u, v) => {
      const facets = ridged(u / 230, v / 201);
      if (tunnel) {
        const thrust = bell(u / (h * 0.34)) * bell(v / (h * 0.71));
        const north = bell((u - 61) / (h * 0.28)) * bell((v + h * 0.44) / (h * 0.23));
        const south = bell((u + 84) / (h * 0.31)) * bell((v - h * 0.43) / (h * 0.25));
        return (108 + 27 * facets) * thrust + 80 * north + 94 * south;
      }
      const west = bell((u + h * 0.42) / (h * 0.36)) * bell((v + h * 0.045) / (h * 0.28));
      const east = bell((u - h * 0.38) / (h * 0.38)) * bell((v - h * 0.08) / (h * 0.3));
      const spur = bell((u - h * 0.59) / (h * 0.28)) * bell((v + h * 0.19) / (h * 0.22));
      return 29 * bell(v / (h * 0.33)) + (63 + 15 * facets) * west + 66 * east + 21 * spur;
    }, clamp(1 - relief / 230, 0.62, 1.1));
  } else if (id === "work-terraces") {
    const relief = Math.abs(read(dem, 0, 740) - read(dem, 0, -740)) + Math.abs(read(dem, 740, 0) - read(dem, -740, 0));
    drySculpt(heading, (u, v) => {
      const valley = v + 0.24 * u + 166 * noise(u / 590 + 2, v / 920) + 155 * Math.sin(u / 470 + 1.5);
      const folds = 34 * noise(u / 515, v / 630) + 14 * noise(u / 240 + 7, v / 380);
      const spur = 29 * noise((u + 0.38 * v) / 225, v / 850) * bell((valley - 20) / 850);
      return 74 * Math.tanh((220 - valley) / 610) + folds + spur + 80;
    }, clamp(1 - relief / 380, 0.1, 1));
  } else if (id === "work-marsh-drain") {
    drySculpt(heading, (u, v) => -3 * (0.7 + noise(u / 230, v / 215)) * bell(u / 630) * bell(v / 440));
  } else if (id === "palace-rock" || ["sanc-cliff", "sanc-grotto", "tomb-rockcut", "monu-buddha", "monu-relief"].includes(id)) {
    drySculpt(0, (u, v) => {
      if (id === "palace-rock") return 106 * (1 - lfStep(91, 159, Math.hypot(u * 0.83, v * 1.25))) * (1 + 0.15 * ridged(u / 115, v / 158));
      return (112 + 28 * ridged(u / 170, v / 200)) * bell(u / (h * 0.67)) * bell((v + 185) / 227) * (1 - lfStep(-135, -41, v + 39 * noise(u / 178, v / 158)));
    });
  }
  if (!edited) {
    if (input.city.naturalSite) recomputeSiteHydro(input, meta);
    return;
  }
  if (waterChanged) siteWaterDistances(fine);
  if (id !== "nat-delta" && !sea && fine.kind.includes(1) && fine.kind.includes(0)) {
    const level = fine.depth.map((d, k) => kind[k] ? d + dem[k] : -1e9);
    fine.coast = dressCoast(input, { nf: n, cf: cell, dem, kind, level }, [], seed, 0, input.landform.rough) || fine.coast;
    for (let k = 0; k < dem.length; k++) if (level[k] > -1e8 || kind[k]) {
      depth[k] = level[k] - dem[k];
      if (depth[k] <= 0) kind[k] = 0;
    }
    siteWaterDistances(fine);
  }
  const f = input.frame;
  input.wetland = input.wetland.slice();
  input.freshLake = input.freshLake.slice();
  for (let j = 0; j < f.n; j++) for (let i = 0; i < f.n; i++) {
    const x = i * f.cell - h, y = j * f.cell - h, k = j * f.n + i;
    const q = Math.round(j * f.cell / cell) * n + Math.round(i * f.cell / cell);
    input.elevation[k] = read(dem, x, y);
    input.land[k] = fine.wd[q];
    input.waterKind[k] = kind[q];
    if ((id === "nat-oasis" || id === "city-oasis" || id === "magic-spring" || id === "magic-isle") && kind[q] === 2) input.freshLake[k] = 1;
    if (input._siteStyle?.proto === "nat-glacier") input.freshLake[k] = 0;
    if (kind[q] || input._siteStyle?.proto === "nat-glacier") input.wetland[k] = 0;
    else if (id === "nat-delta" || id === "work-marsh-drain") {
      const moisture = (1 - lfStep(18, 135, fine.wd[q])) * (0.58 + 0.38 * noise(x / 113, y / 141));
      input.wetland[k] = Math.max(input.wetland[k], moisture);
    }
  }
  recomputeSiteHydro(input, meta);
}
function recomputeSiteHydro(input, meta) {
  const f = input.frame, n = f.n, N = n * n, cell = f.cell, half = f.half;
  const fine = input.fine, nf = fine.nf, cfx = fine.cf, NF = nf * nf;
  const E = input.elevation, wk = input.waterKind;
  const id = meta?.proto || "";
  const noCreeks = id === "work-dam" || id === "nat-reef" || id === "nat-delta" || id === "magic-ember" || id === "magic-frost" || id === "nat-waterfall" || id === "magic-fall" || input._siteStyle?.proto === "nat-glacier" || input.city.naturalSite && !input.rivers.length;
  if (noCreeks) {
    input.hydro = { creeks: [], creekTips: [] };
    fine.cd = new Float32Array(NF).fill(1e6);
    return;
  }
  const heap = lfHeap(N * 2 + 64);
  const vis = new Uint8Array(N), filled = new Float32Array(N), rec = new Int32Array(N).fill(-1);
  const order = new Int32Array(N);
  let ordLen = 0;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    const isEdge = i === 0 || j === 0 || i === n - 1 || j === n - 1;
    if (wk[k] > 0 || isEdge) {
      vis[k] = 1;
      filled[k] = E[k];
      heap.push(k, E[k]);
    }
  }
  const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1];
  while (heap.size()) {
    const k = heap.pop();
    order[ordLen++] = k;
    const i = k % n, j = k / n | 0, zk = filled[k];
    for (let d = 0; d < 8; d++) {
      const ii = i + DI[d], jj = j + DJ[d];
      if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
      const q = jj * n + ii;
      if (vis[q]) continue;
      vis[q] = 1;
      rec[q] = k;
      filled[q] = Math.max(E[q], zk + 0.02);
      heap.push(q, filled[q]);
    }
  }
  const acc = new Float64Array(N);
  for (let k = 0; k < N; k++) acc[k] = wk[k] > 0 ? 0 : cell * cell;
  for (let t = ordLen - 1; t >= 0; t--) {
    const k = order[t], r = rec[k];
    if (r >= 0 && wk[k] === 0) acc[r] += acc[k];
  }
  const pr = input.climate ? input.climate.precipMm : 760;
  const dryFac = clamp(760 / Math.max(120, pr), 0.7, 3.2) * (pr < 300 ? 2.4 : 1);
  const areaThr = (22e4 + 14e4 * dryFac) * Math.max(0.55, (half / 1200) ** 1.4);
  const maxCreeks = pr < 220 ? 1 : clamp(Math.round(4 / Math.sqrt(dryFac)), 1, 4);
  const isFineWater = (x, y) => {
    const ii = Math.round((x + half) / cfx), jj = Math.round((y + half) / cfx);
    if (ii < 0 || jj < 0 || ii >= nf || jj >= nf) return false;
    return fine.kind[jj * nf + ii] > 0;
  };
  const fineDemAt = (x, y) => {
    const u = clamp((x + half) / cfx, 0, nf - 1.001), v = clamp((y + half) / cfx, 0, nf - 1.001);
    const ii = u | 0, jj = v | 0, tx = u - ii, ty = v - jj, q = jj * nf + ii;
    return (fine.dem[q] * (1 - tx) + fine.dem[q + 1] * tx) * (1 - ty) + (fine.dem[q + nf] * (1 - tx) + fine.dem[q + nf + 1] * tx) * ty;
  };
  const outlets = [];
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const k = j * n + i, r = rec[k];
    if (wk[k] > 0 || r < 0 || acc[k] < areaThr) continue;
    if (wk[r] > 0) outlets.push({ k, score: acc[k] });
  }
  outlets.sort((a, b) => b.score - a.score);
  const bestUp = new Int32Array(N).fill(-1);
  for (let k = 0; k < N; k++) {
    const r = rec[k];
    if (r >= 0 && wk[k] === 0) {
      if (bestUp[r] < 0 || acc[k] > acc[bestUp[r]]) bestUp[r] = k;
    }
  }
  const used = new Uint8Array(N), creekOut = [], creekTips = [];
  const minUpArea = areaThr * 0.14;
  const style = input._siteStyle || null;
  for (const { k: mouthK } of outlets) {
    if (creekOut.length >= maxCreeks) break;
    if (used[mouthK]) continue;
    const mx = mouthK % n * cell - half, my = (mouthK / n | 0) * cell - half;
    if (creekOut.some((cr) => Math.hypot(cr[cr.length - 3] - mx, cr[cr.length - 2] - my) < half * 0.34)) continue;
    const rev2 = [rec[mouthK], mouthK];
    let cur = mouthK, steps = 0;
    while (steps++ < n * 3) {
      const up = bestUp[cur];
      if (up < 0 || used[up] || acc[up] < minUpArea) break;
      if (filled[up] - E[up] > 1.5 || E[up] < E[cur] - 0.5) break;
      const ux = up % n * cell - half, uy = (up / n | 0) * cell - half;
      if (style?.proto === "nat-volcano" && Math.hypot(ux, uy) < style.rimR * 1.45) break;
      if (style?.proto === "nat-mesa" && E[up] > style.baseZ + 110) break;
      if (style?.proto === "nat-summit" && E[up] > Math.max(input.climate.snowLineM, style.baseZ + 0.34 * (style.peakZ - style.baseZ))) break;
      rev2.push(up);
      cur = up;
    }
    if (rev2.length < 7) continue;
    rev2.reverse();
    let rawXY = [], len = 0;
    for (let idx = 0; idx < rev2.length; idx++) {
      const g = rev2[idx];
      const px = g % n * cell - half, py = (g / n | 0) * cell - half;
      if (idx > 0) len += Math.hypot(px - rawXY[rawXY.length - 2], py - rawXY[rawXY.length - 1]);
      rawXY.push(px, py);
    }
    if (len < half * 0.36) continue;
    for (const g of rev2) used[g] = 1;
    const smoothXY = chaikin(rawXY, 2);
    const pts = [];
    let prevZ = fineDemAt(smoothXY[0], smoothXY[1]);
    for (let i = 0; i < smoothXY.length; i += 2) {
      const px = smoothXY[i], py = smoothXY[i + 1];
      const t = i / Math.max(2, smoothXY.length - 2);
      const w = 1.3 + 2.4 * t;
      const z = fineDemAt(px, py);
      if (i > 0 && z > prevZ + 6.5) break;
      if (z < prevZ) prevZ = z;
      pts.push(px, py, w);
      if (i > 0 && isFineWater(px, py)) {
        const ax = smoothXY[i - 2], ay = smoothXY[i - 1], dx = px - ax, dy = py - ay, dl = Math.hypot(dx, dy) || 1;
        let lo = 0, hi = 1;
        for (let pass = 0; pass < 9; pass++) {
          const t2 = (lo + hi) * 0.5;
          if (isFineWater(ax + t2 * dx, ay + t2 * dy)) hi = t2;
          else lo = t2;
        }
        pts[pts.length - 3] = ax + dx * hi;
        pts[pts.length - 2] = ay + dy * hi;
        const overlap = Math.min(1, hi + Math.min(w, cfx) / dl);
        if (pts.length >= 12) creekTips.push(creekOut.length, ax + dx * overlap, ay + dy * overlap);
        break;
      }
    }
    if (creekTips.length > 3 * creekOut.length) creekOut.push(Float32Array.from(pts));
  }
  input.hydro = { creeks: creekOut, creekTips };
  const creekM = new Uint8Array(NF);
  for (const c of creekOut) for (let i = 0; i < c.length; i += 3) {
    const hw = c[i + 2] / 2 + 1.5, rc = Math.ceil(hw / cfx);
    const nx = i + 3 < c.length ? c[i + 3] : c[i], ny = i + 3 < c.length ? c[i + 4] : c[i + 1];
    const L = Math.hypot(nx - c[i], ny - c[i + 1]), st = Math.max(1, Math.ceil(L / cfx));
    for (let t = 0; t < st; t++) {
      const x = c[i] + (nx - c[i]) * t / st, y = c[i + 1] + (ny - c[i + 1]) * t / st;
      const ii0 = Math.round((x + half) / cfx), jj0 = Math.round((y + half) / cfx);
      for (let dj = -rc; dj <= rc; dj++) for (let di = -rc; di <= rc; di++) {
        const ii = ii0 + di, jj = jj0 + dj;
        if (ii >= 0 && jj >= 0 && ii < nf && jj < nf && Math.hypot(di, dj) * cfx <= hw + cfx * 0.5) creekM[jj * nf + ii] = 1;
      }
    }
  }
  fine.cd = creekOut.length ? lfDist(creekM, nf, nf, cfx) : new Float32Array(NF).fill(1e6);
}
function fortIslet(input, wonder) {
  const { fine, frame } = input, { nf: n, cf: step, dem, depth, kind } = fine, h = frame.half;
  const size = Math.max(wonder.size?.w || 140, wonder.size?.d || 140) * 1.32, radius = size * 0.73;
  let candidate = null, score = Infinity;
  for (let j = 2; j < n - 2; j += 2) for (let i = 2; i < n - 2; i += 2) {
    const k = j * n + i, x = i * step - h, y = j * step - h;
    if (kind[k] !== 1 || Math.max(Math.abs(x), Math.abs(y)) > h - radius - 30 || fine.wd[k] > -radius - 38) continue;
    const cost = Math.hypot(x, y) * 0.25 + Math.abs(fine.wd[k] + radius + 99);
    if (cost < score) {
      candidate = [x, y];
      score = cost;
    }
  }
  if (!candidate) return null;
  const [cx, cy] = candidate, read = fineSampler(input);
  const z = read(dem, cx, cy) + read(depth, cx, cy);
  const wind = Math.atan2(read(fine.wd, cx, cy + 24) - read(fine.wd, cx, cy - 24), read(fine.wd, cx + 24, cy) - read(fine.wd, cx - 24, cy));
  const B = siteBasis(wind), phase = hash32(wonder.id, "reef") % 61 / 10;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i;
    if (kind[k] !== 1) continue;
    const dx = i * step - h - cx, dy = j * step - h - cy;
    const u = B.along(dx, dy), v = B.cross(dx, dy), a = Math.atan2(v, u);
    const rim = radius * (1 + 0.06 * Math.sin(3 * a + phase) + 0.045 * Math.sin(7 * a - phase));
    const edge = rim - Math.hypot(u / 1.11, v / 0.97);
    if (edge < -32) continue;
    const top = z + Math.min(10, edge * 0.58);
    if (dem[k] >= top) continue;
    dem[k] = top;
    depth[k] = z - top;
    if (depth[k] <= 0) kind[k] = 0;
  }
  siteWaterDistances(fine);
  for (let j = 0; j < frame.n; j++) for (let i = 0; i < frame.n; i++) {
    const x = i * frame.cell - h, y = j * frame.cell - h;
    if (Math.hypot(x - cx, y - cy) > radius * 1.4) continue;
    const k = j * frame.n + i, q = Math.round((y + h) / step) * n + Math.round((x + h) / step);
    input.elevation[k] = read(dem, x, y);
    input.waterKind[k] = kind[q];
    input.land[k] = fine.wd[q];
  }
  return { cx, cy, angle: wind, radius };
}
function shapeSiteLand(input, want, meta) {
  const shaped = shapeLand(input, want);
  refineSiteTerrain(shaped, meta);
  if (meta.proto === "fort-sea") shaped.fortIslet = fortIslet(shaped, meta);
  return shaped;
}
function frameRoadEnds(pts, half) {
  const out = [];
  for (let i = 2; i < pts.length; i += 2) {
    const ax = pts[i - 2], ay = pts[i - 1], dx = pts[i] - ax, dy = pts[i + 1] - ay;
    for (const side of [-half, half]) for (const vertical of [true, false]) {
      const v = vertical ? dx : dy;
      if (!v) continue;
      const t = (side - (vertical ? ax : ay)) / v;
      if (t < 0 || t > 1) continue;
      const x = vertical ? side : ax + dx * t, y = vertical ? ay + dy * t : side;
      if (Math.max(Math.abs(x), Math.abs(y)) <= half + 0.01 && !out.some((p) => Math.hypot(p[0] - x, p[1] - y) < 1))
        out.push([x, y]);
    }
  }
  return out;
}
function pickSitePad(site, radius, shore = false, anchor = [0, 0], extent = 0.35) {
  const { half, cell, fine } = site, limit = half * extent;
  const clearance = Math.min(82, radius * 0.45), reach = Math.max(15, clearance), step = Math.max(16, cell);
  const heights = [];
  for (let y = -limit; y <= limit; y += step) for (let x = -limit; x <= limit; x += step) {
    if (Math.hypot(x, y) <= limit && !site.wet(x, y)) heights.push(site.groundAt(x, y));
  }
  heights.sort((a, b) => a - b);
  const highWater = heights[heights.length >> 2] ?? site.groundAt(...anchor);
  let best = null, cost = Infinity;
  for (let y = -limit; y <= limit; y += step) for (let x = -limit; x <= limit; x += step) {
    if (Math.hypot(x, y) > limit) continue;
    const water = site.fbil(fine.wd, x, y), z = site.groundAt(x, y);
    if (water < 6) continue;
    let slope = site.slopeAt(x, y), total = slope, dry = water;
    for (let k = 0; k < 8; k++) {
      const angle = k * Math.PI / 4, px = x + reach * Math.cos(angle), py = y + reach * Math.sin(angle);
      dry = Math.min(dry, site.fbil(fine.wd, px, py));
      const s = site.slopeAt(px, py);
      slope = Math.max(slope, s, Math.abs(site.groundAt(px, py) - z) / reach);
      total += s;
    }
    if (dry < 3) continue;
    const stream = site.fbil(fine.cd, x, y);
    let minStream = stream;
    for (let k = 0; k < 8; k++) {
      const angle = k * Math.PI / 4;
      minStream = Math.min(minStream, site.fbil(fine.cd, x + reach * 0.72 * Math.cos(angle), y + reach * 0.72 * Math.sin(angle)));
    }
    const distance = Math.hypot(x - anchor[0], y - anchor[1]);
    const bank = shore ? Math.min(2.4, Math.abs(water - (reach + 20)) / 100) : 0.4 * (1 - lfStep(reach, reach + 70, water));
    const creekPen = 3.8 * (1 - lfStep(12, reach * 0.85, minStream)) + 2.2 * (1 - lfStep(10, reach * 0.65, stream));
    const score = total * 0.32 + slope * 3.2 + bank + distance / half * 0.23 + Math.max(0, highWater + 1 - z) * 0.036 + creekPen;
    if (score < cost) {
      cost = score;
      best = [x, y];
    }
  }
  return best;
}
function measureSiteShore(site, waterKind) {
  const { nf: n, cf: cell, wd, kind } = site.fine, half = site.half;
  let best = null, score = Infinity;
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) {
    const k = j * n + i;
    if (kind[k] !== waterKind || kind[k - 1] && kind[k + 1] && kind[k - n] && kind[k + n]) continue;
    const x = i * cell - half, y = j * cell - half, d = x * x + y * y;
    if (d >= score) continue;
    const r = 4 * cell;
    const dx = site.fbil(wd, x + r, y) - site.fbil(wd, x - r, y);
    const dy = site.fbil(wd, x, y + r) - site.fbil(wd, x, y - r);
    const len = Math.hypot(dx, dy);
    if (len < cell) continue;
    const vx = dx / len, vy = dy / len;
    let lo = -cell, hi = r;
    if (site.fbil(wd, x + vx * hi, y + vy * hi) <= 0) continue;
    for (let s = 0; s < 8; s++) {
      const m = (lo + hi) / 2;
      if (site.fbil(wd, x + vx * m, y + vy * m) > 0) hi = m;
      else lo = m;
    }
    const t = (hi + lo) / 2;
    best = { x: x + vx * t, y: y + vy * t, heading: Math.atan2(-vy, -vx) - Math.PI / 2, seaSide: 1 };
    score = d;
  }
  return best;
}
function measureRiverSpan(site, river, id) {
  const dam = id === "work-dam";
  if (!river) return null;
  const { line, near, width } = river, { half } = site, step = site.fine.cf;
  let best = null, cost = Infinity;
  const range = dam ? 300 : Math.min(280, half * 0.35);
  for (let d = -range; d <= range; d += 12) {
    if (dam && (near.s + d < 36 || near.s + d > line.length - 36)) continue;
    const [x, y] = line.at(near.s + d);
    if (Math.max(Math.abs(x), Math.abs(y)) > half * (dam ? 0.82 : 0.6) || !site.wet(x, y)) continue;
    const [ax, ay] = line.at(near.s + d - 32), [bx, by] = line.at(near.s + d + 32);
    const heading = Math.atan2(by - ay, bx - ax), vx = -Math.sin(heading), vy = Math.cos(heading);
    const limit = dam || id === "work-bridge" ? half * 0.83 : Math.min(half * 0.55, Math.max(180, width * 3));
    const banks = [-1, 1].map((sign) => {
      let r = step;
      while (r <= limit && site.wet(x + vx * r * sign, y + vy * r * sign)) r += step;
      if (site.wet(x + vx * r * sign, y + vy * r * sign, -0.01)) return Infinity;
      let lo = r - step, hi = r;
      for (let i = 0; i < 7; i++) {
        const p = (lo + hi) / 2;
        if (site.wet(x + vx * p * sign, y + vy * p * sign)) lo = p;
        else hi = p;
      }
      return (hi + lo) / 2;
    });
    const riverW = banks[0] + banks[1];
    if (!Number.isFinite(riverW) || riverW < 10) continue;
    const shift = (banks[1] - banks[0]) / 2, px = x + vx * shift, py = y + vy * shift;
    const span = riverW + 2 * (dam ? 27 : clamp(riverW * 0.17, 12, 38));
    const p1 = [px - vx * span / 2, py - vy * span / 2], p2 = [px + vx * span / 2, py + vy * span / 2];
    if (site.wet(...p1, 5) || site.wet(...p2, 5) || !site.wet(px, py)) continue;
    if (dam && [p1, p2].some(([bx2, by2]) => Math.max(Math.abs(bx2), Math.abs(by2)) > half - 28 || [-18, 0, 18].some((t) => site.wet(bx2 + vy * t, by2 - vx * t, 10)))) continue;
    const score = (dam ? Math.abs(d) * 0.48 : Math.hypot(px, py) * 0.38) + riverW * (dam ? 1.1 : 0.38) + (site.slopeAt(...p1) + site.slopeAt(...p2)) * (dam ? 40 : 190);
    if (score < cost) {
      best = { x: px, y: py, heading, riverW, span, shore: [p1, p2], station: near.s + d };
      cost = score;
    }
  }
  return best;
}
function traceSiteRidge(site, heading) {
  const { half: h } = site, slices = Math.ceil(2 * h / 21), rows = Math.ceil(2 * h / 10) + 1;
  const dx = 2 * h / slices, dy = 2 * h / (rows - 1), dyGuide = Math.tan(acrossFrame(heading));
  const from = new Int16Array((slices + 1) * rows).fill(-1);
  const step = (i, j2) => {
    const x = i * dx - h, y = j2 * dy - h, z = site.groundAt(x, y);
    if (site.wet(x, y, 6)) return -Infinity;
    const back = site.groundAt(x, y - 39), front = site.groundAt(x, y + 39);
    const crest = z - Math.max(back, front);
    const prominence = z - (back + front) * 0.5;
    return z * 0.26 + crest * 2.8 + prominence * 0.6 - 0.037 * Math.abs(y - dyGuide * x) - 0.21 * Math.max(0, Math.abs(y) - h * 0.68);
  };
  let before = Float64Array.from({ length: rows }, (_, j2) => step(0, j2));
  for (let i = 1; i <= slices; i++) {
    const next = new Float64Array(rows).fill(-Infinity);
    for (let j2 = 0; j2 < rows; j2++) {
      const s = step(i, j2);
      if (!Number.isFinite(s)) continue;
      for (let k = Math.max(0, j2 - 4); k <= Math.min(rows - 1, j2 + 4); k++) {
        const v = before[k] + s - 0.33 * (j2 - k) ** 2;
        if (v > next[j2]) {
          next[j2] = v;
          from[i * rows + j2] = k;
        }
      }
    }
    before = next;
  }
  let j = before.reduce((best, v, i) => v > before[best] ? i : best, 0);
  if (!Number.isFinite(before[j])) return null;
  const pts = new Float32Array((slices + 1) * 2), height = new Float32Array(slices + 1);
  for (let i = slices; i >= 0; i--) {
    pts[2 * i] = i * dx - h;
    pts[2 * i + 1] = j * dy - h;
    j = from[i * rows + j];
  }
  for (let i = 1; i < slices; i++) {
    const x = pts[2 * i], y = pts[2 * i + 1], smooth = (pts[2 * i - 1] + 2 * y + pts[2 * i + 3]) / 4;
    if (!site.wet(x, smooth, 6) && site.groundAt(x, smooth) > site.groundAt(x, y) - 1.2) pts[2 * i + 1] = smooth;
  }
  for (let i = 0; i <= slices; i++) height[i] = site.groundAt(pts[2 * i], pts[2 * i + 1]);
  const side = Math.max(3, Math.round(145 / dx)), candidates = [];
  for (let i = side + 2; i < slices - side - 2; i++) {
    const x = pts[2 * i], y = pts[2 * i + 1];
    if (Math.abs(x) > h * 0.48 || Math.abs(y) > h * 0.65) continue;
    const west = Math.max(...height.subarray(i - side - 2, i - side + 2));
    const east = Math.max(...height.subarray(i + side - 1, i + side + 3));
    const saddle = Math.min(west, east) - height[i];
    const tangent = Math.atan2(pts[2 * (i + 2) + 1] - pts[2 * (i - 2) + 1], 4 * dx);
    candidates.push({ pos: [x, y, tangent], z: height[i], saddle, slope: site.slopeAt(x, y) });
  }
  candidates.sort((a, b) => Number(b.saddle >= 3) - Number(a.saddle >= 3) || a.z - b.z || a.slope - b.slope || b.saddle - a.saddle);
  return { pts, candidates, height, dx };
}
function findSiteTunnel(site, heading) {
  const h = site.half, basis = siteBasis(acrossFrame(heading));
  let best = null, score = -Infinity;
  for (let b = -h * 0.39; b <= h * 0.39; b += 26) {
    const scan = Array.from({ length: 73 }, (_, i2) => basis.point((i2 - 36) * h / 36, b));
    const heights = scan.map((p3) => site.groundAt(...p3));
    const mid = heights.slice(25, 48), crest = Math.max(...mid), i = 25 + mid.indexOf(crest);
    const portals = [-1, 1].map((sign) => {
      const edge = sign < 0 ? 3 : 69;
      const valley = Math.min(...heights.slice(Math.min(edge, i), Math.max(edge, i)));
      let foot = -1, merit = Infinity;
      for (let k = i + 5 * sign; sign * (k - edge) < 0; k += sign) {
        if (site.wet(...scan[k], 10) || Math.abs(scan[k][0]) > h * 0.79) continue;
        const cover2 = crest - heights[k];
        if (cover2 < 24) continue;
        const outside = Math.abs(heights[k] - heights[k + 2 * sign]) / (h / 18);
        const grade2 = Math.abs(heights[k] - heights[k - 2 * sign]) / (h / 18);
        const cost = Math.abs(heights[k] - (valley + (crest - valley) * 0.155)) * 0.16 + outside * 8 - Math.min(0.32, grade2) * 1.6;
        if (cost < merit) {
          foot = k;
          merit = cost;
        }
      }
      return foot;
    });
    const [p, q] = portals;
    if (p < 0 || q < 0 || q - p < 10) continue;
    const p1 = scan[p].map(Math.fround), p2 = scan[q].map(Math.fround);
    const cover = site.groundAt((p1[0] + p2[0]) * 0.5, (p1[1] + p2[1]) * 0.5) - Math.max(heights[p], heights[q]);
    const grade = Math.max(site.slopeAt(...p1), site.slopeAt(...p2));
    const fit = Math.min(100, cover) - Math.abs(b / h) * 23 - grade * 15 - (q - p) * 0.17;
    if (cover > 21 && fit > score) {
      score = fit;
      best = { p1, p2, heading: Math.atan2(p2[1] - p1[1], p2[0] - p1[0]), width: 20 };
    }
  }
  return best;
}
function findSiteQanat(site) {
  const h = site.half, r = h * 0.34;
  let result = null, cost = -Infinity;
  for (let y = -r; y <= r; y += 36) for (let x = -r; x <= r; x += 36) {
    if (Math.hypot(x, y) > r || site.wet(x, y, 32) || site.fbil(site.fine.cd, x, y) < 42) continue;
    const z = site.groundAt(x, y), slope = site.slopeAt(x, y);
    for (let i = 0; i < 20; i++) {
      const a = i / 20 * 2 * Math.PI, dx = Math.cos(a), dy = Math.sin(a);
      const length = h * 0.64, x0 = x + length * dx, y0 = y + length * dy;
      if (Math.max(Math.abs(x0), Math.abs(y0)) > h * 0.86 || site.wet(x0, y0, 14)) continue;
      let previous = z, uphill = 0;
      for (let j = 1; j <= 5; j++) {
        const p = length * j / 5;
        const next = site.groundAt(x + dx * p, y + dy * p);
        uphill += Math.max(0, previous - next);
        previous = next;
      }
      const drop = previous - z;
      const score = Math.min(drop, 43) - 120 * slope - 2.75 * uphill - Math.max(0, drop - 75) * 0.21 - Math.hypot(x, y) / h * 8;
      if (drop > 0 && score > cost) {
        cost = score;
        result = { x0, y0, x1: x, y1: y, heading: Math.atan2(-dy, -dx), oasisX: x, oasisY: y };
      }
    }
  }
  return result;
}
function buildSiteGeo(site) {
  const { nf: n, cf: cell, dem: elev, wd: land, cd: creekDist } = site.fine, half = site.half;
  const slope = new Float32Array(elev.length);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, w = i ? k - 1 : k, e = i < n - 1 ? k + 1 : k;
    const a = j ? k - n : k, b = j < n - 1 ? k + n : k;
    slope[k] = Math.hypot((elev[e] - elev[w]) / ((e - w) * cell), (elev[b] - elev[a]) / ((b - a) / n * cell));
  }
  return {
    n,
    half,
    cell,
    elev,
    land,
    slope,
    creekDist,
    ridgePts: null,
    passPos: null,
    tunnel: null,
    qanat: null,
    dam: null,
    bridge: null,
    coast: null,
    corridorPts: null
  };
}
function siteFramePoint(half, p, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  const tx = c ? (Math.sign(c) * half - p[0]) / c : Infinity;
  const ty = s ? (Math.sign(s) * half - p[1]) / s : Infinity;
  return tx < ty ? [Math.sign(c) * half, p[1] + tx * s] : [p[0] + ty * c, Math.sign(s) * half];
}
function makeSiteRouter(site, params, width) {
  const { n, cell, half } = site, at = (k) => [site.X(k % n), site.Y(Math.floor(k / n))];
  const margin = width / 2 + 1, dry = (a, b) => site.segDry(...a, ...b, margin, Math.min(5, cell / 3));
  const cost = buildCost(site, params, false);
  for (let k = 0; k < cost.length; k++) if (site.wet(...at(k), margin)) cost[k] = Infinity;
  function route(a, b, within = () => true, cap = 0.25) {
    if (site.wet(...a, margin) || site.wet(...b, margin)) return null;
    const clear = (p, q) => {
      if (!within(p, q)) return false;
      const length = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const count = Math.max(1, Math.ceil(length / 11));
      let z = site.groundAt(...p);
      for (let k = 1; k <= count; k++) {
        const t = k / count, next = site.groundAt(mixNumber(p[0], q[0], t), mixNumber(p[1], q[1], t));
        if (Math.abs(next - z) > length / count * cap + 0.08) return false;
        z = next;
      }
      return dry(p, q);
    };
    function snap(p) {
      const i = Math.round((p[0] + half) / cell), j = Math.round((p[1] + half) / cell);
      let best = -1, dist = Infinity;
      for (let y = Math.max(0, j - 2); y <= Math.min(n - 1, j + 2); y++) for (let x = Math.max(0, i - 2); x <= Math.min(n - 1, i + 2); x++) {
        const k = y * n + x, q = at(k), d = Math.hypot(p[0] - q[0], p[1] - q[1]);
        if (d < dist && Number.isFinite(cost[k]) && clear(p, q)) {
          best = k;
          dist = d;
        }
      }
      return best;
    }
    const start = snap(a), goal = snap(b);
    if (start < 0 || goal < 0) return null;
    const path = astar(n, cost, start, goal, 1, n * n, (u, v) => clear(at(u), at(v)));
    if (!path) return null;
    const points = [a, ...path.map(at), b], out = [a];
    for (let i = 0; i < points.length - 1; ) {
      let j = Math.min(points.length - 1, i + 11);
      while (j > i + 1 && !clear(points[i], points[j])) j--;
      const q = points[j];
      if (Math.hypot(q[0] - out.at(-1)[0], q[1] - out.at(-1)[1]) > 0.01) out.push(q);
      if (j === points.length - 1) out[out.length - 1] = b;
      i = j;
    }
    return out;
  }
  const imported = [];
  for (const [line, road] of site.input.roads.entries()) for (const point of frameRoadEnds(road.pts, half)) {
    if (!imported.some((e) => Math.hypot(e.point[0] - point[0], e.point[1] - point[1]) < cell)) imported.push({ line, point });
  }
  function toEdge(p, angle, axis, within, cap) {
    const aim = siteFramePoint(half, p, angle);
    const k = axis ?? (Math.abs(aim[0]) === half ? 0 : 1), j = 1 - k;
    const along = [Math.cos(angle), Math.sin(angle)];
    const side = Math.sign(along[k]) || 1;
    const atSide = side * half, dir = clamp(along[j] / Math.max(0.13, Math.abs(along[k])), -1.2, 1.2);
    const target = clamp(p[j] + Math.abs(atSide - p[k]) * dir, -half, half);
    const candidates = imported.filter((e) => Math.abs(e.point[k] - atSide) < 0.01 && Math.abs(e.point[j] - target) < half * 0.38).map((e) => e.point);
    candidates.sort((a, b) => Math.abs(a[j] - target) - Math.abs(b[j] - target));
    for (const off of [0, 0.1, -0.1, 0.23, -0.23, 0.43, -0.43, 0.68, -0.68, 1.04, -1.04, 1.7, -1.7]) {
      const edge = [0, 0];
      edge[k] = atSide;
      edge[j] = clamp(target + off * half, -half + cell, half - cell);
      if (!candidates.some((e) => Math.abs(edge[j] - e[j]) < cell)) candidates.push(edge);
    }
    for (const edge of candidates) {
      const path = route(edge, p, within, cap);
      if (path?.length >= 2) return path;
    }
    return null;
  }
  return { route, toEdge, imported, margin };
}
function clippedSiteAxis(line, half) {
  const inside = (x, y) => Math.max(Math.abs(x), Math.abs(y)) < half - 1e-3;
  const runs = [], p = line.P;
  let run = [];
  for (let i = 2; i < p.length; i += 2) {
    const a = p.slice(i - 2, i), b = p.slice(i, i + 2);
    const ends = frameRoadEnds([...a, ...b], half).sort((u, v) => Math.hypot(u[0] - a[0], u[1] - a[1]) - Math.hypot(v[0] - a[0], v[1] - a[1]));
    if (!run.length && ends.length) run.push(...ends.shift());
    if (!run.length) continue;
    if (inside(...b)) run.push(...b);
    else if (ends.length) {
      run.push(...ends[0]);
      runs.push(run);
      run = [];
    }
  }
  let best = null, span = 0;
  for (const pts of runs) {
    const d = Math.hypot(pts[0] - pts.at(-2), pts[1] - pts.at(-1));
    if (d > span) {
      span = d;
      best = pts;
    }
  }
  return best ? Float32Array.from(best) : null;
}
function planSiteAccess(site, params, kind, meta, geo) {
  const { half, cell } = site, id = meta.proto;
  const policy = kind === "work" ? meta.roadMode : meta.roadPolicy;
  const radius = kind === "wonder" ? meta.compoundRadius : kind === "natural" ? Math.min(300, half * 0.28) : Math.min(215, half * 0.26);
  const heading = meta.entryHeading ?? meta.geoMeta?.heading ?? meta.heading ?? 0;
  const plan2 = { kind, cx: 0, cy: 0, heading, portal: null, front: null, roadPolicy: policy, radius }, roads = [];
  if (meta.siteMode === "magic-ground" && id !== "magic-fall") {
    if (id === "magic-spring" && site.input._siteStyle) {
      plan2.cx = site.input._siteStyle.cx;
      plan2.cy = site.input._siteStyle.cy;
    }
    plan2.radius = half * (id === "magic-spring" ? 0.24 : 0.46);
    return { plan: plan2, roads };
  }
  if (id === "nat-summit" || id === "nat-forest" && meta.geoMeta?.isIce)
    plan2.radius = half * 0.49;
  if (id === "nat-summit" || id === "nat-mesa" || id === "nat-forest" && meta.geoMeta?.isIce) return { plan: plan2, roads };
  const setCenter = ([x, y]) => {
    plan2.cx = x;
    plan2.cy = y;
  };
  if (id === "fort-sea" && site.input.fortIslet) {
    const q2 = site.input.fortIslet;
    setCenter([q2.cx, q2.cy]);
    plan2.heading = q2.angle;
    plan2.radius = q2.radius * 1.8;
    return { plan: plan2, roads };
  }
  const width = policy === "trail" ? 3.8 : policy === "processional" ? 8 : policy === "corridor" ? 10 : 7.5;
  const creeks = site.input.hydro?.creeks || [];
  function pushRoadPath(path, cls, forceBridge = false) {
    if (!path || path.length < 2) return;
    const emitSeg = (ax, ay, bx, by, isBridge) => {
      if (ax === bx && ay === by) return;
      if (isBridge) {
        const za = site.groundAt(ax, ay), zb = site.groundAt(bx, by);
        roads.push({ pts: Float32Array.from([ax, ay, bx, by]), w: width, cls, bridge: true, abutments: [true, true], approachElevation: [za, zb] });
      } else {
        roads.push({ pts: Float32Array.from([ax, ay, bx, by]), w: width, cls, bridge: false });
      }
    };
    for (let i = 1; i < path.length; i++) {
      const [ax, ay] = path[i - 1], [bx, by] = path[i];
      const segLen = Math.hypot(bx - ax, by - ay);
      if (!segLen) continue;
      if (forceBridge || !creeks.length) {
        emitSeg(ax, ay, bx, by, forceBridge);
        continue;
      }
      const spans = [];
      for (const cr of creeks) {
        for (let j = 3; j < cr.length; j += 3) {
          const cx0 = cr[j - 3], cy0 = cr[j - 2], cx1 = cr[j], cy1 = cr[j + 1];
          const denom = (bx - ax) * (cy1 - cy0) - (by - ay) * (cx1 - cx0);
          if (Math.abs(denom) < 1e-6) continue;
          const t = ((cx0 - ax) * (cy1 - cy0) - (cy0 - ay) * (cx1 - cx0)) / denom;
          const u = ((cx0 - ax) * (by - ay) - (cy0 - ay) * (bx - ax)) / denom;
          if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
            const cw = Math.max(cr[j - 1], cr[j + 2]) || 3;
            const pad2 = (cw * 0.75 + 5.5) / segLen;
            spans.push([Math.max(0, t - pad2), Math.min(1, t + pad2)]);
          }
        }
      }
      if (!spans.length) {
        emitSeg(ax, ay, bx, by, false);
        continue;
      }
      spans.sort((a, b) => a[0] - b[0]);
      const merged = [];
      for (const sp of spans) {
        const last = merged[merged.length - 1];
        if (last && sp[0] <= last[1] + 0.02) last[1] = Math.max(last[1], sp[1]);
        else merged.push(sp.slice());
      }
      let cursor = 0;
      const ptAt = (t) => [ax + (bx - ax) * t, ay + (by - ay) * t];
      for (const [s0, s1] of merged) {
        if (s0 > cursor) emitSeg(...ptAt(cursor), ...ptAt(s0), false);
        if (s1 > s0) emitSeg(...ptAt(s0), ...ptAt(s1), true);
        cursor = s1;
      }
      if (1 > cursor) emitSeg(...ptAt(cursor), bx, by, false);
    }
  }
  if (kind === "city") {
    plan2.radius = 830;
    const router2 = makeSiteRouter(site, params, width), gates = plan2.treeGates = [];
    for (const { point } of router2.imported) {
      const heading2 = Math.atan2(point[1], point[0]);
      const options = [];
      for (let i = -10; i <= 10; i++) {
        const angle = heading2 + i * 0.046, dx = Math.cos(angle), dy = Math.sin(angle);
        if (gates.some(([x, y]) => Math.hypot(x - 530 * dx, y - 530 * dy) < 83)) continue;
        const score = 21 * Math.abs(i) + site.rootAt(1010 * dx, 1010 * dy) + site.rootAt(1260 * dx, 1260 * dy) * 0.6;
        options.push({ dx, dy, score });
      }
      options.sort((a, b) => a.score - b.score);
      for (const { dx, dy } of options) {
        const path = router2.route(point, [920 * dx, 920 * dy], (a, b) => Math.hypot(...a) > 885 && Math.hypot(...b) > 885, 0.53);
        if (!path) continue;
        const gate = [530 * dx, 530 * dy];
        path.push(gate);
        pushRoadPath(path, 0);
        gates.push([...gate, width]);
        break;
      }
    }
    return { plan: plan2, roads };
  }
  const rivers = CANAL_WORKS.has(id) || id === "work-dam" ? site.input.rivers.slice(0, 1) : site.input.rivers;
  const river = RIVER_WORKS.has(id) ? siteRiverLine(rivers, half * 0.72) : null;
  if (COAST_WORKS.has(id) || id === "nat-delta" || id === "nat-strait" || policy === "water") geo.coast = measureSiteShore(site, 1);
  if (policy === "water" && !geo.coast) geo.coast = measureSiteShore(site, 2) || measureSiteShore(site, 3);
  if (id === "work-levee") geo.coast = measureSiteShore(site, 3);
  if (id === "work-coast-defense" && geo.coast) {
    const shore = geo.coast, frame = siteBasis(shore.heading);
    const at = (u, v) => {
      const [x, y] = frame.point(u, v);
      return [x + shore.x, y + shore.y];
    };
    const room = (u, v) => {
      const [x, y] = at(u, v);
      return Math.min(half - Math.max(Math.abs(x), Math.abs(y)), site.fbil(site.fine.wd, x, y));
    };
    let pad2, score = Infinity;
    for (let v = -85; v > -half * 0.7; v -= 12) for (let u = -300; u <= 300; u += 12) {
      const cost = Math.hypot(u * 1.3, v);
      if (cost < score && room(u, v) > 83) {
        pad2 = [u, v];
        score = cost;
      }
    }
    if (pad2) {
      const [u, v] = pad2, [x, y] = at(u, v);
      const paths = [];
      for (const side of [-1, 1]) {
        const path2 = [side * 42, 0];
        let y0 = 0;
        for (let d = 72; d <= 295; d += 10) {
          let z = y0;
          while (z > y0 - 23 && room(u + side * d, v + z) < 19) z -= 2;
          if (room(u + side * d, v + z) < 19) break;
          while (z < y0 + 6 && room(u + side * d, v + z) > 26) z += 2;
          path2.push(side * d, z);
          y0 = z;
        }
        if (path2.length > 2) paths.push(path2);
      }
      const lots = [];
      const toWorld = (a, b) => at(u + a, v + b);
      const depth = (a, b) => room(u + a, v + b);
      const lane = (a, b, c, d) => pushRoadPath([toWorld(a, b), toWorld(c, d)], 2);
      const rows = [];
      for (const z of [-136, -202, -258]) {
        if (depth(0, z) < 34) break;
        lane(0, rows.at(-1) ?? -72, 0, z);
        rows.push(z);
      }
      let pier = null;
      const mix = rng(hash32(params.seed, "coastal-town"));
      const homes = ["village-cluster", "courtyard-L", "village-cluster", "courtyard-u", "twin-bar"];
      for (const side of [-1, 1]) {
        let previous = 0;
        for (const [j, z] of rows.entries()) {
          let end = 0;
          for (let k = 0; k < 5; k++) {
            const a2 = side * (k * 60 + 30);
            if (depth(a2, z) < 35) break;
            end += 60;
            if (j && end <= previous && (k % 2 || end === previous)) lane(side * end, rows[j - 1], side * end, z);
            if (j && end > previous) continue;
            const b2 = j ? (z + rows[j - 1]) / 2 : z + 32;
            const d = j === 2 ? 36 : 44;
            if (depth(a2, b2) < 38 || !j && paths.some((path2) => {
              for (let i = 0; i < path2.length; i += 2) if (Math.hypot(a2 - path2[i], b2 - path2[i + 1]) < 45) return true;
              return false;
            })) continue;
            const type = j ? homes[Math.floor(mix() * homes.length)] : k === 0 ? "market" : k === 1 ? "coastal-depot" : k === 2 ? "toll-inn" : "warehouse";
            const w = j ? 39 + Math.floor(mix() * 9) : 46;
            lots.push({ a: a2, b: b2, w, d, type });
          }
          if (end) lane(0, z, side * end, z);
          previous = end;
          if (j || end < 120 || pier) continue;
          const a = side * end;
          const wing = paths.find((path2) => path2[0] * side > 0);
          if (wing && Math.abs(wing.at(-2)) + 7 > end) continue;
          let b = z;
          while (b < 240 && depth(a, b) > 6) b += 3;
          const tip = b + 62;
          if (b < z + 36 || b >= 240 || depth(a, tip) > -12 || toWorld(a, tip).some((t) => Math.abs(t) > half - 48)) continue;
          const water = (dx, dy) => site.fbil(site.fine.wd, ...toWorld(a + dx, b + dy)) < -6;
          if (![30, 48, 62].every((d) => water(0, d)) || !water(17, 55) || !water(-17, 55)) continue;
          const boats = [];
          for (const side2 of [-1, 1]) {
            if ([25, 39, 54].every((d) => water(side2 * 15, d))) boats.push([side2 * 15, 39, side2 * 0.09]);
          }
          if ([-17, 0, 12].every((dx) => water(dx, 79))) boats.push([-3, 79, Math.PI / 2]);
          lane(a, z, a, b);
          pier = { a, b, boats };
        }
      }
      geo.landward = { x, y, heading: shore.heading, paths, lots, pier };
      setCenter([x, y]);
      plan2.radius = 276;
      const gate = toWorld(0, rows.at(-1) ?? -76), router2 = makeSiteRouter(site, params, width);
      const path = router2.toEdge(gate, shore.heading - Math.PI / 2, Math.abs(Math.sin(shore.heading)) > 0.71 ? 0 : 1);
      if (path) pushRoadPath(path, 1);
      return { plan: plan2, roads };
    }
  }
  if (id === "work-causeway") {
    const ux = Math.cos(heading), uy = Math.sin(heading);
    const ends = [-1, 1].map((side) => {
      let d = 0;
      while (d < half * 0.8 && site.wet(side * d * ux, side * d * uy, 28)) d += 2;
      return side * d;
    });
    const points = ends.map((d) => [ux * d, uy * d]);
    const router2 = makeSiteRouter(site, params, width);
    const approaches = points.map((pt, i) => router2.toEdge(pt, heading + (i ? 0 : Math.PI), Math.abs(ux) > Math.abs(uy) ? 0 : 1));
    for (const path of approaches) pushRoadPath(path, 0);
    pushRoadPath(points, 0, true);
    geo.causeway = { heading, ends };
    geo.corridorPts = Float32Array.from([...approaches[0], ...approaches[1].reverse()].flat());
    plan2.radius = (ends[1] - ends[0]) * 0.67;
    return { plan: plan2, roads };
  }
  if (id === "nat-oasis" && Number.isFinite(meta.cityHeading)) {
    const router2 = makeSiteRouter(site, params, width);
    const angle = meta.cityHeading;
    for (let r = half * 0.14; r < half * 0.8; r += cell) {
      const portal = [Math.cos(angle) * r, Math.sin(angle) * r].map(Math.fround);
      if (site.wet(...portal, 12)) continue;
      const trail = router2.toEdge(portal, angle);
      if (!trail) continue;
      plan2.portal = portal;
      pushRoadPath(trail, 2);
      break;
    }
    return { plan: plan2, roads };
  }
  if (kind === "natural" && ["nat-canyon", "nat-rift", "nat-reef", "nat-delta"].includes(id)) {
    setCenter(site.input._canyonCenter || [0, 0]);
    plan2.radius = half * (id === "nat-reef" || id === "nat-delta" ? 0.41 : 0.32);
    return { plan: plan2, roads };
  }
  if (id === "nat-strait") {
    plan2.radius = half * 0.39;
    return { plan: plan2, roads };
  }
  if (site.input._waterfall) {
    const fall = site.input._waterfall;
    const nx = -Math.sin(fall.heading), ny = Math.cos(fall.heading);
    const bank = (side) => {
      let d = 0;
      while (d < half * 0.7 && site.fbil(site.fine.wd, fall.x + side * nx * d, fall.y + side * ny * d) < -1) d += 2;
      return d;
    };
    const left = bank(-1), right = bank(1);
    geo.waterfall = { ...fall, x: fall.x + nx * (right - left) / 2, y: fall.y + ny * (right - left) / 2, width: left + right };
    const profile = [];
    for (let t = -92; t <= 172; t += 4) {
      const x = geo.waterfall.x + ny * t, y = geo.waterfall.y - nx * t;
      const limits = [1, -1].map((sign) => {
        let d = 0;
        while (d < half * 0.6 && site.wet(x + nx * sign * d, y + ny * sign * d, -3)) d += 2;
        return -sign * Math.max(0, d - 2);
      });
      profile.push([t, ...limits]);
    }
    geo.waterfall.profile = profile;
    setCenter([geo.waterfall.x, geo.waterfall.y]);
    plan2.radius = Math.max(145, Math.min(340, (right + left) * 1.45));
    plan2.heading = fall.heading;
    if (policy === "trail") {
      const router2 = makeSiteRouter(site, params, width);
      for (const sign of [-1, 1]) {
        const reach = (sign < 0 ? left : right) + 42;
        const overlook = [fall.x + nx * sign * reach, fall.y + ny * sign * reach];
        const direction = fall.heading + sign * Math.PI / 2;
        if (site.wet(...overlook, 9)) continue;
        const path = router2.toEdge(overlook, direction, Math.abs(nx) > Math.abs(ny) ? 0 : 1);
        if (path) {
          pushRoadPath(path, 2);
          plan2.portal = overlook;
          break;
        }
      }
    }
    return { plan: plan2, roads };
  }
  if (RIDGE_WORKS.has(id)) {
    const ridge = traceSiteRidge(site, heading);
    if (ridge) {
      geo.ridgePts = ridge.pts;
      const { candidates, dx, pts } = ridge;
      const at = (x) => {
        const k = clamp((x + half) / dx, 0, pts.length / 2 - 1.001), i = Math.floor(k);
        return mixNumber(pts[i * 2 + 1], pts[i * 2 + 3], k - i);
      };
      geo.passPos = candidates[0]?.pos || null;
      if (policy !== "none") {
        const router2 = makeSiteRouter(site, params, width);
        for (const pass of candidates.slice(0, 18)) {
          const p = pass.pos.slice(0, 2), normal = Math.PI / 2 + clamp(pass.pos[2], -0.59, 0.59);
          const tracks = [-1, 1].map((s, i) => router2.toEdge(
            p,
            normal + (i ? 0 : Math.PI),
            1,
            (a, b) => [a, b, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]].every(([x, y]) => (y - at(x)) * s >= -cell * 0.75),
            0.36
          ));
          if (!tracks.every(Boolean)) continue;
          const path = tracks[0].concat(tracks[1].reverse().slice(1));
          geo.passPos = pass.pos;
          pushRoadPath(path, policy === "trail" ? 2 : 0);
          geo.corridorPts = Float32Array.from(path.flat());
          break;
        }
      }
      if (geo.passPos) setCenter(geo.passPos);
    }
    return { plan: plan2, roads };
  }
  if (id === "work-tunnel") {
    geo.tunnel = findSiteTunnel(site, heading);
    if (geo.tunnel) {
      const router2 = makeSiteRouter(site, params, width);
      const { p1, p2, heading: angle } = geo.tunnel;
      setCenter([(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2]);
      const west = router2.toEdge(p1, angle + Math.PI, 0, (a, b) => Math.max(a[0], b[0]) <= p1[0] + cell * 1.15, 0.28);
      const east = router2.toEdge(p2, angle, 0, (a, b) => Math.min(a[0], b[0]) >= p2[0] - cell * 1.15, 0.28);
      if (west && east) {
        pushRoadPath(west, 0);
        pushRoadPath(east.slice().reverse(), 0);
        geo.corridorPts = Float32Array.from(west.concat(east.reverse()).flat());
      }
    }
    return { plan: plan2, roads };
  }
  if (id === "work-plank-road") {
    const pr = site.input._plankRiver;
    if (pr && pr.line) {
      const raw = [];
      for (let s = 0; s <= pr.line.length; s += 28) {
        const [rx, ry, tx, ty] = pr.line.at(s);
        const offset = pr.widthAt(s) * 0.5 + 18;
        raw.push(rx + ty * offset, ry - tx * offset);
      }
      if (raw.length >= 6) {
        const smooth = chaikin(raw, 3);
        const clipped = clippedSiteAxis(new LfLine(smooth), half);
        if (clipped && clipped.length >= 4) {
          geo.corridorPts = clipped;
          const midI = (clipped.length / 4 | 0) * 2;
          setCenter([clipped[midI], clipped[midI + 1]]);
          if (midI + 3 < clipped.length) plan2.heading = Math.atan2(clipped[midI + 3] - clipped[midI + 1], clipped[midI + 2] - clipped[midI]);
        }
      }
    }
    return { plan: plan2, roads };
  }
  if (CANAL_WORKS.has(id)) {
    const lock = site.input._lock;
    setCenter([lock.x, lock.y]);
    plan2.heading = lock.angle;
    plan2.radius = lock.lockHalf * 2.25;
    if (meta.junction) {
      setCenter(siteBasis(heading).point(-half * 0.125, 0));
      plan2.radius = half * 0.49;
    }
    const line = new LfLine(site.input.rivers[0].pts.filter((_, i) => i % 3 !== 2));
    geo.corridorPts = meta.junction ? Float32Array.from(line.P) : clippedSiteAxis(line, half);
    geo.lock = { ...lock, tows: [], boats: [] };
    const center2 = line.near(lock.x, lock.y, 30).s;
    for (const side of [-1, 1]) {
      let path = [];
      for (let s = 0; s <= line.length; s += 12) {
        const [x, y, tx, ty] = line.at(s);
        let d = 0;
        while (d < lock.width * 7 && site.fbil(site.fine.wd, x - ty * d * side, y + tx * d * side) < 5) d += 2;
        if (meta.junction && d > lock.width * 1.12) {
          if (path.length >= 4) geo.lock.tows.push(path);
          path = [];
          continue;
        }
        const q2 = [x - ty * (d + 5) * side, y + tx * (d + 5) * side];
        if (Math.max(Math.abs(q2[0]), Math.abs(q2[1])) > half - 6 || !site.segDry(...q2, ...q2, 3, 2) || site.fbil(site.fine.cd, ...q2) < 5 || path.length && !site.segDry(...path.slice(-2), ...q2, 3, 2)) {
          if (path.length >= 4) geo.lock.tows.push(path);
          path = [];
          continue;
        }
        path.push(...q2);
      }
      if (path.length >= 4) geo.lock.tows.push(path);
    }
    for (const dist of [-260, -170, 220]) {
      const [x, y, tx, ty] = line.at(center2 + dist);
      if (site.fbil(site.fine.wd, x, y) < -12) geo.lock.boats.push([x, y, Math.atan2(ty, tx)]);
    }
    return { plan: plan2, roads };
  }
  const crossing = id === "work-dam" || id === "work-bridge" || id === "work-aqueduct" ? measureRiverSpan(site, river, id) : null;
  if (crossing) {
    const { x, y, heading: heading2, riverW, span } = crossing;
    if (id === "work-dam") {
      geo.dam = { x, y, heading: heading2, riverW, span, shore: crossing.shore };
      setCenter([x, y]);
      plan2.radius = Math.max(145, span * 0.9);
      const router2 = makeSiteRouter(site, params, width);
      if (router2.imported.length) {
        for (const bank of crossing.shore) {
          const portal = bank.map(Math.fround);
          for (const { point } of router2.imported) {
            const approach = router2.route(point, portal);
            if (!approach || approach.length < 2) continue;
            plan2.portal = portal;
            pushRoadPath(approach, 2);
            break;
          }
          if (plan2.portal) break;
        }
      }
      if (!plan2.portal) for (const bank of crossing.shore) {
        const portal = bank.map(Math.fround);
        const bearing = Math.atan2(portal[1] - y, portal[0] - x);
        const approach = router2.toEdge(portal, bearing - 0.38);
        if (!approach) continue;
        plan2.portal = portal;
        const smooth = chaikin(approach.flat(), 2);
        const bends = [];
        for (let i = 0; i < smooth.length; i += 2) bends.push([smooth[i], smooth[i + 1]]);
        const clear = bends.every((pt, i) => !i || site.segDry(...bends[i - 1], ...pt, router2.margin, 4));
        pushRoadPath(clear ? bends : approach, 2);
        break;
      }
      return { plan: plan2, roads };
    }
    if (id === "work-bridge") {
      geo.bridge = { x, y, heading: heading2 + Math.PI / 2, riverW, span };
      plan2.radius = Math.max(160, span * 0.72);
    }
  }
  if (SITE_CROSSINGS.has(id)) {
    const router2 = makeSiteRouter(site, params, width);
    if (crossing) {
      const { x, y, heading: heading2, shore } = crossing, bearing = heading2 + Math.PI / 2;
      const axis = Math.abs(Math.cos(bearing)) >= Math.abs(Math.sin(bearing)) ? 0 : 1;
      const inRoad = router2.toEdge(shore[0], bearing + Math.PI, axis);
      const outRoad = router2.toEdge(shore[1], bearing, axis)?.reverse();
      setCenter([x, y]);
      plan2.heading = bearing;
      if (inRoad && outRoad) {
        geo.corridorPts = Float32Array.from(inRoad.concat(outRoad).flat());
        if (id !== "work-aqueduct") {
          pushRoadPath(inRoad, 0);
          pushRoadPath(shore, 0, true);
          pushRoadPath(outRoad, 0);
        }
      }
    } else {
      const pivot = pickSitePad(site, 50);
      if (pivot) {
        const axis = Math.abs(Math.cos(heading)) >= Math.abs(Math.sin(heading)) ? 0 : 1;
        const a = router2.toEdge(pivot, heading + Math.PI, axis), b = router2.toEdge(pivot, heading, axis)?.reverse();
        if (a && b) {
          const full = a.concat(b.slice(1));
          pushRoadPath(full, 0);
          geo.corridorPts = Float32Array.from(full.flat());
          setCenter(pivot);
        }
      }
    }
    return { plan: plan2, roads };
  }
  if (id === "work-qanat") geo.qanat = findSiteQanat(site);
  const intake = (id === "work-irrigation" || id === "work-marsh-drain") && measureSiteShore(site, 3);
  if (intake) geo.intake = intake;
  const q = geo.qanat, coast = geo.coast;
  const shorePad = coast && [
    coast.x + Math.sin(coast.heading) * Math.min(108, radius * 0.55),
    coast.y - Math.cos(coast.heading) * Math.min(108, radius * 0.55)
  ];
  const pad = id === "nat-strait" || id === "nat-oasis" || id === "nat-volcano" || id === "nat-summit" || id === "nat-mesa" ? [0, 0] : intake ? [intake.x + Math.sin(intake.heading) * 44, intake.y - Math.cos(intake.heading) * 44] : q ? [q.oasisX, q.oasisY] : crossing ? crossing.shore.reduce((a, b) => site.slopeAt(...a) < site.slopeAt(...b) ? a : b) : pickSitePad(site, radius, policy === "water", shorePad || void 0, id === "work-polder" ? 0.94 : 0.35);
  if (pad) setCenter(pad);
  if (policy === "water" && coast) plan2.heading = coast.heading + Math.PI / 2;
  if (!pad || meta.skipDerivedGates || policy === "none" || policy === "water" || kind === "work" && !site.input.roads.length)
    return { plan: plan2, roads };
  const router = makeSiteRouter(site, params, width), center = [plan2.cx, plan2.cy];
  const compact = kind !== "wonder" && kind !== "heritage";
  const portalR = kind === "heritage" ? 78 : radius + 11, avoidR = portalR + 9;
  const angleTo = (p) => Math.atan2(p[1] - center[1], p[0] - center[0]);
  const bypass = (a, b) => distPtSeg(...center, ...a, ...b) >= avoidR;
  const target = coast ? coast.heading - Math.PI / 2 : crossing ? Math.atan2(center[1] - crossing.y, center[0] - crossing.x) : heading;
  const real = router.imported.slice().sort((a, b) => Math.abs(angDiff(angleTo(a.point), target)) - Math.abs(angDiff(angleTo(b.point), target)));
  const trial = Array.from({ length: 24 }, (_, i) => ({
    point: siteFramePoint(half, center, target + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * Math.PI / 12)
  }));
  let main = null, used = null;
  for (const entry of [...real, ...trial]) {
    const angle = angleTo(entry.point), front = [Math.cos(angle), Math.sin(angle)];
    const portal = compact ? center.map(Math.fround) : [
      Math.fround(center[0] + front[0] * portalR),
      Math.fround(center[1] + front[1] * portalR)
    ];
    const inApproach = (a, b) => compact || bypass(a, b) || [a, b].every(([x, y]) => {
      const dx = x - center[0], dy = y - center[1];
      return dx * front[0] + dy * front[1] >= portalR - cell * 0.34 && Math.abs(dx * front[1] - dy * front[0]) <= cell * 1.56;
    });
    main = router.route(entry.point, portal, inApproach, 0.25);
    if (!main || main.length < 2) continue;
    plan2.portal = portal;
    plan2.front = front;
    if (kind === "wonder") plan2.heading = angle;
    used = entry;
    pushRoadPath(main, policy === "trail" ? 2 : 0);
    break;
  }
  if (kind === "wonder" && used) {
    const rest = real.filter((e) => e !== used);
    for (let i = 0; i < rest.length; i++) {
      const a = rest[i];
      if (!a) continue;
      const mate = rest.findIndex((b, j) => j > i && b?.line === a.line);
      const targets = mate < 0 ? [] : [{ point: rest[mate].point, mate }];
      for (const point of main) if (Math.hypot(point[0] - center[0], point[1] - center[1]) > avoidR)
        targets.push({ point, mate: -1 });
      for (const b of targets) {
        if (Math.hypot(a.point[0] - b.point[0], a.point[1] - b.point[1]) < cell) continue;
        const path = router.route(a.point, b.point, bypass, 0.25);
        if (!path || path.length < 2) continue;
        pushRoadPath(path, 2);
        if (b.mate >= 0) rest[b.mate] = null;
        break;
      }
    }
  }
  return { plan: plan2, roads };
}
function subdivideFurlong(poly, sx, sy, h, fr, ang, terrace, { east, mid, arid, rainwood, enclosed, holdings, rowLength }, okAt, { fp, foff, ftone, furrows }) {
  const balk = east ? 1.6 : 1.1;
  const ux = Math.cos(ang), uy = Math.sin(ang), vx = -uy, vy = ux;
  let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
  for (let i = 0; i < poly.length; i += 2) {
    const du = (poly[i] - sx) * ux + (poly[i + 1] - sy) * uy, dv = (poly[i] - sx) * vx + (poly[i + 1] - sy) * vy;
    u0 = Math.min(u0, du);
    u1 = Math.max(u1, du);
    v0 = Math.min(v0, dv);
    v1 = Math.max(v1, dv);
  }
  const shrink = [];
  {
    const [cx, cy] = centroidOf(poly);
    for (let i = 0; i < poly.length; i += 2) {
      const dx = poly[i] - cx, dy = poly[i + 1] - cy, L = Math.hypot(dx, dy) || 1, m = Math.min(L * 0.3, east ? 2.2 : 3);
      shrink.push(poly[i] - dx / L * m, poly[i + 1] - dy / L * m);
    }
  }
  const clip = area(shrink) > 0 ? shrink : rev(shrink);
  const base = (h >>> 3) % 5;
  let sw, segL;
  if (arid || rainwood) {
    sw = 13 + 14 * fr();
    segL = 27 + 28 * fr();
  } else if (east) {
    sw = terrace ? 10 + 6 * fr() : 20 + 14 * fr();
    segL = terrace ? 1e9 : 38 + 40 * fr();
  } else if (mid) {
    sw = 26 + 16 * fr();
    segL = 34 + 20 * fr();
  } else if (enclosed) {
    sw = 70 + 50 * fr();
    segL = 1e9;
  } else {
    sw = 12 + 10 * fr();
    segL = 1e9;
  }
  if (rowLength) segL = rowLength;
  if (holdings) {
    sw *= terrace ? 1.15 : 1.45 + fr() * 0.72;
    segL = fr() < 0.62 ? 1e9 : 44 + fr() * 85;
  }
  for (let v = v0; v < v1; v += sw) {
    if (holdings) sw = clamp(sw * (0.79 + 0.42 * fr()), terrace ? 9 : 17, terrace ? 32 : 68);
    const vw = Math.min(sw, v1 - v);
    if (vw < sw * 0.35) break;
    for (let u = u0; u < u1; u += segL) {
      const ue = Math.min(u1, u + segL), a0 = u + balk / 2, a1 = ue - balk / 2, b0 = v + balk / 2, b1 = v + vw - balk / 2;
      if (a1 - a0 < 8) continue;
      const P2 = (aa, bb2) => [sx + ux * aa + vx * bb2, sy + uy * aa + vy * bb2];
      let rect = [...P2(a0, b0), ...P2(a1, b0), ...P2(a1, b1), ...P2(a0, b1)];
      if (area(rect) < 0) rect = rev(rect);
      let q = clipConvex(rect, clip);
      if (q.length < 6 || Math.abs(area(q)) < 90) continue;
      const test = (poly2) => {
        for (let k = 0, j = poly2.length - 2; k < poly2.length; j = k, k += 2) {
          const x = poly2[j], y = poly2[j + 1], dx = poly2[k] - x, dy = poly2[k + 1] - y;
          const samples = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 7));
          for (let i = 0; i < samples; i++) if (!okAt(x + dx * i / samples, y + dy * i / samples)) return false;
        }
        const [mx, my] = centroidOf(poly2);
        return okAt(mx, my);
      };
      let parts = [q];
      if (!test(q)) {
        parts = [];
        const n2 = Math.max(2, Math.min(8, Math.round((a1 - a0) / Math.max(25, sw * 1.2))));
        for (let s = 0; s < n2; s++) {
          const c0 = a0 + (a1 - a0) * s / n2 + (s ? balk / 2 : 0), c1 = a0 + (a1 - a0) * (s + 1) / n2 - (s < n2 - 1 ? balk / 2 : 0);
          let r2 = [...P2(c0, b0), ...P2(c1, b0), ...P2(c1, b1), ...P2(c0, b1)];
          if (area(r2) < 0) r2 = rev(r2);
          const q2 = clipConvex(r2, clip);
          if (q2.length >= 6 && Math.abs(area(q2)) > 60 && test(q2)) parts.push(q2);
        }
      }
      for (const pp of parts) {
        foff.push(fp.length / 2);
        fp.push(...pp);
        const tone = terrace ? fr() < 0.55 ? 5 : base : (base + (fr() < 0.55 ? 0 : 1 + (fr() * 3 | 0))) % 5;
        ftone.push(tone);
        if (furrows && (tone % 2 === 0 || terrace)) {
          const step = terrace ? 3.5 : east ? 4.5 : mid ? 5 : 3.2, [mx, my] = centroidOf(pp);
          for (let off = -vw / 2; off < vw / 2; off += step) {
            const ch = chordConvex(pp, mx + vx * off, my + vy * off, ux, uy);
            if (ch) furrows.push(...ch);
          }
        }
      }
    }
  }
}
function planTerraces(site, plan2, roads, meta, seed) {
  const origin = [plan2.cx, plan2.cy];
  const R = rng(hash32(seed, "terrace-harvest")), noise = noise2(hash32(seed, "terrace-headlands"));
  const radius = Math.min(1860, site.half * 0.76), n = 407, cell = 2 * radius / (n - 1);
  const x0 = origin[0] - radius, y0 = origin[1] - radius;
  let z = new Float32Array(n * n);
  const mask = new Float32Array(n * n), band = new Float32Array(n * n);
  const fields = [], channels = [], paths = [], furrows = [];
  for (const road of roads) for (let i = 2; i < road.pts.length; i += 2) paths.push([...road.pts.slice(i - 2, i + 2), road.w / 2 + 6]);
  let angle = plan2.heading, nearest = Infinity;
  for (const [ax, ay, bx, by] of paths) for (const [x, y, tx, ty] of [[ax, ay, bx, by], [bx, by, ax, ay]]) {
    const d = Math.hypot(x - origin[0], y - origin[1]);
    if (d < nearest) {
      nearest = d;
      angle = Math.atan2(ty - y, tx - x);
    }
  }
  const basis = siteBasis(angle), local = (x, y) => basis.point(x, y).map((v, i) => v + origin[i]);
  const yards = [], lanes = [];
  for (const [u, v] of [[-12, 44], [5, -47], [56, 38], [-67, -37]]) {
    const [cx, cy] = local(u, v), sign = Math.sign(v);
    const pts = [[-25, -13], [25, -13], [25, 13], [-25, 13]].flatMap(([x, y]) => local(u + x, v + y));
    if (site.wet(cx, cy, 30) || paths.some(([ax, ay, bx, by, w]) => distPolySeg(pts, ax, ay, bx, by) < w)) continue;
    const lane = [...local(Math.min(18, Math.max(-18, u)), sign * 13), ...local(u, sign * 21), ...local(u, v - sign * 12)];
    if (site.wet(lane[2], lane[3], 5)) continue;
    yards.push({ cx, cy, w: 50, d: 26, angle, service: "village-cluster", pts, door: sign > 0 ? "north" : "south" });
    lanes.push(lane);
    paths.push([...lane.slice(0, 4), 4], [...lane.slice(2), 4]);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, x = x0 + i * cell, y = y0 + j * cell, dx = x - origin[0], dy = y - origin[1];
    const u = basis.along(dx, dy), v = basis.cross(dx, dy);
    z[k] = site.groundAt(x, y);
    let village = Math.hypot(u, v) - 30;
    if (Math.abs(u) < 120 && Math.abs(v) < 104) for (const { cx, cy } of yards) {
      village = Math.min(village, Math.max(Math.abs(basis.along(x - cx, y - cy)) - 32, Math.abs(basis.cross(x - cx, y - cy)) - 20));
    }
    let clear = Math.min(
      site.half - 35 - Math.max(Math.abs(x), Math.abs(y)),
      village,
      site.fbil(site.fine.wd, x, y) - 12,
      site.fbil(site.fine.cd, x, y) - 10
    );
    if (clear > 0) for (const [ax, ay, bx, by, w] of paths) {
      if (x < Math.min(ax, bx) - w - 16 || x > Math.max(ax, bx) + w + 16 || y < Math.min(ay, by) - w - 16 || y > Math.max(ay, by) + w + 16) continue;
      clear = Math.min(clear, distPtSeg(x, y, ax, ay, bx, by) - w);
    }
    mask[k] = clear;
  }
  for (let pass = 0; pass < 6; pass++) z = blur(z, n);
  let low = Infinity, high = -Infinity, total = 0, count = 0;
  const suitability = new Float32Array(z.length).fill(-1);
  const reach = Math.round(145 / cell);
  for (let j = reach; j < n - reach; j++) for (let i = reach; i < n - reach; i++) {
    const k = j * n + i;
    if (mask[k] <= 0) continue;
    const gx = (z[k + 1] - z[k - 1]) / (2 * cell), gy = (z[k + n] - z[k - n]) / (2 * cell);
    const slope = Math.hypot(gx, gy);
    if (slope < 6e-3 || slope > 0.5) continue;
    const dx = i * cell - radius, dy = j * cell - radius;
    const a = reach, b2 = reach * n;
    const position = z[k] - (z[k - a] + z[k + a] + z[k - b2] + z[k + b2]) * 0.25;
    const patch = noise(dx / 385, dy / 370) + 0.41 * noise(dx / 173 + 5, dy / 186);
    const effort = Math.hypot(dx, dy) / radius;
    const grade = Math.min(1, (slope - 0.029) * 15, (0.46 - slope) * 8);
    const value = 0.39 + 0.48 * grade + 0.47 * patch - 1.17 * effort * effort - 0.063 * Math.abs(position);
    suitability[k] = Math.min(value, (slope - 0.029) * 18, (0.46 - slope) * 10, (Math.min(i, j, n - 1 - i, n - 1 - j) - reach) / 10 - 0.18);
    if (suitability[k] < -0.16) continue;
    low = Math.min(low, z[k]);
    high = Math.max(high, z[k]);
    total += slope;
    count++;
  }
  const interval = Math.max(1.9, 23 * total / Math.max(1, count), (high - low) / 82);
  const first = Math.floor(low / interval);
  const planted = new Uint8Array(n * n), bunds = [], split = rng(hash32(seed, "terrace-bunds"));
  const span = { start: new Int16Array(n), end: new Int16Array(n) };
  for (let level = first; level * interval < high; level++) {
    const base = level * interval, trim = (R() - 0.5) * 0.22;
    span.start.fill(n);
    span.end.fill(0);
    for (let k = 0; k < band.length; k++) {
      const t2 = (z[k] - base) / interval;
      band[k] = Math.min(t2, 1 - t2, mask[k] / 24, (suitability[k] - trim) * 2.8);
      if (band[k] <= 0) continue;
      planted[k] = 1;
      const i = k % n, j = k / n | 0;
      for (let row = j - 1; row <= j; row++) {
        span.start[row] = Math.min(span.start[row], i - 1);
        span.end[row] = Math.max(span.end[row], i + 1);
      }
    }
    const rings = marching(band, n, 0, span), shelves = [], holes = [];
    for (const line of rings) {
      if (line.length < 10 || Math.hypot(line[0] - line.at(-2), line[1] - line.at(-1)) > 1e-3) continue;
      const pts = chaikinClosed(line.slice(0, -2), 1).map((v, k) => (k % 2 ? y0 : x0) + v * cell);
      const size = area(pts);
      if (size < 0) {
        holes.push(pts);
        continue;
      }
      if (size < 980) continue;
      const bounds2 = bbox(pts), cx = (bounds2[0] + bounds2[2]) / 2, cy = (bounds2[1] + bounds2[3]) / 2;
      const wet = site.landscape.zone !== "desert" && noise(cx / 345, cy / 290) + R() * 0.46 > 0.74;
      const tone = wet ? 5 : Math.floor(R() * 5);
      shelves.push({ pts, bounds: bounds2, level, tone, holes: [] });
    }
    for (const hole of holes) {
      const outer = shelves.find((f) => pointInPoly(hole[0], hole[1], f.pts));
      if (outer) outer.holes.push(hole);
    }
    fields.push(...shelves);
    for (const part of [0.27, 0.52, 0.77]) for (const row of marching(z, n, base + part * interval, span)) {
      let prev, next = 38 + split() * 88;
      for (let i = 0; i < row.length; i += 2) {
        const u = row[i], v = row[i + 1], x = x0 + u * cell, y = y0 + v * cell;
        const k = Math.round(v) * n + Math.round(u), inside = mask[k] > cell && suitability[k] > trim;
        if (inside && prev) {
          furrows.push(...prev, x, y);
          if (part === 0.52 && (next -= Math.hypot(x - prev[0], y - prev[1])) <= 0) {
            const gx = (z[k + 1] - z[k - 1]) / (2 * cell), gy = (z[k + n] - z[k - n]) / (2 * cell);
            const slope = Math.hypot(gx, gy), scale = Math.min(35, interval * 0.53 / slope) / slope;
            bunds.push(x - gx * scale, y - gy * scale, x + gx * scale, y + gy * scale);
            next = 76 + split() * 117;
          }
        }
        prev = inside ? [x, y] : null;
      }
    }
  }
  const bounds = fields.reduce((b2, f) => [
    Math.min(b2[0], f.bounds[0]),
    Math.min(b2[1], f.bounds[1]),
    Math.max(b2[2], f.bounds[2]),
    Math.max(b2[3], f.bounds[3])
  ], [...origin, ...origin]);
  const [l, t, r, b] = bounds;
  const distance = lfDist(planted, n, n, cell);
  const occupied = (x, y, r2) => {
    const i = Math.round((x - x0) / cell), j = Math.round((y - y0) / cell);
    return i >= 0 && i < n && j >= 0 && j < n && distance[j * n + i] < r2 + cell * 0.8;
  };
  const district = {
    fields,
    channels,
    lanes,
    furrows: Float32Array.from(furrows),
    bunds: Float32Array.from(bunds),
    shafts: [],
    yards,
    origin,
    angle,
    extent: bounds,
    interval,
    terrace: true,
    state: meta.now,
    focus: [(l + r) * 0.5, (t + b) * 0.5],
    radius: Math.max(180, (r - l) * 0.5, (b - t) * 0.5)
  };
  return { district, occupied };
}
function planFieldDistrict(site, plan2, geo, roads, meta, seed, turn) {
  const R = rng(hash32(seed, "field-district")), intake = geo.intake, well = geo.qanat;
  const origin = [plan2.cx, plan2.cy];
  const angle = (well?.heading ?? (meta.proto === "work-polder" ? geo.coast?.heading : null) ?? (intake ? intake.heading - Math.PI / 2 : meta.heading ?? 0)) + turn;
  const basis = siteBasis(angle);
  const polder = meta.proto === "work-polder";
  const h = site.half, noise = noise2(hash32(seed, "holdings")), stations = [{ u: 0, v: 0 }], step = 42;
  const at = (u2, v) => {
    const [x, y] = basis.point(u2, v);
    return [origin[0] + x, origin[1] + y];
  };
  const level = (pt) => site.groundAt(...pt);
  for (const sign of [-1, 1]) {
    let v = 0, prev = 0;
    const list = [];
    for (let u2 = sign * step; Math.abs(u2) < h * 2.8; u2 += sign * step) {
      const last = at(u2 - sign * step, v), z = level(last);
      let best = Infinity, dy = 0;
      for (const dv of [-30, -18, -8, 0, 8, 18, 30]) {
        const pt = at(u2, v + dv), dist = site.fbil(site.fine.wd, ...pt), change = level(pt) - z;
        const cost = Math.abs(change) * 2 + Math.max(0, change) * 2 + Math.max(0, 22 - dist) * 1.7 + Math.abs(dv - prev) * 0.12 + Math.abs(dv - 18 * noise(u2 / 410, sign * 3)) * 0.14;
        if (cost < best) {
          best = cost;
          dy = dv;
        }
      }
      v += dy;
      prev = dy;
      list.push({ u: u2, v });
    }
    if (sign < 0) stations.unshift(...list.reverse());
    else stations.push(...list);
  }
  const low = stations[0].u;
  const position = (u2, v) => {
    const s = clamp((u2 - low) / step, 0, stations.length - 1.00001), i = Math.floor(s);
    const bend = mixNumber(stations[i].v, stations[i + 1].v, s - i);
    const drift = clamp(v / 230, -1, 1);
    const p = at(u2, bend + v), z = level(p);
    const du = level(at(u2 + 36, bend + v)) - level(at(u2 - 36, bend + v));
    const cross = level(at(u2, bend + v + 36)) - level(at(u2, bend + v - 36));
    const slopeTurn = clamp(-du * cross / (18 + cross * cross), -0.64, 0.64);
    const bankDrift = (polder ? 0.47 : 1) * (48 * noise(u2 / 310, v / 440) + 26 * Math.sin(v / 190 + u2 / 620));
    return at(u2 + drift * (bankDrift + 48 * slopeTurn), bend + v + drift * (36 * noise(u2 / 315 + 6, v / 392) + clamp((z - level(at(u2, bend))) * 0.34, -40, 40)));
  };
  const land = (x, y) => Math.max(Math.abs(x), Math.abs(y)) < site.half - 20 && site.fbil(site.fine.wd, x, y) > 5 && site.fbil(site.fine.cd, x, y) > 7 && site.slopeAt(x, y) < 0.39;
  const roadSegs = [];
  for (const road of roads) for (let i = 2; i < road.pts.length; i += 2) roadSegs.push([...road.pts.slice(i - 2, i + 2), road.w / 2 + 3]);
  const clear = (x, y) => land(x, y) && !roadSegs.some(([ax, ay, bx, by, w]) => x >= Math.min(ax, bx) - w && x <= Math.max(ax, bx) + w && y >= Math.min(ay, by) - w && y <= Math.max(ay, by) + w && distPtSeg(x, y, ax, ay, bx, by) < w);
  const segment = (a, b, check) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 7));
    for (let i = 0; i <= steps; i++) if (!check(mixNumber(a[0], b[0], i / steps), mixNumber(a[1], b[1], i / steps))) return false;
    return true;
  };
  const fields = [], channels = [], shafts = [], bound = (pts) => bbox(pts.flat());
  const channel = (a, b, width) => channels.push({ pts: [...a, ...b], width });
  const source = intake ? [intake.x, intake.y] : origin;
  if (intake) channel(source, origin, 8);
  if (well) {
    for (let i = 0; i <= 18; i++) {
      const t = i / 18, x = mixNumber(well.x0, origin[0], t), y = mixNumber(well.y0, origin[1], t);
      if (land(x, y)) shafts.push([x, y]);
    }
  }
  let u = 0;
  const ends = [];
  const canal = meta.proto === "work-tuntian" ? /* @__PURE__ */ new Map([[0, { xy: origin, at: origin }]]) : null;
  for (const sign of [-1, 1]) {
    let p = origin, tip = 0;
    for (let s = 42; s < site.half * 2.25; s += 42) {
      const next = position(sign * s, 0);
      if (!segment(p, next, land)) break;
      const width = Math.max(5, 10 - s / site.half * 2);
      channel(p, next, width);
      if (canal) canal.set(sign * s, { xy: next, from: canal.get(sign * tip), width });
      p = next;
      tip = s;
    }
    ends.push(sign * tip);
    u = Math.max(u, sign * tip);
  }
  const pitch = polder ? 182 : 160;
  for (const side of [-1, 1]) {
    let vertex2 = function(a, b) {
      const key = Math.round(a * 100) + "," + Math.round(b * 100);
      if (!vertices.has(key)) vertices.set(key, { a, b, xy: position(a, side * b), edges: [], fed: false });
      return vertices.get(key);
    };
    var vertex = vertex2;
    const seeds = [], vertices = /* @__PURE__ */ new Map(), cells = [];
    for (let col = Math.floor(ends[0] / pitch) - 1; col <= Math.ceil(ends[1] / pitch) + 1; col++) {
      const along = col * pitch, atBank = position(along, 0);
      const width = site.half * clamp(0.6 + 0.3 * noise(along / 490, side * 11) + 0.12 * Math.cos(along / 355 + side) - 0.55 * site.slopeAt(...atBank), 0.22, 0.97);
      const spacing = pitch * 0.91 * (0.8 + 0.45 * R());
      for (let row = 0; row < Math.ceil(width / spacing) + 1; row++) {
        const a = along + (R() - 0.5) * pitch * 0.9, b = (row + 0.18 + 0.64 * R()) * spacing;
        seeds.push({ a, b, outer: b > width, scale: 0.8 + 0.4 * R() });
      }
    }
    for (const seed2 of seeds) {
      if (seed2.outer || seed2.a < ends[0] - pitch || seed2.a > ends[1] + pitch) continue;
      const left = Math.max(ends[0], seed2.a - pitch), right = Math.min(ends[1], seed2.a + pitch);
      const reach = pitch;
      const near = Math.max(0, seed2.b - reach), far = Math.min(site.half * 1.05, seed2.b + reach);
      if (right <= left || far <= near) continue;
      let poly = [left, near, right, near, right, far, left, far];
      for (const other of seeds) {
        const da = seed2.a - other.a, db = seed2.b - other.b;
        if (other === seed2 || Math.abs(da) > pitch * 3.5 || Math.abs(db) > pitch * 3.5) continue;
        const k = polder ? 1.35 : 1.12;
        poly = clipHalf(poly, (seed2.a + other.a) / 2, (seed2.b + other.b) / 2, da, db * k);
        if (poly.length < 6) break;
      }
      if (poly.length < 6) continue;
      const nodes = [];
      for (let i = 0; i < poly.length; i += 2) nodes.push(vertex2(poly[i], poly[i + 1]));
      const world = nodes.flatMap((node2) => node2.xy);
      const size = Math.abs(area(world)), boundary = perimeter(world);
      if (size < 860 || size > pitch * pitch * 2.7 || 4 * Math.PI * size < 0.24 * boundary * boundary || !isSimple(world)) continue;
      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i], b = nodes[(i + 1) % nodes.length];
        if (!a.edges.includes(b) && segment(a.xy, b.xy, land)) {
          a.edges.push(b);
          b.edges.push(a);
        }
      }
      cells.push(nodes);
    }
    const queue = [];
    for (const node2 of vertices.values()) if (node2.b < 0.05 && land(...node2.xy)) {
      node2.fed = true;
      queue.push(node2);
      if (canal) node2.bank = canal.get(clamp(Math.round(node2.a / step) * step, ends[0], ends[1]));
    }
    for (let i = 0; i < queue.length; i++) {
      const a = queue[i];
      a.edges.sort((l, r) => site.groundAt(...l.xy) - site.groundAt(...r.xy));
      for (const b of a.edges) {
        if (b.fed) continue;
        b.fed = true;
        queue.push(b);
        const width = Math.max(2.3, 5.4 - b.b / site.half * 3);
        channel(a.xy, b.xy, width);
        if (canal) b.bank = { xy: b.xy, from: a.bank, width };
      }
    }
    for (const nodes of cells) {
      if (!nodes.some((n) => n.fed)) continue;
      const ring = nodes.flatMap((n) => n.xy), mid = centroidOf(ring);
      if (!clear(...mid) || Math.hypot(mid[0] - origin[0], mid[1] - origin[1]) < 46) continue;
      let p = ring;
      for (const n of nodes) {
        if (!segment(mid, n.xy, clear)) {
          let lo = 0, hi = 1;
          for (let s = 0; s < 8; s++) {
            const t = (lo + hi) / 2;
            const q = n.xy.map((v, i) => mixNumber(mid[i], v, t));
            if (segment(mid, q, clear)) lo = t;
            else hi = t;
          }
          const dx = mid[0] - n.xy[0], dy = mid[1] - n.xy[1];
          p = clipHalf(p, mid[0] - dx * lo * 0.95, mid[1] - dy * lo * 0.95, dx, dy);
        }
      }
      for (let factor = 0.93; factor >= 0.39; factor -= 0.13) {
        const pts = p.map((v, i) => mixNumber(mid[i % 2], v, factor));
        if (pts.length < 6 || Math.abs(area(pts)) < 820) break;
        let ok = true;
        for (let i = 0; i < pts.length && ok; i += 2) {
          const q = pts.slice(i, i + 2), r = [pts[(i + 2) % pts.length], pts[(i + 3) % pts.length]];
          ok = segment(q, r, clear) && segment(mid, q, clear) && segment(mid, [(q[0] + r[0]) / 2, (q[1] + r[1]) / 2], clear);
        }
        if (!ok) continue;
        const bounds = bbox(pts), [x02, y02, x12, y12] = bounds;
        if (fields.some((f) => {
          const [l, t, r, b] = f.bounds;
          return l < x12 && r > x02 && t < y12 && b > y02 && polysOverlap(pts, f.pts, 0);
        })) continue;
        fields.push({ pts, bounds });
        if (canal) fields.at(-1).banks = nodes.map((n) => n.bank).filter(Boolean);
        break;
      }
    }
  }
  const yards = [];
  const freeForYard = (x, y) => clear(x, y) && Math.hypot(x - origin[0], y - origin[1]) > 30 && !channels.some((ch) => distPtSeg(x, y, ...ch.pts) < ch.width / 2 + 5) && !shafts.some(([a, b]) => Math.hypot(x - a, y - b) < 14) && !fields.some(({ pts }) => pointInPoly(x, y, pts));
  const service = meta.proto === "work-qanat" ? "village-cluster" : meta.proto === "work-marsh-drain" ? "levee-yard" : "hydraulic-works";
  if (!canal) for (const [yardU, yardV] of [[-34, 54], [-34, -54], [-56, 90], [-56, -90], [15, 210], [15, -210], [-110, 44], [-110, -44], [u + 52, 37], [u + 52, -37], [u + 71, 0], [u + 24, 160], [u + 24, -160]]) {
    const [cx, cy] = position(yardU, yardV), w = 64, d = 48;
    const point = (x, y) => {
      const [dx, dy] = basis.point(x, y);
      return [cx + dx, cy + dy];
    };
    let valid = true;
    for (let i = 0; valid && i <= 8; i++) valid = segment(point(-w / 2 + w * i / 8, -d / 2), point(-w / 2 + w * i / 8, d / 2), freeForYard);
    if (!valid) continue;
    const pts = [point(-w / 2, -d / 2), point(w / 2, -d / 2), point(w / 2, d / 2), point(-w / 2, d / 2)].flat();
    yards.push({ cx, cy, w, d, angle, service, pts, door: yardV > 0 ? "north" : "south" });
    break;
  }
  const points = [
    origin,
    ...shafts,
    ...channels.flatMap((ch) => [ch.pts.slice(0, 2), ch.pts.slice(2)]),
    ...yards.flatMap((yard) => Array.from({ length: 4 }, (_, i) => yard.pts.slice(i * 2, i * 2 + 2))),
    ...fields.flatMap((f) => [[f.bounds[0], f.bounds[1]], [f.bounds[2], f.bounds[3]]])
  ];
  const [x0, y0, x1, y1] = bound(points);
  return { fields, channels, shafts, yards, origin, angle, extent: [x0, y0, x1, y1], polder, state: meta.now, focus: [(x0 + x1) / 2, (y0 + y1) / 2], radius: Math.max(150, (x1 - x0) / 2, (y1 - y0) / 2) };
}
function settleFrontier(site, plan2, district, roads, seed) {
  const { fields, channels, yards, origin } = district, tracks = district.tracks = [], spans = district.spans = [];
  const { fine } = site, random = rng(hash32(seed, "frontier-holdings"));
  const dry = (x, y, limit = 0.39) => site.fbil(fine.wd, x, y) > 4 && site.fbil(fine.cd, x, y) > 5 && site.slopeAt(x, y) < limit;
  function pass(a, b, limit) {
    const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 5));
    for (let i = 0; i <= n; i++) if (!dry(mixNumber(a[0], b[0], i / n), mixNumber(a[1], b[1], i / n), limit)) return false;
    return true;
  }
  const streams = new Grid(105), near = [];
  for (const ch of channels) streams.insertBox(ch, ...bbox(ch.pts));
  function across(pts) {
    const [l, t, r, b] = bbox(pts);
    near.length = 0;
    streams.query(l - 12, t - 12, r + 12, b + 12, near);
    return near;
  }
  function track(a, b) {
    const ax = a[0], ay = a[1], dx = b[0] - ax, dy = b[1] - ay, len = Math.hypot(dx, dy);
    if (len < 1e-3) return;
    const pts = [...a, ...b];
    tracks.push(pts);
    for (const { pts: [x, y, u, v], width } of new Set(across(pts))) {
      const cross = dx * (v - y) - dy * (u - x);
      if (Math.abs(cross) < 1e-6) continue;
      const t = ((x - ax) * (v - y) - (y - ay) * (u - x)) / cross, s = ((x - ax) * dy - (y - ay) * dx) / cross;
      if (t < 0 || t >= 1 || s < 0 || s >= 1) continue;
      const h = Math.min(10, (width / 2 + 2) * len * Math.hypot(v - y, u - x) / Math.abs(cross)) / len;
      spans.push([ax + dx * Math.max(0, t - h), ay + dy * Math.max(0, t - h), ax + dx * Math.min(1, t + h), ay + dy * Math.min(1, t + h)]);
    }
  }
  function bank(node2) {
    if (node2.at !== void 0) return node2.at;
    const a = bank(node2.from), [x, y] = node2.xy, [u, v] = node2.from.xy;
    if (!a) return node2.at = null;
    const dx = x - u, dy = y - v, len = Math.hypot(dx, dy);
    if (len < 2) return node2.at = a;
    const side = (a[1] - v) * dx < (a[0] - u) * dy ? -1 : 1;
    for (const k of [side, -side]) {
      const off = k * (node2.width / 2 + 3.2) / len, b = [x - dy * off, y + dx * off];
      if (pass(a, b)) return node2.at = b;
    }
    return node2.at = null;
  }
  const candidates = [];
  let total = 0;
  for (const field of fields) {
    const banks = field.banks;
    delete field.banks;
    const size = Math.abs(area(field.pts)), [cx, cy] = centroidOf(field.pts);
    if (site.fine.realm && magicCover(site, cx, cy) === COVER.rock) continue;
    total += size;
    if (size < 6e3 || !banks.length || !dry(cx, cy) || site.slopeAt(cx, cy) > 0.21) continue;
    const distance = Math.hypot(cx - origin[0], cy - origin[1]);
    if (distance < 90) continue;
    const score = random() + Math.min(1, size / 3e4) * 0.46 - site.slopeAt(cx, cy);
    candidates.push({ field, banks, cx, cy, score, distance });
  }
  const count = Math.min(75, Math.max(1, Math.round(total / 365e3)));
  const spacing = clamp(Math.sqrt(total / count) * 0.76, 180, 675);
  candidates.sort((a, b) => (a.distance < 340 ? 0 : 1) - (b.distance < 340 ? 0 : 1) || b.score - a.score);
  const replaced = /* @__PURE__ */ new Set(), remainder = [], groups = [];
  for (const { field, banks, cx, cy } of candidates) {
    const group = groups.find((q) => Math.hypot(cx - q.cx, cy - q.cy) < spacing);
    if (!group && groups.length >= count) continue;
    if (group && (!group.free || Math.hypot(cx - group.cx, cy - group.cy) > 247)) continue;
    if (yards.some((q) => Math.hypot(cx - q.cx, cy - q.cy) < 122)) continue;
    const index = groups.length, service = group ? "village-cluster" : !index ? "barracks" : index % 5 === 2 ? "warehouse" : index % 7 === 5 ? "horse-yard" : index % 4 === 3 ? "courtyard-u" : "village-cluster";
    const large = service === "barracks" || service === "warehouse";
    const width = large ? count === 1 ? 78 : 105 : 74 + random() * 20, depth = large ? width * 0.74 : 53 + random() * 18;
    banks.sort((a, b) => Math.hypot(a.xy[0] - cx, a.xy[1] - cy) - Math.hypot(b.xy[0] - cx, b.xy[1] - cy));
    for (const node2 of banks) {
      const target = bank(node2);
      if (!target) continue;
      const angle = Math.atan2(cy - target[1], cx - target[0]) + Math.PI / 2;
      const ux = Math.cos(angle), uy = Math.sin(angle);
      const point = (x, y) => [cx + ux * x - uy * y, cy + uy * x + ux * y];
      let placed = false;
      for (const scale of [1, 0.82, 0.68]) {
        const w = width * scale, d = depth * scale;
        const pts = [point(-w / 2, -d / 2), point(w / 2, -d / 2), point(w / 2, d / 2), point(-w / 2, d / 2)].flat();
        if (!pts.every((x, j) => j % 2 || pointInPoly(x, pts[j + 1], field.pts))) continue;
        if (across(pts).some((ch) => distPolySeg(pts, ...ch.pts) < ch.width / 2 + 8)) continue;
        if (roads.some((r) => distPolySeg(pts, ...r.pts) < r.w / 2 + 5)) continue;
        const gate = point(0, d / 2);
        let clear = pass(gate, target);
        const n = Math.ceil(w / 6);
        for (let i = 0; i <= n && clear; i++) clear = pass(point(w * (i / n - 0.5), -d / 2), point(w * (i / n - 0.5), d / 2), 0.33);
        if (!clear) continue;
        yards.push({ cx, cy, w, d, angle, service, pts, door: "south" });
        if (group) group.free--;
        else groups.push({ cx, cy, free: large ? 3 : service === "horse-yard" || index % 4 === 1 ? 1 : 0 });
        track(gate, target);
        for (let q = node2; q.from && !q.used; q = q.from) {
          track(q.at, q.from.at);
          q.used = true;
        }
        replaced.add(field);
        const cut = (poly, x, y, u, v) => clipHalf(poly, ...point(x, y), u * ux - v * uy, u * uy + v * ux);
        const s = w / 2 + 5, mid = cut(cut(field.pts, -s, 0, 1, 0), s, 0, -1, 0);
        for (const poly of [cut(field.pts, -s, 0, -1, 0), cut(field.pts, s, 0, 1, 0), cut(mid, 0, -d / 2 - 5, 0, -1)]) {
          if (poly.length >= 6 && Math.abs(area(poly)) >= 820) remainder.push({ pts: poly, bounds: bbox(poly) });
        }
        placed = true;
        break;
      }
      if (placed) break;
    }
  }
  district.fields = fields.filter((f) => !replaced.has(f)).concat(remainder);
  if (plan2.portal && tracks.length && Math.hypot(plan2.portal[0] - origin[0], plan2.portal[1] - origin[1]) > 0.1) {
    const [x, y] = plan2.portal, dist = (q) => Math.hypot(x - q[0], y - q[1]);
    const nearest = tracks.map((q) => q.slice(2)).sort((a, b) => dist(a) - dist(b)).find((q) => pass(plan2.portal, q));
    if (nearest) track(plan2.portal, nearest);
  }
}
function connectFieldBanks(site, district, roads, proto) {
  if (!["work-irrigation", "work-marsh-drain", "work-tuntian"].includes(proto)) return;
  const river = siteRiverLine(site.input.rivers, site.half * 1.2);
  if (!river) return;
  const { fields, channels } = district, vertices = /* @__PURE__ */ new Map(), fine = site.fine;
  for (const ch of channels) for (const i of [0, 2]) {
    const a = ch.pts.slice(i, i + 2), key = a.join(",");
    const vertex = vertices.get(key);
    if (vertex) vertex.degree++;
    else vertices.set(key, { a, from: ch.pts.slice(2 - i, 4 - i), width: ch.width, degree: 1 });
  }
  const cleared = (x, y) => !fields.some((f) => x > f.bounds[0] && x < f.bounds[2] && y > f.bounds[1] && y < f.bounds[3] && pointInPoly(x, y, f.pts)) && !district.yards.some((q) => pointInPoly(x, y, q.pts)) && !roads.some((r) => {
    for (let j = 2; j < r.pts.length; j += 2) if (distPtSeg(x, y, r.pts[j - 2], r.pts[j - 1], r.pts[j], r.pts[j + 1]) < r.w / 2 + 1.5) return true;
    return false;
  });
  const mouths = [], reach = 155, cell = fine.cf;
  const tips = [...vertices.values()].filter((v) => v.degree === 1 && v.width < 6 && site.fbil(fine.rd, ...v.a) < reach);
  tips.sort((a, b) => site.fbil(fine.rd, ...a.a) - site.fbil(fine.rd, ...b.a));
  for (const { a, from, width } of tips) {
    const [x, y] = a, riverPoint = river.line.near(x, y, reach + river.width * 1.9);
    if (!riverPoint) continue;
    const [rx, ry] = river.line.at(riverPoint.s);
    const angle = Math.atan2(ry - y, rx - x), incoming = Math.atan2(y - from[1], x - from[0]);
    const z = site.groundAt(x, y);
    let best = null;
    const dryRun = (bx, by) => {
      const l = Math.hypot(bx - x, by - y), steps = Math.max(1, Math.ceil(l / 3.5));
      let crest = z;
      for (let i = 1; i < steps; i++) {
        const tx = mixNumber(x, bx, i / steps), ty = mixNumber(y, by, i / steps);
        if (site.fbil(fine.wd, tx, ty) < -1 || !cleared(tx, ty)) return Infinity;
        crest = Math.max(crest, site.groundAt(tx, ty));
      }
      return crest;
    };
    for (const da of [0, 0.24, -0.24, 0.49, -0.49, 0.74, -0.74, 1.02, -1.02]) {
      const dx = Math.cos(angle + da), dy = Math.sin(angle + da);
      let bank = 0, wet = false;
      for (let t = 2; t < reach; t += 3) {
        const px = x + dx * t, py = y + dy * t;
        if (Math.max(Math.abs(px), Math.abs(py)) >= site.half - cell * 2) break;
        const sd = site.fbil(fine.wd, px, py);
        if (sd > 0) {
          bank = t;
          continue;
        }
        if (site.waterKindAt(px + dx * cell, py + dy * cell) !== 3 || !river.line.near(px, py, river.width * 2 + cell)) break;
        wet = true;
        break;
      }
      if (!wet || bank < 2) continue;
      const bx = x + bank * dx, by = y + bank * dy, ex = bx + dx * (cell + 4), ey = by + dy * (cell + 4);
      if (site.waterKindAt(ex, ey) !== 3) continue;
      const crest = dryRun(bx, by);
      const riverZ = site.fbil(fine.dem, ex, ey) + site.fbil(fine.depth, ex, ey);
      if (!Number.isFinite(crest) || crest > Math.max(z, riverZ) + 2.3 || Math.abs(z - riverZ) > 4 + bank * 0.035) continue;
      const score = bank + 14 * (1 - Math.cos(angle + da - incoming)) + 8 * Math.max(0, crest - z);
      if (!best || score < best.score) best = { bank: [bx, by], end: [ex, ey], score };
    }
    if (!best) continue;
    const neighbor = mouths.find((q) => Math.hypot(q.bank[0] - best.bank[0], q.bank[1] - best.bank[1]) < 42);
    if (neighbor && Number.isFinite(dryRun(...neighbor.bank))) {
      channels.push({ pts: [...a, ...neighbor.bank], width });
      continue;
    }
    channels.push({ pts: [...a, ...best.bank], width }, { pts: [...best.bank, ...best.end], width, openEnd: true });
    mouths.push(best);
  }
}
function districtCrops(site, district, axes, seed) {
  const out = { fp: [], foff: [], ftone: [], furrows: [] }, hedges = [];
  const style = {
    holdings: true,
    east: axes.culture === "east",
    mid: axes.culture === "mideast",
    arid: site.landscape.zone === "desert",
    rainwood: site.landscape.zone === "rainforest",
    enclosed: false
  };
  for (let i = 0; i < district.fields.length; i++) {
    const { pts, tone } = district.fields[i];
    if (district.terrace) {
      out.foff.push(out.fp.length / 2);
      out.fp.push(...pts);
      out.ftone.push(tone);
      continue;
    }
    const [x, y] = centroidOf(pts);
    if (site.fine.realm && magicCover(site, x, y) === COVER.rock) continue;
    const key = hash32(seed, "irrigated-strips", i), rand = rng(key);
    const gx = site.groundAt(x + 10, y) - site.groundAt(x - 10, y), gy = site.groundAt(x, y + 10) - site.groundAt(x, y - 10);
    const bank = Math.atan2(pts[3] - pts[1], pts[2] - pts[0]), cross = rand() < 0.28 ? Math.PI / 2 : 0;
    const slope = Math.hypot(gx, gy) / 20, ang = slope > 0.065 ? Math.atan2(gy, gx) + Math.PI / 2 : bank + cross;
    subdivideFurlong(pts, x, y, key, rand, ang, slope > 0.13, style, (u, v) => !site.wet(u, v, 2), out);
    if (!style.arid && i % 4 === 1) hedges.push(pts[0], pts[1], pts.at(-2), pts.at(-1));
  }
  return {
    fields: { pts: Float32Array.from(out.fp), off: Uint32Array.from(out.foff), tone: Uint8Array.from(out.ftone) },
    furrows: district.terrace ? district.furrows : Float32Array.from(out.furrows),
    hedges: Float32Array.from(hedges)
  };
}
function plantSiteLandscape(site, plan2, roads, meta, seed, siteGeo, terraceOccupied) {
  const { input, n, cell, half, fine } = site, R = rng(hash32(seed, "site-trees")), nz = noise2(hash32(seed, "woodland"));
  const cover = { n, c: cell, v: new Uint8Array(n * n) }, trees = [], wet = [];
  const forest = meta.proto === "magic-grove" || meta.proto === "nat-forest" && !meta.geoMeta.isIce;
  const giants = [];
  if (forest) siteGeo.oldGrowth = giants;
  const desert = site.landscape.zone === "desert", greenness = input.climate.veg;
  const clearStream = channelClearance(input.hydro.creeks, []);
  const treeBlock = plan2.kind === "city" ? 840 : terraceOccupied ? 30 : plan2.kind === "wonder" ? plan2.radius * 0.72 : plan2.kind === "work" || plan2.kind === "heritage" ? plan2.radius * 0.55 : 0;
  const style = input._siteStyle || null;
  const roadSegments = roads.flatMap(({ pts, w }) => {
    const lines = [];
    for (let i = 2; i < pts.length; i += 2) lines.push([pts[i - 2], pts[i - 1], pts[i], pts[i + 1], w / 2]);
    return lines;
  });
  if (siteGeo?.corridorPts && meta.proto === "work-plank-road") {
    const cp = siteGeo.corridorPts;
    for (let i = 2; i < cp.length; i += 2) roadSegments.push([cp[i - 2], cp[i - 1], cp[i], cp[i + 1], 18]);
  }
  const district = siteGeo.fieldDistrict;
  const obstacles = new Grid(80), nearby = [];
  function index(points, margin, test) {
    const [l, t, r, b] = bbox(points);
    obstacles.insertBox(test, l - margin, t - margin, r + margin, b + margin);
  }
  function pathSegment(ax, ay, bx, by, width) {
    index([ax, ay, bx, by], width, (x, y, r) => distPtSeg(x, y, ax, ay, bx, by) < width + r);
  }
  function plot(pts, margin) {
    index(pts, margin, (x, y, r) => pointInPoly(x, y, pts) || distPolySeg(pts, x, y, x, y) < r + margin);
  }
  for (const [ax, ay, bx, by, width] of roadSegments) pathSegment(ax, ay, bx, by, width);
  if (siteGeo.landward) {
    const { x, y, heading, lots, paths } = siteGeo.landward;
    const frame = siteBasis(heading);
    const point = (a, b) => {
      const [dx, dy] = frame.point(a, b);
      return [x + dx, y + dy];
    };
    for (const { a, b, w, d } of lots)
      plot([-1, 1].flatMap((s) => [...point(a + s * w / 2, b + s * d / 2), ...point(a - s * w / 2, b + s * d / 2)]), 2);
    for (const p of paths)
      for (let i = 2; i < p.length; i += 2) pathSegment(...point(p[i - 2], p[i - 1]), ...point(p[i], p[i + 1]), 6);
  }
  if (district) {
    if (!terraceOccupied) for (const field of district.fields) plot(field.pts, 0);
    for (const yard of district.yards) plot(yard.pts, 2);
    for (const ch of district.channels) pathSegment(...ch.pts, ch.width / 2 + 2);
    for (const p of district.tracks || []) pathSegment(...p, 3.5);
    for (const [x, y] of district.shafts) pathSegment(x, y, x, y, 8);
    for (const [a, b, c, d, e, f] of district.lanes || []) {
      pathSegment(a, b, c, d, 2);
      pathSegment(c, d, e, f, 2);
    }
  }
  function occupied(x, y, r) {
    if (terraceOccupied && terraceOccupied(x, y, r)) return true;
    nearby.length = 0;
    obstacles.query(x - r, y - r, x + r, y + r, nearby);
    for (const test of nearby) if (test(x, y, r)) return true;
    return false;
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const k = j * n + i, x = site.X(i), y = site.Y(j);
    const bank = site.fbil(fine.wd, x, y), stream = site.fbil(fine.cd, x, y), slope = site.slope[k];
    if (bank < 0) continue;
    const z = site.groundAt(x, y);
    let rockyZone = false, noTreeZone = style?.proto === "nat-glacier";
    if (style?.proto === "nat-volcano") {
      const rel = z - style.baseZ;
      const r2 = Math.hypot(x, y);
      if (r2 < style.rimR * 1.55 || rel > 105 || slope > 0.3) {
        rockyZone = true;
        noTreeZone = true;
      }
    } else if (style?.proto === "nat-summit") {
      const spanZ = Math.max(180, style.peakZ - style.baseZ);
      const rel = z - style.baseZ;
      if (rel > spanZ * 0.25 || slope > 0.35 || z >= input.climate.snowLineM || site.landscape.cover === "ice") {
        rockyZone = true;
        noTreeZone = true;
      }
    } else if (style?.proto === "nat-mesa") {
      const rel = z - style.baseZ;
      if (slope > 0.3 || rel > 95 && slope > 0.16) {
        rockyZone = true;
        noTreeZone = true;
      } else if (rel > 120) noTreeZone = true;
    } else if (style?.proto === "nat-canyon" || style?.proto === "nat-rift") {
      if (slope > 0.32) {
        rockyZone = true;
        noTreeZone = true;
      }
    }
    const grove = 0.57 * fbm(nz, x / 236, y / 243, 3) + 0.27 * nz(x / 88 + 3.1, y / 99) + 0.31 * (1 - lfStep(22, 175, Math.min(bank, stream)));
    const riparian = (1 - lfStep(4, 32, bank)) * (1 - lfStep(0.035, 0.15, slope));
    const marsh = (Math.max(input.wetland[k], riparian * 0.76) + grove * 0.25) * (1 - lfStep(0.06, 0.19, slope));
    const inCore = Math.hypot(x - plan2.cx, y - plan2.cy) < treeBlock;
    const woodland = !inCore && !noTreeZone && slope < 0.4 && bank > 11 && (grove > (input.city.treeCity ? -0.39 : forest ? -0.09 : 0.2 - 0.23 * greenness) || desert && site.freshWaterDistance(x, y) < 230 && grove > 0.03);
    const oasisGrove = meta.proto === "nat-oasis" && bank > 6 && bank < 143 && grove > -0.05 && slope < 0.26;
    const terraceGrove = district?.terrace && !desert && slope < 0.42 && !site.snowAt(x, y) && (grove + 0.4 * nz(x / 162 - 7, y / 168) > 0.01 || Math.hypot(x - plan2.cx, y - plan2.cy) < 186);
    const soil = fine.realm ? magicCover(site, x, y) : 0;
    if (soil === COVER.rock || soil === COVER.barren) {
      cover.v[k] = soil;
      continue;
    }
    const supports = terraceGrove || oasisGrove || (woodland || soil === COVER.forest) && supportsTrees(site, x, y);
    cover.v[k] = rockyZone || slope > 0.48 ? COVER.rock : marsh > 0.53 ? COVER.marsh : supports ? COVER.forest : bank < 13 ? COVER.strand : desert ? COVER.barren : COVER.meadow;
    if (soil === COVER.marsh || soil === COVER.forest && supports) cover.v[k] = soil;
    if (inCore || noTreeZone || bank < 3 || slope > 0.38) continue;
    const px = clamp(x + (R() - 0.5) * cell * 0.83, -half + 2, half - 2);
    const py = clamp(y + (R() - 0.5) * cell * 0.83, -half + 2, half - 2);
    if (input.city.treeCity && supports) {
      for (let i2 = 0; i2 < 5; i2++) {
        const u = x + (R() - 0.5) * cell, v = y + (R() - 0.5) * cell, r2 = 3.4 + R() * 5.6;
        if (Math.abs(u) > half || Math.abs(v) > half) continue;
        if (site.rootAt(u, v) > 22 || site.wet(u, v, r2 + 1) || occupied(u, v, r2) || !clearStream(u, v, r2)) continue;
        trees.push(u, v, r2);
      }
      continue;
    }
    if (forest && slope < 0.31 && !site.snowAt(px, py)) {
      const local = Math.hypot((px - plan2.cx) / 610, (py - plan2.cy) / 490);
      const stand = grove + 0.33 * bell(local) + 0.16 * nz(px / 342 - 4, py / 333 + 3);
      if (stand > 0.15 && R() < 0.28 + 0.38 * stand) {
        const radius = 18 + 15 * R() + 20 * lfStep(0.23, 0.67, stand);
        const pad = radius * 1.08;
        if (!site.wet(px, py, pad) && clearStream(px, py, pad) && !occupied(px, py, pad) && !giants.some(([gx, gy, gr]) => Math.abs(gx - px) < 100 && Math.hypot(gx - px, gy - py) < 0.72 * (gr + radius))) {
          giants.push([px, py, radius, Math.floor(R() * 32768)]);
          continue;
        }
      }
    }
    const r = forest ? 5.2 + R() * 8.4 + lfStep(0.12, 0.43, grove) * 10 : 2.4 + R() * 4.5;
    if (occupied(px, py, r) || site.wet(px, py, r + 1) || !clearStream(px, py, r)) continue;
    if (soil === COVER.marsh) {
      if (R() < 0.71) wet.push(px, py, r * 1.5);
      continue;
    }
    if (fine.realm && !supportsTrees(site, px, py)) continue;
    if (marsh > 0.53 && R() < 0.44) wet.push(px, py, r);
    else if (supports && R() < clamp(0.22 + greenness * 0.6 + grove * 0.48, 0.06, 0.89)) trees.push(px, py, r);
    else if (desert && grove > 0.26 && R() < 0.11 && !site.snowAt(px, py)) trees.push(px, py, Math.min(2.4, r));
  }
  return { cover, trees: Float32Array.from(trees), wetlands: Float32Array.from(wet) };
}
function frostHachures(site, seed) {
  const { nf, cf, realm, wd, cd, dem } = site.fine;
  const { ice, moraine, blue } = realm.frost, { zone, power, seam } = realm;
  const random = rng(hash32(seed, "frost-engraving")), ink = [], chalk = [];
  const step = Math.max(3, Math.round(10 / cf));
  for (let j = 6; j < nf - step - 6; j += step) for (let i = 6; i < nf - step - 6; i += step) {
    const u = i + random.int(step), v = j + random.int(step), k = u + v * nf;
    if (zone[k] !== 3 || power[k] < 73 || wd[k] < 22 || cd[k] < 22) continue;
    const stream = ice[k] > 84, crack = stream && seam[k] > 53, debris = stream && !crack && moraine[k] > 74;
    const f = stream ? crack ? seam : debris ? moraine : blue : dem;
    const gx = f[k + 1] - f[k - 1], gy = f[k + nf] - f[k - nf], len = Math.hypot(gx, gy);
    if (len < (stream ? 23 : cf * 0.67)) continue;
    if (!crack && !debris && random() > (stream ? 0.23 : 0.12)) continue;
    const x = u * cf - site.half, y = v * cf - site.half, dx = stream ? -gy / len : gx / len, dy = stream ? gx / len : gy / len;
    const size = (debris ? 3 : crack ? 6 : 9) * (0.48 + random() * 0.83), bend = (random() - 0.5) * 1.8;
    const px = dx * size, py = dy * size;
    const strokes = crack || debris || !stream && gx + gy < 0 ? ink : chalk;
    strokes.push(x - px, y - py, x - dy * bend, y + dx * bend, x + px, y + py);
    if (crack || debris) chalk.push(x - px + 2 * dy, y - py - 2 * dx, x + dy * (2 - bend), y - dx * (2 - bend), x + px + 2 * dy, y + py - 2 * dx);
  }
  return { ink: Float32Array.from(ink), chalk: Float32Array.from(chalk) };
}
function cragHachures(site, style, seed) {
  if (site.fine?.realm?.frost) return frostHachures(site, seed);
  if (!style || !["nat-summit", "nat-mesa", "nat-glacier", "nat-waterfall"].includes(style.proto)) return null;
  const rng2 = rng(hash32(seed, "crag-engraving")), ink = [], chalk = [], half = site.half, step = half / 92;
  const z = (x, y) => site.groundAt(x, y), spacing = Math.max(4, site.fine.cf);
  for (let j = -half + step; j < half - step; j += step) for (let i = -half + step; i < half - step; i += step) {
    const x = i + (rng2() - 0.5) * step, y = j + (rng2() - 0.5) * step;
    if (site.wet(x, y)) continue;
    const gx = (z(x + spacing, y) - z(x - spacing, y)) / (2 * spacing), gy = (z(x, y + spacing) - z(x, y - spacing)) / (2 * spacing);
    const slope = Math.hypot(gx, gy), exposure = (gx * 0.75 + gy * 0.5) / Math.max(0.1, slope);
    const threshold = style.proto === "nat-mesa" ? 0.37 : style.proto === "nat-waterfall" ? 0.65 : 0.49;
    if (slope < threshold || rng2() > 0.65 * Math.min(1, slope)) continue;
    if (style.proto === "nat-glacier") {
      const B = siteBasis(style.heading);
      if (glacierSection(B.along(x, y), B.cross(x, y), half).ice > 0.3) continue;
    }
    const d = step * (0.48 + 0.95 * rng2()), ux = -gx / slope, uy = -gy / slope;
    const dest = exposure > 0.1 ? chalk : ink;
    for (let n = 0; n < 2; n++) {
      const sx = x + n * step * 0.19 * uy, sy = y - n * step * 0.19 * ux, sz = d * (1 - n * 0.32);
      if (!site.wet(sx + ux * sz, sy + uy * sz))
        dest.push(sx, sy, sx + ux * sz * 0.46 - uy * 0.7, sy + uy * sz * 0.46 + ux * 0.7, sx + ux * sz, sy + uy * sz);
    }
  }
  return { ink: Float32Array.from(ink), chalk: Float32Array.from(chalk) };
}
function buildSiteSkeleton(input, want, variant, kind, meta) {
  const t0 = now();
  input = kind === "city" ? shapeLand(input, want) : shapeSiteLand(input, want, meta);
  const { site, stats } = analyse(input), auto = autoAxes(input, stats, want);
  auto.axes.terrain = input.landform.kind;
  if (kind === "city") {
    auto.axes.culture = "sylvan";
    auto.axes.material = "wood";
  }
  const axes = resolveAxes(want, auto.axes, input), p = resolveParams(axes, input, variant);
  const siteGeo = kind === "city" ? {} : buildSiteGeo(site), { plan: plan2, roads } = planSiteAccess(site, p, kind, meta, siteGeo);
  if (site.fine.spring) {
    const { nf, cf, dem, wd, depth, spring } = site.fine, rand = rng(hash32(p.seed, "travertine")), points = [];
    for (let j = 4; j < nf - 7; j += 4) for (let i = 4; i < nf - 7; i += 4) {
      const q = (j + rand.int(4)) * nf + i + rand.int(4);
      if (spring[q] < 170 || Math.abs(wd[q]) > 32) continue;
      const water = wd[q] < 0;
      if (water ? wd[q] > -6 : wd[q] < 4 || rand() > 0.53) continue;
      const gx = dem[q - 1] - dem[q + 1] + (water ? depth[q - 1] - depth[q + 1] : 0);
      const gy = dem[q - nf] - dem[q + nf] + (water ? depth[q - nf] - depth[q + nf] : 0);
      if (Math.hypot(gx, gy) < cf * (water ? 0.13 : 0.19)) continue;
      points.push(q % nf * cf - site.half - plan2.cx, Math.floor(q / nf) * cf - site.half - plan2.cy, Math.atan2(gy, gx), wd[q]);
    }
    siteGeo.spring = Float32Array.from(points);
  }
  if (site.fine.ley) siteGeo.ley = site.fine.ley;
  if (site.fine.isles) siteGeo.isles = site.fine.isles;
  if (kind === "natural" && site.fine.realm && ["magic-crystal", "magic-ember", "magic-miasma"].includes(meta.proto)) {
    const { nf, cf, realm, wd, cd } = site.fine;
    const rnd = rng(hash32(p.seed, "outcrop")), points = [];
    for (let j = 12; j < nf - 12; j += 14) for (let i = 12; i < nf - 12; i += 14) {
      const q = (j + rnd.int(14)) * nf + i + rnd.int(14);
      if (wd[q] < 18 || cd[q] < 10 || realm.seam[q] < 138 || realm.power[q] < 90) continue;
      points.push(q % nf * cf - site.half, Math.floor(q / nf) * cf - site.half, realm.seam[q] / 255);
    }
    siteGeo.outcrops = Float32Array.from(points);
    if (meta.proto === "magic-ember") {
      const vents = [], used = /* @__PURE__ */ new Set(), d = site.half * 0.119;
      for (let i = 0; i < points.length; i += 3) {
        const x = points[i], y = points[i + 1], cell = Math.floor(x / d) + ":" + Math.floor(y / d);
        if (used.has(cell) || rnd() > 0.105) continue;
        const k = Math.round((y + site.half) / cf) * nf + Math.round((x + site.half) / cf);
        const r = Math.min(wd[k] * 0.63, cd[k] * 0.65, 10 + 23 * rnd() ** 2);
        if (r < 9 || k < nf || k >= realm.fault.length - nf) continue;
        const F = realm.fault;
        const theta = Math.atan2(F[k + nf] - F[k - nf], F[k + 1] - F[k - 1]) + Math.PI * 0.5;
        vents.push(x, y, r, theta);
        used.add(cell);
      }
      siteGeo.vents = Float32Array.from(vents);
    }
  }
  let terraceOccupied;
  if (meta.proto === "work-terraces") {
    ({ district: siteGeo.fieldDistrict, occupied: terraceOccupied } = planTerraces(site, plan2, roads, meta, p.seed));
  } else if (["work-qanat", "work-irrigation", "work-marsh-drain", "work-tuntian", "work-polder"].includes(meta.proto)) {
    const turns = siteGeo.intake ? [0, -0.42, 0.42, -0.83, 0.83] : [0, -0.47, 0.47, -0.95, 0.95, -1.52, 1.52, Math.PI];
    let best;
    for (const turn of turns) {
      const layout = planFieldDistrict(site, plan2, siteGeo, roads, meta, p.seed, turn);
      if (!best || layout.fields.length > best.fields.length) best = layout;
      if (best.fields.length >= 115) break;
    }
    connectFieldBanks(site, best, roads, meta.proto);
    if (meta.proto === "work-tuntian") settleFrontier(site, plan2, best, roads, p.seed);
    siteGeo.fieldDistrict = best;
  }
  const { cover, trees, wetlands } = plantSiteLandscape(site, plan2, roads, meta, p.seed, siteGeo, terraceOccupied);
  const { half, n } = site;
  const urban = new Float32Array(n * n);
  const center = [plan2.cx, plan2.cy];
  const skeleton = {
    algo: TOWN_ALGO,
    key: [TOWN_ALGO, input.key.worldKey, input.key.cityIndex, input.key.year, meta.now || "", meta.segIndex ?? "", variant].join("|"),
    axes: { ...axes, kind: "town", plan: "organic" },
    autoAxes: { ...auto.axes, kind: "town", plan: "organic" },
    landscape: { ...site.landscape, canopy: canopyForm(site.landscape, input.climate.tempC) },
    center,
    half,
    params: p,
    sitePlan: plan2,
    ...kind === "city" ? { treeGates: plan2.treeGates } : { siteGeo },
    hachures: cragHachures(site, input._siteStyle, p.seed),
    wonderPrecincts: [],
    city: { kind: "town", plan: "organic", wall: "none", moat: "none", core: "none", suburb: "none", cross: "none", daughterCity: null },
    fort: null,
    roads,
    nodes: new Float32Array(0),
    bridges: [],
    docks: [],
    blocks: [],
    terrainImage: terrainImageFine(site, p, input, cover),
    contours: contourLines(site),
    water: waterRingsFine(site),
    rivers: site.rivers.map((r) => Float32Array.from(r)),
    creeks: input.hydro.creeks,
    creekTips: input.hydro.creekTips,
    shoreLines: shoreRipples(site, true),
    coastRocks: site.fine.coast?.rocks || new Float32Array(0),
    reefs: site.fine.coast?.reefs || new Float32Array(0),
    boats: new Float32Array(0),
    lights: new Float32Array(0),
    trees,
    wetlands,
    fields: { pts: new Float32Array(0), off: new Uint32Array(0), tone: new Uint8Array(0) },
    furrows: new Float32Array(0),
    hedges: new Float32Array(0),
    labels: [],
    streets: [],
    waterSide: { riverW: siteGeo.dam?.riverW || siteGeo.bridge?.riverW || stats.riverW, riverNear: stats.riverNear, waterNear: stats.waterNear, builtR: 0, harbor: false, docks: 0 },
    faith: null,
    stats: { edges: roads.length, blocks: 0, fields: 0, trees: trees.length / 3, windowHalf: half },
    timings: { landform: input.landform.ms, site: +(now() - t0).toFixed(1) },
    notes: [...input.derived, ...input.landform.notes]
  };
  if (kind === "city") {
    skeleton.city.treeCity = true;
    skeleton.bridges = roads.filter((r) => r.bridge);
    skeleton.waterSide.builtR = 630;
    Object.assign(skeleton.stats, { gates: skeleton.treeGates.length, bridges: skeleton.bridges.length, nodes: 0 });
    addRootWalks(site, roads);
  }
  if (input.fortIslet) {
    const q = input.fortIslet, B = siteBasis(q.angle), at = (u2, v) => {
      const d = B.point(u2, v);
      return [q.cx + d[0], q.cy + d[1]];
    };
    let u = q.radius * 0.55;
    while (u < q.radius * 1.55 && site.fbil(site.fine.wd, ...at(u, 0)) > 0) u += 2;
    const poly = Float32Array.from([...at(u - 12, -4), ...at(u + 27, -4), ...at(u + 27, 4), ...at(u - 12, 4)]);
    skeleton.docks.push({ poly, kind: "pier" });
    const boat = at(u + 20, 10);
    if (site.fbil(site.fine.wd, ...boat) < -5) skeleton.boats = Float32Array.from([...boat, q.angle, 17, 4, 0]);
  }
  if (siteGeo.fieldDistrict) {
    Object.assign(skeleton, districtCrops(site, siteGeo.fieldDistrict, axes, p.seed));
    skeleton.stats.fields = skeleton.fields.tone.length;
  }
  return { site, params: p, graph: new RoadGraph(), skeleton, urban, market: center, builtR: 0, fortRaw: null };
}
function islandMouthClearance(input, shoreKind, bounds) {
  const { nf: n, cf, kind, wd } = input.fine;
  const [left, top, right, bottom] = bounds, cols = right - left + 1, rows = bottom - top + 1, size = cols * rows;
  const index = (i) => (top + Math.floor(i / cols)) * n + left + i % cols;
  const contact = new Uint8Array(size), water = new Uint8Array(size);
  let count = 0;
  for (let i = 0; i < size; i++) {
    const k = index(i);
    if (kind[k] !== shoreKind) continue;
    water[i] = 1;
    if (k % n > 0 && kind[k - 1] === 3 || k % n + 1 < n && kind[k + 1] === 3 || kind[k - n] === 3 || kind[k + n] === 3) {
      contact[i] = 1;
      count++;
    }
  }
  if (!count) return null;
  const distance = new Float64Array(size).fill(Infinity), next = new Int32Array(size).fill(-1);
  const heap = lfHeap(size * 3), directions = [[-1, 0], [1, 0], [0, -1], [0, 1], [-1, -1], [-1, 1], [1, -1], [1, 1]];
  for (let i = 0; i < size; i++) if (water[i] && (i < cols || i >= size - cols || i % cols === 0 || i % cols === cols - 1)) {
    distance[i] = 0;
    heap.push(i, 0);
  }
  if (!heap.size()) {
    let deep = -1;
    for (let i = 0; i < size; i++) if (water[i] && (deep < 0 || wd[index(i)] < wd[index(deep)])) deep = i;
    if (deep >= 0) {
      distance[deep] = 0;
      heap.push(deep, 0);
    }
  }
  while (heap.size()) {
    const cost = heap.topV(), i = heap.pop();
    if (cost > distance[i]) continue;
    const x = i % cols, y = Math.floor(i / cols);
    for (const [dx, dy] of directions) {
      if (x + dx < 0 || x + dx >= cols || y + dy < 0 || y + dy >= rows) continue;
      const j = i + dx + dy * cols;
      if (!water[j] || dx && dy && (!water[i + dx] || !water[i + dy * cols])) continue;
      const shoreDepth = Math.max(cf, -wd[index(j)]);
      const d = cost + (dx && dy ? Math.SQRT2 : 1) * (1 + 35 / shoreDepth);
      if (d >= distance[j]) continue;
      distance[j] = d;
      next[j] = i;
      heap.push(j, d);
    }
  }
  const clearance = new Float32Array(size).fill(Infinity), h = input.frame.half;
  function protect(i, r) {
    const x = i % cols, y = Math.floor(i / cols), reach = Math.ceil((r + 24) / cf);
    for (let v = Math.max(0, y - reach); v <= Math.min(rows - 1, y + reach); v++) for (let u = Math.max(0, x - reach); u <= Math.min(cols - 1, x + reach); u++) {
      const j = v * cols + u;
      clearance[j] = Math.min(clearance[j], Math.hypot(u - x, v - y) * cf - r);
    }
  }
  for (let i = 0; i < size; i++) if (contact[i]) {
    const cells = [i];
    contact[i] = 0;
    for (let j = 0; j < cells.length; j++) {
      const k = cells[j], x = k % cols, y = Math.floor(k / cols);
      for (const [dx, dy] of directions) {
        const q = k + dx + dy * cols;
        if (x + dx < 0 || x + dx >= cols || y + dy < 0 || y + dy >= rows || !contact[q]) continue;
        contact[q] = 0;
        cells.push(q);
      }
    }
    const cx = cells.reduce((s, p) => s + p % cols, 0) / cells.length, cy = cells.reduce((s, p) => s + Math.floor(p / cols), 0) / cells.length;
    const center = cells.reduce((a, b) => Math.hypot(a % cols - cx, Math.floor(a / cols) - cy) < Math.hypot(b % cols - cx, Math.floor(b / cols) - cy) ? a : b);
    const px = (left + center % cols) * cf - h, py = (top + Math.floor(center / cols)) * cf - h;
    let width = 4 * cf, near = Infinity, riverAxis = null;
    for (const river of input.rivers) for (let k = 0; k < river.pts.length; k += 3) {
      const d = Math.hypot(river.pts[k] - px, river.pts[k + 1] - py);
      if (d < near) {
        near = d;
        width = river.pts[k + 2];
        riverAxis = river.pts;
      }
    }
    const radius = clamp(width * 0.56, 2 * cf, Math.max(2 * cf, 140));
    for (const k of cells) protect(k, radius * 0.6);
    let from = null, score = Infinity;
    if (riverAxis) for (let j = 0; j < riverAxis.length; j += 3) {
      const x = riverAxis[j], y = riverAxis[j + 1], gx = Math.round((x + h) / cf), gy = Math.round((y + h) / cf);
      if (gx < 0 || gx >= n || gy < 0 || gy >= n || kind[gy * n + gx] !== 3) continue;
      const e = Math.abs(Math.hypot(x - px, y - py) - radius * 5);
      if (e < score) {
        score = e;
        from = [x, y];
      }
    }
    let smooth = null;
    if (from) {
      const bearing = Math.atan2(py - from[1], px - from[0]);
      for (const turn of [0, -0.24, 0.24, -0.49, 0.49, -0.79, 0.79, -1.1, 1.1]) {
        let x = center % cols, y = Math.floor(center / cols);
        const line = [];
        for (let s = 0; s < Math.hypot(cols, rows) * 2; s += 0.6) {
          const ix = Math.round(x), iy = Math.round(y);
          if (ix < 0 || ix >= cols || iy < 0 || iy >= rows) {
            smooth = line;
            break;
          }
          const p = iy * cols + ix;
          if (!water[p]) break;
          line.push(p);
          const a = bearing + turn * lfStep(0, radius * 6, s * cf);
          x += 0.6 * Math.cos(a);
          y += 0.6 * Math.sin(a);
        }
        if (smooth) break;
      }
    }
    if (smooth) {
      for (let j = 0; j < smooth.length; j++) protect(smooth[j], radius * (1 + 0.36 * lfStep(0, radius * 5, j * cf * 0.6)));
      continue;
    }
    let along = 0;
    for (let p = center; p >= 0; p = next[p]) {
      protect(p, radius * (1 + 0.36 * lfStep(0, radius * 5, along)));
      along += cf;
    }
  }
  return clearance;
}
function shoreCanals(drafts, fine, h) {
  const { kind, nf: n, cf: step } = fine;
  const cell = ([x, y]) => Math.round((y + h) / step) * n + Math.round((x + h) / step);
  const wet = (k) => kind[k] === 1 || kind[k] === 3;
  const at = (k) => [k % n * step - h, Math.floor(k / n) * step - h];
  const spans = [];
  for (const { pts, w, rank } of drafts) {
    let add2 = function(p) {
      const k = cell(p);
      if (wet(k)) {
        if (line.length) {
          line.push(at(k));
          spans.push({ pts: line, w, rank });
          line = [];
        }
        lastWet = k;
      } else {
        if (lastWet >= 0) line.push(at(lastWet));
        line.push(p);
        lastWet = -1;
      }
    };
    var add = add2;
    let line = [], lastWet = -1;
    add2(pts[0]);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i], d = distance2(a, b);
      const steps = Math.ceil(d / (step * 0.6));
      for (let j = 1; j < steps; j++) {
        const p = [mixNumber(a[0], b[0], j / steps), mixNumber(a[1], b[1], j / steps)];
        if (wet(cell(p)) || lastWet >= 0) add2(p);
      }
      add2(b);
    }
    if (line.length > 1) spans.push({ pts: line, w, rank });
  }
  const links = /* @__PURE__ */ new Map();
  for (const span of spans) for (const p of span.pts) {
    if (wet(cell(p))) continue;
    const key = p.join(",");
    if (!links.has(key)) links.set(key, []);
    links.get(key).push(span);
  }
  const visited = /* @__PURE__ */ new Set();
  let routes = [], best = 0;
  for (const start of spans) {
    if (visited.has(start)) continue;
    const group = [start];
    visited.add(start);
    let length = 0;
    for (const s of group) for (let i = 0; i < s.pts.length; i++) {
      const p = s.pts[i];
      if (i) length += distance2(p, s.pts[i - 1]);
      for (const q of links.get(p.join(",")) || []) {
        if (!visited.has(q)) {
          visited.add(q);
          group.push(q);
        }
      }
    }
    if (length > best) {
      best = length;
      routes = group;
    }
  }
  const mouths = /* @__PURE__ */ new Map();
  for (const s of routes) for (const p of [s.pts[0], s.pts.at(-1)]) {
    const k = cell(p);
    if (wet(k)) mouths.set(k, { x: p[0], y: p[1], kind: kind[k] });
  }
  return { routes, mouths: [...mouths.values()] };
}
function shapeWonderBank(input, proto, variant) {
  const fine = input.fine, { nf: n, cf: step, kind, dem, depth } = fine, h = input.frame.half;
  const townRadius = Math.sqrt(input.city.population / 11e3 / Math.PI);
  const radius = proto === "city-canal" ? Math.min(h * 0.34, clamp(townRadius * 915, 310, 1610)) : Math.min(h * 0.57, Math.max(260, townRadius * 770));
  const canalCity = proto === "city-canal", banks = [];
  let k0 = -1, best = Infinity;
  for (let j = 2; j < n - 2; j++) for (let i = 2; i < n - 2; i++) {
    const k = j * n + i;
    if (!kind[k] || fine.wd[k] < -step * 2 || proto === "city-reef" && kind[k] !== 1 || proto === "city-lake" && kind[k] !== 2) continue;
    if (canalCity) {
      if (kind[k] !== 1 && kind[k] !== 3) continue;
      banks.push(k);
    }
    const dist = Math.hypot(i * step - h, j * step - h);
    if (dist < best) {
      k0 = k;
      best = dist;
    }
  }
  if (k0 < 0 || best > h * 0.82) return;
  const x0 = k0 % n * step - h, y0 = Math.floor(k0 / n) * step - h;
  const read = fineSampler(input), d = step * 3;
  let nx = read(fine.wd, x0 + d, y0) - read(fine.wd, x0 - d, y0), ny = read(fine.wd, x0, y0 + d) - read(fine.wd, x0, y0 - d);
  const mag = Math.hypot(nx, ny);
  if (mag < 0.1) return;
  nx /= mag;
  ny /= mag;
  const level = dem[k0] + depth[k0];
  const world = (a, b) => [x0 - ny * a + nx * b, y0 + nx * a + ny * b];
  if (proto === "city-reef" || proto === "city-lake") {
    const lakeCity = proto === "city-lake", shoreKind = lakeCity ? 2 : 1;
    const islands = lakeCity ? [[0, -1, 0.97, 0.73], [-0.65, -0.8, 0.42, 0.4], [0.53, -1.13, 0.46, 0.47]] : [[0, -0.35, 0.69, 0.39], [-0.75, -0.54, 0.2, 0.15], [0.76, -0.46, 0.22, 0.21], [0.31, -0.91, 0.29, 0.18]];
    const links = lakeCity ? [[0.12, 0.26, 0, -1, 0.062]] : [[0, 0.27, 0, -0.35, 0.052], [0, -0.35, -0.76, -0.55, 0.035], [0, -0.35, 0.75, -0.46, 0.035], [0.13, -0.45, 0.31, -0.91, 0.031]];
    const shoreExtent = radius * (lakeCity ? 2.3 : 1.3);
    const left = Math.max(0, Math.floor((x0 - shoreExtent + h) / step)), right = Math.min(n - 1, Math.ceil((x0 + shoreExtent + h) / step));
    const top = Math.max(0, Math.floor((y0 - shoreExtent + h) / step)), bottom = Math.min(n - 1, Math.ceil((y0 + shoreExtent + h) / step));
    const fairway = islandMouthClearance(input, shoreKind, [left, top, right, bottom]);
    let landAdded = 0;
    for (let j = top; j <= bottom; j++) for (let i = left; i <= right; i++) {
      const k = j * n + i;
      if (kind[k] !== shoreKind) continue;
      const dx = (i * step - h - x0) / radius, dy = (j * step - h - y0) / radius, a = -ny * dx + nx * dy, b = nx * dx + ny * dy;
      let edge = -Infinity;
      for (const [u, v, w, d2] of islands) {
        const ax = Math.abs((a - u) / w), ay = Math.abs((b - v) / d2);
        const rim = lakeCity ? Math.hypot(ax, ay) + 0.026 * Math.sin(7 * a + 5 * b) + 0.019 * Math.cos(13 * b - 3 * a) : Math.max(ax, ay, (ax + ay) * 0.635);
        edge = Math.max(edge, (1 - rim) * Math.min(w, d2));
      }
      for (const [ax, ay, bx, by, hw] of links) {
        const x = bx - ax, y = by - ay, t = clamp(((a - ax) * x + (b - ay) * y) / (x * x + y * y), 0, 1);
        edge = Math.max(edge, hw - Math.hypot(a - ax - t * x, b - ay - t * y));
      }
      const dist = edge * radius;
      if (dist < -step * 2) continue;
      let z = level + Math.min(lakeCity ? 21 : 6.2, dist * (lakeCity ? 0.12 : 0.66) + 1.2);
      if (fairway) {
        const margin = fairway[(j - top) * (right - left + 1) + i - left];
        z = Math.min(z, level - 2.5 + margin * 0.22);
      }
      if (z <= dem[k]) continue;
      dem[k] = z;
      depth[k] = level - z;
      if (depth[k] <= 0) {
        kind[k] = 0;
        landAdded++;
      }
    }
    if (!landAdded) return;
    siteWaterDistances(fine);
    const { frame } = input;
    const open = Uint8Array.from(kind, (k) => Number(k === 1 || k === 2));
    const shore = lfDist(open, n, n, step);
    for (let j = 0; j < frame.n; j++) for (let i = 0; i < frame.n; i++) {
      const k = j * frame.n + i, x = i * frame.cell - h, y = j * frame.cell - h;
      const q = Math.round((y + h) / step) * n + Math.round((x + h) / step);
      input.elevation[k] = read(dem, x, y);
      input.land[k] = open[q] ? -50 : clamp(shore[q] / 3, 0.1, 100);
      input.waterKind[k] = kind[q] === 3 ? 0 : kind[q];
    }
    input.wonderCitySeat = world(0, -radius * (lakeCity ? 1 : 0.35));
    input.landform.notes.push(lakeCity ? "城区依湖中高地展开，长堤穿过浅滩连接岸上街路。" : "近岸礁盘垒成石台，主岛经石堤通岸并连接外围岛台。");
    return;
  }
  const channels = [], drafts = [];
  const baseSeed = hash32(input.key.worldSeed, input.key.cityIndex, "water-streets");
  const seed = variant ? hash32(baseSeed, variant) : baseSeed, R = rng(seed);
  const shoreAngle = Math.atan2(ny, nx);
  let bestAngle = shoreAngle, bestBank = -Infinity;
  for (let k = -5; k <= 5; k++) {
    const a = shoreAngle + k * 0.195, dx = Math.cos(a), dy = Math.sin(a);
    let score = -Math.abs(k) * 0.22;
    for (const u of [-0.85, -0.48, 0, 0.48, 0.85]) for (const v of [0.22, 0.65, 1.15, 1.65]) {
      const x = x0 + radius * (v * dx - u * dy), y = y0 + radius * (v * dy + u * dx);
      if (Math.max(Math.abs(x), Math.abs(y)) > h * 0.94) {
        score -= 3;
        continue;
      }
      const height = read(dem, x, y) - level;
      score += read(fine.wd, x, y) > 10 ? 1 - Math.min(1.5, Math.abs(height) / 32) : -0.5;
      score -= Math.hypot(x, y) * 0.18 / radius;
    }
    if (score > bestBank) {
      bestBank = score;
      bestAngle = a;
    }
  }
  nx = Math.cos(bestAngle);
  ny = Math.sin(bestAngle);
  const breadth = 1.04 + R() * 0.3, inland = 1.85 + R() * 0.36, shear = (R() - 0.5) * 0.56;
  const phase = R() * 6.28, bend = 0.046 + R() * 0.077, sweep = 0.08 + R() * 0.11;
  function pos(u, v) {
    const bank = u * (1 - 0.24 * (v / inland) ** 3) + shear * v + sweep * Math.sin(v * 2.67 + phase) + bend * Math.sin(4.4 * v + 1.8 * u + phase) + 0.026 * Math.sin(9 * v - 3 * u + phase);
    const rise = v + 0.14 * Math.sin(2.1 * u + phase + v) + bend * Math.sin(5 * u - 1.6 * v + phase) + 0.032 * Math.cos(9 * u + v);
    const q = world(radius * bank, radius * rise);
    return q.map((value) => clamp(value, -h + step * 6, h - step * 6));
  }
  const cuts = [];
  function cut(ax, ay, bx, by, rank) {
    const w = Math.max(step * 2.15, rank === 0 ? 24 + R() * 12 : rank < 3 ? 15 + R() * 7 : 8 + R() * 5);
    const vertical = ax === bx, fixed = vertical ? ax : ay, start = vertical ? ay : ax, end = vertical ? by : bx;
    const stops = /* @__PURE__ */ new Set([start, end]);
    for (const other of cuts) {
      if (vertical === other.vertical || other.fixed < start || other.fixed > end || fixed < other.start || fixed > other.end) continue;
      other.stops.add(fixed);
      stops.add(other.fixed);
    }
    cuts.push({ vertical, fixed, start, end, stops, w, rank });
  }
  const blockSpan = clamp(radius * 0.32, 126, 330), first = (R() - 0.5) * 0.44;
  function branch(l, t, r, b, rank) {
    const width = (r - l) * radius, depth2 = (b - t) * radius;
    if (rank > 6 || Math.min(width, depth2) < 95 || width * depth2 < blockSpan * blockSpan * (1.05 + R() * 1.64)) return;
    const vertical = width > depth2 * (0.72 + R() * 0.65);
    const f2 = 0.34 + 0.32 * R();
    if (vertical) {
      const u = mixNumber(l, r, f2);
      cut(u, t, u, b, rank);
      branch(l, t, u, b, rank + 1);
      branch(u, t, r, b, rank + 1);
    } else {
      const v = mixNumber(t, b, f2);
      cut(l, v, r, v, rank);
      branch(l, t, r, v, rank + 1);
      branch(l, v, r, b, rank + 1);
    }
  }
  const arms = [first], reaches = [];
  for (const sign of [-1, 1]) {
    const span = breadth - sign * first, count = clamp(Math.round(span * radius / (480 + R() * 270)), 1, 3);
    for (let j = 1; j <= count; j++) {
      const u = first + sign * span * (j === count ? 1 : (j + R() * 0.38 - 0.19) / count);
      const reach = inland * (0.79 + 0.21 * R() - 0.35 * (j - 1) / count);
      if (sign < 0) {
        arms.unshift(u);
        reaches.unshift(reach);
      } else {
        arms.push(u);
        reaches.push(reach);
      }
    }
  }
  const inner = arms.indexOf(first);
  reaches[R() < 0.5 ? inner - 1 : inner] = inland;
  for (let i = 0; i < arms.length; i++) {
    const u = arms[i], end = Math.max(reaches[i - 1] || 0, reaches[i] || 0);
    cut(u, 0, u, end, i === inner ? 0 : Math.abs(i - inner));
  }
  for (let i = 0; i < reaches.length; i++) {
    const l = arms[i], r = arms[i + 1], v = reaches[i];
    cut(l, v, r, v, v === inland ? 0 : 2);
    branch(l, 0, r, v, 2);
  }
  const target = pos(first + 0.09, inland * 0.46);
  const anchors = [];
  function anchor(pts, w) {
    const [x, y] = pts[0];
    let nearest, best2 = Infinity;
    for (const k of banks) {
      const a = k % n * step - h, b = Math.floor(k / n) * step - h;
      const d2 = Math.hypot(a - x, b - y);
      if (d2 >= best2) continue;
      const score = d2 + Math.max(0, 1.8 * step + fine.wd[k]) * 2 + (anchors.some((m) => Math.hypot(m.x - a, m.y - b) < Math.max(2 * w, step * 6)) ? radius : 0);
      if (score < best2) {
        best2 = score;
        nearest = { x: a, y: b };
      }
    }
    anchors.push(nearest);
    if (nearest.x !== x || nearest.y !== y) pts.unshift([nearest.x, nearest.y]);
  }
  for (const { vertical, fixed, start, stops, w, rank } of cuts) {
    const pts = [], coord = (t) => vertical ? pos(fixed, t) : pos(t, fixed);
    let prev = start;
    pts.push(coord(start));
    for (const t of [...stops].sort((a, b) => a - b)) {
      if (t === start) continue;
      const n2 = Math.max(1, Math.ceil((t - prev) * radius / 24));
      for (let j = 1; j < n2; j++) pts.push(coord(mixNumber(prev, t, j / n2)));
      pts.push(coord(t));
      prev = t;
    }
    if (vertical && start === 0) anchor(pts, w);
    drafts.push({ pts, w, rank });
  }
  const { routes, mouths } = shoreCanals(drafts, fine, h);
  if (mouths.length < 2) return;
  const quayDistance = new Float32Array(n * n).fill(Infinity), quayWidth = 32, blendWidth = 38;
  for (const route of routes) {
    const pts = route.pts.flat(), w = route.w, line = new LfLine(pts);
    channels.push({ line, w });
    for (let i = 2; i < pts.length; i += 2) {
      const ax = pts[i - 2], ay = pts[i - 1], dx = pts[i] - ax, dy = pts[i + 1] - ay, dd = dx * dx + dy * dy, reach = w * 0.5 + quayWidth + blendWidth;
      if (!dd) continue;
      const i0 = Math.max(0, Math.floor((Math.min(ax, ax + dx) - reach + h) / step)), i1 = Math.min(n - 1, Math.ceil((Math.max(ax, ax + dx) + reach + h) / step));
      const j0 = Math.max(0, Math.floor((Math.min(ay, ay + dy) - reach + h) / step)), j1 = Math.min(n - 1, Math.ceil((Math.max(ay, ay + dy) + reach + h) / step));
      for (let j = j0; j <= j1; j++) for (let ix = i0; ix <= i1; ix++) {
        const k = j * n + ix, x = ix * step - h - ax, y = j * step - h - ay;
        const t = clamp((x * dx + y * dy) / dd, 0, 1), off = Math.hypot(x - dx * t, y - dy * t);
        if (off > reach) continue;
        const bank = w * 0.5 - off, waterDepth = clamp(bank * 0.5, -6, 3.2);
        if (bank <= 0) quayDistance[k] = Math.min(quayDistance[k], -bank);
        if (kind[k] && kind[k] !== 3) continue;
        if (bank > 0) {
          const d2 = Math.max(waterDepth, kind[k] === 3 ? depth[k] : 0);
          dem[k] = Math.min(dem[k], level - d2);
          depth[k] = d2;
          kind[k] = 3;
        }
      }
    }
  }
  for (let k = 0; k < quayDistance.length; k++) {
    const off = quayDistance[k];
    if (kind[k] || !Number.isFinite(off)) continue;
    const shoulder = Math.min(off * 0.48, 1.45) + off * 0.019;
    const blend = lfStep(quayWidth, quayWidth + blendWidth, off);
    dem[k] = mixNumber(level + shoulder, dem[k], blend);
    depth[k] = Math.min(-0.01, level - dem[k]);
  }
  let siteCost = Infinity;
  const inset = Math.max(step * 1.55, Math.min(48, radius * 0.037));
  for (let j = 2; j < n - 2; j += 2) for (let i = 2; i < n - 2; i += 2) {
    const k = j * n + i;
    if (kind[k]) continue;
    const x = i * step - h, y = j * step - h, dist = Math.hypot(x - target[0], y - target[1]);
    if (dist > radius * 0.5 || dist > siteCost) continue;
    if ([[-inset, 0], [inset, 0], [0, -inset], [0, inset]].some(([dx, dy]) => read(kind, x + dx, y + dy) > 0.1)) continue;
    const slope = Math.hypot(dem[k + 1] - dem[k - 1], dem[k + n] - dem[k - n]) / (2 * step);
    const score = dist + radius * slope * 2;
    if (slope < 0.2 && score < siteCost) {
      siteCost = score;
      input.wonderCitySeat = [x, y];
    }
  }
  input.navigation = { center: target, radius, seed, mouths, routes: routes.map((r) => ({ pts: Float32Array.from(r.pts.flat()), w: r.w, rank: r.rank })) };
  input.wonderCanalSpan = Math.max(...channels.map((ch) => ch.w)) * 1.35;
  input.rivers = [...input.rivers, ...channels.map(({ line, w }) => siteRiverPoints(line, () => w))];
  siteWaterDistances(fine);
  const f = input.frame;
  for (let j = 0; j < f.n; j++) for (let i = 0; i < f.n; i++) {
    const k = j * f.n + i, x = i * f.cell - h, y = j * f.cell - h;
    input.elevation[k] = read(dem, x, y);
  }
  const waters = [mouths.some((m) => m.kind === 3) ? "河流" : "", mouths.some((m) => m.kind === 1) ? "海域" : ""].filter(Boolean).join("和");
  input.landform.notes.push("主支渠穿过街坊，经" + mouths.length + "处水口与" + waters + "相通。");
}
function shapeHighCity(input, proto) {
  const { fine, frame } = input, { cf, nf, dem, kind } = fine, h = frame.half;
  const read = fineSampler(input), r = Math.min(0.72 * h, Math.max(320, 7.2 * Math.sqrt(input.city.population)));
  const angle = Math.atan2(read(dem, 0, r * 0.36) - read(dem, 0, -r * 0.36), read(dem, r * 0.36, 0) - read(dem, -r * 0.36, 0));
  const B = siteBasis(angle), cliff = proto === "city-cliff", nz = noise2(hash32(input.key.worldSeed, input.key.cityIndex, "citadel"));
  for (let j = 0; j < nf; j++) for (let i = 0; i < nf; i++) {
    const k = j * nf + i;
    if (kind[k]) continue;
    const x = i * cf - h, y = j * cf - h, a = B.along(x, y) / r, b = B.cross(x, y) / r;
    const radial = Math.hypot(a, b * 0.78), v = cliff ? a + 0.095 * Math.sin(4 * b) + 0.04 * nz(x / 210, y / 230) : 1 - radial + 0.04 * nz(x / 235, y / 228);
    const fade = (1 - lfStep(0.85, 1.43, radial)) * lfStep(0, 95, fine.wd[k]);
    const shelves = cliff ? 0.2 * lfStep(-0.46, -0.36, v) + 0.52 * lfStep(-0.12, -0.055, v) + 0.28 * lfStep(0.27, 0.35, v) : 0.35 * lfStep(0.04, 0.14, v) + 0.32 * lfStep(0.35, 0.45, v) + 0.33 * lfStep(0.64, 0.72, v);
    dem[k] += r * 0.125 * shelves * fade;
  }
  for (let j = 0; j < frame.n; j++) for (let i = 0; i < frame.n; i++) input.elevation[j * frame.n + i] = read(dem, i * frame.cell - h, j * frame.cell - h);
  recomputeSiteHydro(input, { proto });
}
function aqueductCourt(st, block, kit, role) {
  const ctx = { st, p: st.params, b: block, wallSegments: wallsNearBlock(st, block) };
  const clean = clearRoads(ctx, { poly: Array.from(block.poly) })?.poly;
  const frame = clean && instFrame(ctx, clean, streetFront(block));
  if (!frame) return null;
  const { culture, material, terrain } = st.params.axes;
  const layout = buildInstitutionKit(kit, frame, clean, { culture, wood: material === "wood", terrain, seed: hash32(st.params.seed, role, block.id), civicGround: true });
  if (!layout) return null;
  layout.roofs = layout.roofs.filter((r) => fits(ctx, clean, r.poly));
  const pool = layout.yards.find((y) => y.kind === 4 && fits(ctx, clean, y.poly));
  if (!pool || !layout.roofs.length) return null;
  return { point: centroidOf(pool.poly), assembly: { key: role, name: kit.name, ...validPaths(st, layout) } };
}
function urbanDistribution(st, blocks, center, radius, tank, head) {
  const { graph: g, site } = st, facilities = [], pipes = [], segments = /* @__PURE__ */ new Set();
  function connection(point) {
    const [x, y] = point, reach = 95;
    let best = null;
    for (const e of g.edgesNear(x - reach, y - reach, x + reach, y + reach)) {
      if (!g.alive[e] || g.ebridge[e]) continue;
      const a = node(g, g.ea[e]), b = node(g, g.eb[e]), t = projSeg(x, y, ...a, ...b);
      const end = [mixNumber(a[0], b[0], t), mixNumber(a[1], b[1], t)], d = distance2(point, end);
      if (d >= (best?.d ?? reach) || site.groundAt(...end) > head || !site.segDry(x, y, ...end, 0, 4)) continue;
      best = { e, end, d };
    }
    return best;
  }
  const source = connection(tank);
  if (!source) return { facilities, pipes };
  const cost = new Float64Array(g.nodeCount).fill(Infinity), parent = new Int32Array(g.nodeCount).fill(-1);
  const heap = lfHeap(2 * g.ea.length + 4);
  for (const n of [g.ea[source.e], g.eb[source.e]]) {
    const p = node(g, n);
    if (site.groundAt(...p) > head) continue;
    cost[n] = distance2(source.end, p);
    heap.push(n, cost[n]);
  }
  while (heap.size()) {
    const d = heap.topV(), n = heap.pop();
    if (cost[n] !== d) continue;
    const a = node(g, n);
    for (const e of g.adj[n]) {
      if (!g.alive[e] || g.ebridge[e]) continue;
      const m = g.other(e, n), b = node(g, m), nd = d + distance2(a, b);
      if (nd >= cost[m] || nd > radius * 3 || site.groundAt(...b) > head || site.groundAt((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) > head || !site.segDry(...a, ...b, 0, 5)) continue;
      cost[m] = nd;
      parent[m] = n;
      heap.push(m, nd);
    }
  }
  function outlet(point) {
    const end = connection(point);
    if (!end) return null;
    if (end.e === source.e) return [tank, source.end, end.end, point];
    const choices = [g.ea[end.e], g.eb[end.e]].filter((n2) => Number.isFinite(cost[n2]));
    if (!choices.length) return null;
    let n = choices.sort((a, b) => cost[a] + distance2(node(g, a), end.end) - cost[b] - distance2(node(g, b), end.end))[0];
    const spine = [];
    while (n >= 0) {
      spine.push(node(g, n));
      n = parent[n];
    }
    return [tank, source.end, ...spine.reverse(), end.end, point];
  }
  const fountain = plan(
    "街坊泉院",
    [wing2([0.15, 0.13, 0.7, 0.3])],
    [stone2([0.13, 0.36, 0.87, 0.88]), water2([0.3, 0.46, 0.7, 0.67])],
    [[[0.51, 0.98], [0.51, 0.82]]]
  );
  const roles = [
    { key: "hammam", title: "公共浴场", kit: hammam[0], cap: 2800, min: 420 },
    ...Array.from({ length: radius > 500 ? 3 : 2 }, () => ({ key: "fountain", title: "街坊取水泉", kit: fountain, cap: 630, min: 155 }))
  ];
  for (const role of roles) {
    const candidates = blocks.filter((b) => b.kind === BLOCK_KIND.res && !b.village && !b.role && !b.assembly && !b.riverFrontage).map((b) => ({ b, xy: centroidOf(b.poly) })).filter(({ xy }) => distance2(xy, center) < radius * 0.95 && distance2(xy, tank) > 35 && site.groundAt(...xy) < head && facilities.every((f) => distance2(xy, f.point) > Math.min(110, radius * 0.17))).sort((a, b) => {
      const rank = (o) => Math.abs(distance2(o.xy, center) - radius * (role.key === "hammam" ? 0.24 : 0.5)) + 0.16 * distance2(tank, o.xy);
      return rank(a) - rank(b);
    });
    for (const { b } of candidates) {
      const parcel = planFrontage(b, role.min, role.cap, site);
      if (!parcel) continue;
      const fit = aqueductCourt(st, parcel.lot, role.kit, role.key);
      if (!fit || site.groundAt(...fit.point) > head) continue;
      const route = outlet(fit.point);
      if (!route) continue;
      const lot = commitFrontage(blocks, b, parcel);
      Object.assign(lot, { kind: BLOCK_KIND.civic, role: role.key, assembly: fit.assembly });
      facilities.push({ block: lot.id, role: role.key, title: role.title, point: fit.point, route });
      for (let i = 1; i < route.length; i++) {
        const a = route[i - 1], b2 = route[i], key = [a.join(","), b2.join(",")].sort().join("|");
        if (distance2(a, b2) > 0.2 && !segments.has(key)) {
          segments.add(key);
          pipes.push([...a, ...b2]);
        }
      }
      break;
    }
  }
  return { facilities, pipes };
}
function planUrbanAqueduct(site, blocks, roads, fields, center, radius, fort, g, p) {
  const st = { site, graph: g, params: p, skeleton: { fort } };
  const cistern = plan(
    "分水池院",
    [hall2([0.12, 0.11, 0.82, 0.27]), shed([0.1, 0.43, 0.26, 0.78], 1)],
    [water2([0.35, 0.37, 0.85, 0.73]), stone2([0.29, 0.77, 0.88, 0.88])],
    [[[0.52, 0.98], [0.52, 0.83]]]
  );
  const courts = blocks.filter((b) => b.kind === BLOCK_KIND.res && !b.role && !b.assembly && !b.stronghold && !b.village && !b.riverFrontage && b.area >= 440).map((b) => {
    const [x, y] = centroidOf(b.poly);
    return { b, offset: Math.abs(Math.hypot(x - center[0], y - center[1]) / radius - 0.78) };
  }).sort((a, b) => a.offset - b.offset).slice(0, 48).map((q) => q.b).map((b) => {
    const parcel = planFrontage(b, 300, 2600, site);
    const fit = parcel && aqueductCourt(st, parcel.lot, cistern, "cistern");
    return fit && { b, parcel, fit, xy: fit.point };
  }).filter(Boolean).sort((a, b) => Math.hypot(b.xy[0] - center[0], b.xy[1] - center[1]) - Math.hypot(a.xy[0] - center[0], a.xy[1] - center[1]));
  if (!courts.length) return null;
  const wet = (x, y) => site.fbil(site.fine.wd, x, y);
  const developed = (x, y) => blocks.some((b) => x >= b.bbox[0] - 3 && x <= b.bbox[2] + 3 && y >= b.bbox[1] - 3 && y <= b.bbox[3] + 3 && pointInPoly(x, y, b.poly));
  let best = null;
  for (const court2 of courts.slice(0, 9)) {
    const [cx, cy] = court2.xy, bearing = Math.atan2(cy - center[1], cx - center[0]), target2 = site.groundAt(cx, cy);
    for (const reach of [0.68, 1.05, 1.42]) for (let ray = -5; ray <= 5; ray++) {
      const a = bearing + ray * 0.19, dist2 = Math.max(330, Math.min(radius, site.half * 0.6)) * reach;
      const x = cx + Math.cos(a) * dist2, y = cy + Math.sin(a) * dist2;
      if (Math.max(Math.abs(x), Math.abs(y)) > site.half - 48 || wet(x, y) < 14 || developed(x, y)) continue;
      const z2 = site.groundAt(x, y), head = z2 - target2 - dist2 * 1e-3;
      const water = site.fbil(site.fine.cd, x, y);
      const hollow = Math.max(0, (site.groundAt(x + 32, y) + site.groundAt(x - 32, y) + site.groundAt(x, y + 32) + site.groundAt(x, y - 32)) / 4 - site.groundAt(x, y));
      const lift = Math.max(0, 8 - head);
      const relief = Math.min(head, 22);
      let open = 0;
      for (let i = 1; i < 13; i++) {
        const t = i / 13;
        if (!developed(x + (cx - x) * t, y + (cy - y) * t)) open++;
      }
      const score = open * 2.4 + relief * 1.7 + Math.min(dist2 / 95, 15) - Math.min(26, water * 0.15) - lift * 4 + Math.min(hollow, 4) * 2;
      if (!best || score > best.score) best = { score, court: court2, src: [x, y], z: z2, target: target2, dist: dist2, lift };
    }
  }
  if (!best) return null;
  const { court, src, z, target, dist } = best, tank = court.xy;
  const blocked = (x, y) => developed(x, y) || roads.some((r) => distPtSeg(x, y, ...r.pts) < r.w * 0.5 + 3) || (fort?.walls || []).some((w) => {
    for (let i = 2; i < w.pts.length; i += 2) if (distPtSeg(x, y, ...w.pts.slice(i - 2, i + 2)) < w.w * 0.5 + 5) return true;
    return false;
  });
  const spans = [], feed = [], count = Math.max(2, Math.ceil(dist / 18));
  const z0 = z + best.lift + 1, z1 = Math.min(z0 - dist * 1e-3, target + 8);
  const stations = Array.from({ length: count + 1 }, (_, i) => {
    const t = i / count, x = mixNumber(src[0], tank[0], t), y = mixNumber(src[1], tank[1], t);
    return { x, y, height: mixNumber(z0, z1, t) - site.groundAt(x, y), pier: !blocked(x, y) && wet(x, y) > 2 };
  });
  for (let i = 1; i <= count; i++) {
    const a = stations[i - 1], b = stations[i], x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
    if (developed(x, y) || Math.min(a.height, b.height) < -0.3) continue;
    spans.push({ line: [a.x, a.y, b.x, b.y], arc: Math.max(a.height, b.height) > 2.4, pier: a.pier });
  }
  const plots = [];
  for (let i = 0; i < fields.off.length; i++) {
    const p2 = fields.pts.subarray(fields.off[i] * 2, (fields.off[i + 1] ?? fields.pts.length / 2) * 2);
    if (p2.length < 6) continue;
    let bestVertex = null, d = Infinity;
    for (let j = 0; j < p2.length; j += 2) {
      const len = Math.hypot(p2[j] - tank[0], p2[j + 1] - tank[1]);
      if (len < d) {
        d = len;
        bestVertex = [p2[j], p2[j + 1], p2[(j + 2) % p2.length], p2[(j + 3) % p2.length]];
      }
    }
    if (d < radius * 1.55 && site.groundAt(bestVertex[0], bestVertex[1]) < z1 - 0.2) plots.push({ d, edge: bestVertex });
  }
  plots.sort((a, b) => a.d - b.d);
  const outlets = [];
  for (const { edge } of plots) {
    if (outlets.some((p2) => Math.hypot(p2[0] - edge[0], p2[1] - edge[1]) < 85)) continue;
    const end = edge.slice(0, 2), n = Math.max(1, Math.ceil(Math.hypot(end[0] - tank[0], end[1] - tank[1]) / 12));
    let prev = tank;
    for (let i = 1; i <= n; i++) {
      const next = [mixNumber(tank[0], end[0], i / n), mixNumber(tank[1], end[1], i / n)], x = (prev[0] + next[0]) / 2, y = (prev[1] + next[1]) / 2;
      if (!blocked(x, y) && wet(x, y) > 3 && site.groundAt(x, y) < z1) feed.push([...prev, ...next]);
      prev = next;
    }
    feed.push(edge);
    outlets.push(end);
    if (outlets.length === 3) break;
  }
  const tankLot = commitFrontage(blocks, court.b, court.parcel);
  Object.assign(tankLot, { kind: BLOCK_KIND.civic, role: "cistern", assembly: court.fit.assembly });
  const network = urbanDistribution(st, blocks, center, radius, tank, z1);
  return { src, tank, tankBlock: tankLot.id, spans, feed, outlets, ...network, lift: best.lift, grade: [z0, z1] };
}
function weaveQuays(site, nav, g, p, segOK, reservedClear, urbanAt) {
  const { nf, cf, wd } = site.fine, [cx, cy] = nav.center, R = nav.radius;
  const lane = clamp(p.wLane, 3.2, 5.2), margin = lane / 2 + 0.55;
  const active = (x, y) => Math.hypot(x - cx, y - cy) < R * 1.46 && urbanAt(x, y) > 0.19;
  const parallel = (x, y, a, b) => {
    const dx = a - x, dy = b - y, len = Math.hypot(dx, dy);
    for (const e of g.edgesNear(Math.min(a, x) - 12, Math.min(b, y) - 12, Math.max(a, x) + 12, Math.max(b, y) + 12)) {
      const i = g.ea[e], j = g.eb[e], vx = g.x[j] - g.x[i], vy = g.y[j] - g.y[i];
      if (Math.abs(vx * dy - vy * dx) > len * Math.hypot(vx, vy) * 0.36) continue;
      if (distPtSeg((x + a) / 2, (y + b) / 2, g.x[i], g.y[i], g.x[j], g.y[j]) < g.ew[e] * 0.5 + margin + 1.7) return true;
    }
    return false;
  };
  const startNode = g.nodeCount;
  for (const shore of marching(wd, nf, Math.max(8.5, cf * 1.95))) {
    if (shore.length < 12) continue;
    const pts = douglas(shore.map((a) => a * cf - site.half), Math.max(2, cf * 0.72));
    let prev = -1;
    for (let i = 2; i < pts.length; i += 2) {
      const x = pts[i - 2], y = pts[i - 1], u = pts[i], v = pts[i + 1];
      if (!active((x + u) / 2, (y + v) / 2) || !segOK(x, y, u, v, margin, 3) || parallel(x, y, u, v)) {
        prev = -1;
        continue;
      }
      if (prev < 0) prev = g.locate(x, y, 2);
      prev = g.addSegment(prev, u, v, lane, 2, false, 1.5);
    }
  }
  const anchors = g.nodeCount;
  for (let i = startNode; i < anchors; i++) {
    const dead = g.degree(i) === 1;
    if (!dead && (i % 4 || g.degree(i) !== 2)) continue;
    const x = g.x[i], y = g.y[i], reach = dead ? 64 : 46;
    let best = null;
    for (const e of g.edgesNear(x - reach, y - reach, x + reach, y + reach)) {
      const a = g.ea[e], b = g.eb[e];
      if (g.ebridge[e] || i === a || i === b || !dead && a >= startNode && b >= startNode) continue;
      if (g.edgeBetween(i, a) >= 0 || g.edgeBetween(i, b) >= 0) continue;
      const t = projSeg(x, y, g.x[a], g.y[a], g.x[b], g.y[b]);
      const u = g.x[a] + t * (g.x[b] - g.x[a]), v = g.y[a] + t * (g.y[b] - g.y[a]), d = Math.hypot(x - u, y - v);
      if (d < 2 || d > reach || best && d >= best.d || g.minAngleAt(i, u - x, v - y) < 0.57 || !segOK(x, y, u, v, margin, 3)) continue;
      best = { u, v, d };
    }
    if (best) g.addSegment(i, best.u, best.v, lane, 2, false, 0.15);
  }
  const crossings = [], chosen = [];
  for (let e = 0; e < g.ea.length; e++) if (g.alive[e] && g.ebridge[e])
    chosen.push([(g.x[g.ea[e]] + g.x[g.eb[e]]) / 2, (g.y[g.ea[e]] + g.y[g.eb[e]]) / 2]);
  for (const r of nav.routes) {
    const line = new LfLine(Array.from(r.pts));
    for (let s = 24; s < line.length - 16; s += 24) {
      const [x, y, dx, dy] = line.at(s);
      if (!active(x, y) || site.fbil(wd, x, y) > -1) continue;
      const length = r.w * 0.5 + 22, near = g.edgesNear(x - length, y - length, x + length, y + length);
      const bank = (sign) => {
        let first = null;
        for (const e of near) {
          if (g.ebridge[e]) continue;
          const a2 = g.ea[e], b2 = g.eb[e], ax = g.x[a2], ay = g.y[a2], bx = g.x[b2], by = g.y[b2];
          const hit = segX(x, y, x - dy * sign * length, y + dx * sign * length, ax, ay, bx, by);
          if (!hit || first && hit[0] >= first.t) continue;
          const u = x - dy * sign * length * hit[0], v = y + dx * sign * length * hit[0];
          if (site.fbil(wd, u, v) < 2.1) continue;
          first = { t: hit[0], u, v, a: a2, corner: Math.min(Math.hypot(u - ax, v - ay), Math.hypot(u - bx, v - by)) };
        }
        return first;
      };
      const a = bank(-1), b = bank(1);
      if (!a || !b || !reservedClear(a.u, a.v, b.u, b.v, 3.5)) continue;
      const length2 = Math.hypot(a.u - b.u, a.v - b.v);
      if (length2 > r.w + 31 || length2 < r.w * 0.68) continue;
      crossings.push({ a, b, x, y, w: r.rank < 2 ? 6.8 : 4.6, score: length2 - r.w + Math.min(12, Math.min(a.corner, b.corner)) + Math.hypot(x - cx, y - cy) / R * 6 });
    }
  }
  crossings.sort((a, b) => a.score - b.score);
  const parent = Array.from({ length: g.nodeCount }, (_, i) => i);
  const root = (n) => {
    while (parent[n] !== n) n = parent[n] = parent[parent[n]];
    return n;
  };
  for (let i = 0; i < g.ea.length; i++) if (g.alive[i]) parent[root(g.ea[i])] = root(g.eb[i]);
  let count = 0;
  for (const { a, b, x, y, w } of crossings) {
    const isolated = root(a.a) !== root(b.a);
    if (chosen.some(([u, v]) => Math.hypot(u - x, v - y) < (isolated ? 48 : 156))) continue;
    const i = g.locate(a.u, a.v, 0.25), j = g.locate(b.u, b.v, 0.25);
    if (i === j || !g.degree(i) || !g.degree(j) || g.firstHit(i, g.x[j], g.y[j])?.t < 0.999) continue;
    if (g.link(i, j, w, 2, true) < 0) continue;
    parent[root(a.a)] = root(b.a);
    chosen.push([x, y]);
    count++;
  }
  const joined = /* @__PURE__ */ new Set();
  const components = [];
  for (let i = 0; i < g.nodeCount; i++) if (g.degree(i) && !joined.has(i)) {
    const group = connectedNodes(g, i);
    for (const node2 of group) joined.add(node2);
    components.push(group);
  }
  components.sort((a, b) => b.size - a.size);
  const main = components[0];
  for (let pass = 0; pass < 2; pass++) for (const group of components.slice(1)) {
    let best = null;
    for (const i of group) {
      const x = g.x[i], y = g.y[i];
      if (main.has(i) || !active(x, y)) continue;
      for (const e of g.edgesNear(x - 115, y - 115, x + 115, y + 115)) {
        const a = g.ea[e], b = g.eb[e];
        if (g.ebridge[e] || !main.has(a) || !main.has(b)) continue;
        const t = projSeg(x, y, g.x[a], g.y[a], g.x[b], g.y[b]);
        const u = g.x[a] + (g.x[b] - g.x[a]) * t, v = g.y[a] + (g.y[b] - g.y[a]) * t;
        const len = Math.hypot(u - x, v - y);
        if (len < 1 || len > 115 || best && len >= best.score || g.minAngleAt(i, u - x, v - y) < 0.5) continue;
        if (!reservedClear(x, y, u, v, 3) || g.firstHit(i, u, v)?.t < 0.999) continue;
        const bridge = !segOK(x, y, u, v, margin, 3);
        if (bridge) {
          if (len > 58 || site.fbil(wd, x, y) < 2 || site.fbil(wd, u, v) < 2 || site.fbil(wd, (x + u) / 2, (y + v) / 2) > -1) continue;
          if (!nav.routes.some((r) => r.pts.some((px, k) => k % 2 === 0 && Math.hypot(px - (x + u) / 2, r.pts[k + 1] - (y + v) / 2) < 18))) continue;
        }
        const score = len + (bridge ? 16 : 0);
        if (!best || score < best.score) best = { i, u, v, bridge, score };
      }
    }
    if (!best) continue;
    const j = g.locate(best.u, best.v, 0.15);
    if (!g.degree(j) || g.link(best.i, j, best.bridge ? 4.6 : lane, 2, best.bridge) < 0) continue;
    if (best.bridge) count++;
    main.add(j);
    for (const n of group) main.add(n);
  }
  for (const group of components.slice(1)) {
    if ([...group].some((i) => main.has(i) || i < startNode)) continue;
    for (const i of group) for (const e of [...g.adj[i]]) {
      if (g.ebridge[e]) count--;
      g.removeEdge(e);
    }
  }
  nav.bridges = count;
  const typical = clamp(p.blockLen * p.blockDepth, 2500, 5500);
  for (let pass = 0; pass < 7; pass++) {
    let split = 0;
    for (const nodes of g.faces()) {
      if (nodes.length < 3 || nodes.length > 150 || !nodes.some((i) => i >= startNode)) continue;
      const poly = nodes.flatMap((i) => [g.x[i], g.y[i]]), size = area(poly);
      if (size < typical * 2.28 || size > R * R * 0.44) continue;
      const [u, v] = centroid(poly);
      if (!active(u, v) || site.fbil(wd, u, v) < 2) continue;
      const cut = streetAcross({ poly, nodes, area: size }, g, (x, y, a2, b2) => segOK(x, y, a2, b2, margin, 3), typical);
      if (!cut) continue;
      const { a, b } = cut, from = g.locate(a.x, a.y, 0.15);
      if (g.addSegment(from, b.x, b.y, lane, 2, false, 0.15) !== from) split++;
    }
    if (!split) break;
  }
}
function buildCanalFrontages(site, navigation, blocks, nearRoad, precincts, fort, wealthAt, urbanAt) {
  const index = new Grid(72), parcels = [], walls = [];
  function reserve(poly) {
    const id = parcels.length;
    parcels.push(poly);
    index.insertBox(id, ...bbox(poly));
  }
  for (const block of blocks) reserve(block.poly);
  for (const p of precincts) reserve(p.ring);
  for (const wall of fort?.walls || []) for (let i = 2; i < wall.pts.length; i += 2) walls.push([wall.pts[i - 2], wall.pts[i - 1], wall.pts[i], wall.pts[i + 1], wall.w]);
  const seen = new Int32Array(parcels.length + 14e3);
  let mark = 0, created = 0;
  for (const [i, r] of navigation.routes.entries()) {
    const line = new LfLine(Array.from(r.pts)), R = rng(hash32(navigation.seed, "quays", i));
    for (const sign of [-1, 1]) for (let station = 13; station < line.length - 12; ) {
      const frontage = 8 + R() * 16, depth = 12 + R() * 17;
      const [x, y, tx, ty] = line.at(station), nx = -sign * ty, ny = sign * tx;
      station += frontage + 1.2 + 2 * R();
      let bank = r.w * 0.34;
      while (bank < r.w * 1.7 && site.fbil(site.fine.wd, x + nx * bank, y + ny * bank) < 4) bank += 2;
      if (bank >= r.w * 1.7) continue;
      const cx = x + nx * (bank + depth / 2 + 2), cy = y + ny * (bank + depth / 2 + 2);
      if (Math.max(Math.abs(cx), Math.abs(cy)) > site.half - 35 || urbanAt(cx, cy) < 0.17) continue;
      const poly = Float32Array.from(box(cx, cy, tx, ty, frontage, depth)), bb = bbox(poly);
      if (!site.polyDry(poly, 0.5, 2) || nearRoad(poly, 2)) continue;
      if (walls.some(([ax, ay, bx, by, w]) => distPolySeg(poly, ax, ay, bx, by) < w / 2 + 2)) continue;
      const hits = [];
      index.query(bb[0] - 2, bb[1] - 2, bb[2] + 2, bb[3] + 2, hits, seen, ++mark);
      if (hits.some((id) => polysOverlap(poly, parcels[id], 2) || pointInPoly(cx, cy, parcels[id]))) continue;
      reserve(poly);
      const wharfEdge = sign === 1 ? 0 : 2;
      const cargo = r.w >= 13 && frontage >= 17 && hash32(i, sign, Math.round(station)) % 5 === 0;
      const edgeCls = new Uint8Array(4).fill(255);
      edgeCls[wharfEdge] = r.w >= 13 ? 0 : 1;
      blocks.push({
        id: blocks.length,
        kind: cargo ? BLOCK_KIND.harbor : BLOCK_KIND.res,
        poly,
        face: poly,
        bbox: bb,
        edgeCls,
        area: frontage * depth,
        density: clamp(urbanAt(cx, cy), 0.25, 0.98),
        wealth: wealthAt(cx, cy),
        wonderQuarter: "city-canal",
        wharfEdge,
        front: [-nx, -ny]
      });
      created++;
    }
  }
  navigation.houses = created;
}
function planRailStation(info, site, blocks, roads, center, radius, fort, precincts, trees) {
  if (!info) return null;
  const [mx, my] = center, along = Math.cos(info.heading), down = Math.sin(info.heading);
  const obstacles = [];
  for (const o of [...roads, ...fort?.walls || [], ...fort?.moats || []]) {
    const p = o.pts, pad = Math.max(o.w, ...o.widths || []) * 0.5;
    for (let i = 0; i < p.length - 2 + (o.closed ? 2 : 0); i += 2) {
      const j = (i + 2) % p.length, a = p[i], b = p[i + 1], c = p[j], d = p[j + 1];
      obstacles.push({ a, b, c, d, pad, l: Math.min(a, c) - pad, r: Math.max(a, c) + pad, t: Math.min(b, d) - pad, h: Math.max(b, d) + pad });
    }
  }
  function clear(ax, ay, bx, by, pad) {
    const l = Math.min(ax, bx) - pad, r = Math.max(ax, bx) + pad, t = Math.min(ay, by) - pad, h = Math.max(ay, by) + pad;
    for (const o of obstacles) if (o.l < r && o.r > l && o.t < h && o.h > t && distSegSeg(ax, ay, bx, by, o.a, o.b, o.c, o.d) < pad + o.pad) return false;
    for (const b of blocks) if (b.bbox[0] < r && b.bbox[2] > l && b.bbox[1] < h && b.bbox[3] > t && distPolySeg(b.poly, ax, ay, bx, by) < pad) return false;
    if (!wonderClear(precincts, ax, ay, bx, by, pad) || !site.segDry(ax, ay, bx, by, pad, 5)) return false;
    const n2 = Math.ceil(Math.hypot(ax - bx, ay - by) / 12);
    for (let i = 0; i <= n2; i++) if (site.slopeAt(ax + (bx - ax) * i / n2, ay + (by - ay) * i / n2) > 0.38) return false;
    return true;
  }
  const candidates = [];
  for (const rd2 of roads) {
    if (rd2.bridge) continue;
    let [ax, ay, bx, by] = rd2.pts;
    const len = Math.hypot(ax - bx, ay - by);
    if (len < 14) continue;
    if ((bx - ax) * along + (by - ay) * down < 0) {
      [ax, bx] = [bx, ax];
      [ay, by] = [by, ay];
    }
    const ux2 = (bx - ax) / len, uy2 = (by - ay) / len;
    for (const t of len > 115 ? [0.5, 0.18, 0.82] : [0.5]) for (const side2 of [-1, 1]) {
      const offset2 = Math.max(rd2.w, ...rd2.widths || []) * 0.5 + 25;
      const x2 = ax + (bx - ax) * t - uy2 * side2 * offset2, y2 = ay + (by - ay) * t + ux2 * side2 * offset2;
      const d = Math.hypot(x2 - mx, y2 - my);
      if (d > radius * 1.9 + 150 || Math.max(Math.abs(x2), Math.abs(y2)) > site.half - 125) continue;
      const dir = ((x2 - mx) * along + (y2 - my) * down) / Math.max(1, d);
      const outward = ((x2 - mx) * ux2 + (y2 - my) * uy2) / Math.max(1, d);
      const score = 2.1 * dir + 1.35 * (ux2 * along + uy2 * down) + outward - 1.8 * Math.abs(d / radius - 0.93) - 0.35 * rd2.cls;
      candidates.push({ x: x2, y: y2, ux: ux2, uy: uy2, side: side2, offset: offset2, score, rd: rd2 });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  function findSite(gap) {
    let best2 = null;
    for (const q of candidates) {
      let approach2 = function(sign, bearing) {
        const a0 = Math.atan2(sign * uy2, sign * ux2);
        const start = at2(sign > 0 ? 82 : -76, 0);
        const turns = [0, 0.16, -0.16, 0.33, -0.33, 0.54, -0.54, 0.78, -0.78];
        if (info.otherHeading != null) turns.push(1.04, -1.04, 1.31, -1.31, 1.56, -1.56, 1.82, -1.82, 2.07, -2.07);
        turns.sort((a, b) => Math.cos(bearing - a0 - b) - Math.cos(bearing - a0 - a));
        function toEdge(a, b, angle2) {
          const dx = Math.cos(angle2), dy = Math.sin(angle2);
          const reach = Math.min((site.half - Math.sign(dx) * a) / Math.abs(dx || 1e-10), (site.half - Math.sign(dy) * b) / Math.abs(dy || 1e-10));
          if (reach <= 0) return null;
          const x3 = a + dx * reach, y3 = b + dy * reach;
          return clear(a, b, x3, y3, 3.5) ? [x3, y3] : null;
        }
        for (const turn of turns) {
          const path = [start];
          const steps = Math.max(6, Math.ceil(Math.abs(turn) * 7));
          for (let k = 1; k <= steps; k++) {
            const [x3, y3] = path.at(-1), dir = a0 + turn * (k - 0.5) / steps;
            const c = x3 + Math.cos(dir) * 19, d = y3 + Math.sin(dir) * 19;
            if (!clear(x3, y3, c, d, 3.5)) break;
            path.push([c, d]);
          }
          if (path.length !== steps + 1) continue;
          const goal = toEdge(...path.at(-1), a0 + turn);
          if (goal) return [...path, goal];
        }
        return null;
      };
      var approach = approach2;
      if (best2 && q.score <= best2.score) break;
      const { ux: ux2, uy: uy2, side: side2 } = q;
      const x2 = q.x - uy2 * side2 * gap, y2 = q.y + ux2 * side2 * gap, offset2 = q.offset + gap;
      if (Math.max(Math.abs(x2), Math.abs(y2)) > site.half - 125) continue;
      const at2 = (u, v) => [x2 + u * ux2 - v * uy2, y2 + u * uy2 + v * ux2];
      if (gap && !clear(...at2(0, -side2 * 22), ...at2(0, -side2 * (gap + 22)), 2.6)) continue;
      const poly2 = Float32Array.from([...at2(-56, -22), ...at2(56, -22), ...at2(56, 22), ...at2(-56, 22)]);
      const bb2 = bbox(poly2), [l, t, r, h] = bb2;
      if (obstacles.some((o) => o.l < r && o.r > l && o.t < h && o.h > t && distPolySeg(poly2, o.a, o.b, o.c, o.d) < o.pad + 0.6) || blocks.some((b) => b.bbox[0] < r && b.bbox[2] > l && b.bbox[1] < h && b.bbox[3] > t && polysOverlap(b.poly, poly2, 0)) || !site.polyDry(poly2, 1, 4) || precinctOverlap(precincts, poly2, bb2)) continue;
      const near = blocks.reduce((d, b) => b.village ? d : Math.min(d, Math.hypot(Math.max(0, b.bbox[0] - x2, x2 - b.bbox[2]), Math.max(0, b.bbox[1] - y2, y2 - b.bbox[3]))), Infinity);
      if (near > Math.max(165, radius * 0.31)) continue;
      if (!clear(...at2(-76, 0), ...at2(82, 0), 7.2)) continue;
      const entry2 = approach2(1, info.heading);
      if (!entry2) continue;
      const exit2 = info.otherHeading == null ? null : approach2(-1, info.otherHeading);
      if (info.otherHeading != null && !exit2) continue;
      const score = q.score - 2.9 * near / Math.max(120, radius * 0.24);
      if (!best2 || score > best2.score) best2 = { ...q, x: x2, y: y2, offset: offset2, poly: poly2, bb: bb2, entry: entry2, exit: exit2, score };
    }
    return best2;
  }
  let best;
  for (const gap of [0, 20, 42, 66]) {
    best = findSite(gap);
    if (best) break;
  }
  if (!best) return null;
  const { x, y, ux, uy, side, offset, poly, bb, entry, exit, rd } = best, angle = Math.atan2(uy, ux);
  const at = (u, v) => [x + u * ux - v * uy, y + u * uy + v * ux];
  const tracks = [entry, exit || [at(-76, 0), at(-58, 0)]];
  if (exit) tracks[1].unshift(at(-58, 0));
  for (const sign of [-1, 1]) {
    const path = [at(-58, 0)];
    for (let i = 1; i <= 8; i++) path.push(at(-58 + i * 3.5, sign * 4.1 * (1 - Math.cos(Math.PI * i / 8)) * 0.5));
    path.push(at(40, sign * 4.1));
    for (let i = 1; i <= 8; i++) path.push(at(40 + i * 5.25, sign * 4.1 * (1 + Math.cos(Math.PI * i / 8)) * 0.5));
    tracks.push(path);
  }
  const bridges = [];
  if (site.input.hydro?.creeks.length) {
    const rail = new RoadGraph();
    for (const path of tracks) {
      let from = rail.addNode(...path[0]);
      for (const p of path.slice(1)) {
        const to = rail.addNode(...p);
        rail.pushEdge(from, to, 6.6, 0, false);
        from = to;
      }
    }
    for (const [e, runs] of creekBridgeSpans(rail, site.input.hydro.creeks)) {
      const i = rail.ea[e], j = rail.eb[e];
      const pos = (t) => [rail.x[i] + t * (rail.x[j] - rail.x[i]), rail.y[i] + t * (rail.y[j] - rail.y[i])];
      for (const [lo, hi] of runs) bridges.push([...pos(lo), ...pos(hi)]);
    }
  }
  const lot = blocks.length;
  const edgeCls = Uint8Array.of(255, 255, 255, 255);
  edgeCls[side === 1 ? 0 : 2] = rd.cls;
  blocks.push({
    id: lot,
    kind: BLOCK_KIND.res,
    poly,
    face: poly,
    area: area(poly),
    bbox: bb,
    edgeCls,
    density: 0.6,
    wealth: 0.75,
    wonderQuarter: "rail-station",
    courtFrame: { x, y, angle: angle + (side === 1 ? Math.PI : 0), w: 56, d: 22, entry: offset }
  });
  const segments = tracks.flatMap((path) => path.slice(1).map((p, i) => [...path[i], ...p]));
  let n = 0;
  for (let i = 0; i < trees.length; i += 3) {
    const ax = trees[i], ay = trees[i + 1], r = trees[i + 2], u = (ax - x) * ux + (ay - y) * uy, v = (ay - y) * ux - (ax - x) * uy;
    if (Math.abs(u) < 56 + r && Math.abs(v) < 22 + r) continue;
    if (Math.abs(u) < 3 + r && -side * v >= 22 - r && -side * v <= offset + r) continue;
    if (segments.some(([a, b, c, d]) => ax >= Math.min(a, c) - r - 4 && ax <= Math.max(a, c) + r + 4 && ay >= Math.min(b, d) - r - 4 && ay <= Math.max(b, d) + r + 4 && distPtSeg(ax, ay, a, b, c, d) < r + 3)) continue;
    trees[n++] = ax;
    trees[n++] = ay;
    trees[n++] = r;
  }
  trees.length = n;
  return { ...info, x, y, lot, angle, through: !!exit, tracks, bridges, access: [...at(0, -side * 22), ...at(0, -side * offset)] };
}
function streetCourts(blocks, site, roads, center, radius) {
  const [mx, my] = center, lots = [];
  for (const b of blocks) {
    if (b.kind !== BLOCK_KIND.res || b.role || b.village || b.assembly || b.stronghold || b.estateMember || b.wharfEdge !== void 0 || b.riverFrontage || b.wonderQuarter || b.area < 460) continue;
    const [cx, cy] = centroidOf(b.poly);
    if (Math.hypot(cx - mx, cy - my) > radius * 1.4 || !site.polyDry(b.poly, 1, 4)) continue;
    const parcel = planFrontage(b, 460, 6800, site);
    if (!parcel) continue;
    const { poly: p, edgeCls } = parcel.lot;
    for (let i = 0; i < p.length; i += 2) {
      if (edgeCls[i / 2] === 255) continue;
      const j = (i + 2) % p.length, vx = p[j] - p[i], vy = p[j + 1] - p[i + 1], len = Math.hypot(vx, vy);
      if (len < 17) continue;
      const ux = -vx / len, uy = -vy / len, nx = -uy, ny = ux;
      const fx = p[i] + vx * 0.5, fy = p[i + 1] + vy * 0.5;
      let street, reach = Infinity;
      for (const rd of roads) {
        const [a, b0, c, d] = rd.pts;
        if (rd.bridge || fx < Math.min(a, c) - 24 || fx > Math.max(a, c) + 24 || fy < Math.min(b0, d) - 24 || fy > Math.max(b0, d) + 24) continue;
        const hit = segX(fx, fy, fx + nx * 24, fy + ny * 24, a, b0, c, d);
        if (!hit || hit[0] * 24 >= reach || Math.abs((c - a) * ux + (d - b0) * uy) < Math.hypot(c - a, d - b0) * 0.85) continue;
        street = rd;
        reach = hit[0] * 24;
      }
      if (!street) continue;
      const at = (u, v) => [fx + ux * u - nx * v, fy + uy * u - ny * v];
      const sizes = [[38, 32], [32, 36], [31, 26], [25, 29], [25, 21], [20, 24], [21, 17], [16, 20], [16, 15], [13, 16], [12, 11], [9, 10], [7, 8]];
      for (const [w, d] of sizes) {
        if (w * 2 + 2 > len) continue;
        const rect = [...at(-w, 2), ...at(w, 2), ...at(w, 2 + 2 * d), ...at(-w, 2 + 2 * d)];
        if (!withinLot(p, rect)) continue;
        const [x, y] = at(0, d + 2), dist = Math.hypot(x - mx, y - my);
        const quality = Math.min(1.35, 4 * w * d / 3200) + Math.min(1, 4 * w * d / parcel.lot.area) + (2 - street.cls) * 0.39 + Math.min(0.55, street.w / 28) - dist / radius * 1.35;
        lots.push({
          b,
          parcel,
          street,
          dist,
          quality,
          frame: { x, y, w, d, angle: Math.atan2(uy, ux), entry: d + 2 + reach },
          door: [fx, fy],
          front: [nx, ny],
          axis: [ux, uy]
        });
        break;
      }
    }
  }
  return lots;
}
function planDeepCourts(city, site, blocks, center, radius, labels, roads) {
  const d = city.deep, cave = d.kind === "cave";
  const lots = streetCourts(blocks, site, roads, center, radius), seen = /* @__PURE__ */ new Set();
  const courts = cave ? [["vault", "承顶柱院"], ["cistern", d.heat > 65 ? "热泉浴堂" : "蓄水窟院"], ["beds", "菌种窖"]] : d.aquatic ? [["reef", "珊瑚议庭"], ["beds", d.source === "采贝渔业" ? "采贝行会" : "采藻作坊"]] : [["seal", "穹顶气闸"], ["pump", "调压泵房"], ["beds", d.source === "采贝渔业" ? "采贝行会" : "采藻作坊"]];
  for (const [kind, text] of courts) {
    let pick, quality = -Infinity;
    for (const q of lots) {
      if (seen.has(q.b) || q.b.wonderQuarter) continue;
      const { x, y, w, d: d2 } = q.frame;
      const score = q.quality + Math.min(1.3, w * d2 / 280) + (kind === "beds" ? site.fbil(site.fine.deep.food, x, y) / 155 + q.dist / radius : kind === "pump" || kind === "seal" ? q.dist / radius * 1.7 : -q.dist / radius);
      if (score > quality) {
        pick = q;
        quality = score;
      }
    }
    if (!pick) break;
    seen.add(pick.b);
    const b = commitFrontage(blocks, pick.b, pick.parcel);
    b.courtFrame = pick.frame;
    b.wonderQuarter = "deep-" + kind;
    labels.unshift({ kind: "landmark", text, x: pick.frame.x, y: pick.frame.y, municipal: true, signature: true, deepCourt: kind });
  }
}
function planCityLandmarks(city, site, blocks, center, radius, labels, roads, fort) {
  if (!city.wonderCity && !city.oasis && !city.magicCity && !city.ancientPort && !city.refuge) return;
  const lots = streetCourts(blocks, site, roads, center, radius), used = /* @__PURE__ */ new Set();
  const gates = fort?.gates || [];
  function choose(kind, text, merit) {
    let best = null, score = -Infinity;
    for (const q of lots) {
      if (used.has(q.b)) continue;
      const value = merit(q);
      if (value > score) {
        score = value;
        best = q;
      }
    }
    if (!best) return null;
    used.add(best.b);
    const b = commitFrontage(blocks, best.b, best.parcel);
    b.wonderQuarter = kind;
    b.courtFrame = best.frame;
    const label = { x: best.frame.x, y: best.frame.y, kind: "landmark", text, municipal: true, signature: true };
    if (kind.startsWith("magic-")) {
      b.windColor = city.magicCity.color;
      label.magicKey = kind.slice(6);
      labels.splice(magicLots.length, 0, label);
      magicLots.push(best.frame);
    } else labels.unshift(label);
    return b;
  }
  const magicLots = [];
  const gateFacing = (q) => {
    let bonus = 0;
    for (const g of gates) {
      const dx = g.x - q.door[0], dy = g.y - q.door[1], d = Math.max(1, Math.hypot(dx, dy));
      bonus = Math.max(bonus, (dx * q.front[0] + dy * q.front[1]) / d - Math.abs(dx * q.axis[0] + dy * q.axis[1]) / radius);
    }
    return bonus;
  };
  if (city.refuge) {
    choose("ice-hearth", city.refuge.kind === "monastery" ? "白昼隐修院与炉井" : "暖塔与炉井", (q) => q.quality - q.dist / radius * 2 + Math.min(1, q.frame.w * q.frame.d / 240));
    choose("ice-garden", "融水温室", (q) => q.quality + q.frame.y / radius * (site.input.frame.gy < site.input.key.gridH / 2 ? 1 : -1));
    choose("ice-store", "越冬粮仓", (q) => q.quality + gateFacing(q));
  }
  const magic = city.magicCity;
  if (magic) {
    if (magic.key !== "college") choose("magic-" + magic.key, magic.institution, (q) => {
      const { x, y, w, d } = q.frame;
      let score = q.quality + Math.min(w, d) / 20;
      if (magic.key === "port") score -= Math.min(5, site.fbil(site.fine.wd, x, y) / 55);
      else if (magic.key === "ward") score += gateFacing(q) + q.dist / radius;
      else if (magic.key === "shrine") score += gateFacing(q);
      else if (magic.key === "mine") score += Math.min(1.8, site.slopeAt(x, y) * 12);
      else score -= q.dist / radius * (magic.key === "tower" ? 3 : 1);
      return score;
    });
    const spacing = (q) => {
      if (!magicLots.length) return 0;
      const gap = Math.min(...magicLots.map((f) => Math.hypot(f.x - q.frame.x, f.y - q.frame.y)));
      return gap < Math.max(85, radius * 0.17) ? -Infinity : Math.min(2, 3 * gap / radius);
    };
    const colleges = ["魔法学院", "观风魔法学院", "地脉魔法学院", "符文魔法学院"];
    for (let i = 0; i < magic.colleges; i++) {
      const b = choose("magic-college", colleges[i], (q) => {
        const { w, d } = q.frame;
        return q.quality + Math.min(w, d) / 12 + Math.min(2, w * d / 3500) + spacing(q);
      });
      if (!b) break;
      b.college = i;
    }
    if (magic.workshop) choose(
      magic.workshop === "炼金工坊" ? "magic-alchemy" : "magic-forge",
      magic.workshop,
      (q) => q.quality + Math.min(q.dist / radius, 0.6) + 0.45 * gateFacing(q) + spacing(q)
    );
  }
  if (city.ancientPort) {
    const root = city.ancientPort === "root";
    choose(city.ancientPort + "-port", root ? "根港林货栈" : "海峡引航所", (q) => {
      const { x, y, w, d } = q.frame;
      return q.quality + Math.min(1.3, w * d / 230) - Math.max(0, site.fbil(site.fine.wd, x, y)) / 65 + (root ? -1 : 1) * Math.min(0.75, site.slopeAt(x, y) * 8);
    });
  }
  if (city.oasis) choose("oasis-inn", "商队客栈", (q) => q.quality + 0.45 * gateFacing(q));
  const proto = city.wonderCity?.proto;
  if (!proto || proto === "city-aqueduct") return;
  const names = { "city-gleam": "琉光大庭", "city-round": "环城议事庭", "city-temples": "千塔寺院", "city-mudtower": "高楼坊", "city-cliff": "崖上台院", "city-peak": "山巅圣殿", "city-floating": "云台庭院", "city-lake": "湖心宫", "city-reef": "礁港市集", "city-planned": "中轴礼庭", "city-under": "地下城入口", "city-canal": "水巷会馆" };
  if (!names[proto]) return;
  choose(proto, names[proto], (q) => {
    const { x, y, w, d } = q.frame;
    let score = q.quality + Math.min(1, Math.min(w, d) / 25);
    if (["city-lake", "city-reef", "city-canal"].includes(proto)) score -= Math.min(4, Math.max(0, site.fbil(site.fine.wd, x, y)) / 65);
    else if (proto === "city-cliff" || proto === "city-peak") score += Math.min(1.6, site.slopeAt(x, y) * 10);
    else if (proto === "city-round") score += Math.min(w, d) / Math.max(w, d) - q.dist / radius * 2.8;
    else score += 0.7 * gateFacing(q) - q.dist / radius * 0.65;
    return score;
  });
}
function marketFrontages(g, marketNode, blocks, site, fort, CP, people, labels) {
  const streets = /* @__PURE__ */ new Set();
  if (!g.degree(marketNode) || CP.kind === "pass" || CP.kind === "fort" || ["nomad", "primitive", "tribal"].includes(CP.regime)) return streets;
  const connected = connectedNodes(g, marketNode);
  function frontage(b) {
    const [x, y] = centroidOf(b.poly), [l, t, r, u] = b.bbox;
    let best = null;
    for (const e of g.edgesNear(l - 24, t - 24, r + 24, u + 24)) {
      const a = g.ea[e], z = g.eb[e];
      if (!g.alive[e] || g.ebridge[e] || !connected.has(a)) continue;
      const ax = g.x[a], ay = g.y[a], bx = g.x[z], by = g.y[z];
      if (distPolySeg(b.poly, ax, ay, bx, by) > g.ew[e] * 0.5 + (b.suburb ? 10 : 5)) continue;
      const d = distPtSeg(x, y, ax, ay, bx, by);
      const score = d + g.ecls[e] * 15;
      if (!best || score < best.score) best = { e, a, z, x, y, score };
    }
    return best;
  }
  const shops = [], markets = [];
  for (const b of blocks) {
    if (b.kind === BLOCK_KIND.market) {
      const f = frontage(b);
      if (f) markets.push(f);
    } else if (b.kind === BLOCK_KIND.res && (!b.village || b.suburb) && !b.role && !b.estateMember && !b.riverFrontage && !b.courtFrame && !b.daughterCity) {
      const f = frontage(b);
      if (f) shops.push({ ...f, b });
    }
  }
  const limit = Math.min(3, Math.floor(people / 20500), Math.floor(shops.length / 65));
  if (limit > 0 && markets.length) {
    const candidates = [];
    for (const f of shops) {
      const { b, x, y, a, z, e } = f;
      if (b.village || b.area < 940 || b.density < 0.34 || g.ecls[e] > 1 || site.slopeAt(x, y) > 0.095) continue;
      const crossing = [a, z].some((n) => g.adj[n].some((i) => g.alive[i] && g.ebridge[i]));
      const gate = fort?.gates?.some((gt) => Math.hypot(x - gt.x, y - gt.y) < 145);
      const crowd = g.degree(a) + g.degree(z);
      if (!crossing && !gate && crowd < 6) continue;
      f.rank = b.density + crowd * 0.17 + (crossing ? 0.9 : 0) + (gate ? 0.68 : 0) - g.ecls[e] * 0.24;
      candidates.push(f);
    }
    let count = 0;
    for (const { b } of candidates.sort((a, b2) => b2.rank - a.rank || a.b.id - b2.b.id)) {
      const parcel = planFrontage(b, 440, 1850, site);
      if (!parcel) continue;
      const f = frontage(parcel.lot);
      if (!f || g.ecls[f.e] > 1 || markets.some((m) => Math.hypot(m.x - f.x, m.y - f.y) < 380)) continue;
      const market = commitFrontage(blocks, b, parcel);
      market.kind = BLOCK_KIND.market;
      market.localMarket = true;
      markets.push(f);
      const dx = f.x - g.x[marketNode], dy = f.y - g.y[marketNode];
      const direction = Math.abs(dx) > Math.abs(dy) ? dx > 0 ? "东" : "西" : dy > 0 ? "南" : "北";
      let name = direction + "市";
      for (let n = 2; labels.some((l) => l.text === name); n++) name = direction + (["二", "三", "四"][n - 2] || n) + "市";
      labels.push({ kind: "landmark", text: name, x: f.x, y: f.y, municipal: true });
      if (++count >= limit) break;
    }
  }
  const dist = new Float64Array(g.nodeCount).fill(Infinity), heap = lfHeap(2 * g.ea.length + g.nodeCount + 1);
  const seed = (n, d) => {
    if (d < dist[n]) {
      dist[n] = d;
      heap.push(n, d);
    }
  };
  for (const m of markets) {
    streets.add(m.e);
    seed(m.a, 0);
    seed(m.z, 0);
  }
  if (!markets.length) seed(marketNode, 0);
  for (const gt of fort?.gates || []) {
    const n = g.nearestNode(gt.x, gt.y, 26);
    if (n >= 0 && connected.has(n)) seed(n, 50);
  }
  while (heap.size()) {
    const d = heap.topV(), n = heap.pop();
    if (d !== dist[n]) continue;
    for (const e of g.adj[n]) {
      if (!g.alive[e]) continue;
      const z = g.other(e, n);
      const nd = d + Math.hypot(g.x[z] - g.x[n], g.y[z] - g.y[n]) * (1 + 0.23 * g.ecls[e]);
      if (nd < 175) seed(z, nd);
    }
  }
  for (const { b, e, a, z } of shops) {
    if (b.kind !== BLOCK_KIND.res || g.ecls[e] > 1) continue;
    const d = Math.min(dist[a], dist[z]);
    if (d < 175) b.trade = 1 - d / 175;
    if (d < 72 && !g.ebridge[e]) streets.add(e);
  }
  return streets;
}
function addRootWalks(site, roads) {
  if (!site.fine?.ancient?.fibers) return;
  const walks = site.fine.ancient.fibers.walks = [], read = site.rootAt.bind(site);
  for (const road of roads) if (!road.bridge) self.TreeGround.walks(walks, read, ...road.pts, road.w);
}
function buildSkeleton(input, want, variant) {
  want ||= {};
  if (input.city.treeCity) return buildSiteSkeleton(input, want, variant, "city", { proto: "tree-hollow", roadPolicy: "city" });
  if (input.city.workSite) return buildSiteSkeleton(input, want, variant, "work", input.city.workSite);
  if (input.city.naturalSite) return buildSiteSkeleton(input, want, variant, "natural", input.city.naturalSite);
  if (input.city.heritage?.proto) return buildSiteSkeleton(input, want, variant, "heritage", input.city.heritage);
  if (input.city.wonderSite) return buildSiteSkeleton(input, want, variant, "wonder", input.city.wonderSite);
  const T = {};
  let t = now();
  const lap = (k) => {
    const t2 = now();
    T[k] = +(t2 - t).toFixed(1);
    t = t2;
  };
  if (!input.fine) input = shapeLand(input, want);
  const offshore = (input.city.wonders || []).find((w) => w.proto === "fort-sea");
  if (offshore) input.fortIslet = fortIslet(input, offshore);
  if (input.city.oasis) refineSiteTerrain(input, { proto: "city-oasis", heading: input.city.oasis.heading });
  if (["city-canal", "city-lake", "city-reef"].includes(input.city.wonderCity?.proto)) shapeWonderBank(input, input.city.wonderCity.proto, variant);
  if (["city-cliff", "city-peak"].includes(input.city.wonderCity?.proto)) shapeHighCity(input, input.city.wonderCity.proto);
  lap("landform");
  const { site, stats: an } = analyse(input);
  const auto = autoAxes(input, an, want);
  if (input.landform) {
    auto.axes.terrain = input.landform.kind;
    auto.why.terrain = input.landform.notes[input.landform.notes.length - 1];
  }
  const axes = resolveAxes(want, auto.axes, input);
  const fortEnv = self.TownFortCourts.environments[input.city.fort?.environment];
  if (fortEnv && (!want.material || want.material === "auto")) {
    axes.material = fortEnv.material;
    auto.why.material = MATERIALS[axes.material].label + "，按关塞所在的地貌取材";
  }
  const p = resolveParams(axes, input, variant);
  const R = rng(p.seed), nz = noise2(hash32(p.seed, "field")), notes = [...input.derived, ...input.landform ? input.landform.notes.slice(0, -1) : []];
  notes.push(`文化：${auto.why.culture}`, `材料：${auto.why.material}`, `地形：${auto.why.terrain}`);
  lap("site");
  const n = site.n, cell = site.cell, half = site.half, N = n * n;
  const CP = resolveCity(input, want, axes, p, site, rng(hash32(p.seed, "city")));
  const CPauto = resolveCity(input, { ...want, kind: "auto", plan: "auto" }, axes, p, site, rng(hash32(p.seed, "city")));
  planParams(p, CP);
  const small = CP.smallScale;
  p.smallScale = small;
  if (small) {
    p.wArterial *= 1 - 0.28 * small;
    p.wStreet *= 1 - 0.3 * small;
    p.wLane *= 1 - 0.22 * small;
    p.blockLen *= 1 + 0.23 * small;
    p.lotFront *= 1 + 0.13 * small;
    p.branchProb *= 1 - 0.49 * small;
    p.continueProb *= 1 - 0.24 * small;
    p.plans.detached *= 1 + small;
    p.storeys[0] = 1;
    p.storeys[1] = Math.max(2, Math.round(p.storeys[1] * (1 - 0.36 * small)));
    p.builtArea *= 1 - 0.11 * small;
  }
  if (input.city.refuge && !input.city.fort) {
    p.builtArea += 3 * 8e3;
    p.blockLen *= 0.84;
    p.blockDepth *= 0.84;
    if (input.city.population >= 200) p.extraStoreys++;
  }
  if (input.spring) {
    p.palette = ["#b68b60", "#d3ab78", "#b78251", "#c69969", "#d4b78c", "#ab7454"];
    p.roof = "flat";
    p.wArterial *= 0.7;
    p.wStreet *= 0.75;
    p.wLane *= 0.84;
    p.blockLen *= 0.83;
    p.blockDepth *= 0.84;
  }
  if (input.city.ancientPort && input.city.population < 500) {
    p.builtArea = Math.max(8800, p.builtArea);
    p.blockLen *= 0.84;
    p.blockDepth *= 0.84;
  }
  if (site.fine?.ancient) {
    p.contourWeight *= 1.55;
    if (site.fine.ancient.forest) {
      p.gridWeight *= 0.75;
      p.wLane *= 0.86;
    } else p.shoreWeight *= 1.38;
  }
  if (input.city.formerCapital) {
    p.wArterial *= 1.42;
    p.wStreet *= 1.08;
  }
  if (input.city.deep) {
    const d = input.city.deep, cave = d.kind === "cave";
    p.palette = cave ? ["#c58854", "#96674e", "#a88265", "#c4a07d", "#ac7a59", "#7a5851"] : ["#609fa9", "#658699", "#cfb17e", "#87b4bd", "#56969c", "#d7876d"];
    p.contourWeight *= cave ? 1.65 : 1.1;
    p.radialWeight *= cave ? 0.64 : 1.65;
    p.gridWeight *= cave ? 0.4 : 0.82;
    p.wArterial *= cave ? 0.78 : 1.23;
    p.wLane *= cave ? 0.76 : 1.15;
    p.jitter *= cave ? 1.46 : 0.65;
  }
  const magicKind = input.city.magicCity?.key;
  const form = magicKind === "cloud" ? "city-floating" : input.city.wonderCity?.proto;
  if (magicKind === "cloud") p.skyIsland = true;
  if (magicKind === "ward") p.wardColor = input.city.magicCity.color;
  if (magicKind && !input.city.wonderCity && (!want.plan || want.plan === "auto")) {
    if (magicKind === "shrine") p.wArterial *= 1.8;
    if (magicKind === "college") {
      p.blockLen *= 1.24;
      p.blockDepth *= 1.22;
    }
    if (magicKind === "tower") {
      p.radialWeight *= 1.4;
      p.jitter *= 0.72;
    }
    if (magicKind === "mine") p.contourWeight *= 1.5;
    if (magicKind === "port") p.wStreet *= 1.18;
    if (magicKind === "veil") {
      p.wLane *= 0.8;
      p.patchScale *= 0.74;
    }
  }
  if (form) {
    p.wonderCityForm = form;
    if (form === "city-canal") {
      p.floodBand = Math.min(p.floodBand, 7);
      p.wArterial *= 0.65;
      p.wStreet *= 0.78;
      p.wLane *= 0.8;
    }
    if (form === "city-floating") p.palette = ["#7e9897", "#91aaa4", "#a2b4a7", "#708882", "#adb9ab", "#b9a974"];
    if (form === "city-gleam") p.palette = ["#b29652", "#c9b580", "#eee2c0", "#a98c45", "#d4c39b", "#a5b7a6"];
    if (form === "city-temples") p.palette = ["#b36b47", "#bb7d4c", "#805140", "#b55538", "#d4b282", "#8f5735"];
    if (form === "city-round") p.palette = ["#a97352", "#c29565", "#8d6749", "#bc955b", "#8e6452", "#d2b985"];
    if (form === "city-mudtower") p.palette = ["#a0714e", "#b58860", "#b89367", "#936647", "#c5a477", "#bd9472"];
    const broad = ["city-planned", "city-gleam", "city-round", "city-temples", "city-floating"].includes(form);
    p.wArterial *= broad ? 1.85 : 1.27;
    p.blockLen *= form === "city-planned" ? 1.62 : broad ? 1.22 : 0.92;
    p.blockDepth *= form === "city-planned" ? 1.38 : broad ? 1.12 : 0.95;
    if (form === "city-mudtower") {
      p.wLane *= 0.78;
      p.wStreet *= 0.85;
    }
    if (form === "city-peak" || form === "city-cliff") {
      p.contourWeight *= 1.8;
      p.maxSlope *= 1.22;
    }
  }
  p.regime = CP.regime || null;
  if (p.regime === "nomad" || p.regime === "primitive" || p.regime === "tribal") {
    p.builtArea *= p.regime === "nomad" ? 1.7 : 1.35;
    p.blockLen *= 1.25;
    p.blockDepth *= 1.25;
    p.jitter = Math.max(p.jitter, 0.4);
    p.wArterial *= 0.72;
    p.wStreet *= 0.7;
    p.wLane *= 0.8;
  }
  if (CP.kind === "fort" || CP.kind === "pass") {
    const garrison = input.city.fort;
    p.garrison = Math.max(0, garrison?.guards ?? input.city.population);
    p.capacity = Math.max(p.garrison, garrison?.capacity ?? p.garrison);
    const areaPerGuard = CP.kind === "pass" ? 23 : 38;
    p.builtArea = Math.min(site.half * site.half * 0.5, Math.max(CP.kind === "pass" ? 7800 + p.capacity * 7 : 2300, 2300 + p.capacity * areaPerGuard));
    if (CP.kind === "pass") {
      p.routeGate = garrison?.siteType === "route-gate";
      p.wArterial = Math.min(p.wArterial, 5 + Math.min(5, p.capacity / 280));
      p.wStreet = Math.min(p.wStreet, 3.6 + Math.min(3, p.capacity / 650));
    }
    p.maxSlope *= 1.7;
    p.blockLen *= 0.6;
    p.blockDepth *= 0.6;
  }
  notes.push(`类型：${CITY_KIND_LABEL[CP.kind]} · 形制：${CITY_PLAN_LABEL[CP.plan]} · 城防：${WALL_LABEL[CP.wall]}${input.city.lib && input.city.lib.plan && (!want.culture || want.culture === "auto") ? "（按文化库「" + (input.city.lib.label || input.city.lib.id) + "」的城市规划）" : ""}`);
  if (CP.kind !== "fort" && CP.kind !== "pass") {
    const slopes = [], reach = /port/.test(input.city.type || "") ? half * 0.8 : Math.min(half * 0.85, Math.sqrt(p.builtArea / Math.PI) * 2.6 + 450);
    for (let k = 0; k < N; k++) {
      const i = k % n, j = k / n | 0;
      if (i < 2 || j < 2 || i > n - 3 || j > n - 3 || site.land[k] <= 0 || site.riverD[k] < 6 || site.shoreD[k] < p.shoreBuffer * 0.6) continue;
      const x = site.X(i), y = site.Y(j);
      if (Math.hypot(x, y) > reach || site.snowAt(x, y)) continue;
      slopes.push(site.slope[k]);
    }
    slopes.sort((a, b) => a - b);
    const need = Math.ceil(p.builtArea * 1.6 / (cell * cell));
    const sNeed = slopes.length ? slopes[Math.min(slopes.length - 1, need)] : Infinity;
    if (sNeed > p.maxSlope) {
      const s0 = p.maxSlope;
      p.maxSlope = Math.min(0.55, sNeed * 1.05);
      p.terraces = true;
      p.slopeCost = Math.min(p.slopeCost, 3);
      notes.push(`山城：城址平缓地不够，房屋顺坡筑在台地上（可建坡度 ${Math.round(s0 * 100)}% → ${Math.round(p.maxSlope * 100)}%）。`);
    }
  }
  const builtR = Math.sqrt(p.builtArea / Math.PI);
  const climateCosts = settlementCosts(site, builtR);
  const island = settlementIsland(site, p.maxSlope);
  site.cityIsland = island?.mask;
  const onCreek = (x, y) => site.fine?.cd && site.fbil(site.fine.cd, x, y) < p.wArterial / 2 + 7;
  let M = island ? [site.X(island.anchor % n), site.Y(Math.floor(island.anchor / n))] : [0, 0];
  {
    let best = Infinity;
    let hasRiver = false;
    for (let k = 0; k < N; k += 7) if (site.riverD[k] < 0 && site.land[k] > 0) {
      hasRiver = true;
      break;
    }
    const riverCity = hasRiver && !/port/.test(input.city.type || "") && (input.city.type === "river-city" || axes.terrain === "river" || axes.terrain === "estuary") && CP.kind !== "fort" && CP.kind !== "pass";
    const baseRadius = /port/.test(input.city.type || "") ? half * 0.7 : riverCity ? Math.min(half * 0.5, builtR * 1.1 + 700) : Math.min(450, Math.max(150, builtR * 0.5));
    const r = site.landscape.oasis ? Math.max(baseRadius, Math.min(half * 0.55, builtR * 0.7 + 650)) : baseRadius;
    const nearWater = (k) => Math.min(site.shoreD[k], Math.max(0, site.riverD[k]));
    const rWant = 70 + builtR * 0.1;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, x = site.X(i), y = site.Y(j), d = Math.hypot(x, y);
      if (d > r || island && !island.mask[k] || site.land[k] <= 0 || site.riverD[k] < p.floodBand || site.snowAt(x, y) || onCreek(x, y)) continue;
      let s = d / r + site.slope[k] * 10 + (climateCosts ? 2.4 * climateCosts[k] : 0);
      if (site.shoreD[k] < p.shoreBuffer * 2) s += 2;
      if (riverCity) s += Math.abs(Math.min(Math.max(0, site.riverD[k]), 4e3) - rWant) / 320;
      else if (axes.terrain === "river" || axes.terrain === "estuary") {
        const w = nearWater(k);
        if (w < 900) s += Math.abs(w - 110) / 400;
      }
      if (/port/.test(input.city.type || "")) s += Math.abs(Math.min(site.shoreD[k], 6e3) - 160) / 450;
      if (s < best) {
        best = s;
        M = [x, y];
      }
    }
  }
  let dryN = 0;
  for (let dy = -300; dy <= 300; dy += 60) for (let dx = -300; dx <= 300; dx += 60) if (!site.wet(M[0] + dx, M[1] + dy, 10)) dryN++;
  if (site.snowAt(M[0], M[1]) || site.wet(M[0], M[1], 30) || onCreek(...M) || site.slopeAt(M[0], M[1]) > p.maxSlope || dryN < 80) {
    let bd = Infinity;
    const roomR = Math.min(450, Math.max(250, builtR * 0.5));
    for (let j = 3; j < n - 3; j += 2) for (let i = 3; i < n - 3; i += 2) {
      const x = site.X(i), y = site.Y(j), k = j * n + i;
      if (island && !island.mask[k] || site.land[k] <= 0 || site.snowAt(x, y) || site.wet(x, y, 40) || onCreek(x, y) || site.slope[k] > p.maxSlope * 1.2) continue;
      if (Math.abs(x) > half - roomR || Math.abs(y) > half - roomR) continue;
      let dry3 = 0;
      for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (!site.wet(x + dx * roomR / 4, y + dy * roomR / 4, 5)) dry3++;
      if (dry3 < 61) continue;
      const d = Math.hypot(x, y) + site.slope[k] * 3e3 + (climateCosts ? roomR * 2.4 * climateCosts[k] : 0);
      if (d < bd) {
        bd = d;
        M = [x, y];
      }
    }
    if (bd < Infinity) notes.push("城心移到附近雪线以下的干爽缓地。");
  }
  if (CP.kind !== "fort" && CP.kind !== "pass") {
    const ok = new Float64Array((n + 1) * (n + 1)), port = /port/.test(input.city.type || "");
    for (let j = 0; j < n; j++) {
      let row = 0;
      for (let i = 0; i < n; i++) {
        const k = j * n + i;
        if (!(island && !island.mask[k]) && site.land[k] > 0 && site.riverD[k] >= Math.max(6, p.floodBand * 0.5) && site.shoreD[k] >= p.shoreBuffer * 0.6 && site.slope[k] <= p.maxSlope && !site.snowAt(site.X(i), site.Y(j))) row++;
        ok[(j + 1) * (n + 1) + i + 1] = ok[j * (n + 1) + i + 1] + row;
      }
    }
    const rr = Math.max(3, Math.round(builtR * 1.15 / cell)), need = p.builtArea * 1.22 / (cell * cell);
    const okAt = (i, j) => ok[(j + 1) * (n + 1) + i + 1] - ok[j * (n + 1) + i + 1] - ok[(j + 1) * (n + 1) + i] + ok[j * (n + 1) + i] > 0;
    const comp = new Int32Array(N).fill(-1), compN = [];
    for (let k0 = 0; k0 < N; k0++) {
      if (comp[k0] >= 0 || !okAt(k0 % n, k0 / n | 0)) continue;
      const id = compN.length, st = [k0];
      comp[k0] = id;
      let cnt2 = 0;
      while (st.length) {
        const k = st.pop(), i = k % n, j = k / n | 0;
        cnt2++;
        for (const q of [i > 0 ? k - 1 : -1, i + 1 < n ? k + 1 : -1, j > 0 ? k - n : -1, j + 1 < n ? k + n : -1]) if (q >= 0 && comp[q] < 0 && okAt(q % n, q / n | 0)) {
          comp[q] = id;
          st.push(q);
        }
      }
      compN.push(cnt2);
    }
    const room = (i, j) => {
      const c0 = comp[j * n + i];
      if (c0 < 0) return 0;
      const i0 = Math.max(0, i - rr), j0 = Math.max(0, j - rr), i1 = Math.min(n, i + rr + 1), j1 = Math.min(n, j + rr + 1);
      const available = ok[j1 * (n + 1) + i1] - ok[j0 * (n + 1) + i1] - ok[j1 * (n + 1) + i0] + ok[j0 * (n + 1) + i0];
      return input.navigation ? available : Math.min(compN[c0], available);
    };
    if (form === "city-canal" && input.wonderCitySeat) {
      const [tx, ty] = input.wonderCitySeat;
      let bestCost = Infinity;
      for (let j = 2; j < n - 2; j++) for (let i = 2; i < n - 2; i++) {
        const k = j * n + i, capacity = room(i, j) / need;
        if (capacity < 0.48) continue;
        const x = site.X(i), y = site.Y(j), distance = Math.hypot(x - tx, y - ty);
        if (distance > builtR * 1.6 || site.wet(x, y, Math.max(25, p.floodBand))) continue;
        const cost = distance / builtR + 2.4 * Math.max(0, 0.81 - capacity) + site.slope[k] * 3;
        if (cost < bestCost) {
          bestCost = cost;
          M = [x, y];
        }
      }
    }
    const mi = Math.max(0, Math.min(n - 1, Math.round((M[0] - site.X(0)) / cell))), mj = Math.max(0, Math.min(n - 1, Math.round((M[1] - site.Y(0)) / cell)));
    let have = 0;
    {
      let c0 = comp[mj * n + mi];
      if (c0 < 0) {
        let bd = Infinity;
        for (let j = Math.max(0, mj - 4); j <= Math.min(n - 1, mj + 4); j++) for (let i = Math.max(0, mi - 4); i <= Math.min(n - 1, mi + 4); i++) {
          const d = (i - mi) ** 2 + (j - mj) ** 2;
          if (comp[j * n + i] >= 0 && d < bd) {
            bd = d;
            c0 = comp[j * n + i];
          }
        }
      }
      if (c0 >= 0) {
        for (let j = Math.max(0, mj - rr); j <= Math.min(n - 1, mj + rr); j++) for (let i = Math.max(0, mi - rr); i <= Math.min(n - 1, mi + rr); i++) if (comp[j * n + i] === c0) have++;
      }
    }
    if (!input.navigation && have < need * 0.4) {
      let best = null;
      for (let j = 2; j < n - 2; j++) for (let i = 2; i < n - 2; i++) {
        const k = j * n + i;
        if (comp[k] < 0) continue;
        const x = site.X(i), y = site.Y(j), fill = Math.min(1, room(i, j) / need);
        let sc = fill * 6 - Math.hypot(x - M[0], y - M[1]) / half - site.slope[k] * 4 - (climateCosts ? climateCosts[k] : 0);
        if (port) sc -= Math.max(0, Math.min(site.shoreD[k], 4e3) - builtR - 200) / 900;
        if (!best || sc > best.sc) best = { sc, x, y, fill };
      }
      if (best && best.fill > have / need + 0.25 && Math.hypot(best.x - M[0], best.y - M[1]) > cell * 3) {
        notes.push(`城心移到可建地较完整的一片缓地（向${Math.abs(best.x - M[0]) > Math.abs(best.y - M[1]) ? best.x > M[0] ? "东" : "西" : best.y > M[1] ? "南" : "北"}挪了 ${Math.round(Math.hypot(best.x - M[0], best.y - M[1]))} 米）。`);
        M = [best.x, best.y];
      }
    }
  }
  if (form === "city-round" && !want.center) {
    const target = 0.91 * builtR;
    let best = -Infinity, proposed = M;
    for (let j = 2; j < n - 2; j++) for (let i = 2; i < n - 2; i++) {
      const x = site.X(i), y = site.Y(j);
      const d = Math.hypot(x - M[0], y - M[1]);
      if (d > builtR * 0.9 || site.slopeAt(x, y) > 0.18 || site.wet(x, y, 18)) continue;
      const radius = Math.min(target, site.fbil(site.fine.wd, x, y), half * 0.92 - Math.max(Math.abs(x), Math.abs(y)));
      const score = radius - d * 0.29;
      if (score > best) {
        best = score;
        proposed = [x, y];
      }
    }
    M = proposed;
  }
  if (input.wonderCitySeat && !site.snowAt(...input.wonderCitySeat) && !site.wet(...input.wonderCitySeat, 14))
    M = input.wonderCitySeat.slice();
  if (site.fine?.ancient?.forest && site.rootAt(...M) > 25) {
    const [ox, oy] = M;
    let best = Infinity;
    for (let k = 0; k < N; k++) {
      const x = site.X(k % n), y = site.Y(k / n | 0), d = Math.hypot(x - ox, y - oy);
      if (d >= best || site.rootAt(x, y) > 12 || site.wet(x, y, 22) || onCreek(x, y) || site.slope[k] > p.maxSlope || site.snowAt(x, y) || island && !island.mask[k]) continue;
      const cost = d + site.slope[k] * 310;
      if (cost < best) {
        M = [x, y];
        best = cost;
      }
    }
  }
  if (input.city.refuge) site.hearth = M;
  if (CP.kind === "fort" || CP.kind === "pass") M = pickStrongSite(site, CP, M, input, p);
  const bridgeWonder = input.city.wonders?.find((w) => self.DataWonders.PROTO_BY_ID[w.proto]?.urbanSlot === "bridge");
  if (bridgeWonder) p.maxBridgeSpan = Math.max(p.maxBridgeSpan, bridgeWonder.size.w);
  const costB = buildCost(site, p, true);
  if (CP.kind !== "fort" && CP.kind !== "pass" && site.rivers.length && (input.navigation || input.city.population > 9e3 || R() < 0.4)) {
    const ws = [], cells = [];
    for (let k = 0; k < N; k++) if (site.riverD[k] < 0 && site.land[k] > 0) {
      const x = site.X(k % n), y = site.Y(k / n | 0);
      if (Math.hypot(x - M[0], y - M[1]) > builtR * 1.5 + 300) continue;
      const w = site.riverWidthAt(x, y);
      ws.push(w);
      cells.push(k);
    }
    ws.sort((a, b) => a - b);
    const wTyp = ws.length ? ws[ws.length >> 1] : Infinity;
    if (form === "city-canal" && input.wonderCanalSpan) {
      p.maxBridgeSpan = Math.max(p.maxBridgeSpan, input.wonderCanalSpan);
      for (const k of cells) {
        const w = site.riverWidthAt(site.X(k % n), site.Y(Math.floor(k / n)));
        if (w > 0 && w <= p.maxBridgeSpan) {
          costB[k] = 5 + w * 0.06;
          CP.cross = true;
          CP.crossW = input.wonderCanalSpan / 1.35;
        }
      }
    }
    if (!input.navigation && wTyp <= p.maxBridgeSpan * 0.8) {
      p.maxBridgeSpan = Math.max(p.maxBridgeSpan, wTyp * 1.6);
      for (const k of cells) {
        const width = site.riverWidthAt(site.X(k % n), site.Y(k / n | 0));
        if (width <= 0 || width > p.maxBridgeSpan) continue;
        costB[k] = 5 + width * 0.06;
        CP.cross = true;
        CP.crossW = wTyp;
      }
    }
  }
  if (!CP.cross && site.rivers.length) {
    for (let k = 0; k < N; k++) if (site.riverD[k] < cell * 0.35 && site.land[k] > 0) costB[k] = Infinity;
  }
  if (site.maxRiverW > 0 && site.maxRiverW <= 46) p.floodBand = Math.min(p.floodBand, 9);
  {
    const nzU = noise2(hash32(p.seed, "urban-shape")), sc = Math.max(260, builtR * 0.95), roadM = new Uint8Array(N);
    for (const r of input.roads) for (let i = 2; i < r.pts.length; i += 2) rasterLine(roadM, n, cell, half, r.pts[i - 2], r.pts[i - 1], r.pts[i], r.pts[i + 1], cell * 0.6, 1);
    const dRoad = lfDist(roadM, n, n, cell), rl = 90 + builtR * 0.14;
    for (let k = 0; k < N; k++) {
      if (island && !island.mask[k]) costB[k] = Infinity;
      if (!isFinite(costB[k])) continue;
      if (climateCosts) costB[k] *= 1 + climateCosts[k];
      const x = site.X(k % n), y = site.Y(k / n | 0);
      costB[k] *= Math.max(0.5, 1 + 0.3 * nzU(x / sc, y / sc) + 0.15 * nzU(x / (sc * 0.42) + 7.1, y / (sc * 0.42) - 3.3) - 0.24 * Math.exp(-dRoad[k] / rl));
    }
  }
  const dist = dijkstra(n, costB, [site.idx(M[0], M[1])].filter((k) => k >= 0));
  {
    const SR = rng(hash32(p.seed, "outline"));
    let a1 = SR() * Math.PI;
    if (input.roads.length) {
      const r0 = input.roads[0].pts;
      let bi = 2, bd = Infinity;
      for (let i = 2; i < r0.length; i += 2) {
        const d = Math.hypot((r0[i] + r0[i - 2]) / 2 - M[0], (r0[i + 1] + r0[i - 1]) / 2 - M[1]);
        if (d < bd) {
          bd = d;
          bi = i;
        }
      }
      a1 = Math.atan2(r0[bi + 1] - r0[bi - 1], r0[bi] - r0[bi - 2]);
    }
    const e1 = 0.07 + 0.13 * SR() + (input.roads.length ? small * 0.245 : 0), e2 = 0.04 + 0.07 * SR(), e3 = 0.02 + 0.04 * SR(), a2 = SR() * 6.2832, a3 = SR() * 6.2832;
    for (let k = 0; k < N; k++) {
      if (!isFinite(dist[k])) continue;
      const th = Math.atan2(site.Y(k / n | 0) - M[1], site.X(k % n) - M[0]);
      dist[k] *= 1 - e1 * Math.cos(2 * (th - a1)) + e2 * Math.cos(3 * th + a2) + e3 * Math.cos(5 * th + a3);
    }
  }
  const urbanRaw = new Float32Array(N);
  {
    const cand = [];
    for (let k = 0; k < N; k++) {
      const i = k % n, j = k / n | 0;
      if (i < 2 || j < 2 || i > n - 3 || j > n - 3) continue;
      if (site.land[k] <= 0 || site.riverD[k] < Math.max(6, p.floodBand * 0.5) || site.shoreD[k] < p.shoreBuffer * 0.6 || site.slope[k] > p.maxSlope || !isFinite(dist[k])) continue;
      cand.push(k);
    }
    cand.sort((a, b) => dist[a] - dist[b] || a - b);
    const target = p.builtArea * 1.22;
    const reachMax = builtR * 2.1 + 250;
    let acc = 0;
    for (const k of cand) {
      if (acc >= target || dist[k] > reachMax) break;
      urbanRaw[k] = 1;
      acc += cell * cell;
    }
    if (acc < target * 0.8) {
      const f = target / Math.max(acc, target * 0.25);
      p.builtArea = Math.max(Math.min(p.builtArea, 4e4), acc / 1.22);
      p.storeys = [p.storeys[0] + (f > 1.6 ? 1 : 0), p.storeys[1] + (f > 1.25 ? 1 : 0) + (f > 2.2 ? 1 : 0)];
      p.coverage = Math.min(0.85, p.coverage * Math.min(1.3, Math.sqrt(f)));
      notes.push(`用地：城址可建地只有所需的 ${Math.round(100 / f)}%，人口挤在更密、更高的房子里。`);
    }
  }
  const farComps = [];
  let allowMask = null, mainMask = null, urbanComponents = null;
  {
    const comp = new Int32Array(N).fill(-1), sizes = [], reps = [];
    for (let k0 = 0; k0 < N; k0++) {
      if (!urbanRaw[k0] || comp[k0] >= 0) continue;
      const id = sizes.length, st = [k0];
      comp[k0] = id;
      let cnt2 = 0;
      while (st.length) {
        const k = st.pop();
        cnt2++;
        const i = k % n, j = k / n | 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const ii = i + di, jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
          const q = jj * n + ii;
          if (urbanRaw[q] && comp[q] < 0) {
            comp[q] = id;
            st.push(q);
          }
        }
      }
      sizes.push(cnt2);
      reps.push(k0);
    }
    const mkk = site.idx(M[0], M[1]);
    let main = mkk >= 0 && comp[mkk] >= 0 ? comp[mkk] : sizes.indexOf(Math.max(...sizes, 0));
    if (main < 0 && sizes.length) main = 0;
    urbanComponents = { ids: comp, main, sizes };
    const tot = sizes.reduce((a, b) => a + b, 0);
    const keepC = new Uint8Array(sizes.length);
    if (main >= 0) keepC[main] = 1;
    for (let c2 = 0; c2 < sizes.length; c2++) {
      if (c2 === main || input.navigation && sizes[c2] >= 3) continue;
      if (CP.cross && sizes[c2] >= tot * 0.1) {
        keepC[c2] = 1;
        let bk = -1, bd = Infinity;
        for (let k = 0; k < N; k++) if (comp[k] === c2) {
          const d = Math.hypot(site.X(k % n) - M[0], site.Y(k / n | 0) - M[1]);
          if (d < bd) {
            bd = d;
            bk = k;
          }
        }
        if (bk >= 0) farComps.push(bk);
      } else if (sizes[c2] < tot * 0.1 || CP.cross) {
        for (let k = 0; k < N; k++) if (comp[k] === c2) urbanRaw[k] = 0;
      }
    }
    const dil = (pred, r) => {
      const src = new Uint8Array(N);
      for (let k = 0; k < N; k++) src[k] = pred(k) ? 1 : 0;
      const d = lfDist(src, n, n, cell), o = new Uint8Array(N);
      for (let k = 0; k < N; k++) o[k] = d[k] <= r ? 1 : 0;
      return o;
    };
    if (main >= 0) mainMask = dil((k) => comp[k] === main && urbanRaw[k], cell * 2.5);
    if (CP.cross) {
      allowMask = dil((k) => urbanRaw[k] > 0, cell * 3);
      for (let k = 0; k < N; k++) if (site.riverD[k] < 8 && site.land[k] > 0) allowMask[k] = 1;
    }
    if (!farComps.length) CP.cross = false;
  }
  const urban = blur(blur(urbanRaw, n), n);
  if (input.navigation) {
    const { center: [cx, cy], radius } = input.navigation;
    const rough = noise2(hash32(p.seed, "canal-wards"));
    for (let k = 0; k < N; k++) {
      const x = site.X(k % n), y = site.Y(k / n | 0);
      if (site.slope[k] > 0.35 || site.snowAt(x, y)) continue;
      const dist2 = Math.hypot(x - cx, y - cy) / radius + 0.13 * rough(x / 260, y / 260);
      const amt = 1 - lfStep(0.76, 1.39, dist2);
      urban[k] = Math.max(urban[k], amt * 0.93);
    }
  }
  const urbanAt = (x, y) => site.bil(urban, x, y);
  let axisAng = 0;
  {
    const rv = site.rivers.reduce((a, b) => b.length > (a ? a.length : 0) ? b : a, null);
    if (rv && rv.length >= 6) axisAng = Math.atan2(rv[rv.length - 2] - rv[1], rv[rv.length - 3] - rv[0]);
    else if (input.roads.length) {
      const r0 = input.roads[0].pts;
      axisAng = Math.atan2(r0[r0.length - 1] - r0[1], r0[r0.length - 2] - r0[0]);
    }
    axisAng = (axisAng % (Math.PI / 2) + Math.PI / 2) % (Math.PI / 2);
    if (axisAng > Math.PI / 4) axisAng -= Math.PI / 2;
  }
  const plan0 = CP.plan;
  let fort = CP.regime === "nomad" ? null : buildFort({ site, p, CP, M, dist, R, input, half, axisAng, allowMask, urban });
  if (CP.plan !== plan0) planParams(p, CP);
  for (const t2 of CP.notes) notes.push(t2);
  CP.notes.length = 0;
  const fixedFortApproach = !!(fort?.frame || fort?.stronghold);
  const outerDefenses = fort?.wall === "rect" || fort?.stronghold || fort?.passPlan ? fort.mask.slice() : [];
  if (fort && fort.frame) M = [fort.frame.cx, fort.frame.cy];
  else if (fort && !fort.stronghold && (!fort.inside(M[0], M[1]) || fort.dWall(M[0], M[1], 400) < Math.min(220, builtR * 0.45))) {
    let best = null;
    const bb = bbox(fort.poly);
    for (let y = bb[1]; y < bb[3]; y += cell) for (let x = bb[0]; x < bb[2]; x += cell) {
      const k = site.idx(x, y);
      if (island && !island.mask[k] || !fort.inside(x, y) || site.wet(x, y, 15) || onCreek(x, y)) continue;
      const sc = fort.dWall(x, y, 900) - site.slopeAt(x, y) * 900 - Math.hypot(x - M[0], y - M[1]) * 0.08 - (climateCosts ? Math.min(220, builtR * 0.32) * climateCosts[k] : 0);
      if (!best || sc > best.sc) best = { sc, x, y };
    }
    if (best) M = [best.x, best.y];
  }
  if (fort && fort.wall !== "open") {
    for (let k = 0; k < N; k++) {
      const x = site.X(k % n), y = site.Y(k / n | 0);
      urban[k] = fort.inside(x, y) ? 1 : 0;
    }
    urban.set(blur(urban, n));
    for (let k = 0; k < N; k++) if (fort.inside(site.X(k % n), site.Y(k / n | 0))) urban[k] = Math.max(urban[k], 0.95);
  }
  if (CP.cross) notes.push(fort && fort.wall !== "open" ? "城墙跨河而筑：两岸同在城内，过河处设水门。" : "城区跨河：两岸都是街市，桥把两岸连起来。");
  lap("urban");
  const g = new RoadGraph(1.5);
  const edgeS = half - cell * 2;
  const outlets = /* @__PURE__ */ new Map();
  const inRouteFrame = (x, y) => Math.max(Math.abs(x), Math.abs(y)) <= edgeS + 0.01;
  const canExit = (x, y) => frameOutlet(site, x, y, 0, 0, p.wArterial) !== null;
  const planExit = (pts, start, w) => {
    const i = start ? 0 : pts.length - 2, step = start ? 2 : -2;
    let j = i + step;
    while (j + step >= 0 && j + step < pts.length && Math.hypot(pts[i] - pts[j], pts[i + 1] - pts[j + 1]) < cell * 0.65) j += step;
    return frameOutlet(site, pts[i], pts[i + 1], pts[i] - pts[j], pts[i + 1] - pts[j + 1], w);
  };
  let gates = [];
  const clsOf = { trunk: 0, regional: 1, local: 2 };
  for (const r of input.roads) {
    const P2 = r.pts, c0 = clsOf[r.cls];
    let entered = false;
    for (let i = 2; i < P2.length; i += 2) {
      const ax = P2[i - 2], ay = P2[i - 1], bx = P2[i], by = P2[i + 1];
      for (const [nx, ny, off] of [[1, 0, edgeS], [-1, 0, edgeS], [0, 1, edgeS], [0, -1, edgeS]]) {
        const da = ax * nx + ay * ny - off, db = bx * nx + by * ny - off;
        if (da > 0 === db > 0) continue;
        const tt = da / (da - db), x = ax + (bx - ax) * tt, y = ay + (by - ay) * tt;
        if (Math.abs(x) <= edgeS + 1e-6 && Math.abs(y) <= edgeS + 1e-6) {
          gates.push({ x, y, cls: c0 });
          entered = true;
        }
      }
    }
    if (!entered) {
      let bd = Infinity, bx = 0, by = 0;
      for (let i = 2; i < P2.length; i += 2) {
        const ax = P2[i - 2], ay = P2[i - 1], cx = P2[i], cy = P2[i + 1], dx = cx - ax, dy = cy - ay, L2 = dx * dx + dy * dy, tt = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0, x = ax + dx * tt, y = ay + dy * tt, d = Math.hypot(x, y);
        if (d < bd) {
          bd = d;
          bx = x;
          by = y;
        }
      }
      if (bd < input.frame.cellKm * 1e3 * 1.1) {
        const a = Math.atan2(by, bx), s = edgeS / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
        gates.push({ x: Math.cos(a) * s, y: Math.sin(a) * s, cls: c0, derived: true });
      }
    }
  }
  gates.sort((a, b) => a.cls - b.cls || Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x));
  const merged = [];
  for (const gt of gates) {
    const a = Math.atan2(gt.y, gt.x);
    if (merged.some((m) => Math.abs(angDiff(Math.atan2(m.y, m.x), a)) < 0.26)) continue;
    merged.push(gt);
  }
  gates = merged.slice(0, 8);
  const costA = buildCost(site, p, false);
  for (let k = 0; k < N; k++) {
    if (!inRouteFrame(site.X(k % n), site.Y(Math.floor(k / n)))) costA[k] = Infinity;
    if (!isFinite(costA[k])) continue;
    if (site.riverD[k] < Math.max(cell * 0.75, 4)) {
      const w = site.riverWidthAt(site.X(k % n), site.Y(k / n | 0));
      costA[k] = w > p.maxBridgeSpan ? Infinity : costA[k] + 18 + w * 0.25;
    } else if (site.riverD[k] < p.floodBand) costA[k] += 0.6;
  }
  if (!gates.length) {
    const opts = [];
    for (let s = 0; s < 24; s++) {
      const a = s / 24 * Math.PI * 2, sc = edgeS / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), x = Math.cos(a) * sc, y = Math.sin(a) * sc, k = site.idx(x, y);
      if (k >= 0 && isFinite(costA[k]) && isFinite(dist[k])) opts.push({ a, c: dist[k], x, y });
    }
    opts.sort((a, b) => a.c - b.c);
    for (const o of opts) {
      if (gates.length >= (fort?.stronghold || !fort && input.city.population < 100 ? 1 : 2)) break;
      if (gates.some((gg) => Math.abs(angDiff(Math.atan2(gg.y, gg.x), o.a)) < 1.6)) continue;
      gates.push({ x: o.x, y: o.y, cls: 2, derived: true });
    }
    if (gates.length) notes.push("世界道路网没有经过本城窗口：城门方向按地形代价最低的出口推导。");
  } else if (gates.some((gg) => gg.derived)) notes.push("部分世界道路只在城图窗口外擦过：按其最近点方向推导城门。");
  {
    const wantGates = CP.kind === "fort" ? 1 : CP.kind === "pass" ? 2 : !fort && input.city.population < 500 ? 2 : Math.max(3, Math.min(7, Math.round(2 + Math.sqrt(input.city.population) / 110)));
    if (gates.length && gates.length < wantGates && !(CP.kind === "pass")) {
      const opts = [];
      let cmax = 0;
      for (let s2 = 0; s2 < 64; s2++) {
        const a = s2 / 64 * Math.PI * 2, sc = edgeS / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), x = Math.cos(a) * sc, y = Math.sin(a) * sc, k = site.idx(x, y);
        if (k >= 0 && isFinite(costA[k]) && isFinite(dist[k]) && !site.wet(x, y, 20)) {
          opts.push({ a: Math.atan2(y - M[1], x - M[0]), c: dist[k], x, y });
          cmax = Math.max(cmax, dist[k]);
        }
      }
      let added = 0;
      while (gates.length < wantGates && opts.length) {
        let best = null;
        for (const o of opts) {
          let sep = Infinity;
          for (const gg of gates) sep = Math.min(sep, Math.abs(angDiff(Math.atan2(gg.y - M[1], gg.x - M[0]), o.a)));
          if (sep < 0.8) continue;
          const sc = sep - 0.9 * o.c / (cmax || 1) + (hash32(p.seed, "gate", Math.round(o.a * 100)) & 255) / 255 * 0.25;
          if (!best || sc > best.sc) best = { o, sc };
        }
        if (!best) break;
        gates.push({ x: best.o.x, y: best.o.y, cls: 2, derived: true, extra: true });
        added++;
      }
      if (added) notes.push(`世界道路只有 ${gates.length - added} 条进城：顺地形补了 ${added} 条通往四乡的路。`);
    }
  }
  if (bridgeWonder && site.rivers.length && !fort?.stronghold) {
    let best;
    for (let i = 0; i < 64; i++) {
      const a = i * Math.PI / 32, dx = Math.cos(a), dy = Math.sin(a);
      const scale = edgeS / Math.max(Math.abs(dx), Math.abs(dy)), x = dx * scale, y = dy * scale;
      if (!isFinite(costA[site.idx(x, y)]) || site.wet(x, y, 20) || !canExit(x, y)) continue;
      const hits = site.riverCrossings(...M, x, y);
      if (hits.length !== 1 || hits[0].w < 14 || hits[0].w > p.maxBridgeSpan) continue;
      const hit = hits[0], distance = Math.hypot(hit.x - M[0], hit.y - M[1]);
      const score = distance + Math.abs((hit.x - M[0]) * hit.tx + (hit.y - M[1]) * hit.ty);
      if (!best || score < best.score) best = { x, y, score };
    }
    if (best && !gates.some((gt) => Math.hypot(best.x - gt.x, best.y - gt.y) < edgeS * 0.25))
      gates.push({ x: best.x, y: best.y, cls: 1, derived: true });
  }
  for (const gt of gates) {
    let k = site.idx(gt.x, gt.y);
    if (k >= 0 && isFinite(costA[k]) && canExit(gt.x, gt.y)) continue;
    let found = false;
    for (let s = 1; s < n / 3 && !found; s++) for (const sg of [1, -1]) {
      const a = Math.atan2(gt.y, gt.x) + sg * s * cell / edgeS, sc = edgeS / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), x = Math.cos(a) * sc, y = Math.sin(a) * sc;
      k = site.idx(x, y);
      if (k >= 0 && isFinite(costA[k]) && canExit(x, y)) {
        gt.x = x;
        gt.y = y;
        found = true;
        break;
      }
    }
    if (!found) gt.cls = -1;
  }
  gates = gates.filter((gt) => gt.cls >= 0);
  if (fort && fort.wall !== "open") {
    const fixedGates = fixedFortApproach ? fort.gates : null;
    for (const P2 of [fort.ring, ...fort.wings]) for (let i = 2; i < P2.length; i += 2) {
      const L2 = Math.hypot(P2[i] - P2[i - 2], P2[i + 1] - P2[i - 1]), st = Math.max(1, Math.ceil(L2 / (cell * 0.35)));
      for (let s2 = 0; s2 <= st; s2++) {
        const x = P2[i - 2] + (P2[i] - P2[i - 2]) * s2 / st, y = P2[i - 1] + (P2[i + 1] - P2[i - 1]) * s2 / st;
        if (fixedGates && fixedGates.some((gg) => Math.hypot(gg.x - x, gg.y - y) < cell * 1.3)) continue;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
          const ii = Math.round((x + half) / cell) + di, jj = Math.round((y + half) / cell) + dj;
          if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
          if (Math.hypot(site.X(ii) - x, site.Y(jj) - y) > cell * 0.75) continue;
          const k = jj * n + ii;
          costA[k] = fixedGates ? Infinity : costA[k] + 6;
        }
      }
    }
  }
  const costStitch = costA.slice();
  if (fixedFortApproach) {
    for (let k = 0; k < N; k++) if (fort.inside(site.X(k % n), site.Y(k / n | 0))) costA[k] = Infinity;
  }
  lap("gates");
  const bridges = [];
  if (fixedFortApproach && fort.wall !== "open") {
    for (const gt of fort.gates) {
      const start = g.locate(gt.x, gt.y, 1);
      const end = g.addSegment(start, gt.x + gt.ox * gt.reach, gt.y + gt.oy * gt.reach, p.wArterial, 0, false, 1);
      g.nodeKeep[start] = g.nodeKeep[end] = 1;
      const exit = g.addSegment(end, gt.exitX, gt.exitY, p.wArterial, 0, false, 1);
      g.nodeKeep[exit] = 1;
      const gateCell = site.idx(gt.x, gt.y), r = Math.ceil(gt.depart / cell), gx = gateCell % n, gy = Math.floor(gateCell / n);
      for (let j = Math.max(0, gy - r); j <= Math.min(n - 1, gy + r); j++) for (let i = Math.max(0, gx - r); i <= Math.min(n - 1, gx + r); i++) {
        const dx = site.X(i) - gt.x, dy = site.Y(j) - gt.y;
        if (dx * gt.ox + dy * gt.oy >= 0 && Math.hypot(dx, dy) < gt.depart - cell * 0.8) costA[j * n + i] = Infinity;
      }
    }
  }
  let marketNode = fort?.stronghold ? g.locate(fort.stronghold.gate.x, fort.stronghold.gate.y, 1) : g.addNode(M[0], M[1]);
  g.nodeKeep[marketNode] = 1;
  const mk = site.idx(M[0], M[1]);
  const order = gates.map((gt, i) => i).sort((a, b) => gates[a].cls - gates[b].cls || Math.hypot(gates[b].x, gates[b].y) - Math.hypot(gates[a].x, gates[a].y));
  if (order.length > 2) {
    const a0 = Math.atan2(gates[order[0]].y - M[1], gates[order[0]].x - M[0]);
    let bi = 1, bs = -1;
    for (let q = 1; q < order.length; q++) {
      const gq = gates[order[q]], d = Math.abs(angDiff(Math.atan2(gq.y - M[1], gq.x - M[0]), a0)) - gq.cls * 0.35;
      if (d > bs) {
        bs = d;
        bi = q;
      }
    }
    if (bi !== 1) order.splice(1, 0, order.splice(bi, 1)[0]);
  }
  const routes = [], entries = [], worldBridgeSpans = [];
  let failedGates = 0;
  let routed = 0;
  for (const gi of order) {
    const gt = gates[gi], gk = site.idx(gt.x, gt.y);
    let goal = mk, tail = [M[0], M[1]];
    if (routed >= 2 && !fixedFortApproach) {
      let bn = -1, bd = Infinity;
      for (let nd = 0; nd < g.nodeCount; nd++) {
        if (!g.degree(nd) || nd === marketNode) continue;
        const dm = Math.hypot(g.x[nd] - M[0], g.y[nd] - M[1]);
        if (dm < 60 || urbanAt(g.x[nd], g.y[nd]) < 0.5) continue;
        if (fort && fort.wall !== "open" && !fort.inside(g.x[nd], g.y[nd])) continue;
        const d = Math.hypot(g.x[nd] - gt.x, g.y[nd] - gt.y) + 0.6 * dm;
        if (d < bd) {
          bd = d;
          bn = nd;
        }
      }
      if (bn >= 0 && site.idx(g.x[bn], g.y[bn]) >= 0) {
        goal = site.idx(g.x[bn], g.y[bn]);
        tail = [g.x[bn], g.y[bn]];
      }
    }
    routed++;
    if (fixedFortApproach && fort.gates.length) {
      let bg = null, bd = Infinity;
      for (const fg of fort.gates) {
        const ox = fg.exitX, oy = fg.exitY, d = Math.hypot(ox - gt.x, oy - gt.y) * (fg.main ? 0.85 : 1);
        if (d < bd && site.idx(ox, oy) >= 0 && Number.isFinite(costA[site.idx(ox, oy)])) {
          bd = d;
          bg = fg;
        }
      }
      if (bg) {
        tail = [bg.exitX, bg.exitY];
        goal = site.idx(tail[0], tail[1]);
        if (fort.wall === "open") tail.push(bg.x, bg.y);
      }
    }
    let entry = null;
    if (fort && !fixedFortApproach && fort.wall !== "open" && !fort.inside(gt.x, gt.y)) {
      const ga = Math.atan2(gt.y - M[1], gt.x - M[0]), RP = fort.ring;
      let best = null;
      for (let i = 0; i < RP.length - 2; i += 2) {
        const x = RP[i], y = RP[i + 1];
        if (site.wet(x, y, 14) || site.idx(x, y) < 0) continue;
        const sc = Math.abs(angDiff(Math.atan2(y - M[1], x - M[0]), ga)) + Math.hypot(x - gt.x, y - gt.y) / (half * 3);
        if (!best || sc < best.sc) best = { sc, x, y };
      }
      if (best) {
        const prev = entries.find((e) => Math.hypot(e.x - best.x, e.y - best.y) < 240);
        entry = prev || best;
        if (!prev) entries.push(best);
      }
    }
    let path = null;
    if (entry) {
      const ek = site.idx(entry.x, entry.y), p1 = astar(n, costA, gk, ek, 0.32), p2 = p1 && astar(n, costA, ek, goal, 0.32);
      if (p1 && p2) path = p1.concat(p2.slice(1));
    }
    if (!path) path = astar(n, costA, gk, goal, 0.32);
    if (!path) {
      failedGates++;
      continue;
    }
    for (const k of path) costA[k] = Math.max(0.3, costA[k] * (fort && !fort.inside(site.X(k % n), site.Y(k / n | 0)) ? 0.85 : 0.35));
    const raw = [gt.x, gt.y];
    for (let q = 1; q < path.length - 1; q++) raw.push(site.X(path[q] % n), site.Y(path[q] / n | 0));
    raw.push(...tail);
    const pieces = routePieces(site, raw, bridges, p);
    if (!pieces) {
      failedGates++;
      continue;
    }
    const w0 = p.wArterial * (gt.cls === 0 ? 1.1 : gt.cls === 1 ? 1 : 0.85);
    let node2 = g.locate(gt.x, gt.y, 2);
    g.nodeKeep[node2] = 2;
    const roadWidth = Math.max(4, w0 * 0.55);
    outlets.set(node2, { target: planExit(raw, true, roadWidth), width: roadWidth, cls: 0 });
    routes.push({ a: Math.atan2(gt.y - M[1], gt.x - M[0]), pts: raw });
    for (const pc of pieces) {
      if (pc.bridge) {
        if (!gt.derived) worldBridgeSpans.push(pc.pts);
        const a = g.locate(pc.pts[0], pc.pts[1], 2);
        if (a !== node2) node2 = g.addSegment(node2, pc.pts[0], pc.pts[1], w0, 0);
        node2 = g.addSegment(node2, pc.pts[2], pc.pts[3], Math.max(5, w0 * 0.8), 0, true, 2);
        g.nodeKeep[node2] = 1;
        g.nodeKeep[a] = 1;
        continue;
      }
      const pts = smoothPiece(site, pc.pts, cell);
      for (let q = 2; q < pts.length; q += 2) {
        const mx = (pts[q - 2] + pts[q]) / 2, my = (pts[q - 1] + pts[q + 1]) / 2, inU = urbanAt(mx, my) > 0.3;
        node2 = g.addSegment(node2, pts[q], pts[q + 1], inU ? w0 : Math.max(4, w0 * 0.55), 0, false, q === pts.length - 2 ? 2 : 1);
      }
    }
  }
  const bridgeLand = fort && !fort.stronghold && !fort.passPlan ? naturalBridgeLand(site, g, urbanComponents, p.maxSlope, builtR, worldBridgeSpans, !CP.cross) : null;
  if (bridgeLand) {
    for (let k = 0; k < N; k++) if (bridgeLand[k]) {
      urbanRaw[k] = 1;
      urban[k] = 1;
    }
  }
  for (const bk of farComps) {
    const path = astar(n, costA, bk, site.idx(M[0], M[1]), 0.32);
    if (!path) continue;
    const raw = [];
    for (let q = 0; q < path.length - 1; q++) raw.push(site.X(path[q] % n), site.Y(path[q] / n | 0));
    raw.push(g.x[marketNode], g.y[marketNode]);
    const pieces = routePieces(site, raw, bridges, p);
    if (!pieces) continue;
    let node2 = g.locate(raw[0], raw[1], 6);
    g.nodeKeep[node2] = 1;
    for (const pc of pieces) {
      if (pc.bridge) {
        const a = g.locate(pc.pts[0], pc.pts[1], 2);
        if (a !== node2) node2 = g.addSegment(node2, pc.pts[0], pc.pts[1], p.wArterial, 0);
        node2 = g.addSegment(node2, pc.pts[2], pc.pts[3], Math.max(5, p.wArterial * 0.8), 0, true, 2);
        g.nodeKeep[node2] = 1;
        g.nodeKeep[a] = 1;
        continue;
      }
      const pts = smoothPiece(site, pc.pts, cell);
      for (let q = 2; q < pts.length; q += 2) node2 = g.addSegment(node2, pts[q], pts[q + 1], p.wArterial, 0, false, q === pts.length - 2 ? 3 : 1);
    }
    routes.push({ a: Math.atan2(raw[1] - M[1], raw[0] - M[0]), pts: raw });
  }
  let drawPlannedDistricts;
  if (failedGates) notes.push(`${failedGates} 个世界道路入口与城心之间没有可通行的陆路（宽水面或陡崖），未连通。`);
  if (fort) {
    if (fort.passPlan) planPassStreets(fort.passPlan, site, p, g);
    else if (fort.frame && (CP.plan === "axial" || CP.plan === "grid")) drawPlannedDistricts = plannedStreets({ p, CP, site, input, bridges }, fort, g);
    else if (fort.frame) {
      for (const fg of fort.gates) {
        if (!site.segDry(fg.x, fg.y, M[0], M[1], p.wArterial / 2 + 1, 3)) continue;
        const nd = g.locate(fg.x, fg.y, 3);
        g.addSegment(nd, M[0], M[1], p.wArterial, 0, false, 3);
      }
    } else if (!fort.stronghold) wallRingRoad({ p, CP, site }, fort, g);
    finishFort({ CP, site, p }, fort, g);
    if (fort.wall !== "open") {
      let portZone = null;
      if (fort.frame && fort.wall !== "open" && fort.gates.length && CP.kind !== "pass" && CP.kind !== "fort" && (CP.portCity || input.city.type === "river-city" || axes.terrain === "estuary")) {
        let bg = null;
        for (const gt of fort.gates) {
          const ol = Math.hypot(gt.ox, gt.oy) || 1;
          for (let d = 30; d < 760; d += 6) if (site.wet(gt.x + gt.ox / ol * d, gt.y + gt.oy / ol * d, 0)) {
            if (d >= 70 && (!bg || d < bg.d)) bg = { d, gt, ox: gt.ox / ol, oy: gt.oy / ol };
            break;
          }
        }
        if (bg) {
          const Lq = Math.min(1e3, 140 + Math.sqrt(input.city.population) * 2.3), w1 = Lq / 2 + 50, w0 = Math.min(w1, 110 + Math.sqrt(input.city.population) * 0.25), clear = fort.moats.length ? 52 : 34;
          portZone = new Uint8Array(N);
          let cnt2 = 0;
          for (let k = 0; k < N; k++) {
            const x = site.X(k % n), y = site.Y(k / n | 0), px = x - bg.gt.x, py = y - bg.gt.y, t2 = px * bg.ox + py * bg.oy, b = Math.abs(-px * bg.oy + py * bg.ox);
            if (t2 < 12 || t2 > bg.d + 60 || b > w1) continue;
            const wd = site.fine ? site.fbil(site.fine.wd, x, y) : site.shoreD[k];
            if (b > w0 + (w1 - w0) * Math.min(1, t2 / bg.d) && wd > 150) continue;
            if (fort.inside(x, y) || fort.dWall(x, y, 90) < clear || site.wet(x, y, 5) || site.slope[k] > p.maxSlope) continue;
            portZone[k] = 1;
            cnt2++;
          }
          if (cnt2 * cell * cell < 12e3) portZone = null;
          else {
            CP.portGate = bg.gt;
            CP.portSeeds = [];
            for (let d = (bg.gt.depart ?? bg.gt.reach) + 12, st = Math.max(44, Math.min(p.blockDepth * 0.95, (bg.d - 80) / 2)); d < bg.d - 26; d += st) CP.portSeeds.push([bg.gt.x + bg.ox * d, bg.gt.y + bg.oy * d, Math.atan2(bg.oy, bg.ox)]);
            {
              const nd = g.locate(bg.gt.exitX, bg.gt.exitY, 3);
              let dd = bg.d - 16;
              while (dd > 40 && !site.segDry(g.x[nd], g.y[nd], bg.gt.x + bg.ox * dd, bg.gt.y + bg.oy * dd, p.wArterial / 2 + 1, 3)) dd -= 12;
              if (dd > (bg.gt.depart ?? bg.gt.reach) + 8) {
                CP.portLanding = g.addSegment(nd, bg.gt.x + bg.ox * dd, bg.gt.y + bg.oy * dd, p.wArterial, 0, false, 3);
                g.nodeKeep[CP.portLanding] = 3;
              }
            }
          }
        }
      }
      const F = fort.frame;
      const spareArea = CP.suburb !== "none" ? F?.outerArea || 0 : 0;
      const depth = Math.min(p.blockDepth * 4, Math.sqrt(spareArea / Math.max(1, fort.gates.length)) * 0.45);
      const reach = Math.min(builtR * 0.85, depth * 4);
      for (let k = 0; k < N; k++) {
        const x = site.X(k % n), y = site.Y(k / n | 0);
        if (fort.inside(x, y)) continue;
        let occupied = !!portZone?.[k] || !!bridgeLand?.[k];
        if (!occupied && urbanRaw[k] && depth > p.blockDepth && fort.gates.some((gt) => {
          const dx = x - gt.x, dy = y - gt.y, outward = dx * gt.ox + dy * gt.oy;
          return outward > gt.depart && Math.hypot(dx, dy) < reach;
        })) occupied = !!nearestArterialAngle(g, x, y, depth);
        urban[k] = occupied ? 1 : 0;
      }
      const ub = blur(urban, n);
      for (let k = 0; k < N; k++) urban[k] = fort.inside(site.X(k % n), site.Y(k / n | 0)) ? Math.max(0.95, ub[k]) : portZone && portZone[k] ? Math.max(0.9, ub[k]) : ub[k];
    }
    if (g.degree(marketNode) === 0) {
      marketNode = liveMarketNode(g, g.locate(M[0], M[1], 12), M[0], M[1]);
      g.nodeKeep[marketNode] = 1;
    }
  }
  const planned = !!(fort && fort.frame && (CP.plan === "axial" || CP.plan === "grid") && !CP.planLight);
  let innerW = null;
  let estate = null, precincts = [];
  const moatClear = moatClearance(fort?.moats || []);
  const clearOfMoat = (ax, ay, bx, by, buf) => moatClear(ax, ay, bx, by, buf) && wonderClear(precincts, ax, ay, bx, by, buf);
  const reservedClear = (ax, ay, bx, by, buf) => estateClear(estate, ax, ay, bx, by, buf) && wonderClear(precincts, ax, ay, bx, by, buf);
  const fortOK = (x, y, w, waterfront2 = false) => {
    if (!reservedClear(x, y, x, y, w / 2 + 1)) return false;
    if (!fort) return true;
    if (fort.wall === "open") return waterfront2 || !(planned && fort.inside(x, y));
    const dw = fort.dWall(x, y, 80), ins = fort.inside(x, y);
    if (fort.passPlan && ins) return false;
    if (fort.stronghold && ins) return false;
    if (!ins && fixedFortApproach && fort.gates.some((gt) => Math.hypot(x - gt.x, y - gt.y) < gt.depart)) return false;
    if (dw < CP.wallW / 2 + w / 2 + 3) return false;
    if (!ins) {
      if (!bridgeLand?.[site.idx(x, y)] && dw < (fort.moats.length ? 48 : 30)) return false;
      if (!clearOfMoat(x, y, x, y, w / 2 + 3)) return false;
    }
    if (planned && ins && !waterfront2) return false;
    return true;
  };
  const segOK = (ax, ay, bx, by, buf, step) => (!site.fine?.ancient?.forest || Math.max(site.rootAt(ax, ay), site.rootAt((ax + bx) * 0.5, (ay + by) * 0.5), site.rootAt(bx, by)) < 95) && reservedClear(ax, ay, bx, by, buf) && moatClear(ax, ay, bx, by, buf) && site.segDry(ax, ay, bx, by, buf, step) && !(fort && fort.wall !== "open" && fort.crosses(ax, ay, bx, by)) && !(innerW && innerW.crosses(ax, ay, bx, by));
  const walled = !!(fort && fort.wall !== "open");
  const WF = new Float32Array(N);
  {
    const nzW = noise2(hash32(p.seed, "wealth")), hW = hash32(p.seed, "wealthPole");
    let eS = 0, eN = 0, eLo = Infinity, eHi = -Infinity;
    for (let k = 0; k < N; k++) if (urban[k] > 0.5) {
      const e = site.elev[k];
      eS += e;
      eN++;
      eLo = Math.min(eLo, e);
      eHi = Math.max(eHi, e);
    }
    const eMean = eN ? eS / eN : 0, eRel = Math.max(12, eHi - eLo);
    let rich = null, poor = null;
    for (let k = 0; k < N; k += 3) {
      if (urban[k] < 0.6) continue;
      const x = site.X(k % n), y = site.Y(k / n | 0), dm = Math.hypot(x - M[0], y - M[1]);
      if (walled && !fort.inside(x, y)) continue;
      const sh = Math.min(site.shoreD[k], Math.max(0, site.riverD[k]));
      const rs = (site.elev[k] - eMean) / eRel + Math.min(1, sh / 400) * 0.4 - Math.abs(dm - builtR * 0.4) / builtR + nzW(x / 900 + 7, y / 900) * 0.6;
      if (!rich || rs > rich.s) rich = { s: rs, x, y };
      const ps = -(site.elev[k] - eMean) / eRel + Math.exp(-sh / 200) * 0.6 + (walled ? Math.exp(-fort.dWall(x, y, 300) / 150) * 0.4 : dm / builtR * 0.4) + nzW(x / 900 - 5, y / 900) * 0.6;
      if (!poor || ps > poor.s) poor = { s: ps, x, y };
    }
    void hW;
    const rr = builtR * 0.42;
    for (let k = 0; k < N; k++) {
      const x = site.X(k % n), y = site.Y(k / n | 0);
      if (urban[k] < 0.05) {
        WF[k] = 0.35;
        continue;
      }
      let w = 0.5 + 0.55 * fbm(nzW, x / 520, y / 520, 2) + 0.22 * Math.max(-1, Math.min(1, (site.elev[k] - eMean) / eRel)) + 0.12 * Math.exp(-Math.hypot(x - M[0], y - M[1]) / (builtR * 0.5));
      if (rich) w += 0.34 * Math.exp(-((x - rich.x) ** 2 + (y - rich.y) ** 2) / (rr * rr));
      if (poor) w -= 0.3 * Math.exp(-((x - poor.x) ** 2 + (y - poor.y) ** 2) / (rr * rr));
      const sh = Math.min(site.shoreD[k], Math.max(0, site.riverD[k]));
      w -= 0.18 * Math.exp(-sh / 120);
      if (walled) {
        if (!fort.inside(x, y)) w -= 0.3;
        else w -= 0.25 * Math.exp(-fort.dWall(x, y, 300) / 110);
        let dg = 1e9;
        for (const gt of fort.gates) dg = Math.min(dg, Math.hypot(gt.x - x, gt.y - y));
        w -= 0.2 * Math.exp(-dg / 180);
      } else w -= 0.2 * Math.max(0, Math.hypot(x - M[0], y - M[1]) / builtR - 0.7);
      WF[k] = Math.max(0, Math.min(1, w));
    }
  }
  const wealthAt = (x, y) => site.bil(WF, x, y);
  const nzD = noise2(hash32(p.seed, "blocksize"));
  const blockScale = (x, y) => (0.78 + 0.5 * wealthAt(x, y)) * (0.9 + 0.35 * nzD(x / 600, y / 600));
  innerW = buildInnerWall({ site, p, CP, M, input, dist, mainMask }, fort, g);
  if (routes.length >= 3 && !(fort && fort.frame) && input.city.population > 6e3) {
    const rs = routes.slice().sort((a, b) => a.a - b.a), rr = builtR * 0.58;
    const ptAt = (P2) => {
      for (let i = 0; i < P2.length; i += 2) if (Math.hypot(P2[i] - M[0], P2[i + 1] - M[1]) <= rr) return [P2[i], P2[i + 1]];
      return null;
    };
    const costC = costStitch.slice();
    for (let k = 0; k < N; k++) {
      if (!isFinite(costC[k])) continue;
      const x = site.X(k % n), y = site.Y(k / n | 0);
      if (walled && (!fort.inside(x, y) || fort.dWall(x, y, 40) < CP.wallW / 2 + 14)) {
        costC[k] = Infinity;
        continue;
      }
      if (urbanAt(x, y) < 0.45) costC[k] *= 4;
      if (innerW && innerW.dWall(x, y, 30) < innerW.wW / 2 + 8) costC[k] += 30;
    }
    let made = 0;
    for (let i = 0; i < rs.length; i++) {
      const A0 = rs[i], B0 = rs[(i + 1) % rs.length];
      let gap = B0.a - A0.a;
      if (gap <= 0) gap += Math.PI * 2;
      if (gap < 0.7 || gap > 2.4) continue;
      const A = ptAt(A0.pts), B = ptAt(B0.pts);
      if (!A || !B) continue;
      const chord = Math.hypot(A[0] - B[0], A[1] - B[1]);
      if (chord < 160) continue;
      const ka = site.idx(A[0], A[1]), kb = site.idx(B[0], B[1]);
      if (ka < 0 || kb < 0) continue;
      const path = astar(n, costC, ka, kb, 0.32);
      if (!path || path.length * cell > chord * 1.7 + cell * 3) continue;
      const raw = [A[0], A[1]];
      for (let q = 1; q < path.length - 1; q++) raw.push(site.X(path[q] % n), site.Y(path[q] / n | 0));
      raw.push(B[0], B[1]);
      const pieces = routePieces(site, raw, bridges, p);
      if (!pieces) continue;
      let node2 = g.locate(A[0], A[1], 8);
      for (const pc of pieces) {
        if (pc.bridge) {
          const a = g.locate(pc.pts[0], pc.pts[1], 2);
          if (a !== node2) node2 = g.addSegment(node2, pc.pts[0], pc.pts[1], p.wStreet * 1.35, 1);
          node2 = g.addSegment(node2, pc.pts[2], pc.pts[3], p.wStreet * 1.2, 1, true, 2);
          g.nodeKeep[node2] = 1;
          continue;
        }
        const pts = smoothPiece(site, pc.pts, cell);
        for (let q = 2; q < pts.length; q += 2) {
          if (!site.segDry(pts[q - 2], pts[q - 1], pts[q], pts[q + 1], 1, 3)) {
            node2 = g.locate(pts[q], pts[q + 1], 3);
            continue;
          }
          node2 = g.addSegment(node2, pts[q], pts[q + 1], p.wStreet * 1.35, 1, false, q === pts.length - 2 ? 8 : 1.5);
        }
      }
      made++;
    }
    if (made) notes.push(`城内大路成网：${made} 条横街把相邻的进城大路连起来。`);
  }
  {
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity, riv = false;
    for (let k = 0; k < N; k++) {
      if (urban[k] < 0.4) continue;
      const x = site.X(k % n), y = site.Y(k / n | 0);
      bx0 = Math.min(bx0, x);
      bx1 = Math.max(bx1, x);
      by0 = Math.min(by0, y);
      by1 = Math.max(by1, y);
      if (site.riverD[k] < 60 || site.fine?.cd && site.fbil(site.fine.cd, x, y) < 60 + cell / 2) riv = true;
    }
    if (riv && isFinite(bx0)) {
      bx0 -= 60;
      by0 -= 60;
      bx1 += 60;
      by1 += 60;
      const S = Math.max(bx1 - bx0, by1 - by0);
      let step = 8;
      if (S / step > 900) step = S / 900;
      const m = Math.ceil(S / step) + 1, V = new Float32Array(m * m);
      const rdAt = (x, y) => Math.min(site.riverDist(x, y, 300), site.fine?.cd ? site.fbil(site.fine.cd, x, y) : Infinity);
      for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) V[j * m + i] = rdAt(bx0 + i * step, by0 + j * step);
      const level = p.wStreet / 2 + (p.quayKind === "quay" ? 5 : 8);
      let quayLen = 0;
      for (const line of marching(V, m, level)) {
        const W2 = [];
        for (let i = 0; i < line.length; i += 2) W2.push(bx0 + line[i] * step, by0 + line[i + 1] * step);
        if (W2.length < 8) continue;
        const P2 = lfResample(W2, 10), cnt2 = P2.length / 2, ok = new Uint8Array(cnt2), par = new Uint8Array(cnt2);
        for (let i = 0; i < cnt2; i++) {
          const x = P2[i * 2], y = P2[i * 2 + 1];
          const gx = rdAt(x + 6, y) - rdAt(x - 6, y), gy = rdAt(x, y + 6) - rdAt(x, y - 6), gl = Math.hypot(gx, gy) || 1;
          const ix = x + gx / gl * 40, iy = y + gy / gl * 40;
          ok[i] = urbanAt(ix, iy) > 0.5 && urbanAt(x, y) > 0.2 && !site.wet(x, y, p.wStreet / 2 + 1.5) && site.slopeAt(x, y) < p.maxSlope * 1.4 && fortOK(x, y, p.wStreet, true) && !(innerW && innerW.dWall(x, y, 30) < innerW.wW / 2 + p.wStreet / 2 + 3) ? 1 : 0;
          par[i] = g.clearance(x, y, p.wStreet + 6, []) < p.wStreet + 2 ? 1 : 0;
        }
        for (let i = 0; i < cnt2; ) {
          if (!par[i]) {
            i++;
            continue;
          }
          let j = i;
          while (j < cnt2 && par[j]) j++;
          if (j - i > 2) for (let q = i; q < j; q++) ok[q] = 0;
          i = j;
        }
        for (let i = 0; i < cnt2; ) {
          if (!ok[i]) {
            i++;
            continue;
          }
          let j = i;
          while (j < cnt2 && ok[j]) j++;
          if (j - i >= 5) {
            const run = douglas(Array.from(P2.slice(i * 2, j * 2)), 1.5);
            let nd = -1;
            for (let q = 2; q < run.length; q += 2) {
              if (!segOK(run[q - 2], run[q - 1], run[q], run[q + 1], p.wStreet / 2 + 1, 3)) {
                nd = -1;
                continue;
              }
              if (nd < 0) nd = g.locate(run[q - 2], run[q - 1], 2.5);
              nd = g.addSegment(nd, run[q], run[q + 1], p.wStreet, 1, false, 2.5);
              quayLen += Math.hypot(run[q] - run[q - 2], run[q + 1] - run[q - 1]);
            }
          }
          i = j;
        }
      }
      if (quayLen > 100) notes.push(`滨河街：沿河岸修了 ${(quayLen / 1e3).toFixed(1)} 公里的河街，街巷顺着河岸排开。`);
    }
  }
  if (!g.degree(marketNode) && (!fort || input.city.wonders?.length)) {
    const x = g.x[marketNode], y = g.y[marketNode];
    let best = null;
    for (const e of g.edgesNear(x - builtR, y - builtR, x + builtR, y + builtR)) {
      if (!g.alive[e] || g.ebridge[e] || g.ecls[e] > 1) continue;
      const a = g.ea[e], b = g.eb[e], t2 = projSeg(x, y, g.x[a], g.y[a], g.x[b], g.y[b]);
      const u = g.x[a] + t2 * (g.x[b] - g.x[a]), v = g.y[a] + t2 * (g.y[b] - g.y[a]);
      const d = Math.hypot(u - x, v - y);
      if (d > builtR || best && d >= best.d || !segOK(x, y, u, v, p.wStreet / 2 + 1, 3)) continue;
      best = { e, u, v, d };
    }
    if (best) {
      const join = g.splitEdge(best.e, best.u, best.v);
      if (best.d < 0.03) marketNode = join;
      else g.addSegment(marketNode, g.x[join], g.y[join], p.wStreet, 1, false, 0.03);
      g.nodeKeep[join] = 1;
    }
  }
  precincts = reserveWonderPrecincts({ CP, input, site, p, M, builtR, urbanAt, axisAng, marketNode }, g, fort, innerW, estate);
  const wonderReplacedSeat = precincts.some((pr) => pr.replacedSeat);
  if (!wonderReplacedSeat && CP.regime !== "nomad") estate = reserveCapitalEstate({ CP, input, site, p, M, builtR, urbanAt, precincts }, g, fort, innerW);
  const former = reserveOldCapital({ input, p, site, M, builtR }, g, fort, innerW, estate, precincts);
  if (former) precincts.push(former);
  if (precincts.length) g.roadClear = (ax, ay, bx, by, margin) => wonderClear(precincts, ax, ay, bx, by, margin);
  if (drawPlannedDistricts) drawPlannedDistricts(precincts);
  const estateRouteClear = (pts, margin) => {
    if (!estate && !precincts.length) return true;
    for (let i = 2; i < pts.length; i += 2) if (!reservedClear(pts[i - 2], pts[i - 1], pts[i], pts[i + 1], margin)) return false;
    return true;
  };
  let estateCosts = costA;
  if (estate || precincts.length) {
    estateCosts = costA.slice();
    const margin = p.wArterial / 2 + 2;
    for (const { bounds: [l, t2, r, b] } of [...precincts, ...estate ? [estate] : []]) {
      const i0 = Math.max(0, Math.floor((l - margin + half) / cell)), i1 = Math.min(n - 1, Math.ceil((r + margin + half) / cell));
      const j0 = Math.max(0, Math.floor((t2 - margin + half) / cell)), j1 = Math.min(n - 1, Math.ceil((b + margin + half) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const x = site.X(i), y = site.Y(j);
        if (!reservedClear(x, y, x, y, margin)) estateCosts[j * n + i] = costStitch[j * n + i] = Infinity;
      }
    }
  }
  lap("arterials");
  const gridAng = p.cardinal > 0.5 ? 0 : mainAxisAngle(g, M);
  const nzP = noise2(hash32(p.seed, "patch"));
  const field = (x, y) => {
    let C = 0, S = 0;
    const add = (a, w) => {
      C += Math.cos(4 * a) * w;
      S += Math.sin(4 * a) * w;
    };
    add(gridAng, p.gridWeight);
    const dm = Math.hypot(x - M[0], y - M[1]);
    add(Math.atan2(y - M[1], x - M[0]), p.radialWeight * Math.min(1, dm / 120) * (p.radialFade ? Math.exp(-dm / p.radialFade) : 1));
    if (p.patchWeight) add(Math.PI * nzP(x / p.patchScale, y / p.patchScale), p.patchWeight);
    const e1 = site.elevAt(x + 6, y) - site.elevAt(x - 6, y), e2 = site.elevAt(x, y + 6) - site.elevAt(x, y - 6), sl = Math.hypot(e1, e2) / 12;
    if (sl > 5e-3) add(Math.atan2(e2, e1), p.contourWeight * Math.min(1.5, sl / 0.05));
    const sd = Math.min(site.bil(site.shoreD, x, y), Math.max(0, site.riverDist(x, y, 600)));
    if (sd < 700) {
      const ga = gradAngle(site, x, y);
      if (ga !== null) add(ga, p.shoreWeight * Math.exp(-sd / 260));
    }
    const ae = nearestArterialAngle(g, x, y, 160);
    if (ae) add(ae[0], p.arterialWeight * Math.exp(-ae[1] / 110));
    return Math.atan2(S, C) / 4 + p.jitter * (Math.PI / 7) * nz(x / 380, y / 380);
  };
  const snapDir = (x, y, want2) => {
    const th = field(x, y);
    let best = want2, bd = Infinity;
    for (let k = 0; k < 4; k++) {
      const a = th + k * Math.PI / 2, d = Math.abs(angDiff(a, want2));
      if (d < bd) {
        bd = d;
        best = a;
      }
    }
    return bd < 0.75 ? best : want2;
  };
  if (input.city.population >= 100 && !fort && !input.navigation && !["nomad", "primitive"].includes(CP.regime)) {
    const approach = small ? nearestArterialAngle(g, ...M, Math.min(120, builtR * 0.48)) : null;
    marketStreets(g, marketNode, approach?.[0] ?? gridAng, p, builtR, site, urbanAt, segOK);
  }
  const heap = [];
  let seq = 0;
  const hpush = (q) => {
    heap.push(q);
    let c = heap.length - 1;
    while (c > 0) {
      const pp = c - 1 >> 1;
      if (less(heap[pp], heap[c])) break;
      [heap[pp], heap[c]] = [heap[c], heap[pp]];
      c = pp;
    }
  };
  const hpop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      let c = 0;
      for (; ; ) {
        const l = 2 * c + 1, r = l + 1;
        let m = c;
        if (l < heap.length && less(heap[l], heap[m])) m = l;
        if (r < heap.length && less(heap[r], heap[m])) m = r;
        if (m === c) break;
        [heap[m], heap[c]] = [heap[c], heap[m]];
        c = m;
      }
    }
    return top;
  };
  function less(a, b) {
    return a.pri < b.pri || a.pri === b.pri && a.seq < b.seq;
  }
  const RJ = { urban: 0, ang: 0, reach: 0, hit: 0, sep: 0 };
  const propose = (x, y, nn, ang, kind, gen) => {
    if (urbanAt(x, y) < 0.45) {
      RJ.urban++;
      return;
    }
    const distance = Math.hypot(x - M[0], y - M[1]);
    if (small && distance > builtR * (1.22 - 0.54 * small) && gen > 0 && !bridgeLand?.[site.idx(x, y)]) return;
    hpush({ x, y, n: nn, ang, kind, gen, pri: distance + gen * (35 + small * 45), seq: seq++ });
  };
  const L = p.blockLen, D = p.blockDepth, wS = p.wStreet, wL = p.wLane;
  for (let e = 0; e < g.ea.length; e++) {
    if (!g.alive[e] || g.ebridge[e]) continue;
    if (small && g.ecls[e] > 0 && !fort && (hash32(p.seed, "back-street", e) & 7) < Math.min(4, Math.round(small * 11))) continue;
    const a = g.ea[e], b = g.eb[e], ax = g.x[a], ay = g.y[a], bx = g.x[b], by = g.y[b], len = Math.hypot(bx - ax, by - ay);
    if (len < 1) continue;
    const ang = Math.atan2(by - ay, bx - ax);
    if (len < L * 0.5 + 8) {
      if (R() < len / L) {
        const x = (ax + bx) / 2, y = (ay + by) / 2;
        propose(x, y, -1, snapDir(x, y, ang + Math.PI / 2), 0, 0);
        propose(x, y, -1, snapDir(x, y, ang - Math.PI / 2), 0, 0);
      }
      continue;
    }
    for (let s = L * 0.5; s < len - 8; s += L * (0.9 + 0.2 * R())) {
      const x = ax + (bx - ax) * s / len, y = ay + (by - ay) * s / len;
      propose(x, y, -1, snapDir(x, y, ang + Math.PI / 2), 0, 0);
      propose(x, y, -1, snapDir(x, y, ang - Math.PI / 2), 0, 0);
    }
  }
  for (const [x, y, a] of CP.portSeeds || []) {
    propose(x, y, -1, a + Math.PI / 2, 0, 0);
    propose(x, y, -1, a - Math.PI / 2, 0, 0);
  }
  if (g.degree(marketNode) === 0 && !heap.length) for (let k = 0; k < 4; k++) {
    const a0 = snapDir(M[0], M[1], k * Math.PI / 2);
    propose(M[0], M[1], marketNode, a0, 0, 0);
  }
  if (p.radialWeight > 0.4 && CP.plan === "radial") {
    const used = g.adj[marketNode].map((e) => {
      const o = g.other(e, marketNode);
      return Math.atan2(g.y[o] - M[1], g.x[o] - M[0]);
    }).sort((a, b) => a - b);
    for (let k = 0; k < used.length; k++) {
      const a = used[k], b = k + 1 < used.length ? used[k + 1] : used[0] + Math.PI * 2;
      if (b - a > 1.4) propose(M[0], M[1], marketNode, (a + b) / 2, 0, 0);
    }
  }
  const streetBudget = p.builtArea / (L * D);
  const ribbonShare = !fort && CP.suburb !== "none" ? Math.min(0.46, small * 1.4, (1 - small) * 0.95) : 0;
  const maxEdges = Math.min(12e3, Math.round((streetBudget * (3.2 - small * 0.6) + (400 * (1 - small) ** 3 + 42 * small) * p.settlementScale) * (1 - ribbonShare)));
  const valid = (x, y, w) => (!site.fine?.ancient?.forest || site.rootAt(x, y) < 65) && Math.abs(x) < edgeS && Math.abs(y) < edgeS && urbanAt(x, y) > 0.32 && site.slopeAt(x, y) < p.maxSlope * 1.35 && !site.wet(x, y, w / 2 + 2) && (!site.fine?.cd || site.fbil(site.fine.cd, x, y) > w / 2 + 2) && fortOK(x, y, w) && !(innerW && innerW.dWall(x, y, 30) < innerW.wW / 2 + w / 2 + 3);
  let accepted = 0, rejected = 0;
  const edge0 = g.ea.length;
  while (heap.length && g.ea.length - edge0 < maxEdges) {
    const q = hpop();
    const thru = q.gen <= 3 && (hash32(p.seed, "thru", Math.round(q.x / 40), Math.round(q.y / 40)) & 1023) < 260;
    const cls = q.gen === 0 || small < 0.3 && (q.gen === 1 || thru) ? 1 : 2, w = cls === 1 ? wS : wL;
    const len = (q.kind === 0 ? D : L) * (1 + (R() - 0.5) * p.jitter * 0.5) * blockScale(q.x, q.y);
    const dx = Math.cos(q.ang), dy = Math.sin(q.ang);
    let s = q.n >= 0 && g.adj[q.n] ? q.n : -1;
    if (s < 0) {
      const near = g.nearestNode(q.x, q.y, 6);
      s = near >= 0 ? near : g.locate(q.x, q.y, 0.6);
    }
    if (g.minAngleAt(s, dx, dy) < 0.55) {
      rejected++;
      RJ.ang++;
      continue;
    }
    const sx = g.x[s], sy = g.y[s];
    let reach = 0;
    for (let d = 4; d <= len; d += 4) {
      if (!valid(sx + dx * d, sy + dy * d, w)) break;
      reach = d;
    }
    if (reach < Math.max(18, len * 0.45)) {
      rejected++;
      RJ.reach++;
      continue;
    }
    let ex = sx + dx * reach, ey = sy + dy * reach, endNode = -1, connected = false;
    const hit = g.firstHit(s, ex, ey);
    if (hit) {
      const e = hit.e, ea = g.ea[e], eb = g.eb[e], edx = g.x[eb] - g.x[ea], edy = g.y[eb] - g.y[ea], el = Math.hypot(edx, edy) || 1;
      if (Math.acos(Math.min(1, Math.abs((edx * dx + edy * dy) / el))) < 0.55 || hit.t * reach < 12) {
        rejected++;
        RJ.hit++;
        continue;
      }
      ex = hit.x;
      ey = hit.y;
      connected = true;
      for (const nd of [ea, eb]) if (Math.hypot(g.x[nd] - ex, g.y[nd] - ey) < Math.min(14, L * 0.16)) {
        const h2 = g.firstHit(s, g.x[nd], g.y[nd]);
        if ((!h2 || Math.hypot(h2.x - g.x[nd], h2.y - g.y[nd]) < 0.05) && segOK(sx, sy, g.x[nd], g.y[nd], w / 2 + 1.5, 4)) {
          endNode = nd;
          ex = g.x[nd];
          ey = g.y[nd];
        }
        break;
      }
    } else {
      const rN = Math.min(L, D) * 0.36;
      let best = -1, bd = rN;
      const cand = [];
      g.nmark++;
      g.ng.query(ex - rN, ey - rN, ex + rN, ey + rN, cand, g.nstamp, g.nmark);
      for (const nd of cand) {
        if (nd === s || !g.degree(nd) || g.degree(nd) >= 4 || g.adj[nd].some((e) => g.alive[e] && g.ebridge[e] && g.degree(nd) < 2)) continue;
        const d = Math.hypot(g.x[nd] - ex, g.y[nd] - ey);
        if (d >= bd) continue;
        const vx = g.x[nd] - sx, vy = g.y[nd] - sy, vl = Math.hypot(vx, vy);
        if (vl < 15) continue;
        if (g.minAngleAt(s, vx, vy) < 0.55 || g.minAngleAt(nd, -vx, -vy) < 0.55) continue;
        const h2 = g.firstHit(s, g.x[nd], g.y[nd]);
        if (h2 && Math.hypot(h2.x - g.x[nd], h2.y - g.y[nd]) > 0.05) continue;
        if (!segOK(sx, sy, g.x[nd], g.y[nd], w / 2 + 1.5, 5)) continue;
        best = nd;
        bd = d;
      }
      if (best >= 0) {
        endNode = best;
        ex = g.x[best];
        ey = g.y[best];
        connected = true;
      } else {
        const rE = D * 0.3;
        let be = -1, bdist = rE, px = 0, py = 0;
        for (const e of g.edgesNear(ex - rE, ey - rE, ex + rE, ey + rE)) {
          const a = g.ea[e], b = g.eb[e];
          if (g.ebridge[e] || a === s || b === s) continue;
          const d = distPtSeg(ex, ey, g.x[a], g.y[a], g.x[b], g.y[b]);
          if (d >= bdist) continue;
          const tq = Math.max(0.02, Math.min(0.98, ((ex - g.x[a]) * (g.x[b] - g.x[a]) + (ey - g.y[a]) * (g.y[b] - g.y[a])) / ((g.x[b] - g.x[a]) ** 2 + (g.y[b] - g.y[a]) ** 2 || 1)));
          const qx = g.x[a] + (g.x[b] - g.x[a]) * tq, qy = g.y[a] + (g.y[b] - g.y[a]) * tq, vx = qx - sx, vy = qy - sy, vl = Math.hypot(vx, vy);
          if (vl < 15) continue;
          const edx = g.x[b] - g.x[a], edy = g.y[b] - g.y[a], el = Math.hypot(edx, edy) || 1;
          if (Math.acos(Math.min(1, Math.abs((edx * vx + edy * vy) / (el * vl)))) < 0.6 || g.minAngleAt(s, vx, vy) < 0.55) continue;
          const h2 = g.firstHit(s, qx, qy, e);
          if (h2) continue;
          if (!segOK(sx, sy, qx, qy, w / 2 + 1.5, 5)) continue;
          be = e;
          bdist = d;
          px = qx;
          py = qy;
        }
        if (be >= 0) {
          ex = px;
          ey = py;
          connected = true;
        }
      }
    }
    const minSep = Math.min(D, L) * 0.36;
    let ok = true;
    for (const f of connected ? [0.3, 0.5] : [0.35, 0.65, 1]) {
      const x = sx + (ex - sx) * f, y = sy + (ey - sy) * f;
      if (g.clearance(x, y, minSep, [s, endNode]) < minSep * (f === 1 ? 0.8 : 1)) {
        ok = false;
        break;
      }
    }
    if (!ok || !reservedClear(sx, sy, ex, ey, w / 2 + 2) || !moatClear(sx, sy, ex, ey, w / 2 + 2)) {
      rejected++;
      RJ.sep++;
      continue;
    }
    const nb = endNode >= 0 ? (g.link(s, endNode, w, cls, false), endNode) : g.addSegment(s, ex, ey, w, cls, false, 0.5);
    accepted++;
    if (!connected) {
      const na = snapDir(ex, ey, q.ang);
      if (R() < p.continueProb) propose(ex, ey, nb, na, q.kind, q.gen + 1);
      for (const sg of [1, -1]) if (R() < p.branchProb) propose(ex, ey, nb, snapDir(ex, ey, q.ang + sg * Math.PI / 2), 1 - q.kind, q.gen + 1);
    }
    const segL = Math.hypot(ex - sx, ey - sy), step = q.kind === 0 ? L : D;
    if (segL > step * 1.35) for (let d = step * 0.6; d < segL - step * 0.4; d += step) {
      const x = sx + (ex - sx) * d / segL, y = sy + (ey - sy) * d / segL;
      for (const sg of [1, -1]) propose(x, y, -1, snapDir(x, y, q.ang + sg * Math.PI / 2), 1 - q.kind, q.gen + 1);
    }
  }
  const shoreBends = /* @__PURE__ */ new Map();
  const shoreJoins = joinShoreStreets(g, site, p.wStreet, p.blockLen, (ax, ay, bx, by, margin) => urbanAt(bx, by) > 0.25 && fortOK(bx, by, p.wStreet, true) && site.slopeAt(bx, by) < p.maxSlope && segOK(ax, ay, bx, by, margin, 2) && (!site.fine?.cd || Math.min(site.fbil(site.fine.cd, ax, ay), site.fbil(site.fine.cd, (ax + bx) / 2, (ay + by) / 2), site.fbil(site.fine.cd, bx, by)) > margin), (node2, width) => shoreBends.set(node2, width));
  if (shoreJoins) notes.push(`沿岸路：${shoreJoins} 处临水街口转入沿岸路或相邻街道。`);
  lap("streets");
  let pruned = 0, joined = 0;
  for (let pass = 0; pass < 12; pass++) {
    let changed = false;
    for (let nd = 0; nd < g.nodeCount; nd++) {
      if (g.degree(nd) !== 1 || g.nodeKeep[nd]) continue;
      const e = g.adj[nd].find((ee) => g.alive[ee]);
      if (e === void 0 || g.ecls[e] === 0) continue;
      const o = g.other(e, nd), dx = g.x[nd] - g.x[o], dy = g.y[nd] - g.y[o], dl = Math.hypot(dx, dy) || 1;
      const reachL = D * 0.75, tx = g.x[nd] + dx / dl * reachL, ty = g.y[nd] + dy / dl * reachL;
      const hit = g.firstHit(nd, tx, ty);
      if (hit && pass < 6) {
        const ea = g.ea[hit.e], eb = g.eb[hit.e], edx = g.x[eb] - g.x[ea], edy = g.y[eb] - g.y[ea], el = Math.hypot(edx, edy) || 1;
        if (Math.acos(Math.min(1, Math.abs((edx * dx + edy * dy) / (el * dl)))) > 0.55 && segOK(g.x[nd], g.y[nd], hit.x, hit.y, g.ew[e] / 2 + 1.5, 4) && urbanAt(hit.x, hit.y) > 0.2) {
          g.addSegment(nd, hit.x, hit.y, g.ew[e], g.ecls[e], false, 0.5);
          joined++;
          changed = true;
          continue;
        }
      }
      g.removeEdge(e);
      pruned++;
      changed = true;
    }
    if (!changed) break;
  }
  {
    const seen = new Uint8Array(g.nodeCount), st = [marketNode];
    seen[marketNode] = 1;
    while (st.length) {
      const u = st.pop();
      for (const e of g.adj[u]) {
        if (!g.alive[e]) continue;
        const v = g.other(e, u);
        if (!seen[v]) {
          seen[v] = 1;
          st.push(v);
        }
      }
    }
    const compOf = new Int32Array(g.nodeCount).fill(-1), comps = [];
    for (let nd = 0; nd < g.nodeCount; nd++) {
      if (seen[nd] || compOf[nd] >= 0 || !g.degree(nd)) continue;
      const cid = comps.length, list = [nd], stk = [nd];
      compOf[nd] = cid;
      let art = false, edge = false;
      while (stk.length) {
        const u = stk.pop();
        if (outlets.has(u)) edge = true;
        for (const e of g.adj[u]) {
          if (!g.alive[e]) continue;
          if (g.ecls[e] === 0) art = true;
          const v = g.other(e, u);
          if (compOf[v] < 0 && !seen[v]) {
            compOf[v] = cid;
            list.push(v);
            stk.push(v);
          }
        }
      }
      comps.push({ list, art, edge });
    }
    const mainNodes = [];
    for (let nd = 0; nd < g.nodeCount; nd++) if (seen[nd] && g.degree(nd)) mainNodes.push(nd);
    let stitched = 0;
    for (const cp of comps) {
      if (!(cp.art || cp.edge) || !mainNodes.length) continue;
      let best = null;
      for (const u of cp.list) for (let q = 0; q < mainNodes.length; q += Math.max(1, mainNodes.length / 600 | 0)) {
        const v = mainNodes[q], d = Math.hypot(g.x[u] - g.x[v], g.y[u] - g.y[v]);
        if (!best || d < best.d) best = { u, v, d };
      }
      if (!best) continue;
      const ax = g.x[best.u], ay = g.y[best.u], bx = g.x[best.v], by = g.y[best.v];
      const ok = best.d < cell * 1.5 && segOK(ax, ay, bx, by, p.wStreet / 2 + 1, 3);
      if (ok) g.addSegment(best.u, g.x[best.v], g.y[best.v], p.wStreet, 1, false, 0.5);
      else {
        const path = astar(n, costStitch, site.idx(g.x[best.u], g.y[best.u]), site.idx(g.x[best.v], g.y[best.v]), 0.32);
        if (!path) continue;
        const raw = [g.x[best.u], g.y[best.u]];
        for (let q = 1; q < path.length - 1; q++) raw.push(site.X(path[q] % n), site.Y(path[q] / n | 0));
        raw.push(g.x[best.v], g.y[best.v]);
        const pieces = routePieces(site, raw, bridges, p);
        if (!pieces) continue;
        const roads2 = pieces.map((pc) => pc.bridge ? pc : { ...pc, pts: smoothPiece(site, pc.pts, cell) });
        if (!roads2.every((pc) => estateRouteClear(pc.pts, p.wArterial / 2 + 1))) continue;
        let node2 = best.u;
        for (const pc of roads2) {
          if (pc.bridge) {
            node2 = g.addSegment(node2, pc.pts[0], pc.pts[1], p.wArterial, 0, false, 2);
            node2 = g.addSegment(node2, pc.pts[2], pc.pts[3], p.wArterial * 0.8, 0, true, 2);
            g.nodeKeep[node2] = 1;
            continue;
          }
          const pts = pc.pts;
          for (let q = 2; q < pts.length; q += 2) node2 = g.addSegment(node2, pts[q], pts[q + 1], p.wArterial, 0, false, q === pts.length - 2 ? 2 : 1);
        }
      }
      for (const u of cp.list) seen[u] = 1;
      stitched++;
    }
    const seen2 = new Uint8Array(g.nodeCount), st2 = [marketNode];
    seen2[marketNode] = 1;
    while (st2.length) {
      const u = st2.pop();
      for (const e of g.adj[u]) {
        if (!g.alive[e]) continue;
        const v = g.other(e, u);
        if (!seen2[v]) {
          seen2[v] = 1;
          st2.push(v);
        }
      }
    }
    for (let e = 0; e < g.ea.length; e++) if (g.alive[e] && !seen2[g.ea[e]] && !seen2[g.eb[e]]) {
      g.removeEdge(e);
      pruned++;
    }
    if (stitched) notes.push(`${stitched} 段出城大路与城内街道未相连，已顺地形接入。`);
    let out = false;
    for (let nd = 0; nd < g.nodeCount && !out; nd++) if (g.degree(nd) && outlets.has(nd)) out = true;
    if (!out) {
      const goals = [];
      for (let s2 = 0; s2 < 32; s2++) {
        const a = s2 / 32 * Math.PI * 2, sc = edgeS / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), k = site.idx(Math.cos(a) * sc, Math.sin(a) * sc);
        if (k >= 0 && isFinite(costA[k]) && canExit(Math.cos(a) * sc, Math.sin(a) * sc)) goals.push({ k, x: Math.cos(a) * sc, y: Math.sin(a) * sc, d: Math.hypot(Math.cos(a) * sc - M[0], Math.sin(a) * sc - M[1]) });
      }
      goals.sort((A2, B2) => A2.d - B2.d);
      let made = 0;
      const firstGate = fort?.gates?.[0];
      const startNode = firstGate ? g.locate(firstGate.exitX ?? firstGate.x, firstGate.exitY ?? firstGate.y, 6) : marketNode;
      for (const gl of goals) {
        if (made >= 2) break;
        const path = astar(n, estateCosts, site.idx(g.x[startNode], g.y[startNode]), gl.k, 0.32);
        if (!path) continue;
        const raw = [g.x[startNode], g.y[startNode]];
        for (let q = 1; q < path.length - 1; q++) raw.push(site.X(path[q] % n), site.Y(path[q] / n | 0));
        raw.push(gl.x, gl.y);
        const pieces = routePieces(site, raw, bridges, p);
        if (!pieces) continue;
        const roads2 = pieces.map((pc) => pc.bridge ? pc : { ...pc, pts: smoothPiece(site, pc.pts, cell) });
        if (!roads2.every((pc) => estateRouteClear(pc.pts, p.wArterial / 2 + 1))) continue;
        let node2 = startNode;
        for (const pc of roads2) {
          if (pc.bridge) {
            node2 = g.addSegment(node2, pc.pts[0], pc.pts[1], p.wArterial, 0, false, 2);
            node2 = g.addSegment(node2, pc.pts[2], pc.pts[3], p.wArterial * 0.8, 0, true, 2);
            continue;
          }
          const pts = pc.pts;
          for (let q = 2; q < pts.length; q += 2) node2 = g.addSegment(node2, pts[q], pts[q + 1], p.wArterial * 0.85, 0, false, 1);
        }
        g.nodeKeep[node2] = 2;
        outlets.set(node2, { target: planExit(raw, false, p.wArterial * 0.85), width: p.wArterial * 0.85, cls: 0 });
        made++;
        goals.splice(0, goals.length, ...goals.filter((o) => Math.hypot(o.x - gl.x, o.y - gl.y) > half));
      }
      if (made) notes.push("世界道路没有进入本城：顺地形开出" + made + "条出城路。");
    }
  }
  {
    let fixedX = 0;
    for (let guard = 0; guard < 4; guard++) {
      let any = false;
      const al = [];
      for (let e = 0; e < g.ea.length; e++) if (g.alive[e] && !g.ebridge[e]) al.push(e);
      const eg = new Grid(60), stamp = new Int32Array(g.ea.length + 1);
      let mark = 0;
      for (const e of al) eg.insertBox(e, Math.min(g.x[g.ea[e]], g.x[g.eb[e]]), Math.min(g.y[g.ea[e]], g.y[g.eb[e]]), Math.max(g.x[g.ea[e]], g.x[g.eb[e]]), Math.max(g.y[g.ea[e]], g.y[g.eb[e]]));
      for (const e of al) {
        if (!g.alive[e]) continue;
        const a = g.ea[e], b = g.eb[e], near = [];
        mark++;
        eg.query(Math.min(g.x[a], g.x[b]), Math.min(g.y[a], g.y[b]), Math.max(g.x[a], g.x[b]), Math.max(g.y[a], g.y[b]), near, stamp, mark);
        for (const f of near) {
          if (f === e || !g.alive[f] || g.ebridge[f]) continue;
          const c = g.ea[f], d = g.eb[f];
          if (c === a || c === b || d === a || d === b) continue;
          const r = segX(g.x[a], g.y[a], g.x[b], g.y[b], g.x[c], g.y[c], g.x[d], g.y[d], -1e-6);
          if (!r) continue;
          const x = g.x[a] + (g.x[b] - g.x[a]) * r[0], y = g.y[a] + (g.y[b] - g.y[a]) * r[0];
          const n1 = g.splitEdge(e, x, y);
          const f2 = g.adj[c].find((q) => g.alive[q] && g.other(q, c) === d);
          if (f2 !== void 0 && n1 !== c && n1 !== d) {
            const w2 = g.ew[f2], c2 = g.ecls[f2];
            g.removeEdge(f2);
            g.pushEdge(c, n1, w2, c2, false);
            g.pushEdge(n1, d, w2, c2, false);
          }
          fixedX++;
          any = true;
          break;
        }
      }
      if (!any) break;
    }
    void fixedX;
  }
  {
    const pop = input.city.population || 0;
    const spanFor = (cls) => p.maxBridgeSpan * (cls === 0 ? 1 + 0.7 * Math.max(0, Math.min(1, (pop - 2e4) / 12e4)) : 1);
    const bridgeOK = (ax, ay, bx, by, buf) => bridgeAvoidsOpenWater(site, ax, ay, bx, by) && reservedClear(ax, ay, bx, by, buf) && moatClear(ax, ay, bx, by, buf) && !(fort && fort.wall !== "open" && fort.crosses(ax, ay, bx, by)) && !(innerW && innerW.crosses(ax, ay, bx, by));
    const lim = half * 0.96;
    const chainDir = (nd) => {
      let cur = nd, prev = -1, len = 0, x = g.x[nd], y = g.y[nd];
      for (let guard = 0; guard < 8 && len < 28; guard++) {
        const e = g.adj[cur].find((f) => g.alive[f] && g.other(f, cur) !== prev);
        if (e === void 0) break;
        const o = g.other(e, cur);
        len += Math.hypot(g.x[o] - g.x[cur], g.y[o] - g.y[cur]);
        prev = cur;
        cur = o;
        x = g.x[o];
        y = g.y[o];
        if (g.degree(o) !== 2) break;
      }
      const dx = g.x[nd] - x, dy = g.y[nd] - y, L2 = Math.hypot(dx, dy);
      return L2 > 1 ? [dx / L2, dy / L2] : null;
    };
    const crossFree = (ax, ay, target) => {
      const bx = target.x, by = target.y;
      for (const f of g.edgesNear(Math.min(ax, bx) - 1, Math.min(ay, by) - 1, Math.max(ax, bx) + 1, Math.max(ay, by) + 1)) {
        if (f === target.edge) continue;
        const a = g.ea[f], b = g.eb[f];
        if (a === target.node || b === target.node) continue;
        if (segX(ax, ay, bx, by, g.x[a], g.y[a], g.x[b], g.y[b], 1e-6)) return false;
      }
      return true;
    };
    const handled = new Uint8Array(g.nodeCount + 4096);
    let spanned = 0, merged2 = 0;
    const ends = [];
    for (let nd = 0; nd < g.nodeCount; nd++) {
      if (g.degree(nd) !== 1 || outlets.has(nd)) continue;
      if (Math.abs(g.x[nd]) > lim || Math.abs(g.y[nd]) > lim) continue;
      const e = g.adj[nd].find((f) => g.alive[f]);
      if (e === void 0 || g.ebridge[e] || g.nodeKeep[nd] && g.ecls[e] !== 0) continue;
      ends.push(nd);
    }
    ends.sort((a, b) => g.ecls[g.adj[a].find((f) => g.alive[f])] - g.ecls[g.adj[b].find((f) => g.alive[f])]);
    for (const nd of ends) {
      if (handled[nd] || g.degree(nd) !== 1) continue;
      const e = g.adj[nd].find((f) => g.alive[f]);
      if (e === void 0) continue;
      const dir = chainDir(nd);
      if (!dir) continue;
      const w = g.ew[e], cls = g.ecls[e], maxSpan = spanFor(cls), x0 = g.x[nd], y0 = g.y[nd];
      let best = null;
      for (const da of [0, 0.16, -0.16, 0.32, -0.32, 0.5, -0.5]) {
        const ux = dir[0] * Math.cos(da) - dir[1] * Math.sin(da), uy = dir[0] * Math.sin(da) + dir[1] * Math.cos(da);
        const reach = maxSpan + 2 * w + 70;
        let wetStart = -1, wetEnd = -1, bad = false;
        for (let s = 1; s <= reach; s += 1.5) {
          const x = x0 + ux * s, y = y0 + uy * s, wet2 = site.wet(x, y);
          if (wet2) {
            if (site.seaAt(x, y)) {
              bad = true;
              break;
            }
            if (wetEnd >= 0) {
              bad = true;
              break;
            }
            if (wetStart < 0) {
              if (s > 34 + w) {
                bad = true;
                break;
              }
              wetStart = s;
            }
          } else if (wetStart >= 0 && wetEnd < 0) {
            wetEnd = s;
            break;
          }
        }
        if (bad || wetStart < 0 || wetEnd < 0 || wetEnd - wetStart > maxSpan) continue;
        let land = wetEnd + w / 2 + 3;
        while (land < wetEnd + 30 && site.wet(x0 + ux * land, y0 + uy * land, w / 2 + 1)) land += 1.5;
        const lx = x0 + ux * land, ly = y0 + uy * land;
        if (site.wet(lx, ly, w / 2 + 1) || Math.abs(lx) > lim || Math.abs(ly) > lim) continue;
        if (!bridgeOK(x0, y0, lx, ly, w / 2 + 1) || g.firstHit(nd, lx, ly)) continue;
        const rT = Math.max(34, w * 4);
        let target = null;
        const near = [];
        g.nmark++;
        g.ng.query(lx - rT, ly - rT, lx + rT, ly + rT, near, g.nstamp, g.nmark);
        for (const m of near) {
          if (m === nd || !g.degree(m)) continue;
          const d = Math.hypot(g.x[m] - lx, g.y[m] - ly);
          if (d > rT || (g.x[m] - x0) * ux + (g.y[m] - y0) * uy < wetEnd) continue;
          const facing = g.degree(m) === 1 ? (() => {
            const dm = chainDir(m);
            return dm ? -(dm[0] * ux + dm[1] * uy) : 0;
          })() : 0;
          const score2 = d - (facing > 0.6 ? 25 : 0) + (g.degree(m) === 1 && facing <= 0.6 ? 20 : 0);
          if (!target || score2 < target.score) target = { node: m, x: g.x[m], y: g.y[m], score: score2 };
        }
        for (const f of g.edgesNear(lx - rT, ly - rT, lx + rT, ly + rT)) {
          if (g.ebridge[f]) continue;
          const a = g.ea[f], b = g.eb[f], t2 = projSeg(lx, ly, g.x[a], g.y[a], g.x[b], g.y[b]);
          if (t2 <= 0.02 || t2 >= 0.98) continue;
          const px = g.x[a] + (g.x[b] - g.x[a]) * t2, py = g.y[a] + (g.y[b] - g.y[a]) * t2, d = Math.hypot(px - lx, py - ly);
          if (d > rT || (px - x0) * ux + (py - y0) * uy < wetEnd) continue;
          if (!target || d < target.score) target = { edge: f, x: px, y: py, score: d };
        }
        if (!target) continue;
        const tail = Math.hypot(target.x - lx, target.y - ly);
        if (tail > 1.5 && (!segOK(lx, ly, target.x, target.y, Math.min(2, w / 2), 2) || !crossFree(lx, ly, target))) continue;
        const score = wetEnd - wetStart + target.score * 1.4 + Math.abs(da) * 60;
        if (!best || score < best.score) best = { lx, ly, target, score, span: wetEnd - wetStart, mx: x0 + ux * (wetStart + wetEnd) / 2, my: y0 + uy * (wetStart + wetEnd) / 2 };
      }
      if (best) {
        const landing = g.addSegment(nd, best.lx, best.ly, Math.max(5, w * 0.85), cls, true, 0.5);
        g.nodeKeep[nd] = g.nodeKeep[landing] = 1;
        let end = landing;
        if (Math.hypot(best.target.x - best.lx, best.target.y - best.ly) > 1.5) end = g.addSegment(landing, best.target.x, best.target.y, w, cls, false, 1.5);
        else if (best.target.node !== void 0 && best.target.node !== landing) g.link(landing, best.target.node, w, cls, false);
        handled[nd] = 1;
        if (best.target.node !== void 0) handled[best.target.node] = 1;
        void end;
        bridges.push({ a: [x0, y0], b: [best.lx, best.ly], x: best.mx, y: best.my, w: best.span });
        spanned++;
        continue;
      }
      if (cls !== 0) continue;
      let join = null;
      for (const f of g.edgesNear(x0 - 110, y0 - 110, x0 + 110, y0 + 110)) {
        if (g.onEdge(nd, f) || g.ebridge[f]) continue;
        const a = g.ea[f], b = g.eb[f], t2 = Math.max(0, Math.min(1, projSeg(x0, y0, g.x[a], g.y[a], g.x[b], g.y[b])));
        const px = g.x[a] + (g.x[b] - g.x[a]) * t2, py = g.y[a] + (g.y[b] - g.y[a]) * t2, d = Math.hypot(px - x0, py - y0);
        if (d < 4 || d > 110 || ((px - x0) * dir[0] + (py - y0) * dir[1]) / d < -0.2) continue;
        if (g.edgeBetween(nd, a) >= 0 || g.edgeBetween(nd, b) >= 0) continue;
        if (!join || d < join.d) join = { x: px, y: py, d };
      }
      if (join && segOK(x0, y0, join.x, join.y, w / 2 + 0.5, 2)) {
        const hit = g.firstHit(nd, join.x, join.y);
        if (!hit || Math.hypot(hit.x - join.x, hit.y - join.y) < 1) {
          g.addSegment(nd, join.x, join.y, Math.min(w, p.wStreet * 1.3), Math.max(1, cls), false, 1.5);
          merged2++;
        }
      }
    }
    if (spanned) notes.push(`${spanned} 处断在河边的路修桥接到对岸。`);
    void merged2;
  }
  lap("prune");
  if (small < 0.55 && walled && !planned && CP.kind !== "fort" && CP.kind !== "pass") completeWalledDistrict(fort, g, site, p, segOK);
  if (fort && fort.wall !== "open" && fort.gates.length) {
    const moatW0 = fort.moats.length ? fort.moats.reduce((m2, mo) => Math.max(m2, mo.w || 0), 0) : 0;
    const buf = CP.wallW / 2 + (moatW0 ? 14 + moatW0 + 8 : 10);
    const districtFaces = new Uint8Array(g.nodeCount);
    for (const face of g.faces()) {
      if (face.some((nd) => fort.inside(g.x[nd], g.y[nd]) || fort.dWall(g.x[nd], g.y[nd], buf + 1) < buf)) continue;
      const poly = face.flatMap((nd) => [g.x[nd], g.y[nd]]), a = area(poly);
      if (a < 500 || a > p.blockLen * p.blockDepth * 5) continue;
      const [x, y] = centroidOf(poly);
      if (urbanAt(x, y) < 0.65 || site.wet(x, y, 5) || site.slopeAt(x, y) > p.maxSlope) continue;
      for (const nd of new Set(face)) districtFaces[nd]++;
    }
    const harborPortals = new Set(precincts.filter((pr) => pr.mode === "harbor" && pr.portal).map((pr) => g.nearestNode(...pr.portal, 0.1)));
    const countryNetwork = () => {
      const reached = new Uint8Array(g.nodeCount), stack = [];
      for (let nd = 0; nd < g.nodeCount; nd++) {
        if (!g.degree(nd) || fort.inside(g.x[nd], g.y[nd])) continue;
        if (!outlets.has(nd) && !(districtFaces[nd] >= 2) && nd !== CP.portLanding && !harborPortals.has(nd)) continue;
        reached[nd] = 1;
        stack.push(nd);
      }
      while (stack.length) {
        const u = stack.pop();
        for (const e of g.adj[u]) {
          const v = g.other(e, u);
          if (!g.alive[e] || reached[v] || fort.inside(g.x[v], g.y[v])) continue;
          reached[v] = 1;
          stack.push(v);
        }
      }
      return reached;
    };
    const costG = buildCost(site, p, false), wallBand = new Uint8Array(N);
    for (let k = 0; k < N; k++) {
      const x = site.X(k % n), y = site.Y(k / n | 0);
      const dw = fort.inside(x, y) ? 0 : fort.dWall(x, y, buf + 120);
      if (dw < buf || !inRouteFrame(x, y)) {
        costG[k] = Infinity;
        wallBand[k] = 1;
        continue;
      }
      if (!isFinite(costG[k])) continue;
      if (dw < buf + 120) costG[k] *= 1 + 3 * (1 - (dw - buf) / 120);
      if (site.riverD[k] < Math.max(cell * 0.75, 4)) {
        const w = site.riverWidthAt(x, y);
        costG[k] = w > p.maxBridgeSpan ? Infinity : costG[k] + 18 + w * 0.25;
      }
    }
    let madeG = 0, droppedG = 0;
    for (const gt of fort.gates.slice()) {
      const country = countryNetwork();
      if (gateRoadNodes(g, fort, gt).some((nd) => country[nd])) continue;
      const secondary = gt.secondary;
      const ol = Math.hypot(gt.ox, gt.oy) || 1, ox = gt.ox / ol, oy = gt.oy / ol;
      let O = null;
      const from = gt.fixed ? gt.depart : buf + cell * 0.8;
      for (let d0 = from; d0 <= from + cell * 3; d0 += cell * 0.5) {
        const x = gt.fixed ? gt.exitX + ox * (d0 - from) : gt.x + ox * d0;
        const y = gt.fixed ? gt.exitY + oy * (d0 - from) : gt.y + oy * d0;
        const k = site.idx(x, y);
        if (k >= 0 && isFinite(costG[k])) {
          O = [x, y, k];
          break;
        }
      }
      let path = null;
      if (O && !secondary) {
        const nodeAt = /* @__PURE__ */ new Map(), src = [];
        for (let nd = 0; nd < g.nodeCount; nd++) {
          if (!country[nd]) continue;
          const dx = g.x[nd] - gt.x, dy = g.y[nd] - gt.y;
          if (gt.fixed && dx * ox + dy * oy < from + cell * 0.6) continue;
          const k = site.idx(g.x[nd], g.y[nd]);
          if (k < 0 || wallBand[k] || !isFinite(costG[k])) continue;
          if (fort.inside(g.x[nd], g.y[nd]) || fort.dWall(g.x[nd], g.y[nd], buf + 1) < buf) continue;
          if (Math.hypot(g.x[nd] - gt.x, g.y[nd] - gt.y) < Math.max(buf + 60, from + cell * 1.5)) continue;
          if (!nodeAt.has(k)) {
            nodeAt.set(k, nd);
            src.push(k);
          }
        }
        for (let s2 = 0; s2 < 96; s2++) {
          const a = s2 / 96 * Math.PI * 2;
          if (Math.cos(a) * ox + Math.sin(a) * oy < 0.45) continue;
          const sc = edgeS / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))), k = site.idx(Math.cos(a) * sc, Math.sin(a) * sc);
          if (k >= 0 && isFinite(costG[k]) && canExit(site.X(k % n), site.Y(Math.floor(k / n)))) src.push(k);
        }
        const dF = dijkstra(n, costG, src);
        if (isFinite(dF[O[2]])) {
          path = [O[2]];
          let k = O[2];
          const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1];
          for (let guard = 0; guard < n * 4 && dF[k] > 0; guard++) {
            const i = k % n, j = k / n | 0;
            let bk = -1, bv = dF[k];
            for (let d = 0; d < 8; d++) {
              const ii = i + DI[d], jj = j + DJ[d];
              if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
              const q = jj * n + ii;
              if (dF[q] < bv) {
                bv = dF[q];
                bk = q;
              }
            }
            if (bk < 0) break;
            path.push(bk);
            k = bk;
          }
          if (dF[k] > 0) path = null;
          else path.endNode = nodeAt.has(k) ? nodeAt.get(k) : -1;
        }
      }
      let pieces = null, raw = null;
      if (path) {
        const head = gt.fixed ? [gt.exitX, gt.exitY] : [gt.x, gt.y];
        raw = head.slice();
        if (Math.hypot(O[0] - head[0], O[1] - head[1]) > 1) raw.push(O[0], O[1]);
        for (let q = 1; q < path.length - 1; q++) raw.push(site.X(path[q] % n), site.Y(path[q] / n | 0));
        const last = path[path.length - 1];
        if (path.endNode >= 0) raw.push(g.x[path.endNode], g.y[path.endNode]);
        else raw.push(site.X(last % n), site.Y(last / n | 0));
        pieces = routePieces(site, raw, bridges, p);
      }
      if (!pieces) {
        fort.gates.splice(fort.gates.indexOf(gt), 1);
        const ang = gt.passageAngle ?? Math.atan2(gt.oy, gt.ox);
        const bx = gt.x + Math.cos(ang) * (CP.wallW * 0.5 + 13), by = gt.y + Math.sin(ang) * (CP.wallW * 0.5 + 13);
        fort.features = fort.features.filter((f) => {
          if (f.kind === "gatehouse") return f.x !== gt.x || f.y !== gt.y;
          if (f.kind === "barbican") return f.x !== bx || f.y !== by;
          return true;
        });
        for (let e = 0; e < g.ea.length; e++) {
          if (!g.alive[e]) continue;
          const ax = g.x[g.ea[e]], ay = g.y[g.ea[e]], bx2 = g.x[g.eb[e]], by2 = g.y[g.eb[e]];
          const onLead = (x, y) => {
            const dx = x - gt.x, dy = y - gt.y, d = dx * gt.ox + dy * gt.oy;
            return Math.abs(dx * gt.oy - dy * gt.ox) < 2 && d >= -1 && d <= gt.reach + 1 || distPtSeg(x, y, gt.x + gt.ox * gt.reach, gt.y + gt.oy * gt.reach, gt.exitX, gt.exitY) < 2;
          };
          if (gt.fixed && onLead(ax, ay) && onLead(bx2, by2) || distPtSeg(gt.x, gt.y, ax, ay, bx2, by2) < 25 && fort.crosses(ax, ay, bx2, by2)) g.removeEdge(e);
        }
        droppedG++;
        continue;
      }
      const links = gateRoadNodes(g, fort, gt);
      let inNode = links.length ? links[0] : -1, bd = links.length ? 0 : 40;
      for (let nd = 0; nd < g.nodeCount; nd++) {
        if (!g.degree(nd)) continue;
        const d = Math.hypot(g.x[nd] - gt.x, g.y[nd] - gt.y);
        if (d < bd) {
          bd = d;
          inNode = nd;
        }
      }
      let node2 = inNode >= 0 ? inNode : g.locate(gt.x, gt.y, 3);
      if (gt.fixed && !links.length) {
        node2 = g.locate(gt.x, gt.y, 1);
        node2 = g.addSegment(node2, gt.x + gt.ox * gt.reach, gt.y + gt.oy * gt.reach, p.wArterial, 0, false, 1);
        node2 = g.addSegment(node2, gt.exitX, gt.exitY, p.wArterial, 0, false, 1);
      }
      g.nodeKeep[node2] = 2;
      const w0 = p.wStreet * 1.25;
      for (const pc of pieces) {
        if (pc.bridge) {
          const a = g.locate(pc.pts[0], pc.pts[1], 2);
          if (a !== node2) node2 = g.addSegment(node2, pc.pts[0], pc.pts[1], w0, 1);
          node2 = g.addSegment(node2, pc.pts[2], pc.pts[3], Math.max(5, w0 * 0.85), 1, true, 2);
          g.nodeKeep[node2] = 1;
          continue;
        }
        const pts = !gt.fixed && pc === pieces[0] && pc.pts.length >= 6 ? [pc.pts[0], pc.pts[1], ...smoothPiece(site, pc.pts.slice(2), cell)] : smoothPiece(site, pc.pts, cell);
        for (let q = 2; q < pts.length; q += 2) node2 = g.addSegment(node2, pts[q], pts[q + 1], w0, 1, false, q === pts.length - 2 ? 3 : 1);
      }
      g.nodeKeep[node2] = 2;
      if (path.endNode < 0) outlets.set(node2, { target: planExit(raw, false, w0), width: w0, cls: 1 });
      gt.road = true;
      madeG++;
    }
    if (madeG) notes.push(`城门出路：${madeG} 座城门外原本没有路，顺地形修了出城路，接到最近的路网或通往图外。`);
    if (droppedG) notes.push(`${droppedG} 座城门门外修不出路（水面或陡坡）：不开这几座门。`);
  }
  if (input.navigation) weaveQuays(site, input.navigation, g, p, segOK, reservedClear, urbanAt);
  const docks = [], builtBridges = [];
  for (let e = 0; e < g.ea.length; e++) {
    if (!g.alive[e] || !g.ebridge[e]) continue;
    const a = [g.x[g.ea[e]], g.y[g.ea[e]]], b = [g.x[g.eb[e]], g.y[g.eb[e]]];
    builtBridges.push({ a, b, width: g.ew[e], x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2 });
  }
  let HB = null;
  if (axes.terrain === "estuary" || /port/.test(input.city.type || "") || CP.kind === "port") HB = buildHarbor({ site, p, M, builtR, input, g, marketNode, urbanAt, bridges: builtBridges, fort: typeof fort !== "undefined" ? fort : null, wallW: CP.wallW, clearOfMoat });
  if (HB && HB.docks.length) {
    for (const d of HB.docks) docks.push(d);
    notes.push(`港口：沿${HB.waterKind === 1 ? "海" : HB.waterKind === 2 ? "湖" : "河"}岸筑码头岸壁${HB.lights.length ? "、防波堤与灯塔" : ""}，共 ${HB.docks.filter((d) => d.kind === "pier").length} 座栈桥。`);
  } else HB = null;
  if (!HB && (input.city.ancientPort || axes.terrain === "estuary" || axes.terrain === "river" || an.riverW >= 28 && an.riverNear < builtR * 1.5)) {
    const creekAtLanding = creekWater(site, 3.5);
    const want2 = Math.min(10, 2 + Math.round(Math.sqrt(input.city.population / 4e3)));
    const cands = [];
    for (let nd = 0; nd < g.nodeCount; nd++) {
      if (!g.degree(nd)) continue;
      const x = g.x[nd], y = g.y[nd];
      if (urbanAt(x, y) < 0.3) continue;
      const sd = Math.min(site.bil(site.shoreD, x, y), Math.max(0, site.riverDist(x, y, 300)));
      if (sd < 70) cands.push({ nd, d: Math.hypot(x - M[0], y - M[1]) });
    }
    cands.sort((a, b) => a.d - b.d || a.nd - b.nd);
    const roots = [];
    for (const cd of cands) {
      if (docks.length >= want2) break;
      const x0 = g.x[cd.nd], y0 = g.y[cd.nd];
      let ga = gradAngle(site, x0, y0);
      if (ga === null) continue;
      const dx = -Math.cos(ga), dy = -Math.sin(ga);
      let entry = -1;
      for (let d = 2; d < 90; d += 1.5) if (site.wet(x0 + dx * d, y0 + dy * d)) {
        entry = d;
        break;
      }
      if (entry < 0) continue;
      const rx = x0 + dx * (entry - 3), ry = y0 + dy * (entry - 3);
      if (creekAtLanding?.(rx, ry) || !clearOfMoat(x0, y0, rx, ry, 3) || roots.some((r) => Math.hypot(r[0] - rx, r[1] - ry) < 45)) continue;
      if (builtBridges.some((b) => distPtSeg(rx, ry, b.a[0], b.a[1], b.b[0], b.b[1]) < 40)) continue;
      const wx = x0 + dx * (entry + 4), wy = y0 + dy * (entry + 4);
      if (site.waterKindAt(wx, wy) === 4) continue;
      const onRiver = !site.seaAt(wx, wy);
      if (onRiver && site.riverDist(wx, wy, 100) > Math.max(4, site.fine?.cf || 0)) continue;
      const rw = onRiver ? site.riverWidthAt(x0 + dx * (entry + 4), y0 + dy * (entry + 4)) : 0;
      if (onRiver && rw < 28) continue;
      const reach = berthReach(site, rx + dx * 3, ry + dy * 3, dx, dy);
      const desired = onRiver ? Math.min(rw * 0.3, 26) : (p.quayKind === "quay" ? 34 : 58) * (0.8 + 0.4 * R());
      const len = Math.min(desired, reach);
      if (len < 4) continue;
      const wd = p.quayKind === "quay" ? onRiver ? 9 : 14 : 5;
      const ex2 = rx + dx * (len + 3), ey2 = ry + dy * (len + 3);
      let open = true;
      for (let d = 6; d <= len + 18; d += 3) if (!site.wet(rx + dx * d, ry + dy * d)) {
        open = false;
        break;
      }
      if (!open) continue;
      const nx = -dy * wd / 2, ny = dx * wd / 2;
      const poly = Float32Array.from([rx + nx, ry + ny, ex2 + nx, ey2 + ny, ex2 - nx, ey2 - ny, rx - nx, ry - ny]);
      if (!clearOfBridge(poly, builtBridges)) continue;
      const access = landingAccess(fort, x0, y0, rx, ry);
      if (!access || fort && fort.wall !== "open" && fort.crosses(rx, ry, ex2, ey2)) continue;
      if (!roadTouchesDock(g, poly, p.wArterial + 2)) {
        if (!site.segDry(x0, y0, rx, ry, 1, 2) || g.firstHit(cd.nd, rx, ry) || !estateClear(estate, x0, y0, rx, ry, 3) || innerW && innerW.crosses(x0, y0, rx, ry)) continue;
        const entrance = typeof access === "object" ? g.addSegment(cd.nd, access.x, access.y, 4, 2, false, 0.05) : cd.nd;
        const rn = g.addSegment(entrance, rx, ry, 4, 2, false, 0.3);
        g.nodeKeep[rn] = 3;
      }
      if (typeof access === "object") installSideGate(fort, access);
      docks.push({ poly, kind: p.quayKind + (onRiver ? "-river" : "") });
      roots.push([rx, ry]);
    }
    if (!docks.length) notes.push("近水但没有满足开阔水面与陆侧可达的岸段，未建码头。");
  }
  lap("docks");
  organizeCreekCrossings(g, site, p.maxBridgeSpan, (a, b, w) => segOK(...a, ...b, w / 2 + 1, 3));
  const linked = connectedNodes(g, liveMarketNode(g, marketNode, M[0], M[1]));
  for (let e = 0; e < g.ea.length; e++) if (g.alive[e] && !linked.has(g.ea[e])) g.removeEdge(e);
  const blocks = [];
  let degenerate = 0, rural = 0;
  {
    const faces = g.faces(), plotsInUse = plotOccupancy(blocks);
    const typical = L * D;
    for (const f0 of faces) {
      let f = f0.slice();
      for (let changed = true; changed && f.length >= 3; ) {
        changed = false;
        for (let i = 0; i < f.length; i++) {
          const a = f[(i - 1 + f.length) % f.length], c2 = f[(i + 1) % f.length];
          if (a === c2) {
            f.splice(i, 1);
            f.splice(i % f.length, 1);
            changed = true;
            break;
          }
        }
        for (let i = 0; i < f.length; i++) if (f[i] === f[(i + 1) % f.length]) {
          f.splice(i, 1);
          changed = true;
          break;
        }
      }
      if (f.length < 3) continue;
      const poly = [];
      for (const nd of f) poly.push(g.x[nd], g.y[nd]);
      const A = area(poly);
      if (A <= 60) continue;
      const bb = bbox(poly);
      let su = 0, sw = 0, st = 0, sIn = 0;
      const step = Math.max(innerW ? 6 : 12, Math.sqrt(A) / 9);
      for (let y = bb[1] + step / 2; y < bb[3]; y += step) for (let x = bb[0] + step / 2; x < bb[2]; x += step) {
        if (!pointInPoly(x, y, poly)) continue;
        st++;
        if (urbanAt(x, y) > 0.4) su++;
        if (site.wet(x, y)) sw++;
        if (innerW && innerW.dWall(x, y, innerW.dOff + 2) < innerW.dOff + 1) sIn++;
      }
      if (innerW && st && sIn / st > 0.3) {
        if (globalThis.DBGF) DBGF.push({ poly, A, why: "inner" });
        rural++;
        continue;
      }
      if (!st) {
        const [cx2, cy2] = [(bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2];
        st = 1;
        su = urbanAt(cx2, cy2) > 0.4 ? 1 : 0;
      }
      let palaceFace = false;
      if (fort && fort.palace && fort.frame) {
        const [pcx, pcy] = centroidOf(poly), F2 = fort.frame, du = (pcx - F2.cx) * F2.ux + (pcy - F2.cy) * F2.uy, dv = (pcx - F2.cx) * -F2.uy + (pcy - F2.cy) * F2.ux, pl = fort.palace;
        palaceFace = du > pl.u0 && du < pl.u1 && dv > pl.v0 && dv < pl.v1;
      }
      const minCover = 0.5 - (A < typical * 2.2 ? 0.18 * p.smallScale : 0);
      if (!palaceFace && (su / st < minCover || A > typical * 14)) {
        if (globalThis.DBGF) DBGF.push({ poly, A, why: su / st < minCover ? "rural" : "big", info: [su, st] });
        rural++;
        continue;
      }
      if (sw / st > 0.6) continue;
      const dist2 = [], cl = [];
      for (let i = 0; i < f.length; i++) {
        const e = g.edgeBetween(f[i], f[(i + 1) % f.length]);
        const w = e >= 0 ? g.ew[e] : 4, br = e >= 0 && g.ebridge[e];
        dist2.push(w / 2 + (br ? 3 : 1.2));
        cl.push(e >= 0 ? br ? 255 : g.ecls[e] : 255);
      }
      const ins = insetEdges(poly, dist2);
      if (!ins) {
        if (globalThis.DBGF) DBGF.push({ poly, A, why: "inset" });
        degenerate++;
        continue;
      }
      const inner = ins.inner, ia = area(inner);
      if (ia < 40 || plotsInUse.overlaps(inner)) {
        degenerate++;
        continue;
      }
      if (precincts.length && precinctOverlap(precincts, inner) || estate && bb[0] < estate.bounds[2] && bb[2] > estate.bounds[0] && bb[1] < estate.bounds[3] && bb[3] > estate.bounds[1] && polysOverlap(inner, estate.ring)) continue;
      if (outerDefenses.some(([ax, ay, bx, by, width]) => bb[0] <= Math.max(ax, bx) + width && bb[2] >= Math.min(ax, bx) - width && bb[1] <= Math.max(ay, by) + width && bb[3] >= Math.min(ay, by) - width && distPolySeg(inner, ax, ay, bx, by) < width)) continue;
      if (site.fine?.ancient?.forest && !site.rootFree(inner)) continue;
      const edgeCls = Uint8Array.from(ins.edges.map((e) => cl[e]));
      const [cx, cy] = centroidOf(inner), dm = Math.hypot(cx - M[0], cy - M[1]);
      const d0 = Math.max(0.15, Math.min(1, 1.15 - Math.pow(dm / (builtR * 1.05), 1.4) * p.densityFalloff * 0.8 - site.slopeAt(cx, cy) * (axes.terrain === "valley" ? 2.5 : 1)));
      const wealth = wealthAt(cx, cy), ae2 = nearestArterialAngle(g, cx, cy, 200), artP = ae2 ? Math.exp(-ae2[1] / 90) : 0;
      const outside = walled && !fort.inside(cx, cy);
      const localCost = climateCosts ? site.bil(climateCosts, cx, cy) : 0;
      const density = Math.max(0.12, Math.min(1, -0.19 * localCost + 0.55 * d0 + 0.32 * (1 - wealth) + 0.18 * artP + 0.16 * nzD(cx / 350 + 11, cy / 350) - (wealth > 0.68 ? 0.18 : 0) - (outside ? 0.12 : 0) - 0.08));
      blocks.push({ id: blocks.length, poly: Float32Array.from(inner), edgeCls, kind: ia < 260 ? BLOCK_KIND.garden : BLOCK_KIND.res, density, wealth, bbox: bbox(inner), area: ia, face: Float32Array.from(poly) });
      plotsInUse.add(blocks[blocks.length - 1]);
    }
  }
  {
    const byDist = blocks.filter((b) => b.kind === BLOCK_KIND.res).map((b) => {
      const [cx, cy] = centroidOf(b.poly);
      return { b, d: Math.hypot(cx - M[0], cy - M[1]) };
    }).sort((a, b) => a.d - b.d || a.b.id - b.b.id);
    const small2 = input.city.population < 1e4;
    const inside = byDist.filter(({ b }) => !walled || fort.inside(...centroidOf(b.poly)));
    if (small2 && CP.kind !== "pass") {
      const maxMarket = Math.min(Math.max(550, input.city.population * 0.4), inside.reduce((sum, q) => sum + q.b.area, 0) * 0.08);
      for (const { b } of inside) {
        const parcel = planFrontage(b, 260, maxMarket, site);
        if (!parcel) continue;
        commitFrontage(blocks, b, parcel).kind = BLOCK_KIND.market;
        break;
      }
    } else if (CP.kind !== "pass") {
      const mkt = inside.find(({ b }) => b.area > 700 && b.area <= 9e3);
      if (mkt) mkt.b.kind = BLOCK_KIND.market;
    }
    if (CP.regime === "cityState") {
      const sq = inside.find(({ b }) => b.kind === BLOCK_KIND.res && b.area >= 700 && b.area <= 12e3);
      if (sq) sq.b.kind = BLOCK_KIND.market;
    }
    for (const b of blocks) {
      if (b.kind !== BLOCK_KIND.res) continue;
      const [cx, cy] = centroidOf(b.poly);
      if (docks.some((d) => d.kind !== "mole" && Math.hypot(d.poly[0] - cx, d.poly[1] - cy) < (d.kind === "quay" ? 70 : 130))) b.kind = BLOCK_KIND.harbor;
    }
  }
  const coreCtx = { CP, p, M, site, input, R, builtR, extraFort: null, inner: innerW, estate, wonderReplacedSeat };
  const coreLabels = coreBlocks(coreCtx, fort, blocks, g);
  if (fort?.passPlan || fort?.stronghold) fortCourts(coreCtx, fort, blocks, g, coreLabels);
  buildCapitalEstate(coreCtx, fort, blocks, estate);
  if (!fort?.passPlan?.compact) for (const t2 of institutions(coreCtx, fort, blocks)) coreLabels.push(t2);
  {
    const posh = /* @__PURE__ */ new Set(["palace", "yamen", "castle", "cathedral", "residenz", "saray", "temple", "jami", "townhall"]);
    const anchors = blocks.filter((b) => b.role && posh.has(b.role)).map((b) => centroidOf(b.poly));
    if (anchors.length) for (const b of blocks) {
      if (b.kind !== BLOCK_KIND.res || b.village) continue;
      const [x, y] = centroidOf(b.poly);
      let d = Infinity;
      for (const a of anchors) d = Math.min(d, Math.hypot(a[0] - x, a[1] - y));
      const k = Math.exp(-d / 160);
      b.wealth = Math.min(1, b.wealth + 0.25 * k);
      b.density = Math.max(0.12, b.density - 0.12 * k);
    }
  }
  const fortOut = fort && fort.wall !== "open" ? fort : fort && fort.walls && fort.walls.length ? fort : coreCtx.extraFort;
  lap("blocks");
  const roadIdx = { segs: [] };
  for (let e = 0; e < g.ea.length; e++) if (g.alive[e]) roadIdx.segs.push(e);
  const nearRoad = (poly, pad) => {
    const bb = bbox(poly);
    for (const e of g.edgesNear(bb[0] - 20, bb[1] - 20, bb[2] + 20, bb[3] + 20)) {
      const a = g.ea[e], b = g.eb[e];
      if (distPolySeg(poly, g.x[a], g.y[a], g.x[b], g.y[b]) < g.ew[e] / 2 + pad) return true;
    }
    return false;
  };
  {
    marketNode = liveMarketNode(g, marketNode, M[0], M[1]);
    const nr = ribbonSuburbs({ site, p, input, g, blocks, M, builtR, marketNode, fort: walled ? fort : null, CP, docks, edgeS, cell, quays: HB && HB.quays ? HB.quays : [] });
    if (nr && CP.regime === "nomad") notes.push("沿主要来路分布着成片的毡帐，帐外留出牧草地。");
    else if (nr && !walled) notes.push(`沿主要来路加建 ${nr} 段临街宅地，屋后留出菜园和田地。`);
    else if (nr) notes.push(`关厢：城门外沿出城路两侧排开 ${nr} 段临街房屋，离城越远越疏。`);
  }
  const gateApproaches = [];
  for (const gt of fixedFortApproach ? fort.gates : []) {
    if (!gt.fixed || !Number.isFinite(gt.exitX)) continue;
    const lx = gt.x + gt.ox * gt.reach, ly = gt.y + gt.oy * gt.reach;
    gateApproaches.push([gt.x, gt.y, lx, ly, p.wArterial / 2], [lx, ly, gt.exitX, gt.exitY, p.wArterial / 2]);
  }
  addRiverFrontage({
    site,
    g,
    blocks,
    docks,
    defenses: [...fortOut?.mask || [], ...gateApproaches],
    seed: p.seed,
    maxSlope: p.maxSlope,
    urbanAt,
    clearOfMoat
  });
  const daughterCity = addDaughterCity({
    site,
    g,
    fort,
    blocks,
    marketNode,
    builtR,
    urbanComponents,
    kind: CP.kind,
    maxSlope: p.maxSlope,
    culture: p.axes.culture,
    streetWidth: p.wStreet
  });
  if (daughterCity) {
    const [left, , right] = bbox(daughterCity.ring);
    coreLabels.push({ text: daughterCity.name, x: daughterCity.center[0], y: daughterCity.center[1], kind: "landmark", role: "daughter-city", len: right - left });
  }
  const trackClear = (ax, ay, bx, by) => (!daughterCity || distPolySeg(daughterCity.ring, ax, ay, bx, by) > 3) && estateClear(estate, ax, ay, bx, by, 2) && clearOfMoat(ax, ay, bx, by, 2) && (!walled || !fort.inside(bx, by) && !fort.crosses(ax, ay, bx, by)) && !gateApproaches.some(([x, y, u, v, w]) => distSegSeg(ax, ay, bx, by, x, y, u, v) < w + 1.3);
  for (const [node2, outlet] of outlets) {
    if (!g.degree(node2) || !outlet.target) continue;
    const [x, y] = outlet.target;
    const end = g.addSegment(node2, x, y, outlet.width, outlet.cls, false, 1e-3);
    g.nodeKeep[end] = 2;
    if (g.nodeKeep[node2] === 2 && g.degree(node2) > 1) g.nodeKeep[node2] = 1;
  }
  if (precincts.length) {
    let count = 0;
    for (const block of blocks) if (!precinctOverlap(precincts, block.poly)) {
      block.id = count;
      blocks[count++] = block;
    }
    blocks.length = count;
  }
  if (input.navigation) buildCanalFrontages(site, input.navigation, blocks, nearRoad, precincts, fortOut, wealthAt, urbanAt);
  const RU = countryside({ site, p, input, g, blocks, M, builtR, docks, fort, trackClear, precincts });
  for (const t2 of RU.notes) notes.push(t2);
  const hedges = RU.hedges, trees = RU.trees, wet = RU.wet;
  for (const track of RU.farmTracks) {
    let node2 = g.addNode(track[0], track[1]);
    g.nodeKeep[node2] = 3;
    for (let i = 2; i < track.length; i += 2)
      node2 = g.addSegment(node2, track[i], track[i + 1], 2.6, 2, false, 0.05);
  }
  if (fort?.wall === "rect") for (let nd = 0; nd < g.nodeCount; nd++) {
    let end = nd;
    while (!g.nodeKeep[end] && g.degree(end) === 1) {
      const e = g.adj[end].find((e2) => g.alive[e2]);
      if (g.ecls[e] === 0 || g.ebridge[e]) break;
      end = g.other(e, end);
      g.removeEdge(e);
      pruned++;
    }
  }
  for (let nd = 0; nd < g.nodeCount; nd++) {
    if (g.degree(nd) !== 1 || g.nodeKeep[nd]) continue;
    const chain = [];
    let cur = nd, prev = -1, len = 0, ok = false;
    for (let guard = 0; guard < 12; guard++) {
      const e = g.adj[cur].find((e2) => g.alive[e2] && g.other(e2, cur) !== prev);
      if (e === void 0 || g.ecls[e] === 0 || g.ebridge[e]) break;
      const o = g.other(e, cur);
      len += Math.hypot(g.x[o] - g.x[cur], g.y[o] - g.y[cur]);
      chain.push(e);
      const dg = g.degree(o);
      if (dg >= 3 || dg === 1) {
        ok = true;
        break;
      }
      if (g.nodeKeep[o]) break;
      prev = cur;
      cur = o;
    }
    if (ok && len < 80) for (const e of chain) {
      g.removeEdge(e);
      pruned++;
    }
  }
  lap("rural");
  const img = site.fine ? terrainImageFine(site, p, input, RU.cover) : terrainImage(site, p, urban, input);
  const contours = contourLines(site);
  const water3 = site.fine ? waterRingsFine(site) : waterRings(site);
  lap("terrain");
  straightenMoatCrossings(g, fortOut?.moats || [], fort, site);
  spanWaterCrossings(g, input.hydro?.creeks || [], fortOut?.moats || []);
  trimDeadEnds(g);
  const labels = [...coreLabels];
  if (innerW && fort) finishInner(coreCtx, fort, innerW, g, labels);
  assembleInstitutions({ site, graph: g, params: p, skeleton: { fort: fortOut, water: water3 } }, blocks, labels, input);
  if (fort?.passPlan) for (const b of blocks) {
    if (b.assembly && !b.fortCourt) b.assembly.roofs = self.TownFortCourts.splitBays(b.assembly.roofs, subRect);
  }
  const marketRoads = marketFrontages(g, liveMarketNode(g, marketNode, M[0], M[1]), blocks, site, fortOut, CP, input.city.population, labels);
  if (fort && fort.wall !== "open") connectWallStreets(fort, g);
  const roadWidths = gateApproachWidths(g, fort, shoreBends);
  measureGatePassages(g, fortOut, roadWidths);
  if (fortOut) fitWallFrontage(fortOut, g, roadWidths, site, blocks);
  const roads = [];
  for (let e = 0; e < g.ea.length; e++) if (g.alive[e]) {
    const widths = roadWidths.get(e);
    const w = widths ? (widths[0] + widths[1]) / 2 : g.ew[e];
    const road = { pts: Float32Array.from([g.x[g.ea[e]], g.y[g.ea[e]], g.x[g.eb[e]], g.y[g.eb[e]]]), w, cls: g.ecls[e], bridge: g.ebridge[e] };
    if (marketRoads.has(e)) road.marketStreet = true;
    if (widths && !road.bridge) road.widths = widths;
    if (road.bridge) {
      road.approachElevation = [site.groundAt(road.pts[0], road.pts[1]), site.groundAt(road.pts[2], road.pts[3])];
      road.abutments = [g.ea[e], g.eb[e]].map((node2) => g.adj[node2].some((q) => g.alive[q] && !g.ebridge[q]));
    }
    roads.push(road);
  }
  const nodes = new Float32Array(g.nodeCount * 2);
  for (let i = 0; i < g.nodeCount; i++) {
    nodes[i * 2] = g.x[i];
    nodes[i * 2 + 1] = g.y[i];
  }
  const cityName = input.city.name + (CP.kind === "pass" && !/\u5173$/.test(input.city.name) ? "关" : CP.kind === "fort" && !/(\u5821|\u5BE8|\u57CE)$/.test(input.city.name) ? "堡" : "");
  void cityName;
  if (HB) labels.push({ text: input.city.name.slice(0, 2) + (HB.waterKind === 1 ? "港" : HB.waterKind === 2 ? "湖港" : "河港"), x: HB.label[0], y: HB.label[1], kind: "harbor" });
  else if (docks.length) {
    const ferry = ferryLanding(site, docks, builtBridges), dock = docks[Math.max(0, ferry)];
    const name = ferry >= 0 ? "渡口" : dock.kind.endsWith("-river") ? "河埠" : "码头";
    labels.push({ text: input.city.name.slice(0, 2) + name, x: dock.poly[2], y: dock.poly[3], kind: "harbor" });
  }
  if (site.rivers.length && input.names.rivers.length) {
    const rv = site.rivers.reduce((a, b) => b.length > a.length ? b : a);
    let bi = -1, bd = Infinity;
    for (let i = 0; i < rv.length; i += 3) {
      const d = Math.abs(Math.hypot(rv[i] - M[0], rv[i + 1] - M[1]) - builtR * 1.4);
      if (Math.abs(rv[i]) < half * 0.8 && Math.abs(rv[i + 1]) < half * 0.8 && d < bd) {
        bd = d;
        bi = i;
      }
    }
    const nm = input.names.rivers.slice().sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y))[0];
    if (bi >= 0 && nm) labels.push({ text: nm.name, x: rv[bi], y: rv[bi + 1], kind: "river" });
  }
  const aqueduct = form === "city-aqueduct" ? planUrbanAqueduct(site, blocks, roads, RU.fields, M, builtR, fortOut, g, p) : null;
  if (aqueduct) {
    labels.push({ text: aqueduct.lift > 1 ? "扬水渠首" : "泉源集水池", x: aqueduct.src[0], y: aqueduct.src[1], kind: "civic" }, { text: "城内分水池", x: aqueduct.tank[0], y: aqueduct.tank[1], kind: "landmark", municipal: true }, ...aqueduct.facilities.map((f) => ({ text: f.title, x: f.point[0], y: f.point[1], kind: "landmark", municipal: true })));
  }
  const station = planRailStation(input.city.station, site, blocks, roads, M, builtR, fortOut, precincts, trees);
  if (station) labels.unshift({ x: station.x, y: station.y, kind: "landmark", text: station.name, municipal: true, signature: true });
  if (former) former.years = input.city.formerCapital.years;
  placeOldCapital(former, blocks, labels, notes);
  if (input.city.deep) planDeepCourts(input.city, site, blocks, M, builtR, labels, roads);
  else if (fortEnv && (CP.kind === "fort" || CP.kind === "pass")) {
    if (input.city.fort.status === "active" || input.city.fort.status === "ward")
      self.TownFortCourts.adapt(blocks, fortEnv, labels, ROOF, subRect);
  } else planCityLandmarks(input.city, site, blocks, M, builtR, labels, roads, fortOut);
  const fitsTree = (poly, x, y, r) => pointInPoly(x, y, poly) && rimDistance([x, y], poly) >= r;
  for (const b of blocks) if (b.courtFrame) b.civicAssembly = self.TownCivicPrefabs.assemble(b, fitsTree, axes.culture, p.architectureSeed);
  addRootWalks(site, roads);
  const streetNames = townNames({ g, labels, input, p, fort: walled ? fort : null, urbanAt, blocks, CP, daughterCity });
  const cnt = (k) => blocks.filter((b) => b.kind === k).length;
  const stats = {
    nodes: g.nodeCount,
    edges: roads.length,
    bridges: roads.filter((r) => r.bridge).length,
    gates: gates.length,
    failedGates,
    blocks: blocks.length,
    cityKind: CP.kind,
    wallGates: fort ? fort.gates.length : 0,
    degenerate,
    ruralFaces: rural,
    market: cnt(BLOCK_KIND.market),
    civic: cnt(BLOCK_KIND.civic),
    harbor: cnt(BLOCK_KIND.harbor),
    docks: docks.length,
    fields: RU.fields.tone.length,
    villages: RU.villages,
    farms: RU.farms || 0,
    hamlets: RU.hamlets || 0,
    trees: trees.length / 3,
    streetsAccepted: accepted,
    streetsRejected: rejected,
    rejectWhy: RJ,
    pruned,
    joined,
    builtAreaM2: Math.round(p.builtArea),
    windowHalf: half
  };
  const key = `${TOWN_ALGO}|${input.key.worldKey}|${input.key.cityIndex}|${axes.culture}-${axes.material}-${axes.terrain}-${CP.kind}-${CP.plan}|${variant}|${input.city.lib && input.city.lib.plan ? JSON.stringify(input.city.lib.plan) : ""}`;
  if (input.spring) {
    const { x, y, r, name } = input.spring;
    labels.unshift({ kind: "river", text: name + "泉", x, y });
    const rand = rng(hash32(p.seed, "oasis-grove"));
    for (let i = 0; i < 1100; i++) {
      const tx = x + (rand() - 0.5) * r * 5.5, ty = y + (rand() - 0.5) * r * 5.5;
      const dry = site.fbil(site.fine.wd, tx, ty);
      if (dry < 7 || dry > 72 || rand() > 1 - dry / 98) continue;
      if (blocks.some((b) => tx >= b.bbox[0] - 4 && tx <= b.bbox[2] + 4 && ty >= b.bbox[1] - 4 && ty <= b.bbox[3] + 4)) continue;
      if (roads.some((l) => distPtSeg(tx, ty, ...l.pts) < l.w / 2 + 5)) continue;
      trees.push(tx, ty, 3.8 + rand() * 3.5);
    }
  }
  plantPalacePark(site, fortOut, blocks, trees, p.seed);
  const waterClear = channelClearance(input.hydro?.creeks || [], fortOut?.moats || []);
  const pastures = CP.regime === "nomad" && !input.city.heritage && !input.city.deep ? campPastures(site, M, builtR, RU.cover, p.seed, blocks, nearRoad, waterClear, precincts) : null;
  if (pastures?.length) {
    const field2 = pastures[0];
    labels.push({ kind: "landmark", text: "牧马场", x: field2.x, y: field2.y - field2.r });
    const pens = pastures.filter((f) => !f.open).length;
    notes.push("营地附近有 " + pens + " 处牧马场。" + (pastures.length > pens ? "更远的草地上还有散放的马群。" : ""));
  }
  let treeEnd = 0;
  for (let i = 0; i < trees.length; i += 3) if (supportsTrees(site, trees[i], trees[i + 1]) && waterClear(trees[i], trees[i + 1], trees[i + 2]) && !pastures?.some((f) => Math.abs(trees[i] - f.x) < f.r + trees[i + 2] && Math.hypot(trees[i] - f.x, trees[i + 1] - f.y) < f.r + trees[i + 2]) && wonderClear(precincts, trees[i], trees[i + 1], trees[i], trees[i + 1], trees[i + 2])) {
    trees[treeEnd++] = trees[i];
    trees[treeEnd++] = trees[i + 1];
    trees[treeEnd++] = trees[i + 2];
  }
  trees.length = treeEnd;
  stats.trees = treeEnd / 3;
  for (const b of blocks) {
    const x = (b.bbox[0] + b.bbox[2]) / 2, y = (b.bbox[1] + b.bbox[3]) / 2;
    if (!supportsTrees(site, x, y)) b.bareCourt = true;
  }
  const skeleton = {
    algo: TOWN_ALGO,
    key,
    axes: { ...axes, kind: CP.kind, plan: CP.plan },
    landscape: { ...site.landscape, canopy: canopyForm(site.landscape, input.climate.tempC) },
    autoAxes: { ...auto.axes, kind: CPauto.kind, plan: CPauto.plan },
    center: [M[0], M[1]],
    ...pastures && { pastures },
    wonderPrecincts: precincts.filter((pr) => pr.mode !== "heritage").map(({ street, bounds, ...pr }) => pr),
    sitePlan: { kind: "city", cx: M[0], cy: M[1], heading: gridAng, portal: null, front: null, roadPolicy: "city", radius: builtR },
    city: { kind: CP.kind, plan: CP.plan, wall: CP.wall, moat: CP.moat, core: CP.core, suburb: CP.suburb, cross: CP.cross, daughterCity, regime: CP.regime || null, palisade: !!CP.palisade && CP.wall !== "none" },
    fort: fortOut ? { wall: fortOut.wall, walls: fortOut.walls, towers: Float32Array.from(fortOut.towers), moats: fortOut.moats, features: fortOut.features, gates: fortOut.wall === "open" ? [] : fortOut.gates.map((gg) => ({ x: gg.x, y: gg.y, ox: gg.ox, oy: gg.oy })), wallW: CP.wallW } : null,
    params: p,
    half,
    terrainImage: img,
    contours,
    water: water3,
    rivers: site.fine ? [] : site.rivers.map((r) => Float32Array.from(r)),
    creeks: input.hydro?.creeks || [],
    creekTips: input.hydro?.creekTips || new Float32Array(0),
    roads,
    nodes,
    bridges: roads.filter((r) => r.bridge).map((r) => ({ pts: r.pts, w: r.w, kind: p.bridgeKind, approachElevation: r.approachElevation })),
    docks,
    boats: Float32Array.from(HB ? HB.boats : planLandingFleet(site, docks, builtBridges, p.seed)),
    lights: HB ? Float32Array.from(HB.lights) : new Float32Array(0),
    blocks,
    ...site.fine?.deep && { deep: deepLandscape(site, blocks, roads, RU.fields, p.seed) },
    station,
    spring: input.spring,
    navigation: input.navigation,
    aqueduct,
    fields: RU.fields,
    furrows: RU.furrows,
    hedges: Float32Array.from(hedges),
    trees: Float32Array.from(trees),
    wetlands: Float32Array.from(wet),
    shoreLines: site.fine ? shoreRipples(site) : [],
    coastRocks: site.fine?.coast ? site.fine.coast.rocks : new Float32Array(0),
    reefs: site.fine?.coast ? site.fine.coast.reefs : new Float32Array(0),
    labels,
    streets: streetNames,
    // 城边的水：河宽、离城心多远（窗口标题据此决定写不写“河港”）
    waterSide: { riverW: Math.round(an.riverW), riverNear: Math.round(an.riverNear), waterNear: Math.round(an.waterNear), builtR: Math.round(builtR), harbor: !!HB, docks: docks.length },
    faith: input.city.naming && input.city.naming.faith ? { name: input.city.naming.faith.name, lib: input.city.naming.faith.lib || "" } : null,
    stats,
    timings: T,
    notes
  };
  if (input.navigation) {
    const fleet = Array.from(skeleton.boats);
    for (const [index, route] of input.navigation.routes.entries()) {
      const line = new LfLine(Array.from(route.pts)), gap = 145 + index % 4 * 24;
      for (let s = gap * (0.4 + 0.17 * (index % 3)); s < line.length - 30; s += gap) {
        const [x, y, tx, ty] = line.at(s);
        if (site.fbil(site.fine.wd, x, y) > -Math.min(5, route.w * 0.25) || skeleton.bridges.some((b) => distPtSeg(x, y, ...b.pts) < 17 + b.w / 2)) continue;
        if (fleet.some((u, k) => k % 6 === 0 && Math.hypot(x - u, y - fleet[k + 1]) < 23)) continue;
        fleet.push(x, y, Math.atan2(ty, tx), route.w >= 18 ? 9 + index % 4 : 6 + index % 3, route.w >= 18 ? 2.2 : 1.45, index % 3);
      }
    }
    skeleton.boats = Float32Array.from(fleet);
  }
  return { site, params: p, graph: g, skeleton, urban, market: M, builtR, fortRaw: fort };
}
var FAITH_WORDS = {
  "rel-west-church": ["主教座堂", "教堂", "修道院"],
  "rel-crescent": ["大清真寺", "清真寺", "经学院"],
  "rel-covenant": ["大会堂", "会堂", "经学院"],
  "rel-awakening": ["大寺", "寺", "禅院"],
  "rel-samsara": ["大神庙", "神庙", "道院"],
  "rel-rites": ["文庙", "祠", "书院"],
  "rel-sky": ["天坛", "神祠", "祭坛"],
  "rel-fire": ["大火庙", "火祠", "修院"],
  "rel-astral": ["星殿", "星祠", "观星台"],
  "rel-elements": ["元素神殿", "神殿", "祠"],
  "rel-ancestors": ["宗庙", "祠堂", "家庙"],
  "rel-oldgods": ["神殿", "神祠", "圣林"],
  "rel-lunar": ["月神殿", "月祠", "祠"],
  "rel-sylvan": ["圣林", "神祠", "树坛"],
  "rel-sun": ["太阳神殿", "日祠", "修院"]
};
var FAITH_TYPE_WORDS = { monotheist: ["大教堂", "教堂", "修院"], dharmic: ["大寺", "寺", "禅院"], polytheist: ["神庙", "神祠", "祠"], philosophy: ["文庙", "祠", "书院"], shamanic: ["神祠", "祭坛", "神祠"], dualist: ["火庙", "火祠", "修院"], ancestral: ["宗庙", "祠堂", "家庙"] };
var FAITH_MAIN = /* @__PURE__ */ new Set(["cathedral", "jami"]);
var FAITH_MINOR = /* @__PURE__ */ new Set(["church", "masjid", "buddhist", "daoist"]);
var FAITH_HOUSE = /* @__PURE__ */ new Set(["monastery", "madrasa"]);
function nameInstitutions(city, labels, roads, used, seed, CP) {
  const { roots = [], suffixes = [] } = city.naming;
  const town = city.name.trim();
  const named = /* @__PURE__ */ new Set();
  function district(l) {
    let nearest = "", limit = 220;
    for (const { stem, pts } of roads) {
      if (named.has(stem) || stem === town) continue;
      for (let k = 2; k < pts.length; k += 2) {
        const d = distPtSeg(l.x, l.y, pts[k - 2], pts[k - 1], pts[k], pts[k + 1]);
        if (d < limit) {
          nearest = stem;
          limit = d;
        }
      }
    }
    if (nearest) return nearest;
    const h = hash32(seed, "institution", l.text);
    for (let i = 0; i < roots.length; i++) {
      let stem = roots[(h + i) % roots.length];
      if (stem.length === 1 && suffixes.length) stem += suffixes[((h >>> 8) + i) % suffixes.length];
      if (stem && stem !== town && !named.has(stem)) return stem;
    }
    return town;
  }
  for (const l of labels) {
    if (l.kind !== "landmark" || l.generic || !l.text) continue;
    const role = l.role, magic = l.magicKey;
    const office = role === "townhall" || role === "yamen" || l.text === "政权驻地";
    const service = l.municipal && (role === "hospital" || role === "academy");
    const corps = ["barracks", "arsenal", "guild", "guildhall", "warehouse", "hammam"].includes(role);
    if (!office && !service && !magic && !corps && !l.deepCourt) continue;
    if (CP.kind === "pass" || CP.kind === "fort") continue;
    let suffix = l.text;
    if (role === "yamen" && suffix === "衙署") {
      suffix = ["early-modern", "industrial", "contemporary"].includes(city.era) ? "市政厅" : city.capital || city.seat ? "府署" : "县署";
    }
    if (suffix === "政权驻地") suffix = "议政厅";
    if (suffix === "地方治所") suffix = "治所";
    if (magic === "college" && suffix !== "魔法学院") suffix = suffix.replace("魔法学院", "学院");
    const local = corps || service && (role === "academy" || suffix === "公共诊所") || magic === "college" && l.text !== "魔法学院" || magic === "forge" || magic === "alchemy" || l.deepCourt === "beds" || l.deepCourt === "cistern" || l.deepCourt === "pump";
    let stem = local ? district(l) : town;
    if (used.has(stem + suffix)) stem = district(l);
    const overlap = stem === town && /[市镇府县]$/.test(town) && suffix.startsWith(town.at(-1));
    let title = suffix, text = stem + (overlap ? title.slice(1) : title);
    for (let n = 2; used.has(text); n++) {
      title = "第" + (["", "", "二", "三", "四", "五", "六"][n] || n) + suffix;
      text = stem + title;
    }
    if (stem === town) l.citySuffix = title;
    else named.add(stem);
    l.generic = l.text;
    l.text = text;
    used.add(text);
  }
}
function townNames(c) {
  const { g, labels, input, p, fort, urbanAt, CP } = c, N0 = input.city.naming;
  if (!N0) return [];
  const R = rng(hash32(p.seed, "names")), used = new Set(labels.map((l) => l.text));
  const shuffle = (arr) => {
    const a = (arr || []).slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(R() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  const roots = shuffle(N0.roots && N0.roots.length ? N0.roots : [...String(input.city.name)]);
  let ri = 0;
  const sufs = shuffle(N0.suffixes && N0.suffixes.length ? N0.suffixes : []);
  let sfi = 0;
  const root = () => {
    if (!roots.length) return "";
    const r = roots[ri++ % roots.length];
    return String(r).length === 1 && sufs.length ? r + String(sufs[sfi++ % sufs.length]).slice(0, 1) : r;
  };
  const uniq = (make) => {
    for (let t = 0; t < 12; t++) {
      const s2 = make(t);
      if (s2 && !used.has(s2)) {
        used.add(s2);
        return s2;
      }
    }
    return "";
  };
  const F = N0.faith || null, words = F ? FAITH_WORDS[F.lib] || FAITH_TYPE_WORDS[F.type] || FAITH_TYPE_WORDS.polytheist : null;
  const holyRoot = (h) => String(h || "").replace(/(\u4E4B\u57CE|\u57CE|\u5C71|\u8C37|\u6797|\u5C9B|\u82D1|\u5BFA|\u5E99|\u6BBF|\u4E4B\u5C9B)$/, "");
  const saints = F && F.pontiffs && F.pontiffs.length ? shuffle(F.pontiffs) : null, holy = F ? shuffle([F.holy, ...F.holyList || []].filter(Boolean)) : [];
  let si = 0, hi = 0;
  const faithName = (lv) => uniq((t) => {
    const w = words[lv];
    if (lv === 0 && hi < holy.length && t < 2) {
      const h = String(holy[hi++]);
      return /(\u5E99|\u5BFA|\u6BBF|\u5802|\u7960|\u575B|\u5BAB|\u89C2)$/.test(h) ? h : holyRoot(h) + w;
    }
    if (saints && t < 6) return (F.type === "monotheist" ? "圣" : "") + saints[si++ % saints.length] + w;
    return root() + (t > 7 ? root() : "") + w;
  });
  for (const l of labels) {
    if (l.kind !== "landmark" || !l.role || l.seat || l.municipal) continue;
    const r = l.role;
    let nm = "";
    if (F && FAITH_MAIN.has(r)) nm = faithName(0);
    else if (F && FAITH_MINOR.has(r)) nm = faithName(1);
    else if (F && FAITH_HOUSE.has(r)) nm = faithName(2);
    else if (r === "academy") nm = uniq(() => root() + "山书院");
    else if (r === "granary") nm = uniq(() => root() + "丰仓");
    else if (r === "castle") nm = CP.kind === "fort" ? input.city.name : uniq(() => root() + (p.axes.culture === "mideast" ? "卫城" : "堡"));
    else if (r === "residenz" || r === "saray") nm = uniq(() => root() + "宫");
    else if (r === "caravanserai") nm = uniq(() => root() + "客栈");
    else if (r === "hospital") nm = uniq(() => (saints && F.type === "monotheist" ? "圣" + saints[si++ % saints.length] : root()) + "济贫院");
    if (nm) {
      l.generic = l.text;
      l.text = nm;
    }
  }
  const roadSuffix = /(?:大街|大道|大路|街道|小路|小径|小巷|巷子|胡同|弄堂|[街巷路道径弄坊里通]|\s+(?:street|avenue|road|lane|alley|boulevard))$/i;
  const deep = input.city.deep;
  const stems = shuffle(N0.streets || []).filter((name) => typeof name === "string").map((name) => deep ? name : name.trim().replace(roadSuffix, "").trim()).filter(Boolean);
  const streets = [...new Set(stems)];
  if (!streets.length) {
    nameInstitutions(input.city, labels, [], used, p.seed, CP);
    return [];
  }
  const inTown = (x, y) => fort ? fort.inside(x, y) || !!(c.daughterCity && pointInPoly(x, y, c.daughterCity.ring)) : urbanAt(x, y) > 0.5;
  const seenE = new Uint8Array(g.ea.length), chains = [];
  const okE = (e) => g.alive[e] && !g.ebridge[e] && g.ecls[e] <= 1 && inTown((g.x[g.ea[e]] + g.x[g.eb[e]]) / 2, (g.y[g.ea[e]] + g.y[g.eb[e]]) / 2);
  for (let e0 = 0; e0 < g.ea.length; e0++) {
    if (seenE[e0] || !okE(e0)) continue;
    seenE[e0] = 1;
    const cls = g.ecls[e0];
    const walk = (from, to) => {
      const pts2 = [];
      let u = from, v = to;
      for (let guard = 0; guard < 4e3; guard++) {
        const a2 = Math.atan2(g.y[v] - g.y[u], g.x[v] - g.x[u]);
        let best = -1, bt = 0.42;
        for (const e of g.adj[v]) {
          if (seenE[e] || !okE(e) || g.ecls[e] !== cls) continue;
          const w = g.other(e, v), t = Math.abs(angDiff(Math.atan2(g.y[w] - g.y[v], g.x[w] - g.x[v]), a2));
          if (t < bt) {
            bt = t;
            best = e;
          }
        }
        if (best < 0) break;
        seenE[best] = 1;
        u = v;
        v = g.other(best, v);
        pts2.push(g.x[v], g.y[v]);
      }
      return pts2;
    };
    const a = g.ea[e0], b = g.eb[e0], fw = walk(a, b), bw = walk(b, a);
    const pts = [];
    for (let i = bw.length - 2; i >= 0; i -= 2) pts.push(bw[i], bw[i + 1]);
    pts.push(g.x[a], g.y[a], g.x[b], g.y[b], ...fw);
    const L = lfLength(pts);
    if (L >= (cls === 0 ? 150 : 230)) chains.push({ pts, L, cls });
  }
  chains.sort((A, B) => A.cls - B.cls || B.L - A.L);
  const want = Math.min(streets.length, Math.round(4 + Math.sqrt(input.city.population) / 18), 36);
  const out = [], namedRoads = [];
  for (const ch of chains) {
    if (out.length >= want) break;
    const suffix = deep ? "" : ch.cls === 0 ? "大道" : "路";
    const index = streets.findIndex((stem2) => !used.has(stem2 + suffix));
    if (index < 0) continue;
    const entry = streets.splice(index, 1)[0], name = entry + suffix;
    const stem = deep ? N0.roots.find((root2) => entry.startsWith(root2)) : entry;
    namedRoads.push({ stem, pts: ch.pts });
    used.add(name);
    const nL = ch.L > 1100 ? 3 : ch.L > 600 ? 2 : 1;
    for (let k = 0; k < nL; k++) {
      const at2 = ch.L * (k + 0.5) / nL;
      let acc = 0;
      for (let i = 2; i < ch.pts.length; i += 2) {
        const sl = Math.hypot(ch.pts[i] - ch.pts[i - 2], ch.pts[i + 1] - ch.pts[i - 1]);
        if (acc + sl >= at2) {
          const f = (at2 - acc) / (sl || 1), x = ch.pts[i - 2] + (ch.pts[i] - ch.pts[i - 2]) * f, y = ch.pts[i - 1] + (ch.pts[i + 1] - ch.pts[i - 1]) * f;
          const a0 = Math.max(0, i - 6), a1 = Math.min(ch.pts.length - 2, i + 4);
          let ang = Math.atan2(ch.pts[a1 + 1] - ch.pts[a0 + 1], ch.pts[a1] - ch.pts[a0]);
          if (ang > Math.PI / 2) ang -= Math.PI;
          if (ang < -Math.PI / 2) ang += Math.PI;
          labels.push({ text: name, x, y, kind: "street", ang, len: ch.L / nL, cls: ch.cls });
          break;
        }
        acc += sl;
      }
    }
    out.push({ name, cls: ch.cls, len: Math.round(ch.L) });
  }
  nameInstitutions(input.city, labels, namedRoads, used, p.seed, CP);
  return out;
}
function connectWallStreets(fort, g) {
  for (const wall of fort.walls) {
    if (wall.kind !== "main") continue;
    const p = wall.pts;
    for (let i = 2; i < p.length; i += 2) {
      const ax = p[i - 2], ay = p[i - 1], bx = p[i], by = p[i + 1];
      for (const e of g.edgesNear(Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by))) {
        if (!g.alive[e]) continue;
        const u = g.ea[e], v = g.eb[e];
        const hit = segX(ax, ay, bx, by, g.x[u], g.y[u], g.x[v], g.y[v], 0);
        if (!hit) continue;
        const x = ax + (bx - ax) * hit[0], y = ay + (by - ay) * hit[0];
        if (fort.gates.some((q) => Math.hypot(q.x - x, q.y - y) < Math.max(8, wall.w))) continue;
        const dx = g.x[v] - g.x[u], dy = g.y[v] - g.y[u];
        const len = Math.hypot(dx, dy) * (fort.inside(g.x[v], g.y[v]) ? -1 : 1);
        installSideGate(fort, { x, y, ox: dx / len, oy: dy / len });
      }
    }
  }
}
function measureGatePassages(g, fort, widths) {
  if (!fort) return;
  for (const gate of fort.features) {
    if (gate.kind !== "barbican" && (gate.kind !== "gatehouse" || gate.main === void 0 || gate.innerGate)) continue;
    const { x, y, ang } = gate;
    const ux = Math.cos(ang), uy = Math.sin(ang);
    let widest = 0;
    const ring = gate.kind === "gatehouse" && fort.ring;
    const reach = ring ? Math.max(9, fort.wallW * 1.8) : 2;
    for (const e of g.edgesNear(x - reach, y - reach, x + reach, y + reach)) {
      if (!g.alive[e]) continue;
      const a = g.ea[e], b = g.eb[e];
      const dx = g.x[b] - g.x[a], dy = g.y[b] - g.y[a], length = Math.hypot(dx, dy);
      if (!length || Math.abs((dx * ux + dy * uy) / length) < 0.45) continue;
      const distance = distPtSeg(x, y, g.x[a], g.y[a], g.x[b], g.y[b]);
      if (distance > reach) continue;
      const tapered = widths.get(e);
      const t = Math.max(0, Math.min(1, ((x - g.x[a]) * dx + (y - g.y[a]) * dy) / (length * length)));
      const widthAt = (offset) => tapered ? tapered[0] + (tapered[1] - tapered[0]) * offset : g.ew[e];
      if (distance <= 2) widest = Math.max(widest, widthAt(t));
      if (!ring) continue;
      for (let i = 2; i < ring.length; i += 2) {
        const hit = segX(g.x[a], g.y[a], g.x[b], g.y[b], ring[i - 2], ring[i - 1], ring[i], ring[i + 1], 0);
        if (!hit) continue;
        const cx = g.x[a] + dx * hit[0], cy = g.y[a] + dy * hit[0];
        if (Math.hypot(cx - x, cy - y) >= reach || !fort.hasMainWall(cx, cy)) continue;
        widest = Math.max(widest, widthForWallOpening(gate, { x: cx, y: cy, ang: Math.atan2(dy, dx), passageWidth: widthAt(hit[0]) }));
      }
    }
    if (widest) gate.passageWidth = widest;
  }
}
function cutGateOpening(wall, gate) {
  const { x, y, ang, s, passageWidth } = gate, P = wall.pts;
  const ux = Math.cos(ang), uy = Math.sin(ang);
  const axes = [[ux, uy, 0.54 * s], [-uy, ux, passageWidth / 2]];
  for (let i = 2; i < P.length; i += 2) {
    const ax = P[i - 2], ay = P[i - 1], dx = P[i] - ax, dy = P[i + 1] - ay;
    let lo = 0, hi = 1;
    for (const [u, v, half] of axes) {
      const d = (ax - x) * u + (ay - y) * v, slope = dx * u + dy * v;
      if (Math.abs(slope) < 1e-8) {
        if (Math.abs(d) > half) hi = -1;
        continue;
      }
      const mid = -d / slope, range = half / Math.abs(slope);
      lo = Math.max(lo, mid - range);
      hi = Math.min(hi, mid + range);
    }
    const width = (hi - lo) * Math.hypot(dx, dy);
    if (width < 1e-3) continue;
    const t = (hi + lo) / 2;
    (wall.openings ||= []).push({ edge: i / 2 - 1, x: ax + t * dx, y: ay + t * dy, width });
  }
}
function fitWallFrontage(fort, g, widths, site, blocks) {
  const gates = fort.features.filter((f) => f.kind === "gatehouse" && f.passageWidth > 0 && !f.seatGate && !f.courtGate);
  const outer = gates.filter((f) => !f.innerGate && f.main !== void 0);
  if (outer.length && !outer.some((f) => f.main))
    outer.reduce((best, gate) => gate.passageWidth > best.passageWidth ? gate : best).main = true;
  for (const gate of outer) if (!gate.main && fort.wallW)
    gate.s = Math.min(gate.s, Math.max(1.5 * fort.wallW, gate.passageWidth + 0.8 * fort.wallW));
  for (const gate of gates) for (const wall of fort.walls) {
    if (wall.kind === (gate.innerGate ? "inner" : "main")) cutGateOpening(wall, gate);
  }
  let maxWidth = 0;
  for (let e = 0; e < g.ea.length; e++) if (g.alive[e]) maxWidth = Math.max(maxWidth, g.ew[e]);
  const clearStreet = (x, y, u, v, space) => {
    const r = space + maxWidth / 2;
    for (const e of g.edgesNear(Math.min(x, u) - r, Math.min(y, v) - r, Math.max(x, u) + r, Math.max(y, v) + r)) {
      if (!g.alive[e]) continue;
      const a = g.ea[e], b = g.eb[e], ends = widths.get(e);
      const half = (ends ? Math.max(...ends) : g.ew[e]) / 2;
      if (distSegSeg(x, y, u, v, g.x[a], g.y[a], g.x[b], g.y[b]) < half + space) return false;
    }
    return true;
  };
  const courtRoofs = fort.stronghold || fort.passPlan ? blocks.flatMap((b) => b.assembly?.roofs || []) : [];
  const towers = fort.towers;
  let count = 0;
  for (let i = 0; i < towers.length; i += 5) {
    const x = towers[i], y = towers[i + 1], size = towers[i + 2], square = towers[i + 3];
    const r = size * 0.62 * (square ? Math.SQRT2 : 1) + 0.45;
    if (!clearStreet(x, y, x, y, r) || site.wet(x, y, r)) continue;
    if (courtRoofs.some((roof) => distPolySeg(roof.poly, x, y, x, y) < r)) continue;
    if (gates.some((f) => Math.hypot(x - f.x, y - f.y) < f.passageWidth / 2 + f.s * 0.58 + r)) continue;
    for (let j = 0; j < 5; j++) towers[count++] = towers[i + j];
  }
  towers.length = count;
  if (!fort.features.some((f) => f.kind === "barbican")) return;
  const dry = moatClearance(fort.moats);
  fort.features = fort.features.filter((f) => {
    if (f.kind !== "barbican") return true;
    if (!f.passageWidth) return false;
    const ux = Math.cos(f.ang), uy = Math.sin(f.ang), gap = f.passageWidth / 2 + 2.4;
    const point = (u, v) => [f.x + ux * (u - f.s / 2) - uy * v, f.y + uy * (u - f.s / 2) + ux * v];
    const wing = Math.max(12, gap + 5);
    for (const d of [21, 15, 10]) {
      const cheeks = [-1, 1].map((side) => [...point(0, side * wing), ...point(d, side * wing), ...point(d, side * gap)]);
      const clear = (x, y, u, v) => site.segDry(x, y, u, v, 2.25, 2) && dry(x, y, u, v, 2.25) && clearStreet(x, y, u, v, 2.25) && !blocks.some((b) => distPolySeg(b.poly, x, y, u, v) < 2.25);
      if (cheeks.every(([x, y, a, b, u, v]) => clear(x, y, a, b) && clear(a, b, u, v))) {
        f.cheeks = cheeks;
        return true;
      }
    }
    return false;
  });
}
function gateApproachWidths(g, fort, bends) {
  for (const gt of fort?.gates || []) {
    if (gt.fixed) continue;
    const ang = gt.passageAngle ?? Math.atan2(gt.oy, gt.ox);
    const dx = Math.cos(ang), dy = Math.sin(ang);
    const ahead = (n) => (g.x[n] - gt.x) * dx + (g.y[n] - gt.y) * dy;
    for (const e of g.edgesNear(gt.x - 80, gt.y - 80, gt.x + 80, gt.y + 80)) {
      if (!g.alive[e] || g.ebridge[e] || g.ecls[e] !== 0) continue;
      const a = g.ea[e], b = g.eb[e], node2 = ahead(a) > ahead(b) ? a : b;
      const along = ahead(node2);
      if (along < fort.wallW || along > 80 || g.degree(node2) !== 2) continue;
      if (Math.abs((g.x[node2] - gt.x) * dy - (g.y[node2] - gt.y) * dx) > along * 0.6) continue;
      const out = g.adj[node2].find((k) => k !== e && g.alive[k]);
      if (out === void 0 || g.ebridge[out] || g.ecls[out] !== 0 || ahead(g.other(out, node2)) <= along) continue;
      if (g.ew[e] > g.ew[out] * 1.35) bends.set(node2, g.ew[out]);
    }
  }
  const widths = shoreApproachWidths(g, bends);
  if (fort?.wall !== "rect") return widths;
  for (const gt of fort.gates) {
    if (!gt.fixed || !(gt.depart > 0)) continue;
    const ex = gt.exitX, ey = gt.exitY;
    const gate = g.nearestNode(gt.x, gt.y, 2), exit = g.nearestNode(ex, ey, 2);
    if (gate < 0 || exit < 0) continue;
    const lx = gt.x + gt.ox * gt.reach, ly = gt.y + gt.oy * gt.reach;
    const onLead = (n) => distPtSeg(g.x[n], g.y[n], lx, ly, ex, ey) < 1;
    const along = (n) => onLead(n) ? gt.reach + Math.hypot(g.x[n] - lx, g.y[n] - ly) : (g.x[n] - gt.x) * gt.ox + (g.y[n] - gt.y) * gt.oy;
    const onApproach = (n) => onLead(n) || distPtSeg(g.x[n], g.y[n], gt.x, gt.y, lx, ly) < 1;
    const mainWidth = (nd, inside) => {
      let best = -Infinity, w = 0;
      for (const e of g.adj[nd]) {
        if (!g.alive[e]) continue;
        const n = g.other(e, nd), dx = g.x[n] - g.x[nd], dy = g.y[n] - g.y[nd];
        if (onApproach(n) || inside && !fort.inside(g.x[n], g.y[n])) continue;
        const dot = (dx * gt.ox + dy * gt.oy) / (Math.hypot(dx, dy) || 1);
        const score = (inside ? -dot : dot) - g.ecls[e] * 2;
        if (score > best) {
          best = score;
          w = g.ew[e];
        }
      }
      return w;
    };
    const inner = mainWidth(gate, true), outer = mainWidth(exit, false);
    if (!inner || !outer) continue;
    const corridor = g.edgesNear(Math.min(gt.x, lx, ex) - 2, Math.min(gt.y, ly, ey) - 2, Math.max(gt.x, lx, ex) + 2, Math.max(gt.y, ly, ey) + 2).filter((e) => onApproach(g.ea[e]) && onApproach(g.eb[e]));
    let from = Math.min(gt.depart * 0.3, fort.wallW * 1.5);
    for (const e of corridor) if (g.ebridge[e]) from = Math.max(from, along(g.ea[e]), along(g.eb[e]));
    const widthAt = (n) => inner + (outer - inner) * Math.max(0, Math.min(
      1,
      (along(n) - from) / Math.max(1, gt.depart - from)
    ));
    for (const e of corridor) widths.set(e, [widthAt(g.ea[e]), widthAt(g.eb[e])]);
  }
  return widths;
}
function gateRoadNodes(g, fort, gt) {
  if (gt.fixed) {
    const end = g.nearestNode(gt.exitX, gt.exitY, 2);
    return end >= 0 && g.degree(end) ? [end] : [];
  }
  const out = [], R2 = fort.ring;
  for (let e = 0; e < g.ea.length; e++) {
    if (!g.alive[e]) continue;
    const a = g.ea[e], b = g.eb[e], ax = g.x[a], ay = g.y[a], bx = g.x[b], by = g.y[b];
    if (distPtSeg(gt.x, gt.y, ax, ay, bx, by) > 30) continue;
    for (let i = 2; i < R2.length; i += 2) {
      const r = segX(ax, ay, bx, by, R2[i - 2], R2[i - 1], R2[i], R2[i + 1], 0);
      if (!r) continue;
      const x = ax + (bx - ax) * r[0], y = ay + (by - ay) * r[0];
      if (Math.hypot(x - gt.x, y - gt.y) > 2) continue;
      out.push(fort.inside(ax, ay) ? b : a);
      break;
    }
  }
  return out;
}
function ribbonSuburbs(c) {
  const { site, p, input, g, blocks, fort, CP, docks, edgeS } = c;
  const pierHomes = !fort && input.city.ancientPort && input.city.population < 500 && CP.suburb === "none";
  if (CP.suburb === "none" && !pierHomes || !fort?.gates?.length && !p.smallScale) return 0;
  const half = site.half, pop = input.city.population, R = rng(hash32(p.seed, "ribbon"));
  const Lsub = (220 + Math.sqrt(pop) * 2.8) * (1 - 0.48 * p.smallScale);
  const bc = Math.max(4, 2 * half / 1500), bn = Math.ceil(2 * half / bc) + 1, built = new Uint8Array(bn * bn);
  for (const b of blocks) rasterPoly(built, bn, bc, half, b.face || b.poly, 1);
  for (let e = 0; e < g.ea.length; e++) if (g.alive[e]) rasterLine(built, bn, bc, half, g.x[g.ea[e]], g.y[g.ea[e]], g.x[g.eb[e]], g.y[g.eb[e]], g.ew[e] / 2 + 1, 1);
  for (const d of docks) rasterPoly(built, bn, bc, half, d.poly, 1);
  for (const s2 of fort?.mask || []) rasterLine(built, bn, bc, half, s2[0], s2[1], s2[2], s2[3], s2[4] + 4, 1);
  const hit = (x, y) => {
    const i = Math.round((x + half) / bc), j = Math.round((y + half) / bc);
    return i < 0 || j < 0 || i >= bn || j >= bn || built[j * bn + i] === 1;
  };
  const moatW = (fort?.moats || []).reduce((m2, mo) => Math.max(m2, mo.w || 0), 0);
  const clear0 = CP.wallW / 2 + (moatW ? 14 + moatW + 10 : 14);
  const nearWall = (x, y) => fort && (fort.inside(x, y) || fort.dWall(x, y, clear0 + 2) < clear0);
  let made = 0;
  const strips2 = (line, cls, wMax, kind, fromWall) => {
    const L = lfLength(line);
    const P2 = lfResample(line, 4), m = P2.length / 2;
    const rw = wMax / 2 + 3.5;
    for (const sg of [1, -1]) {
      let sIdx = 0;
      while (fromWall && sIdx < m && fort.dWall(P2[sIdx * 2], P2[sIdx * 2 + 1], clear0 + 2) < clear0) sIdx++;
      sIdx += Math.round(R() * 3);
      while (sIdx < m - 3) {
        const sM = sIdx * 4, fall = fromWall ? Math.exp(-1.35 * sM / Lsub) : 0.85;
        const len = fromWall ? (24 + 70 * R()) * (0.55 + 0.45 * fall) : 18 + 26 * R(), nSeg = Math.max(3, Math.round(len / 4));
        const eIdx = Math.min(m - 1, sIdx + nSeg);
        const gap = Math.round((fall > 0.6 ? 3 + 5 * R() : 4 + 8 * R() + 22 * (1 - fall)) / 4) + 1;
        if (R() > 0.2 + 0.85 * fall) {
          sIdx = eIdx + gap;
          continue;
        }
        const ax = P2[sIdx * 2], ay = P2[sIdx * 2 + 1], bx = P2[eIdx * 2], by = P2[eIdx * 2 + 1], dl = Math.hypot(bx - ax, by - ay);
        let bend = 0;
        for (let q2 = sIdx + 1; q2 < eIdx; q2++) bend = Math.max(bend, distPtSeg(P2[q2 * 2], P2[q2 * 2 + 1], ax, ay, bx, by));
        if (dl < 12 || bend > (fromWall ? 3 : 5)) {
          sIdx += Math.max(2, eIdx - sIdx >> 1);
          continue;
        }
        const tx = (bx - ax) / dl, ty = (by - ay) / dl, nx = -ty * sg, ny = tx * sg;
        let dep = (18 + 22 * R()) * (0.65 + 0.45 * fall);
        const mk = (d) => [ax + nx * rw, ay + ny * rw, bx + nx * rw, by + ny * rw, bx + nx * (rw + d), by + ny * (rw + d), ax + nx * (rw + d), ay + ny * (rw + d)];
        {
          let free = dep;
          for (const t of [0.1, 0.5, 0.9]) {
            const x0 = ax + (bx - ax) * t, y0 = ay + (by - ay) * t;
            for (let d = bend + bc; d <= dep; d += 2) {
              const x = x0 + nx * (rw + d), y = y0 + ny * (rw + d);
              if (hit(x, y) || site.wet(x, y, 2) || nearWall(x, y)) {
                free = Math.min(free, d - 3);
                break;
              }
            }
          }
          dep = free;
        }
        let q = null;
        for (let tries = 0; tries < 3 && !q; tries++, dep *= 0.7) {
          const cand = mk(dep);
          let ok = dep >= 10 && site.polyDry(cand, 3, 6);
          for (let t = 0.08; t <= 0.92 && ok; t += 0.12) for (let w2 = 0.15; w2 <= 1 && ok; w2 += 0.28) {
            const x = ax + (bx - ax) * t + nx * (rw + bend + bc + (dep - bend - bc) * w2), y = ay + (by - ay) * t + ny * (rw + bend + bc + (dep - bend - bc) * w2);
            if (hit(x, y) || site.slopeAt(x, y) > p.maxSlope * 1.3 || Math.abs(x) > edgeS || Math.abs(y) > edgeS || nearWall(x, y)) ok = false;
          }
          if (ok) {
            const bb = bbox(cand);
            const overlaps2 = blocks.some((b) => b.bbox[0] < bb[2] && b.bbox[2] > bb[0] && b.bbox[1] < bb[3] && b.bbox[3] > bb[1] && polysOverlap(cand, b.poly));
            if (!overlaps2) q = cand;
          }
        }
        if (q) {
          const pp = area(q) > 0 ? q : [q[6], q[7], q[4], q[5], q[2], q[3], q[0], q[1]];
          const ec = [255, 255, 255, 255];
          let fe = 0, fd = Infinity;
          for (let e2 = 0; e2 < 4; e2++) {
            const mx = (pp[e2 * 2] + pp[(e2 + 1) % 4 * 2]) / 2, my = (pp[e2 * 2 + 1] + pp[(e2 + 1) % 4 * 2 + 1]) / 2, d = distPtSeg(mx, my, ax, ay, bx, by);
            if (d < fd) {
              fd = d;
              fe = e2;
            }
          }
          ec[fe] = Math.max(1, cls[Math.min(cls.length - 1, sIdx * 4 / Math.max(1, L) * cls.length | 0)] ?? 2);
          blocks.push({ id: blocks.length, poly: Float32Array.from(pp), edgeCls: Uint8Array.from(ec), kind, density: Math.min(0.85, 0.2 + 0.7 * fall), wealth: 0.22 + 0.1 * R(), bbox: bbox(pp), area: area(pp), face: Float32Array.from(pp), village: true, suburb: true });
          rasterPoly(built, bn, bc, half, pp, 1);
          made++;
        }
        sIdx = eIdx + gap;
      }
    }
  };
  if (!fort) {
    const connected = connectedNodes(g, c.marketNode);
    for (const qs of c.quays) strips2(qs.pts, [2], qs.w, BLOCK_KIND.harbor, false);
    const ranges = pierHomes ? [1, 0.8] : [1.24, 0.72 + 0.3 * p.smallScale, 0.48 + 0.32 * p.smallScale];
    for (let cls = 0; cls < ranges.length; cls++) for (let e = 0; e < g.ea.length; e++) {
      const a = g.ea[e], b = g.eb[e];
      if (!g.alive[e] || g.ecls[e] !== cls || g.ebridge[e] || !connected.has(a)) continue;
      const ax = g.x[a], ay = g.y[a], dx = g.x[b] - ax, dy = g.y[b] - ay;
      const len = Math.hypot(dx, dy), range = c.builtR * ranges[cls];
      if (len < 18) continue;
      const t = projSeg(...c.M, ax, ay, ax + dx, ay + dy);
      const offset = Math.hypot(ax + t * dx - c.M[0], ay + t * dy - c.M[1]);
      if (offset >= range) continue;
      const radius = Math.sqrt(range * range - offset * offset) / len;
      const lo = Math.max(0, t - radius), hi = Math.min(1, t + radius);
      if ((hi - lo) * len > 18) strips2([ax + lo * dx, ay + lo * dy, ax + hi * dx, ay + hi * dy], [cls], g.ew[e], BLOCK_KIND.res, false);
    }
    return made;
  }
  const usedEdge = /* @__PURE__ */ new Set();
  for (const gt of fort.gates) {
    const [start] = gateRoadNodes(g, fort, gt);
    if (start === void 0) continue;
    const line = [gt.x, gt.y], cls = [];
    if (gt.fixed) {
      line.push(gt.x + gt.ox * gt.reach, gt.y + gt.oy * gt.reach);
      cls.push(0);
    }
    const lastX = line.at(-2), lastY = line.at(-1);
    line.push(g.x[start], g.y[start]);
    cls.push(0);
    let wMax = p.wArterial;
    let u = start, prevA = Math.atan2(g.y[start] - lastY, g.x[start] - lastX);
    let L = lfLength(line);
    const seenN = /* @__PURE__ */ new Set([start]);
    while (L < Lsub) {
      let best = null;
      for (const e of g.adj[u]) {
        if (!g.alive[e] || g.ebridge[e]) continue;
        const v = g.other(e, u);
        if (seenN.has(v) || fort.inside(g.x[v], g.y[v])) continue;
        const a = Math.atan2(g.y[v] - g.y[u], g.x[v] - g.x[u]), turn = Math.abs(angDiff(a, prevA));
        if (turn > 1.1) continue;
        const sc = turn + g.ecls[e] * 0.3;
        if (!best || sc < best.sc) best = { sc, v, e, a };
      }
      if (!best) break;
      if (usedEdge.has(best.e)) break;
      usedEdge.add(best.e);
      seenN.add(best.v);
      L += Math.hypot(g.x[best.v] - g.x[u], g.y[best.v] - g.y[u]);
      line.push(g.x[best.v], g.y[best.v]);
      cls.push(Math.min(2, g.ecls[best.e]));
      wMax = Math.max(wMax, g.ew[best.e]);
      prevA = best.a;
      u = best.v;
    }
    if (line.length < 4) continue;
    strips2(line, cls, wMax, BLOCK_KIND.res, true);
  }
  for (const qs of c.quays || []) if (qs.pts.length >= 8) strips2(qs.pts, [1], qs.w, BLOCK_KIND.harbor, false);
  return made;
}
function planParams(p, CP) {
  const pl = CP.plan;
  p.patchWeight = 0;
  p.patchScale = 420;
  p.radialFade = 0;
  if (pl === "organic") {
    p.radialWeight = Math.min(p.radialWeight, 0.3);
    p.radialFade = 260;
    p.gridWeight = Math.min(p.gridWeight, 0.25);
    p.patchWeight = 0.55;
    p.contourWeight = Math.max(p.contourWeight, 0.4) * 1.5;
    p.arterialWeight = Math.max(p.arterialWeight, 0.9) * 1.35;
    p.jitter = Math.max(p.jitter, 0.4);
  } else if (pl === "maze") {
    p.radialWeight = 0.1;
    p.radialFade = 200;
    p.gridWeight = 0.1;
    p.patchWeight = 0.8;
    p.patchScale = 260;
    p.jitter = Math.max(p.jitter, 0.6);
  } else if (pl === "radial") {
    p.radialWeight = Math.max(p.radialWeight, 1);
    p.gridWeight = Math.min(p.gridWeight, 0.3);
  } else if (pl === "grid" || pl === "axial") {
    p.radialWeight = 0;
    if (CP.planLight) {
      p.gridWeight = Math.min(Math.max(p.gridWeight, 0.8), 1);
      p.jitter = Math.max(p.jitter, 0.28);
      p.patchWeight = 0.35;
      p.patchScale = 520;
      p.contourWeight = Math.max(p.contourWeight, 0.35);
    } else {
      p.gridWeight = Math.max(p.gridWeight, 1.8);
      p.jitter = Math.min(p.jitter, 0.12);
    }
  }
}
function angDiff(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
function rev(p) {
  const o = [];
  for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]);
  return o;
}
function centroidOf(p) {
  let sx = 0, sy = 0;
  const m = p.length / 2;
  for (let i = 0; i < p.length; i += 2) {
    sx += p[i];
    sy += p[i + 1];
  }
  return [sx / m, sy / m];
}
function blur(F, n) {
  const o = new Float32Array(F.length);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let s = 0, c = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = i + di, jj = j + dj;
      if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
      s += F[jj * n + ii];
      c++;
    }
    o[j * n + i] = s / c;
  }
  return o;
}
function gradAngle(site, x, y) {
  const h = Math.max(8, site.cell * 0.5);
  const f = (xx, yy) => Math.min(site.bil(site.shoreD, xx, yy), Math.max(0, site.riverDist(xx, yy, 600)));
  const gx = f(x + h, y) - f(x - h, y), gy = f(x, y + h) - f(x, y - h);
  if (Math.hypot(gx, gy) < 1e-3) return null;
  return Math.atan2(gy, gx);
}
function nearestArterialAngle(g, x, y, r) {
  let best = -1, bd = r;
  for (const e of g.edgesNear(x - r, y - r, x + r, y + r)) {
    if (g.ecls[e] !== 0 || g.ebridge[e]) continue;
    const a2 = g.ea[e], b2 = g.eb[e], d = distPtSeg(x, y, g.x[a2], g.y[a2], g.x[b2], g.y[b2]);
    if (d < bd) {
      bd = d;
      best = e;
    }
  }
  if (best < 0) return null;
  const a = g.ea[best], b = g.eb[best];
  return [Math.atan2(g.y[b] - g.y[a], g.x[b] - g.x[a]), bd];
}
function mainAxisAngle(g, M) {
  let C = 0, S = 0;
  for (let e = 0; e < g.ea.length; e++) {
    if (!g.alive[e]) continue;
    const a = g.ea[e], b = g.eb[e], dx = g.x[b] - g.x[a], dy = g.y[b] - g.y[a], L = Math.hypot(dx, dy), mx = (g.x[a] + g.x[b]) / 2 - M[0], my = (g.y[a] + g.y[b]) / 2 - M[1], w = L / (1 + Math.hypot(mx, my) / 300);
    const t = Math.atan2(dy, dx);
    C += Math.cos(4 * t) * w;
    S += Math.sin(4 * t) * w;
  }
  return Math.atan2(S, C) / 4;
}
function routePieces(site, raw, bridges, p) {
  const pieces = [], proposed = [];
  let cur = [raw[0], raw[1]];
  let skipUntil = null;
  for (let i = 2; i < raw.length; i += 2) {
    const ax = raw[i - 2], ay = raw[i - 1], bx = raw[i], by = raw[i + 1];
    const cr = site.riverCrossings(ax, ay, bx, by);
    for (const X of cr) {
      if (skipUntil && Math.hypot(X.x - skipUntil[0], X.y - skipUntil[1]) < skipUntil[2]) continue;
      if (X.w > p.maxBridgeSpan) return null;
      const sdx = bx - ax, sdy = by - ay, sl = Math.hypot(sdx, sdy) || 1;
      let A = null, B = null;
      const nearby = (b) => Math.hypot(b.x - X.x, b.y - X.y) < 60;
      const ex = bridges.find(nearby) || proposed.find(nearby);
      if (ex) {
        const da = Math.hypot(ex.a[0] - ax, ex.a[1] - ay), db = Math.hypot(ex.b[0] - ax, ex.b[1] - ay);
        [A, B] = da < db ? [ex.a, ex.b] : [ex.b, ex.a];
        if (!bridgeAvoidsOpenWater(site, ...A, ...B)) return null;
      } else {
        const crossAngle = Math.abs(sdx * X.ty - sdy * X.tx) / sl;
        for (const mode of crossAngle >= 0.65 ? [1, 0] : [0]) {
          let nx = -X.ty, ny = X.tx;
          if (mode === 1) {
            nx = sdx / sl;
            ny = sdy / sl;
          }
          if (nx * sdx + ny * sdy < 0) {
            nx = -nx;
            ny = -ny;
          }
          for (let ext = 5; ext <= 40 && !A; ext += 3) {
            const hl2 = X.w / 2 + ext, a = [X.x - nx * hl2, X.y - ny * hl2], b = [X.x + nx * hl2, X.y + ny * hl2];
            if (hl2 * 2 <= p.maxBridgeSpan + 12 && !site.wet(a[0], a[1], 2) && !site.wet(b[0], b[1], 2) && bridgeAvoidsOpenWater(site, ...a, ...b)) {
              A = a;
              B = b;
            }
          }
          if (A) break;
        }
        if (!A) return null;
        proposed.push({ a: A, b: B, x: X.x, y: X.y, w: X.w });
      }
      const hl = Math.hypot(B[0] - A[0], B[1] - A[1]) / 2 + 12;
      const bl = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1, ux = (B[0] - A[0]) / bl, uy = (B[1] - A[1]) / bl;
      const lead = (P2, sgn) => {
        for (let L = Math.min(48, 14 + X.w * 0.5); L >= 8; L -= 6) {
          const q = [P2[0] + sgn * ux * L, P2[1] + sgn * uy * L];
          if (!site.wet(q[0], q[1], 3) && site.segDry(P2[0], P2[1], q[0], q[1], 1.5, 3)) return { q, L };
        }
        return null;
      };
      const inA = lead(A, -1), outB = lead(B, 1);
      const reachA = hl + (inA ? inA.L : 0), reachB = hl + (outB ? outB.L : 0);
      while (cur.length > 2 && (Math.hypot(cur[cur.length - 2] - X.x, cur[cur.length - 1] - X.y) < reachA || Math.hypot(cur[cur.length - 2] - X.x, cur[cur.length - 1] - X.y) < reachA + 60 && (cur[cur.length - 2] - A[0]) * ux + (cur[cur.length - 1] - A[1]) * uy > -(inA ? inA.L : 0) - 4)) cur.length -= 2;
      if (inA) cur.push(inA.q[0], inA.q[1]);
      cur.push(A[0], A[1]);
      pieces.push({ pts: cur, bridge: false });
      pieces.push({ pts: [A[0], A[1], B[0], B[1]], bridge: true });
      cur = outB ? [B[0], B[1], outB.q[0], outB.q[1]] : [B[0], B[1]];
      skipUntil = [X.x, X.y, reachB + 8, B[0], B[1], ux, uy, outB ? outB.L : 0];
    }
    if (skipUntil && (Math.hypot(bx - skipUntil[0], by - skipUntil[1]) < skipUntil[2] || skipUntil.length > 3 && Math.hypot(bx - skipUntil[0], by - skipUntil[1]) < skipUntil[2] + 60 && (bx - skipUntil[3]) * skipUntil[5] + (by - skipUntil[4]) * skipUntil[6] < skipUntil[7] + 4) && i < raw.length - 2) continue;
    cur.push(bx, by);
  }
  pieces.push({ pts: cur, bridge: false });
  const out = [];
  for (const pc of pieces) {
    if (pc.bridge || pc.pts.length < 4) {
      out.push(pc);
      continue;
    }
    const P2 = pc.pts, dense = [P2[0], P2[1]];
    for (let i2 = 2; i2 < P2.length; i2 += 2) {
      const L = Math.hypot(P2[i2] - P2[i2 - 2], P2[i2 + 1] - P2[i2 - 1]), st = Math.max(1, Math.ceil(L / 3));
      for (let k = 1; k <= st; k++) dense.push(P2[i2 - 2] + (P2[i2] - P2[i2 - 2]) * k / st, P2[i2 - 1] + (P2[i2 + 1] - P2[i2 - 1]) * k / st);
    }
    const m = dense.length / 2, wetA = new Uint8Array(m);
    for (let i2 = 0; i2 < m; i2++) wetA[i2] = site.wet(dense[i2 * 2], dense[i2 * 2 + 1], 1.5) ? 1 : 0;
    if (!wetA.some((v) => v)) {
      out.push(pc);
      continue;
    }
    let run = [dense[0], dense[1]], i = 1, keepIdx = [];
    void keepIdx;
    while (i < m) {
      if (!wetA[i]) {
        run.push(dense[i * 2], dense[i * 2 + 1]);
        i++;
        continue;
      }
      let j = i;
      while (j < m && wetA[j]) j++;
      if (j >= m || i === 0) return null;
      const a0 = i - 1, b0 = j, len = Math.hypot(dense[b0 * 2] - dense[a0 * 2], dense[b0 * 2 + 1] - dense[a0 * 2 + 1]);
      if (len > p.maxBridgeSpan) return null;
      if (!bridgeAvoidsOpenWater(site, dense[a0 * 2], dense[a0 * 2 + 1], dense[b0 * 2], dense[b0 * 2 + 1])) {
        const bypass = dryPocketBypass(site, dense[a0 * 2], dense[a0 * 2 + 1], dense[b0 * 2], dense[b0 * 2 + 1]);
        if (!bypass) return null;
        if (run.length >= 4) out.push({ pts: douglas(run, 1), bridge: false });
        out.push({ pts: bypass, bridge: false });
        run = [dense[b0 * 2], dense[b0 * 2 + 1]];
        i = j + 1;
        continue;
      }
      if (run.length >= 4) out.push({ pts: douglas(run, 1), bridge: false });
      out.push({ pts: [dense[a0 * 2], dense[a0 * 2 + 1], dense[b0 * 2], dense[b0 * 2 + 1]], bridge: true });
      proposed.push({ a: [dense[a0 * 2], dense[a0 * 2 + 1]], b: [dense[b0 * 2], dense[b0 * 2 + 1]], x: (dense[a0 * 2] + dense[b0 * 2]) / 2, y: (dense[a0 * 2 + 1] + dense[b0 * 2 + 1]) / 2, w: len });
      run = [dense[b0 * 2], dense[b0 * 2 + 1]];
      i = j + 1;
    }
    if (run.length >= 4) out.push({ pts: douglas(run, 1), bridge: false });
  }
  bridges.push(...proposed);
  return out.filter((pc) => pc.pts.length >= 4);
}
function smoothPiece(site, pts, cell) {
  const s = douglas(pts, cell * 0.55);
  const c = chaikin(s, 2, (x, y) => !site.wet(x, y, 3));
  for (let i = 2; i < c.length; i += 2) if (!site.segDry(c[i - 2], c[i - 1], c[i], c[i + 1], 1.5, 3) || !bridgeAvoidsOpenWater(site, c[i - 2], c[i - 1], c[i], c[i + 1])) return pts;
  return c;
}
function terrainImage(site, p, urban, input) {
  const W2 = 720, H = 720, px = new Uint8ClampedArray(W2 * H * 4), half = site.half, s = 2 * half / W2;
  const { low: base, mid: deep } = landscapeArt(site.landscape);
  const nz = noise2(hash32(p.seed, "img"));
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k < site.elev.length; k++) if (site.land[k] > 0) {
    lo = Math.min(lo, site.elev[k]);
    hi = Math.max(hi, site.elev[k]);
  }
  const rng2 = Math.max(30, hi - lo);
  for (let j = 0; j < H; j++) for (let i = 0; i < W2; i++) {
    const x = -half + (i + 0.5) * s, y = -half + (j + 0.5) * s, o = (j * W2 + i) * 4;
    const lv = site.bil(site.land, x, y);
    if (lv <= 0) {
      const sd2 = Math.min(1, -lv / 60);
      px[o] = 104 - 22 * sd2;
      px[o + 1] = 146 - 18 * sd2;
      px[o + 2] = 164 - 10 * sd2;
      px[o + 3] = 255;
      continue;
    }
    const e = site.elevAt(x, y), gx = (site.elevAt(x + s, y) - site.elevAt(x - s, y)) / (2 * s), gy = (site.elevAt(x, y + s) - site.elevAt(x, y - s)) / (2 * s);
    const k3 = 3.2, nxv = -gx * k3, nyv = -gy * k3, nl = Math.hypot(nxv, nyv, 1), shade = (nxv * -0.6 + nyv * -0.6 + 0.53) / nl;
    const t = Math.max(0, Math.min(1, (e - lo) / rng2)), nv = fbm(nz, x / 260, y / 260, 3) * 0.5 + nz(x / 45, y / 45) * 0.15;
    let r = base[0] + (deep[0] - base[0]) * (0.35 + nv), g = base[1] + (deep[1] - base[1]) * (0.35 + nv), b = base[2] + (deep[2] - base[2]) * (0.35 + nv);
    r += t * 14;
    g += t * 6;
    b += t * 4;
    const sl = Math.hypot(gx, gy);
    if (sl > 0.12) {
      const f = Math.min(1, (sl - 0.12) / 0.25);
      r -= 18 * f;
      g -= 10 * f;
      b -= 14 * f;
    }
    const sd = site.bil(site.shoreD, x, y), rd = site.bil(site.riverD, x, y);
    const bank = Math.min(sd, rd);
    if (bank < 14) {
      const f = 1 - bank / 14;
      r += (222 - r) * f * 0.7;
      g += (208 - g) * f * 0.7;
      b += (160 - b) * f * 0.7;
    } else if (rd < p.floodBand + 20 && sl < 0.04) {
      const f = 1 - (rd - 14) / (p.floodBand + 6);
      if (f > 0) {
        r -= 14 * f;
        g += 4 * f;
        b += 6 * f;
      }
    }
    const u = site.bil(urban, x, y);
    if (u > 0.3) {
      const f = Math.min(1, (u - 0.3) * 1.6) * 0.45;
      r += (206 - r) * f;
      g += (194 - g) * f;
      b += (150 - b) * f;
    }
    const sh = 0.72 + 0.5 * shade;
    px[o] = r * sh;
    px[o + 1] = g * sh;
    px[o + 2] = b * sh;
    px[o + 3] = 255;
  }
  return { w: W2, h: H, px };
}
function contourLines(site) {
  const n = site.n;
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k < site.elev.length; k++) if (site.land[k] > 0) {
    lo = Math.min(lo, site.elev[k]);
    hi = Math.max(hi, site.elev[k]);
  }
  if (!isFinite(lo) || hi - lo < 2) return [];
  const steps2 = [1, 2, 5, 10, 20, 25, 50, 100];
  const iv = steps2.find((v) => (hi - lo) / v <= (site.fine?.realm?.frost ? 7 : site.fine?.realm ? 13 : 28)) || 100;
  const out = [];
  for (let L = Math.ceil(lo / iv) * iv; L < hi; L += iv) {
    for (const line of marching(site.elev, n, L)) {
      let cur = [];
      const flush = () => {
        if (cur.length >= 6) out.push({ level: L, major: Math.round(L / iv) % 5 === 0, pts: Float32Array.from(chaikin(cur, 1)) });
        cur = [];
      };
      for (let i = 0; i < line.length; i += 2) {
        const x = site.X(0) + line[i] * site.cell, y = site.Y(0) + line[i + 1] * site.cell;
        if (site.wet(x, y)) {
          flush();
          continue;
        }
        cur.push(x, y);
      }
      flush();
    }
  }
  return out;
}
function waterRings(site) {
  const n = site.n, r = 2 * n - 1, m = r + 2, h = site.cell / 2, F = new Float32Array(m * m).fill(-1);
  for (let j = 0; j < r; j++) for (let i = 0; i < r; i++) F[(j + 1) * m + i + 1] = -site.bil(site.land, site.X(0) + i * h, site.Y(0) + j * h);
  const out = [];
  for (const ring of marching(F, m, 0)) {
    const pts = [];
    for (let i = 0; i < ring.length - 2; i += 2) pts.push(site.X(0) + (ring[i] - 1) * h, site.Y(0) + (ring[i + 1] - 1) * h);
    if (pts.length < 6) continue;
    const k = site.idx(pts[0], pts[1]);
    out.push({ kind: k >= 0 ? site.kind[k] || 1 : 1, pts: Float32Array.from(pts) });
  }
  void segX;
  void chaikinClosed;
  return out;
}
function basaltDetails(site, fault, seed) {
  const { nf, cf, dem, realm, wd, cd } = site.fine;
  const { zone, power, seam } = realm, half = site.half;
  const veins = [], hot = [], chips = [], ribs = [], rnd = rng(seed), noise = noise2(seed);
  for (const line of marching(fault, nf, 0)) {
    let ax, ay;
    for (let i = 0; i < line.length; i += 2) {
      const u = line[i], v = line[i + 1], k = Math.round(v) * nf + Math.round(u);
      if (zone[k] !== 2 || power[k] < 68 || seam[k] < 70 || wd[k] < 34 || cd[k] < 22) {
        ax = void 0;
        continue;
      }
      const x = u * cf - half + (rnd() - 0.5) * 2.8, y = v * cf - half + (rnd() - 0.5) * 2.8;
      if (ax !== void 0) {
        veins.push(ax, ay, x, y);
        if (noise(x / 42, y / 47) + 0.35 * rnd() > -0.23) hot.push(ax, ay, x, y);
        if (rnd() < 0.095) {
          const tx = x - ax, ty = y - ay, side = rnd() < 0.5 ? -1 : 1;
          const r = (7 + 13 * rnd()) / Math.max(1, Math.hypot(tx, ty));
          const mx = x + (0.5 * tx - side * ty) * r * 0.45, my = y + (0.5 * ty + side * tx) * r * 0.45;
          ribs.push(x, y, mx, my, mx, my, mx + tx * r * 0.52, my + ty * r * 0.52);
        }
      }
      ax = x;
      ay = y;
    }
  }
  const spacing = Math.max(13, half / 154);
  for (let y = -half + 18; y < half - 18; y += spacing) for (let x = -half + 18; x < half - 18; x += spacing) {
    const u = x + (rnd() - 0.5) * spacing, v = y + (rnd() - 0.5) * spacing;
    const i = clamp(Math.round((u + half) / cf), 1, nf - 2), j = clamp(Math.round((v + half) / cf), 1, nf - 2), k = j * nf + i;
    if (zone[k] !== 2 || power[k] < 69 || wd[k] < 16 || cd[k] < 12) continue;
    const dx = dem[k + 1] - dem[k - 1], dy = dem[k + nf] - dem[k - nf];
    const fall = Math.hypot(dx, dy) / (2 * cf), belt = noise(u / 107, v / 126) + 0.5 * noise(u / 47 + 16, v / 59);
    if (rnd() > 0.21 + 0.34 * belt + 0.52 * seam[k] / 255 + fall) continue;
    const angle = Math.atan2(dx, -dy) + (rnd() - 0.5) * 0.92;
    const r = Math.min(8, 1.3 + 5.2 * rnd() ** 2 + fall * 8);
    chips.push(u, v, r, angle);
    if (rnd() < 0.47) {
      const tx = Math.cos(angle), ty = Math.sin(angle), L = 3 + r;
      chips.push(u - tx * L + ty * 3, v - ty * L - tx * 3, r * 0.41, angle + 0.35);
      chips.push(u + tx * L + ty * 2, v + ty * L - tx * 2, r * 0.27, angle - 0.21);
    }
  }
  return { veins: Float32Array.from(veins), hot: Float32Array.from(hot), ribs: Float32Array.from(ribs), chips: Float32Array.from(chips) };
}
const magicRock = [
  null,
  null,
  [[159, 100, 70], [63, 53, 53], [198, 78, 30]],
  [[220, 238, 241], [132, 178, 201], [52, 112, 149]],
  [[165, 156, 173], [101, 92, 142], [204, 211, 251]],
  [[98, 151, 106], [47, 97, 82], [145, 182, 116]],
  [[145, 128, 148], [83, 72, 105], [37, 23, 63]],
  [[135, 145, 104], [74, 97, 91], [114, 86, 128]],
  [[192, 182, 159], [123, 128, 127], [95, 99, 103]]
];
function frostSoil(c, realm, k, sl, noise, grit) {
  const g = realm.frost, ice = g.ice[k] / 255, dust = g.moraine[k] / 255;
  const blue = g.blue[k] / 255, crack = realm.seam[k] / 255;
  const rock = lfStep(0.29, 1.12, sl + 0.15 * noise + 0.15 * grit);
  const mix = lfStep(0, 0.58, realm.power[k] / 255);
  const debris = clamp(dust * (0.82 + 0.47 * grit), 0, 0.98);
  const grain = grit * (5 + 9 * rock + 12 * debris) + noise * 13;
  const tone = (cliff, snow, exposed, silt, depth) => {
    const base = mixNumber(snow, cliff, rock);
    const stream = mixNumber(snow, exposed, blue) - depth * crack;
    return mixNumber(base, mixNumber(stream, silt, debris), ice) + grain;
  };
  c[0] = mixNumber(c[0], tone(119, 217, 97, 112, 82), mix);
  c[1] = mixNumber(c[1], tone(128, 231, 180, 117, 66), mix);
  c[2] = mixNumber(c[2], tone(135, 236, 196, 118, 45), mix);
}
function realmSoil(c, realm, k, sl, nv, grain) {
  const z = realm.zone[k], h = realm.power[k] / 255;
  if (z < 2 || !h) return;
  const cut = realm.seam[k] / 255, [high, low, line] = magicRock[z];
  const dark = clamp(0.29 + 0.95 * sl - 0.95 * nv + 0.19 * grain + 0.42 * cut, 0, 1);
  const crack = z === 2 ? cut ** 3 * (0.46 + 0.19 * grain) : z === 4 ? cut ** 2 : z === 3 ? cut ** 1.7 : cut;
  const mix = lfStep(0, 0.72, h) * 0.93, grainLight = grain * 7 + nv * 16;
  for (let q = 0; q < 3; q++) {
    const base = mixNumber(high[q], low[q], dark);
    const edge = line[q];
    c[q] = mixNumber(c[q], mixNumber(base, edge, crack) + grainLight, mix);
  }
}
function realmSea(px, o, realm, k, x, y, half, storm, noise) {
  const dx = x - (storm ? 0 : realm.eyeX), dy = y - (storm ? 0 : realm.eyeY);
  const r = Math.hypot(dx, dy) / half, spray = noise(x / 49, y / 55), chop = noise(x / 12, y / 13);
  const h = storm ? 1 : Math.max(realm.power[k] / 255, 1 - lfStep(0.01, 0.41, r));
  const wind = storm ? noise(x / 271 + 3, y / 233 - 2) : 0;
  const ring = storm ? Math.sin(28 * Math.log1p(2.5 * r) + Math.atan2(y, x) * 4 + 1.65 * wind + 0.45 * spray) * (0.8 + 0.31 * wind) : realm.seam[k] / 255;
  const eye = lfStep(storm ? 0.18 : 0.05, storm ? 0.51 : 0.46, r);
  const foam = lfStep(0.48, 1.05, ring + 0.19 * spray + 0.32 * chop) * eye * (storm ? 0.8 : 1);
  const deep = storm ? [76, 136, 155] : [13, 36, 65];
  const surf = [81, 151, 175], white = [230, 248, 247];
  for (let q = 0; q < 3; q++) {
    const sea = mixNumber(deep[q], surf[q], eye * (0.55 + 0.21 * ring + 0.13 * spray));
    px[o + q] = mixNumber(px[o + q], mixNumber(sea, white[q], foam), h);
  }
}
function terrainPrepJs(site, input, nf, W2, H, half, s) {
  const fz = site.fine, dem = fz.dem, depth = fz.depth;
  const G = (x, y) => site.fbil(dem, x, y);
  const Eo = new Float32Array(W2 * H), demS = new Float64Array(W2 * H), depthS = new Float64Array(W2 * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W2; i++) {
    const x = -half + (i + 0.5) * s, y = -half + (j + 0.5) * s, dp = site.fbil(depth, x, y), g = G(x, y), idx = j * W2 + i;
    demS[idx] = g;
    depthS[idx] = dp;
    Eo[idx] = dp > 0 ? g + dp : g;
  }
  const rad = Math.max(1, Math.round((input._siteStyle ? 4 : 14) / s));
  const boxB = (A, r) => {
    const T2 = new Float32Array(A.length);
    for (let j = 0; j < H; j++) {
      let acc = 0;
      const row = j * W2;
      for (let i = -r; i <= r; i++) acc += A[row + Math.min(W2 - 1, Math.max(0, i))];
      for (let i = 0; i < W2; i++) {
        T2[row + i] = acc / (2 * r + 1);
        acc += A[row + Math.min(W2 - 1, i + r + 1)] - A[row + Math.max(0, i - r)];
      }
    }
    const O = new Float32Array(A.length);
    for (let i = 0; i < W2; i++) {
      let acc = 0;
      for (let j = -r; j <= r; j++) acc += T2[Math.min(H - 1, Math.max(0, j)) * W2 + i];
      for (let j = 0; j < H; j++) {
        O[j * W2 + i] = acc / (2 * r + 1);
        acc += T2[Math.min(H - 1, j + r + 1) * W2 + i] - T2[Math.max(0, j - r) * W2 + i];
      }
    }
    return O;
  };
  const Es = boxB(boxB(Eo, rad), rad);
  const radW = Math.max(1, Math.round(38 / s)), Dw = new Float32Array(W2 * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W2; i++) {
    const x = -half + (i + 0.5) * s, y = -half + (j + 0.5) * s, dp = site.fbil(depth, x, y);
    Dw[j * W2 + i] = dp > 0 ? Math.min(14, dp) : 0;
  }
  const Ds = boxB(boxB(Dw, radW), radW);
  return { Es, Ds, demS, depthS };
}
let terrainPrepKernel;
function bindTerrainPrep(instance) {
  terrainPrepKernel = instance.exports;
}
function bindTerrainPrepFallback() {
  terrainPrepKernel = null;
}
function terrainPrep(site, input, nf, W2, H, half, s) {
  const fz = site.fine;
  const isF32 = (a) => Object.prototype.toString.call(a) === "[object Float32Array]";
  if (terrainPrepKernel && typeof terrainPrepKernel.img_prepare === "function" && isF32(fz.dem) && isF32(fz.depth) && fz.dem.length === nf * nf && fz.depth.length === nf * nf) {
    const rad = Math.max(1, Math.round((input._siteStyle ? 4 : 14) / s));
    const radW = Math.max(1, Math.round(38 / s));
    const { memory, img_prepare, img_buffer, img_run } = terrainPrepKernel;
    if (img_prepare(nf, W2 * H)) {
      let buffer = memory.buffer;
      new Float32Array(buffer, img_buffer(0), nf * nf).set(fz.dem);
      new Float32Array(buffer, img_buffer(1), nf * nf).set(fz.depth);
      img_run(nf, fz.cf, half, W2, H, s, rad, radW);
      buffer = memory.buffer;
      return {
        Es: new Float32Array(buffer, img_buffer(6), W2 * H).slice(),
        Ds: new Float32Array(buffer, img_buffer(7), W2 * H).slice(),
        demS: new Float64Array(buffer, img_buffer(8), W2 * H).slice(),
        depthS: new Float64Array(buffer, img_buffer(9), W2 * H).slice()
      };
    }
  }
  return terrainPrepJs(site, input, nf, W2, H, half, s);
}
function terrainImageFine(site, p, input, cover) {
  const fz = site.fine, nf = fz.nf, W2 = Math.min(nf, 1150), H = W2, px = new Uint8ClampedArray(W2 * H * 4), sh2 = new Uint8ClampedArray(W2 * H * 4), half = site.half, s = 2 * half / W2;
  const cl = input.climate, { low, mid, high, forest, garden: garden4, dry: dry3 } = landscapeArt(site.landscape);
  const rock = [150, 142, 130], snowC = [242, 244, 246], sand = [226, 212, 168], meadow = garden4;
  const nz = noise2(hash32(p.seed, "img"));
  const coverTint = [null, null, garden4, forest, garden4, [128, 160, 128], rock, null, dry3, sand];
  const islandSea = site.landscape.archipelago;
  const warmSea = islandSea && cl.tempC > 18;
  const dem = fz.dem, depth = fz.depth;
  const rift = fz.realm && siteRift(input);
  const realm = fz.realm, storm = input.city.naturalSite?.proto === "magic-storm";
  const shelfW = Math.max(120, Math.min(420, half * 0.07));
  const seaShallow = warmSea || cl.tempC > 20 ? [152, 196, 188] : cl.tempC < 4 ? [150, 176, 182] : [146, 186, 184], seaDeep = cl.tempC < 4 ? [86, 118, 142] : [84, 128, 156];
  const lakeShallow = [148, 182, 170], lakeDeep = [90, 134, 156];
  const seaM = new Uint8Array(nf * nf);
  let anySea = false;
  for (let k = 0; k < seaM.length; k++) if (depth[k] > 0 && (fz.kind[k] === 1 || fz.kind[k] === 2)) {
    seaM[k] = 1;
    anySea = true;
  }
  const seaDist = anySea ? lfDist(seaM, nf, nf, fz.cf) : null;
  const beachN = noise2(hash32(p.seed, "beach-width"));
  let lo = Infinity, hi = -Infinity;
  for (let k = 0; k < dem.length; k += 3) if (depth[k] < 0) {
    lo = Math.min(lo, dem[k]);
    hi = Math.max(hi, dem[k]);
  }
  const span = Math.max(40, hi - lo), tspan = Math.max(300, hi - lo), snowLine = cl.snowLineM, tree2 = snowLine - 700;
  const G = (x, y) => site.fbil(dem, x, y);
  const { Es, Ds, demS, depthS } = terrainPrep(site, input, nf, W2, H, half, s);
  let riverDist = null;
  if (anySea) {
    const rm = new Uint8Array(nf * nf);
    let anyRiver = false;
    for (let k = 0; k < rm.length; k++) if (depth[k] > 0 && fz.kind[k] === 3) {
      rm[k] = 1;
      anyRiver = true;
    }
    if (anyRiver) riverDist = lfDist(rm, nf, nf, fz.cf);
  }
  const smooth01 = (t) => {
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    return t * t * (3 - 2 * t);
  };
  const k3 = 2.1 - 1.3 * Math.min(1, span / 450);
  for (let j = 0; j < H; j++) for (let i = 0; i < W2; i++) {
    const x = -half + (i + 0.5) * s, y = -half + (j + 0.5) * s, o = (j * W2 + i) * 4;
    const e = demS[j * W2 + i], dp = depthS[j * W2 + i];
    const i0 = Math.max(0, i - 1), i1 = Math.min(W2 - 1, i + 1), j0 = Math.max(0, j - 1), j1 = Math.min(H - 1, j + 1);
    const gx = (Es[j * W2 + i1] - Es[j * W2 + i0]) / ((i1 - i0) * s), gy = (Es[j1 * W2 + i] - Es[j0 * W2 + i]) / ((j1 - j0) * s);
    const sl = Math.hypot(gx, gy), nxv = -gx * k3, nyv = -gy * k3, nl = Math.hypot(nxv, nyv, 1);
    let shade = Math.max(0.08, Math.min(1, (nxv * -0.6 + nyv * -0.62 + 0.52) / nl));
    if (dp <= 0) {
      const wdv = site.fbil(fz.wd, x, y);
      if (wdv < 70) shade = 0.62 + (shade - 0.62) * Math.max(0.15, wdv / 70);
    }
    if (dp > 0) {
      const wetKind = fz.kind[Math.round((y + half) / fz.cf) * nf + Math.round((x + half) / fz.cf)];
      if (wetKind === 4) {
        const t2 = Math.min(1, dp / 0.75);
        const submergence = t2 * t2 * (3 - 2 * t2);
        px[o] = 143 - 40 * submergence;
        px[o + 1] = 165 - 16 * submergence;
        px[o + 2] = 144 + 27 * submergence;
      } else if (fz.spring && site.fbil(fz.spring, x, y) > 125) {
        const drift = nz(x / 27, y / 21) + 0.38 * nz(x / 7, y / 8), deep = lfStep(2.8, 13, dp);
        const aqua = lfStep(0, 3.4, dp + 0.36 * drift), fall = lfStep(0.055, 0.37, sl);
        const light = drift * 13 + fall * 39;
        px[o] = 171 - 106 * aqua - 37 * deep + light;
        px[o + 1] = 224 - 47 * aqua - 105 * deep + light;
        px[o + 2] = 209 - 29 * aqua - 55 * deep + light;
      } else if (input._siteStyle?.proto === "nat-reef" && wetKind === 1) {
        const pale = 1 - lfStep(0.6, 9, dp), shelf = 1 - lfStep(10, 45, dp), fleck = nz(x / 24, y / 28);
        const shallow = [100 + fleck * 7, 170 + fleck * 5, 162 + fleck * 4];
        for (let j2 = 0; j2 < 3; j2++) px[o + j2] = mixNumber(mixNumber(seaDeep[j2], shallow[j2], shelf), [198, 210, 179][j2], pale * 0.85);
      } else if (islandSea && wetKind === 1) {
        const shoreDistance = Math.min(1, -site.fbil(fz.wd, x, y) / 95);
        const t2 = Math.sqrt(Math.min(1, dp / 9) * Math.max(0, shoreDistance));
        px[o] = (warmSea ? 151 : 153) - (warmSea ? 63 : 61) * t2;
        px[o + 1] = (warmSea ? 193 : 177) - (warmSea ? 47 : 45) * t2;
        px[o + 2] = (warmSea ? 175 : 178) - (warmSea ? 20 : 30) * t2;
      } else if (wetKind === 1 || wetKind === 2) {
        const off = smooth01(-site.fbil(fz.wd, x, y) / shelfW), deep = smooth01(Ds[j * W2 + i] / 6.5);
        const grain = (nz(x / 90, y / 90) - 0.5) * 0.05;
        const t2 = Math.max(0, Math.min(1, Math.pow(off, 0.8) * (0.5 + 0.5 * deep) + grain));
        const sh3 = wetKind === 2 ? lakeShallow : seaShallow, dpC = wetKind === 2 ? lakeDeep : seaDeep;
        for (let q = 0; q < 3; q++) px[o + q] = sh3[q] + (dpC[q] - sh3[q]) * t2;
        if (riverDist && wetKind === 1) {
          const plume = Math.pow(1 - smooth01(site.fbil(riverDist, x, y) / 260), 2) * 0.55;
          if (plume > 0.01) {
            const rc = [122, 158, 168];
            for (let q = 0; q < 3; q++) px[o + q] += (rc[q] - px[o + q]) * plume;
          }
        }
      } else {
        const f = Math.min(1, dp / 6);
        px[o] = 116 - 16 * f;
        px[o + 1] = 156 - 12 * f;
        px[o + 2] = 172 - 6 * f;
        if (seaDist) {
          const m = 1 - smooth01(site.fbil(seaDist, x, y) / 240);
          if (m > 0.01) {
            const off = smooth01(-site.fbil(fz.wd, x, y) / shelfW), deep = smooth01(Ds[j * W2 + i] / 6.5);
            const t3 = Math.pow(off, 0.8) * (0.5 + 0.5 * deep), rc = [122, 158, 168];
            for (let q = 0; q < 3; q++) {
              const sc3 = seaShallow[q] + (seaDeep[q] - seaShallow[q]) * t3, mix = sc3 + (rc[q] - sc3) * 0.55;
              px[o + q] += (mix - px[o + q]) * m;
            }
          }
        }
      }
      if (fz.mineral) {
        const gold = site.fbil(fz.mineral, x, y) / 255;
        px[o] += gold * 48;
        px[o + 1] += gold * 37;
        px[o + 2] -= gold * 12;
      }
      if (wetKind === 1 && (realm || storm)) {
        const k = Math.round((y + half) / fz.cf) * nf + Math.round((x + half) / fz.cf);
        if (storm || realm.zone[k] === 1) realmSea(px, o, realm, k, x, y, half, storm, nz);
      }
      px[o + 3] = 255;
      continue;
    }
    const t = Math.max(0, Math.min(1, (e - lo) / tspan)), nv = fbm(nz, x / 300, y / 300, 3) * 0.35 + nz(x / 60, y / 60) * 0.1;
    let c = t < 0.5 ? low.map((v, q) => v + (mid[q] - v) * t * 2) : mid.map((v, q) => v + (high[q] - v) * (t - 0.5) * 2);
    c = c.map((v) => v * (1 + nv * 0.18));
    const above = -dp;
    if (dp > -900 && above < 2.6) {
      const f = (1 - above / 2.6) * 0.55;
      c = c.map((v, q) => v + (meadow[q] - v) * f);
    }
    if (dp > -900 && above < 0.55 && site.fbil(fz.wd, x, y) < Math.max(14, fz.cf * 3)) {
      const f = 1 - above / 0.55;
      c = c.map((v, q) => v + (sand[q] - v) * f * 0.9);
    }
    if (seaDist) {
      const sdv = site.fbil(seaDist, x, y);
      if (sdv < 90) {
        const flatS = Math.max(0, 1 - sl / 0.22), bw = (8 + 34 * flatS) * (0.65 + 0.55 * (0.5 + 0.5 * beachN(x / 380, y / 380)));
        if (sdv < bw && above < 3.2) {
          const f = Math.min(1, (bw - sdv) / (bw * 0.45)) * (flatS > 0.2 ? 0.92 : 0.5);
          c = c.map((v, q) => v + (sand[q] - v) * f);
        }
        if (sl > 0.16 && sdv < 10 + 14 * Math.min(1, sl)) {
          const f = Math.min(0.75, (sl - 0.16) * 2.2) * (1 - sdv / (10 + 14 * Math.min(1, sl)));
          c = c.map((v, q) => v + (rock[q] - v) * f);
        }
      }
    }
    if (fz.rd) {
      const rdv = site.fbil(fz.rd, x, y);
      if (rdv > 0 && rdv < 26) {
        const rw = site.riverWidthAt ? site.riverWidthAt(x, y) : 0;
        if (rw > 22) {
          const flatR = Math.max(0, 1 - sl / 0.18), bw = Math.min(22, 3 + rw * 0.06) * (0.55 + 0.6 * flatR) * (0.7 + 0.6 * (0.5 + 0.5 * beachN(x / 160 + 5.1, y / 160)));
          if (rdv < bw) {
            const f = Math.pow(1 - rdv / bw, 0.7) * 0.62;
            c = c.map((v, q) => v + (sand[q] - 6 - v) * f);
          }
        }
      }
    }
    if (sl > 0.6) {
      const f = Math.min(1, (sl - 0.6) / 0.4) * 0.6;
      c = c.map((v, q) => v + (rock[q] - v) * f);
    }
    if (e > tree2) {
      const f = Math.min(1, (e - tree2) / 500) * 0.6;
      c = c.map((v, q) => v + (rock[q] - v) * f);
    }
    if (cover) {
      const jx = x + cover.c * 0.7 * nz(x / 46 + 3.3, y / 46), jy = y + cover.c * 0.7 * nz(x / 46, y / 46 - 7.1);
      const fx = (jx + half) / cover.c, fy = (jy + half) / cover.c, ci = Math.floor(fx), cj = Math.floor(fy), tx = fx - ci, ty = fy - cj;
      let tr = 0, tg = 0, tb = 0, tw = 0;
      for (let q = 0; q < 4; q++) {
        const ii = ci + (q & 1), jj = cj + (q >> 1);
        if (ii < 0 || jj < 0 || ii >= cover.n || jj >= cover.n) continue;
        const cv = cover.v[jj * cover.n + ii], tint = coverTint[cv];
        if (!tint) continue;
        const wq = (q & 1 ? tx : 1 - tx) * (q >> 1 ? ty : 1 - ty) * (cv === 6 ? 0.5 : 0.45);
        tr += tint[0] * wq;
        tg += tint[1] * wq;
        tb += tint[2] * wq;
        tw += wq;
      }
      if (tw > 0) c = [c[0] * (1 - tw) + tr, c[1] * (1 - tw) + tg, c[2] * (1 - tw) + tb];
    }
    if (input.city.naturalSite && (e > snowLine - 60 || site.landscape.cover === "ice")) {
      const high2 = site.landscape.cover === "ice" ? 1 : lfStep(-60, 60, e - snowLine);
      const powder = high2 * (1 - 0.74 * lfStep(0.32, 1.35, sl));
      c = c.map((v, i2) => mixNumber(v, snowC[i2], powder));
    } else if ((e > snowLine || site.landscape.cover === "ice") && sl < 0.9) c = snowC.slice();
    const st = input._siteStyle;
    if (st) {
      if (st.proto === "nat-volcano") {
        const rel = e - st.baseZ, rV = Math.hypot(x, y);
        const ashMix = smooth01((rel - 65) / 175) * 0.56;
        const basalt = [145, 133, 115], darkLavaRock = [99, 91, 83];
        if (ashMix > 0.01) c = c.map((v, q) => v + (basalt[q] - v) * ashMix);
        const steepLava = smooth01((sl - 0.22) / 0.35) * smooth01((rel - 40) / 150) * 0.5;
        if (steepLava > 0.01) c = c.map((v, q) => v + (darkLavaRock[q] - v) * steepLava);
        const vWarpR = Math.hypot(x + 28 * fbm(nz, x / 95, y / 95, 3), y + 28 * fbm(nz, x / 95 + 5.1, y / 95 - 3.3, 3));
        if (vWarpR < st.rimR * 1.35) {
          const inRim = 1 - smooth01((vWarpR - st.craterR * 0.5) / (st.rimR * 0.8));
          c = c.map((v, q) => v + (darkLavaRock[q] - v) * inRim * 0.88);
          const lavaPool = 1 - smooth01(vWarpR / (st.craterR * 0.58));
          if (lavaPool > 0.02) {
            const crack = Math.max(0, 1 - Math.abs(fbm(nz, x / 38, y / 38, 3)) * 2.6);
            const glow = Math.min(1, lavaPool * (0.48 + 0.85 * crack));
            const hot = glow > 0.62 ? [232, 96, 36] : [168, 54, 28];
            c = c.map((v, q) => v + (hot[q] - v) * glow);
            shade = Math.max(shade, 0.7 + 0.3 * glow);
          }
        }
      } else if (st.proto === "nat-summit") {
        const aspect = (gx * 0.79 + gy * 0.52) / Math.sqrt(0.2 + sl * sl);
        const grain = nz(x / 9, y / 11), drift = nz(x / 84, y / 91), rel = (e - st.baseZ) / Math.max(160, st.peakZ - st.baseZ);
        const exposed = lfStep(0.27, 0.92, sl - 0.36 * aspect + 0.28 * drift + 0.07 * grain);
        const flutes = Math.cos((x * 0.71 - y * 0.43) / 6.5 + 3 * drift + 1.8 * nz(x / 34, y / 29));
        const rock2 = [123 + 23 * aspect, 135 + 23 * aspect, 143 + 19 * aspect];
        const snow = [218 + 22 * aspect, 229 + 18 * aspect, 233 + 13 * aspect];
        const turf = 1 - lfStep(0.035, 0.19, rel + 0.038 * drift);
        c = snow.map((v, i2) => mixNumber(mixNumber(v, rock2[i2], exposed), [172, 183, 175][i2], turf * 0.57) + 3 * grain + exposed * (6 * flutes + 7 * drift));
      } else if (st.proto === "nat-glacier") {
        const cs = Math.cos(st.heading), sn = Math.sin(st.heading), a = cs * x + sn * y, b = cs * y - sn * x;
        const { ice, margin, main, fissure, moraine, flowBand, head, fall } = glacierSection(a, b, half);
        const grain = nz(x / 8, y / 7), drift = nz(a / 71, b / 59);
        const aspect = (gx * 0.77 + gy * 0.48) / Math.sqrt(0.22 + sl * sl);
        const scree = lfStep(0.17, 0.7, sl - aspect * 0.2 + 0.24 * drift);
        const rock2 = [220 - 63 * scree + 10 * aspect, 228 - 62 * scree + 8 * aspect, 229 - 60 * scree + 7 * aspect];
        const dark = clamp((moraine - 0.05) * (0.78 + 0.37 * drift + 0.36 * grain), 0, 0.94);
        const ribbon = (0.5 + 0.5 * flowBand) * (0.51 + 0.49 * lfStep(0.09, 0.88, main));
        const snow = clamp(head * 0.87 + 0.28 * drift + 0.21 * fall, 0, 1);
        const iceColor = [156 - 22 * ribbon, 201 - 13 * ribbon, 205 - 9 * ribbon].map((v, i2) => mixNumber(v, [227, 237, 235][i2], snow) - [81, 64, 44][i2] * fissure);
        c = rock2.map((v, i2) => mixNumber(v, mixNumber(iceColor[i2], [103, 111, 105][i2], dark), ice) + 4 * grain + 3 * drift);
      } else if (st.proto === "nat-oasis") {
        const near = 1 - lfStep(7, 150 + 36 * nz(x / 96, y / 110), site.fbil(fz.wd, x, y));
        c = c.map((v, i2) => mixNumber(v, [93, 137, 79][i2], near * 0.75));
      } else if (st.proto === "work-plank-road" || st.proto === "nat-waterfall") {
        const rockMix = st.proto === "nat-waterfall" ? lfStep(0.24, 0.87, sl) * (0.48 + 0.16 * nz(x / 84, y / 78) + 0.24 * (1 - lfStep(20, 185, site.fbil(fz.wd, x, y)))) : lfStep(0.19, 0.73, sl) * 0.86;
        const strata = 3 * Math.sin(e * 0.064 + 2 * nz(x / 92, y / 101));
        c = c.map((v, i2) => mixNumber(v, [119 + strata, 113 + strata, 98 + strata][i2], rockMix));
      } else if (st.proto === "nat-mesa" || st.proto === "nat-canyon" || st.proto === "nat-rift") {
        const band = 0.5 + 0.5 * Math.sin(e * 0.14 + fbm(nz, x / 160, y / 160, 2) * 2.2);
        const cliffTint = [164 + 14 * band, 128 + 10 * band, 98 + 8 * band];
        const cliffMix = smooth01((sl - 0.21) / 0.65) * (st.proto === "nat-mesa" ? 0.96 : site.landscape.cover === "ice" ? 0.24 : 0.52);
        if (cliffMix > 0.01) c = c.map((v, q) => v + (cliffTint[q] - v) * cliffMix);
        if (st.proto === "nat-mesa" && e > st.baseZ + 85) {
          const soil = nz(x / 77, y / 61) * 7 + nz(x / 29 + 5, y / 42) * 3;
          const scrub = lfStep(0.08, 0.61, nz(x / 147, y / 116) + 0.45 * nz(x / 48, y / 44)) * (1 - lfStep(0.08, 0.33, sl));
          const capRock = [195 + soil - 29 * scrub, 171 + soil - 5 * scrub, 135 + soil - 16 * scrub];
          c = c.map((v, q) => v + (capRock[q] - v) * 0.82 * lfStep(85, 170, e - st.baseZ));
        }
      }
    }
    if (realm) {
      const k = Math.round((y + half) / fz.cf) * nf + Math.round((x + half) / fz.cf);
      if (realm.zone[k] === 2) {
        const ash = nz(x / 36 + 11, y / 41 - 7), block = nz((x + 7 * ash) / 10, (y + 8 * ash) / 8), grit = nz(x / 4, y / 4);
        const shelf = lfStep(-0.12, 0.09, block + 0.38 * grit + 0.46 * ash) - 0.5;
        realmSoil(c, realm, k, sl, nv + 0.19 * ash, 0.66 * block + 0.44 * grit + 0.72 * shelf);
        if (input.city.naturalSite?.proto === "magic-ember") {
          const t2 = site.fbil(realm.seam, x, y) / 255, hot = lfStep(0.63, 1, t2 + 0.13 * ash + 0.09 * block) * (0.54 + 0.38 * ash + 0.16 * grit);
          const char = lfStep(0.24, 0.73, t2) * (1 - hot) * 0.61;
          c[0] = mixNumber(mixNumber(c[0], 65 + ash * 21, char), 239, hot);
          c[1] = mixNumber(mixNumber(c[1], 48 + ash * 18, char), 103, hot);
          c[2] = mixNumber(mixNumber(c[2], 45 + ash * 13, char), 38, hot);
        }
      } else if (realm.zone[k] === 6 && rift) {
        realmSoil(c, realm, k, sl, nv, nz(x / 14, y / 13));
        const wall = rift(x, y, s);
        if (wall) {
          const bank = Math.min(site.fbil(fz.wd, x, y), site.fbil(fz.cd, x, y));
          const f = wall.mix * lfStep(6, 94, bank) * lfStep(0, 0.52, realm.power[k] / 255);
          const grit = nz(x / 2.8, y / 2.8) * 7 * (1 - wall.cut);
          c[0] = mixNumber(c[0], wall.r + grit, f);
          c[1] = mixNumber(c[1], wall.g + grit, f);
          c[2] = mixNumber(c[2], wall.b + grit, f);
          shade = 0.56 + (shade - 0.56) * (1 - 0.72 * f);
        }
      } else if (realm.zone[k] === 3 && realm.frost) {
        shade = 0.56 + 0.76 * (shade - 0.56);
        frostSoil(c, realm, k, sl, nv, nz(x / 7, y / 8));
      } else if (realm.zone[k] === 4 && input.city.naturalSite?.proto === "magic-crystal") {
        const seam = site.fbil(realm.seam, x, y) / 255, power = site.fbil(realm.power, x, y) / 255;
        const plate = nz(x / 68 + nv, y / 50), grit = nz(x / 6 - 1.9, y / 5 + 2.3);
        const drift = 4 * plate + 2 * grit;
        const shear = nz((x + 0.4 * y + drift) / 32, (y - 0.25 * x) / 14);
        const split = Math.abs(shear + 0.25 * grit + 0.16 * plate);
        const face = lfStep(-0.12, 0.17, shear + 0.13 * grit);
        const crack = 1 - lfStep(0.015, 0.12, split);
        const spark = lfStep(0.56, 0.98, seam + 0.18 * grit) * (1 - lfStep(0.08, 0.32, split));
        const shade2 = 15 * nv + 12 * plate + 14 * grit + 11 * face - 21 * crack - 23 * sl;
        const tint = lfStep(0.04, 0.81, power) * 0.86;
        c[0] = mixNumber(c[0], 150 - 43 * seam + shade2 + 56 * spark, tint);
        c[1] = mixNumber(c[1], 143 - 46 * seam + shade2 + 59 * spark, tint);
        c[2] = mixNumber(c[2], 149 - 19 * seam + shade2 + 75 * spark, tint);
      } else if (realm.zone[k] === 7 && input.city.naturalSite?.proto === "magic-miasma") {
        const cut = site.fbil(realm.seam, x, y) / 255, d2 = nz(x / 31, y / 23) + 0.33 * nz(x / 11, y / 14);
        const flood = lfStep(0.52, 0.68, cut + 0.21 * d2), glint = lfStep(0.82, 0.95, cut + 0.09 * d2);
        const light = nv * 34 + d2 * 11 - 21 * sl;
        c[0] = mixNumber(145 + light, 66 + light + 17 * glint, flood);
        c[1] = mixNumber(149 + light, 94 + light + 13 * glint, flood);
        c[2] = mixNumber(98 + light, 100 + light + 24 * glint, flood);
      } else realmSoil(c, realm, k, sl, nv, nz(x / 14, y / 13));
    }
    if (fz.spring) {
      const apron = site.fbil(fz.spring, x, y) / 255;
      if (apron > 0) {
        const dist = site.fbil(fz.wd, x, y), rust = nz(x / 33, y / 27), grain = nz(x / 6, y / 6);
        const chalk = 1 - lfStep(3, 12, dist + 3 * rust + 2 * grain);
        const vein = bell((dist - 15 - 5 * rust) / 4), scree = lfStep(0.08, 0.36, sl);
        const tint = rust * 15 + grain * 12 - 32 * scree + 23 * chalk - 12 * vein;
        c[0] = mixNumber(c[0], 209 + tint + 9 * vein, apron);
        c[1] = mixNumber(c[1], 187 + tint + 15 * chalk - 11 * vein, apron);
        c[2] = mixNumber(c[2], 150 + tint + 36 * chalk - 15 * vein, apron);
      }
    }
    if (fz.mineral) {
      const w = site.fbil(fz.mineral, x, y) / 255, grit = nz(x / 12, y / 13), cut = lfStep(0.52, 0.9, w + 0.1 * grit);
      const shine = lfStep(0.88, 1.05, w + grit * 0.23);
      const light = 17 * grit + 58 * shine;
      c[0] = mixNumber(c[0], 193 - 67 * cut + light, w);
      c[1] = mixNumber(c[1], 156 - 68 * cut + light, w);
      c[2] = mixNumber(c[2], 91 - 35 * cut + light, w);
    }
    if (input.city.refuge) {
      const h = site.warmth(x, y);
      const rock2 = lfStep(0.06, 0.87, h + 0.28 * nz(x / 48 + nv, y / 37) + 0.14 * nz(x / 16, y / 15));
      const moraine = nv * 25 + 12 * nz(x / 22, y / 18) + 10 * nz(x / 5, y / 5);
      c[0] = mixNumber(c[0], 164 + moraine, rock2);
      c[1] = mixNumber(c[1], 153 + moraine, rock2);
      c[2] = mixNumber(c[2], 133 + moraine, rock2);
    }
    if (fz.deep) {
      const d2 = fz.deep, h = site.fbil(d2.ridge, x, y) / 255, glow = site.fbil(d2.glow, x, y) / 255;
      const rel = clamp((e - lo) / span, 0, 1), grit = nz(x / 8 + 1, y / 7);
      const a = x * d2.cs + y * d2.sn, b = y * d2.cs - x * d2.sn;
      const grain = 2.7 * grit + 2.9 * nz(a / 43, b / 22) + 5 * nv;
      if (d2.cave) {
        const terrace = 0.45 * lfStep(0.1, 0.15, h) + 0.35 * lfStep(0.56, 0.61, h) + 0.2 * lfStep(0.84, 0.9, h);
        const cliff = lfStep(0.13, 0.64, sl);
        const seam = h + 0.024 * grit + 0.025 * nv;
        const ledge = lfStep(0.35, 0.4, seam) * (1 - lfStep(0.41, 0.48, seam)) + lfStep(0.7, 0.74, seam) * (1 - lfStep(0.77, 0.82, seam));
        const bank = 1 - lfStep(9, 52 + nv * 45, site.fbil(fz.wd, x, y));
        const joint = Math.abs(nz(a / 108 + nv, b / 51) + 0.18 * grit);
        const slab = (1 - lfStep(0.018, 0.104, joint)) * lfStep(0.19, 0.68, h);
        const tint = grain + 10 * rel - 22 * cliff + 19 * ledge + 8 * glow - 16 * slab;
        c[0] = 92 + tint + 61 * terrace + 31 * bank;
        c[1] = 86 + tint + 45 * terrace + 28 * bank;
        c[2] = 89 + tint + 29 * terrace + 14 * bank;
        shade = 0.56 + 0.77 * (shade - 0.56);
      } else {
        const shoal = 0.46 * lfStep(0.07, 0.15, h) + 0.36 * lfStep(0.39, 0.47, h) + 0.18 * lfStep(0.79, 0.86, h);
        const drift = nz(a / 174 + nv, b / 36 + nv);
        const sand2 = lfStep(0.51, 0.86, h + 0.1 * drift + 0.04 * grit) * (1 - lfStep(0.14, 0.58, sl));
        const kelp = lfStep(0.55, 0.84, site.fbil(d2.food, x, y) / 255 + 0.1 * drift - 0.24 * h);
        const scour = lfStep(0.14, 0.51, drift + 0.17 * grit) * (0.9 - 0.65 * shoal);
        const tint = grain + 18 * rel + 6 * glow + 3 * drift + 6 * scour;
        c[0] = 37 + tint + 29 * shoal + 71 * sand2;
        c[1] = 94 + tint + 54 * shoal + 20 * sand2 + 10 * kelp;
        c[2] = 128 + tint + 20 * shoal - 14 * sand2 - 12 * kelp;
        shade = 0.56 + 0.69 * (shade - 0.56);
      }
    }
    if (fz.ancient) {
      const a = fz.ancient, h = site.fbil(a.ridge, x, y) / 255, facets = nz(x / 21, y / 16) * 16 + nz(x / 7, y / 5) * 12;
      if (a.forest) {
        const moss = site.fbil(a.forest, x, y) / 255;
        c[0] = mixNumber(c[0], 97 + facets, 0.46 * moss);
        c[1] = mixNumber(c[1], 132 + facets, 0.41 * moss);
        c[2] = mixNumber(c[2], 69 + facets, 0.45 * moss);
      }
      if (h > 0.03) {
        const exposed = lfStep(0.03, 0.43, h) * 0.86, tint = facets + 38 * h;
        c[0] = mixNumber(c[0], (a.forest ? 105 : 126) + tint, exposed);
        c[1] = mixNumber(c[1], (a.forest ? 77 : 122) + tint, exposed);
        c[2] = mixNumber(c[2], (a.forest ? 45 : 117) + tint, exposed);
      }
    }
    const alpine = st?.proto === "nat-summit" || st?.proto === "nat-glacier";
    const naturalScene = st?.proto?.startsWith("nat-");
    const sh = alpine ? 0.968 + 0.057 * shade : naturalScene ? 0.88 + 0.22 * shade : 0.79 + 0.38 * shade;
    px[o] = c[0] * sh;
    px[o + 1] = c[1] * sh;
    px[o + 2] = c[2] * sh;
    px[o + 3] = 255;
    if (naturalScene) continue;
    const d = shade - 0.62;
    if (d < 0) {
      sh2[o] = 40;
      sh2[o + 1] = 34;
      sh2[o + 2] = 30;
      sh2[o + 3] = Math.min(72, -d * 170);
    } else {
      sh2[o] = 255;
      sh2[o + 1] = 250;
      sh2[o + 2] = 230;
      sh2[o + 3] = Math.min(46, d * 130);
    }
  }
  const image = { w: W2, h: H, px, shade: sh2 };
  if (fz.ancient?.fibers) image.buttress = fz.ancient.fibers;
  if (realm?.fault) {
    image.basalt = basaltDetails(site, realm.fault, hash32(p.seed, "basalt"));
    delete realm.fault;
  }
  return image;
}
function shoreRipples(site, includeInland = false) {
  const fz = site.fine, nf = fz.nf, c = fz.cf, half = site.half;
  const openWater = (k) => fz.depth[k] > 0 && (includeInland || fz.kind[k] === 1 || fz.kind[k] === 2);
  let open = 0;
  for (let k = 0; k < nf * nf; k += 3) if (openWater(k)) open++;
  if (open < (includeInland ? 1 : nf * nf / 3 * 0.015)) return [];
  if (includeInland && !fz.kind.includes(0)) {
    if (!fz.coast?.reefs.length) return [];
    return [7, 12, 18, 24].flatMap((level, d) => marching(fz.depth, nf, level).filter((line) => line.length >= 12).map((line) => ({
      d,
      closed: Math.hypot(line[0] - line.at(-2), line[1] - line.at(-1)) < 0.1,
      pts: Float32Array.from(douglas(line.map((value) => value * c - half), c * 0.33))
    })));
  }
  const F = new Float32Array(nf * nf), open2 = new Uint8Array(nf * nf);
  for (let k = 0; k < nf * nf; k++) open2[k] = Number(openWater(k));
  const dOpen = lfDist(open2, nf, nf, c);
  for (let k = 0; k < nf * nf; k++) F[k] = open2[k] || fz.depth[k] > 0 && fz.kind[k] === 3 ? -fz.wd[k] : -c;
  const openAt = (x, y) => {
    const i = Math.max(0, Math.min(nf - 1, Math.round(x))), j = Math.max(0, Math.min(nf - 1, Math.round(y)));
    return dOpen[j * nf + i] < c * 1.6;
  };
  const sc = Math.max(0.8, Math.min(1.9, Math.sqrt(half / 2400)));
  const levels = [includeInland ? c * 0.66 : Math.max(c * 0.7, 3.5), 15 * sc, 34 * sc, 62 * sc, 100 * sc];
  const out = [];
  levels.forEach((lv, d) => {
    const pieces = [];
    for (const line0 of marching(F, nf, lv)) {
      let cur = [];
      for (let i = 0; i < line0.length; i += 2) {
        if (openAt(line0[i], line0[i + 1])) cur.push(line0[i], line0[i + 1]);
        else {
          if (cur.length >= 8) pieces.push(cur);
          cur = [];
        }
      }
      if (cur.length >= 8) pieces.push(cur);
    }
    for (const line of pieces) {
      if (line.length < 8) continue;
      let pts = [];
      for (let i = 0; i < line.length; i += 2) pts.push(-half + line[i] * c, -half + line[i + 1] * c);
      const closed = Math.hypot(pts[0] - pts[pts.length - 2], pts[1] - pts[pts.length - 1]) < c * 0.5;
      let len = 0;
      for (let i = 2; i < pts.length; i += 2) len += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
      if (len < Math.max(includeInland ? 17 : 40, lv * 3)) continue;
      pts = douglas(pts, c * 0.35);
      for (let pass = 0; pass < 2; pass++) {
        const q = pts.slice();
        for (let i = 2; i < pts.length - 2; i += 2) {
          q[i] = 0.5 * pts[i] + 0.25 * (pts[i - 2] + pts[i + 2]);
          q[i + 1] = 0.5 * pts[i + 1] + 0.25 * (pts[i - 1] + pts[i + 3]);
        }
        pts = q;
      }
      if (pts.length >= 4) out.push({ d, closed, pts: Float32Array.from(pts) });
    }
  });
  return out;
}
function waterRingsFine(site) {
  const fz = site.fine, nf = fz.nf, m = nf + 2, F = new Float32Array(m * m).fill(-1), c = fz.cf, half = site.half;
  for (let j = 0; j < nf; j++) for (let i = 0; i < nf; i++) {
    const d = fz.depth[j * nf + i];
    F[(j + 1) * m + i + 1] = d > -900 ? d : -1;
  }
  const out = [];
  for (const ring of marching(F, m, 0)) {
    const pts = [];
    for (let i = 0; i < ring.length - 2; i += 2) pts.push(-half + (ring[i] - 1) * c, -half + (ring[i + 1] - 1) * c);
    if (pts.length < 6) continue;
    if (Math.abs(area(pts)) < c * c * 10) continue;
    let kind = 1;
    const i0 = Math.round(ring[0] - 1), j0 = Math.round(ring[1] - 1);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ii = Math.max(0, Math.min(nf - 1, i0 + di)), jj = Math.max(0, Math.min(nf - 1, j0 + dj)), kk = fz.kind[jj * nf + ii];
      if (kk) kind = kk;
    }
    let shore = pts;
    if (kind === 4) {
      const n = pts.length;
      shore = pts.map((v, i) => 0.75 * v + 0.125 * (pts[(i + n - 2) % n] + pts[(i + 2) % n]));
    }
    const canal = site.input.navigation && kind !== 4;
    if (canal) shore = chaikinClosed(shore, 1);
    const tolerance = c * (canal ? 0.16 : kind === 4 ? 0.22 : 0.45);
    let simp = douglas(shore.concat([shore[0], shore[1]]), tolerance).slice(0, -2);
    if (simp.length < 6) continue;
    if (!canal && kind !== 4) simp = chaikinClosed(simp, 2);
    out.push({ kind, pts: Float32Array.from(simp) });
  }
  return out;
}
