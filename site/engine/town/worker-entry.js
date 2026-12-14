"use strict";
var state = null;
var job = 0;
var queue = [];
var timer = 0;
var cache = /* @__PURE__ */ new Map();
function bankMask(detail, site, sk) {
  if (sk.siteGeo?.dam || site.input.city.naturalSite?.proto === "nat-delta") return detail;
  const H = sk.half, size = detail.width, unit = 2 * H / size, band = H * 0.32;
  const channels = [];
  for (const pts of [...sk.creeks, ...site.rivers]) {
    if (pts.length < 6) continue;
    const xy = [];
    for (let i = 0; i < pts.length; i += 3) xy.push(pts[i], pts[i + 1]);
    const line = new LfLine(xy);
    if (line.length > H * 0.24) channels.push(line);
  }
  if (!channels.length) return detail;
  const source = new OffscreenCanvas(size, size).getContext("2d", { willReadFrequently: true });
  source.drawImage(detail, 0, 0);
  const base = source.getImageData(0, 0, size, size).data;
  const gain = new Float32Array(size * size), distance = new Float32Array(size * size);
  let count = 0;
  for (let j = 0, k = 0; j < size; j++) for (let i = 0; i < size; i++, k++) {
    const a = base[k * 4 + 3] / 255;
    if (!a || a === 1) continue;
    const x = (i + 0.5) * unit - H, y = (j + 0.5) * unit - H;
    let inside = 0, outside = 0, nearest = band;
    for (const line of channels) {
      const p = line.near(x, y, band);
      if (!p) continue;
      const [ax, ay] = line.at(p.s - H * 0.15), [bx, by] = line.at(p.s + H * 0.15);
      const side = (ax * by - ay * bx) / (Math.hypot(bx - ax, by - ay) || 1);
      const strength = lfStep(0.18, 0.44, Math.abs(side) / H) * lfStep(band, H * 0.17, p.d) * lfStep(0, H * 0.14, Math.min(p.s, line.length - p.s));
      if (!strength) continue;
      if (p.side * side > 0) inside = Math.max(inside, strength);
      else outside = Math.max(outside, strength);
      nearest = Math.min(nearest, p.d);
    }
    if (!inside && !outside) continue;
    const change = (a + (1 - a) * inside) * (1 - outside) - a;
    gain[k] = (change > 0 ? change / (1 - a) : -change / a) * lfStep(0, 0.06, a) * lfStep(1, 0.94, a);
    distance[k] = Math.sign(change) * nearest / unit;
    count++;
  }
  if (!count) return detail;
  const N = size * 3, canvas = new OffscreenCanvas(N, N), ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(detail, 0, 0, N, N);
  const image = ctx.getImageData(0, 0, N, N), data = image.data;
  for (let y = 1; y < N - 2; y++) for (let x = 1; x < N - 2; x++) {
    const u = (x - 1) / 3, v = (y - 1) / 3, i = u | 0, j = v | 0, k = i + j * size;
    if (!gain[k] && !gain[k + 1] && !gain[k + size] && !gain[k + size + 1]) continue;
    const f = u - i, g = v - j, a = (1 - f) * (1 - g), b = f * (1 - g), c = (1 - f) * g, d = f * g;
    const amount = gain[k] * a + gain[k + 1] * b + gain[k + size] * c + gain[k + size + 1] * d;
    const inside = distance[k] * a + distance[k + 1] * b + distance[k + size] * c + distance[k + size + 1] * d;
    const t = 4 * (x + y * N) + 3;
    data[t] += ((inside > 0 ? 255 : 0) - data[t]) * amount;
  }
  ctx.putImageData(image, 0, 0);
  detail.close();
  return canvas.transferToImageBitmap();
}
let groundTexture;
var post = (m, tr = []) => self.postMessage(m, tr);
function rootTransfers(roots) {
  return roots ? [roots.bark.buffer, roots.rib.buffer, roots.moss.buffer] : [];
}
function detailTransfers(d) {
  return [d.lots, d.lotOff, d.lotKind, d.parts, d.partBld, d.partRoof, d.partAxis, d.partTone, d.partH, d.walls, d.doors, d.yards, d.yardKind, d.trees, d.lanes, d.stalls].map((a) => a.buffer);
}
function cloneDetail(d) {
  const o = { ...d };
  for (const k in o) if (ArrayBuffer.isView(o[k])) o[k] = o[k].slice();
  return o;
}
function getDetail(id) {
  let d = cache.get(id);
  if (!d) {
    d = blockDetail(state, state.skeleton.blocks[id]);
    cache.set(id, d);
  }
  return d;
}
function pump() {
  timer = 0;
  if (!state || !queue.length) return;
  const t0 = performance.now(), batch = [];
  while (queue.length && performance.now() - t0 < 14) {
    const id = queue.shift();
    if (state.skeleton.blocks[id]) batch.push(cloneDetail(getDetail(id)));
  }
  const tr = [];
  for (const d of batch) tr.push(...detailTransfers(d));
  post({ type: "details", job, details: batch, pending: queue.length }, tr);
  if (queue.length) timer = setTimeout(pump, 0);
}
self.onmessage = async (ev) => {
  const m = ev.data;
  try {
    await ensureTownPathKernel();
    if (m.type === "skeleton") {
      job = m.job;
      queue = [];
      cache.clear();
      if (timer) {
        clearTimeout(timer);
        timer = 0;
      }
      const t0 = performance.now();
      state = buildSkeleton(m.input, m.axes, m.variant);
      cache = prepareOverview(state);
      if (m.input.city.heritage?.ruined != null) {
        weatherCity(state, m.input.city.heritage);
        cache.clear();
      }
      const sk = state.skeleton;
      sk.timings.total = +(performance.now() - t0).toFixed(1);
      const out = { ...sk, terrainImage: { ...sk.terrainImage }, fields: { pts: sk.fields.pts.slice(), off: sk.fields.off.slice(), tone: sk.fields.tone.slice() }, furrows: sk.furrows.slice(), trees: sk.trees.slice() };
      post({ type: "skeleton", job, skeleton: out }, [...rootTransfers(out.terrainImage.buttress), out.terrainImage.px.buffer, ...out.terrainImage.shade ? [out.terrainImage.shade.buffer] : [], out.fields.pts.buffer, out.furrows.buffer, out.trees.buffer]);
      sk.terrainImage = { w: 0, h: 0, px: new Uint8ClampedArray(0) };
    } else if (m.type === "region") {
      if (!m.area && (m.job !== job || !state)) return;
      const { climate } = m.input;
      const surface = m.area ? { zone: climateZone(climate), cover: covers[climate.biome] } : null;
      const { texture, ...out } = self.RegionLandscape.paint(m.input, state, { rng, noise2, hash32, landscapeArt, lfDist, clipHalf, subdivideFurlong, marching, astar, dijkstra, chaikin, magicRock }, surface);
      groundTexture = texture;
      if (!m.area) out.detail = bankMask(out.detail, state.site, state.skeleton);
      post({ type: "region", job, half: m.input.frame.half, ...out }, [...rootTransfers(out.buttress), out.detail, out.image, out.density, out.crowns, ...out.relief.map((t) => t.points.buffer), out.fields.pts.buffer, out.fields.off.buffer, out.fields.tone.buffer]);
    } else if (m.type === "texture") {
      const image = self.RegionTexture.draw(groundTexture, m.cam, noise2);
      post({ type: "texture", image, cam: m.cam }, [image]);
    } else if (m.type === "detail") {
      if (m.job !== job || !state) return;
      queue = m.ids.slice();
      if (!timer) timer = setTimeout(pump, 0);
    } else if (m.type === "audit") {
      if (m.job !== job || !state) return;
      const t0 = performance.now(), all = [];
      for (const b of state.skeleton.blocks) all.push(getDetail(b.id));
      const genMs = performance.now() - t0, rep = audit(state, all);
      rep.detailAllMs = +genMs.toFixed(1);
      rep.blocks.detailed = all.length;
      post({ type: "audit", job, report: rep });
    } else if (m.type === "classify") {
      const c = m.input.city;
      const special = c.wonderSite || c.workSite || c.naturalSite;
      const inp = m.input.fine ? m.input : special ? shapeSiteLand(m.input, null, special) : shapeLand(m.input, null);
      const an = analyse(inp), a = autoAxes(inp, an.stats);
      if (inp.landform) a.axes.terrain = inp.landform.kind;
      post({ type: "classify", job: m.job, result: { axes: a.axes, why: a.why, stats: an.stats, population: m.input.city.population, lib: m.input.city.lib } });
    } else if (m.type === "cancel") {
      job = -1;
      queue = [];
      state = null;
      cache.clear();
    }
  } catch (err) {
    post({ type: "error", job: m.job, message: String(err && err.stack || err) });
  }
};
