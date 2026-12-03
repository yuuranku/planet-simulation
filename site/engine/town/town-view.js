(() => {
  // 星球推演 · 城市生成器源码/src/harbor-paths.ts
  function layers() {
    return { footprint: new Path2D(), borders: new Path2D(), joints: new Path2D(), posts: new Path2D(), freight: new Path2D(), bindings: new Path2D() };
  }
  function harborPaths(docks, stoneQuay) {
    const paths = { timber: layers(), stone: layers(), mole: layers() };
    for (const dock of docks) {
      let point = function(t, v) {
        const ax = q[0] + (q[2] - q[0]) * t, ay = q[1] + (q[3] - q[1]) * t;
        const bx = q[6] + (q[4] - q[6]) * t, by = q[7] + (q[5] - q[7]) * t;
        return [ax + (bx - ax) * v, ay + (by - ay) * v];
      };
      const q = dock.poly;
      const mole = dock.kind === "mole";
      const pier = dock.kind.startsWith("pier");
      const surface = mole ? "mole" : pier || !stoneQuay ? "timber" : "stone";
      const group = paths[surface];
      const outline2 = group.footprint;
      outline2.moveTo(q[0], q[1]);
      outline2.lineTo(q[2], q[3]);
      outline2.lineTo(q[4], q[5]);
      outline2.lineTo(q[6], q[7]);
      outline2.closePath();
      const length = (Math.hypot(q[2] - q[0], q[3] - q[1]) + Math.hypot(q[4] - q[6], q[5] - q[7])) / 2;
      const width = (Math.hypot(q[6] - q[0], q[7] - q[1]) + Math.hypot(q[4] - q[2], q[5] - q[3])) / 2;
      if (length < 1 || width < 1) continue;
      const inset = Math.min(0.24, (mole ? 1.5 : 0.55) / width);
      for (const side of [inset, 1 - inset]) {
        group.borders.moveTo(...point(0, side));
        group.borders.lineTo(...point(1, side));
      }
      const divisions = Math.max(1, Math.round(length / (surface === "timber" ? 1.8 : 3.6)));
      for (let i = 0; i < divisions; i++) {
        const t = (i + 0.5) / divisions;
        group.joints.moveTo(...point(t, inset));
        group.joints.lineTo(...point(t, surface === "timber" ? 1 - inset : Math.min(0.4, inset + 1 / width)));
        if (surface !== "timber") {
          group.joints.moveTo(...point((i + 0.85) / divisions, 1 - inset));
          group.joints.lineTo(...point((i + 0.85) / divisions, Math.max(0.6, 1 - inset - 1 / width)));
        }
      }
      if (pier && width >= 6.5 && length >= 29) {
        const stacks = length >= 50 ? 2 : 1;
        for (let j = 0; j < stacks; j++) {
          const t = 0.26 + 0.3 * j, depth = Math.min(0.25, 1.7 / width);
          for (let k = 0; k < (j === 0 ? 2 : 1); k++) {
            const start = t + k * 2.7 / length, end = start + 2.1 / length;
            const crate = group.freight;
            crate.moveTo(...point(start, 0.17));
            crate.lineTo(...point(end, 0.17));
            crate.lineTo(...point(end, 0.17 + depth));
            crate.lineTo(...point(start, 0.17 + depth));
            crate.closePath();
            group.bindings.moveTo(...point((start + end) / 2, 0.17));
            group.bindings.lineTo(...point((start + end) / 2, 0.17 + depth));
          }
        }
      }
      if (pier) {
        const pairs = Math.max(1, Math.round(length / 9));
        for (let i = 0; i < pairs; i++) for (const side of [inset, 1 - inset]) {
          const [x, y] = point((i + 0.55) / pairs, side);
          const radius = Math.min(0.62, width * 0.1);
          group.posts.moveTo(x + radius, y);
          group.posts.arc(x, y, radius, 0, Math.PI * 2);
        }
      }
    }
    return paths;
  }
  var palette = {
    mole: { fill: "#9c9683", rim: "#605c50", edge: "#c7c1a9", seam: "#787361" },
    stone: { fill: "#bab09b", rim: "#706955", edge: "#e0d4b9", seam: "#887f69" },
    timber: { fill: "#ab8760", rim: "#614a35", edge: "#c6a57a", seam: "#806447" }
  };
  function paintHarbor(ctx, paths, scale) {
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "butt";
    for (const kind of ["mole", "stone", "timber"]) {
      const layer = paths[kind], color = palette[kind];
      ctx.lineWidth = Math.max(0.9, 0.95 / scale);
      ctx.strokeStyle = color.rim;
      ctx.stroke(layer.footprint);
      ctx.fillStyle = color.fill;
      ctx.fill(layer.footprint);
      if (scale < 0.48) continue;
      ctx.strokeStyle = color.edge;
      ctx.lineWidth = kind === "mole" ? 0.9 : 0.55;
      ctx.stroke(layer.borders);
      if (scale < 1.15) continue;
      ctx.strokeStyle = color.seam;
      ctx.lineWidth = 0.32;
      ctx.stroke(layer.joints);
      ctx.fillStyle = color.rim;
      ctx.fill(layer.posts);
      ctx.fillStyle = "#b99661";
      ctx.fill(layer.freight);
      ctx.strokeStyle = "#70593f";
      ctx.lineWidth = 0.3;
      ctx.stroke(layer.freight);
      ctx.stroke(layer.bindings);
    }
    ctx.restore();
  }

  // 星球推演 · 城市生成器源码/src/geom.js
  function segX(ax, ay, bx, by, cx, cy, dx, dy, eps = 1e-9) {
    const rx = bx - ax, ry = by - ay, sx = dx - cx, sy = dy - cy, den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-12) return null;
    const t = ((cx - ax) * sy - (cy - ay) * sx) / den, u = ((cx - ax) * ry - (cy - ay) * rx) / den;
    if (t < -eps || t > 1 + eps || u < -eps || u > 1 + eps) return null;
    return [t, u];
  }
  var Grid = class {
    cell;
    map = /* @__PURE__ */ new Map();
    constructor(cell) {
      this.cell = cell;
    }
    key(i, j) {
      return (i + 32768) * 65536 + (j + 32768);
    }
    insertBox(id, x0, y0, x1, y1) {
      const c = this.cell, i0 = Math.floor(x0 / c), i1 = Math.floor(x1 / c), j0 = Math.floor(y0 / c), j1 = Math.floor(y1 / c);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const k = this.key(i, j);
        let a = this.map.get(k);
        if (!a) this.map.set(k, a = []);
        a.push(id);
      }
    }
    query(x0, y0, x1, y1, out, stamp, mark) {
      const c = this.cell, i0 = Math.floor(x0 / c), i1 = Math.floor(x1 / c), j0 = Math.floor(y0 / c), j1 = Math.floor(y1 / c);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const a = this.map.get(this.key(i, j));
        if (!a) continue;
        for (const id of a) {
          if (stamp) {
            if (stamp[id] === mark) continue;
            stamp[id] = mark;
          }
          out.push(id);
        }
      }
      return out;
    }
  };

  // 星球推演 · 城市生成器源码/src/harbor-fleet.ts
  var BOAT_STRIDE = 6;
  var SKIFF = 0;
  var FERRY = 1;
  var FISHING = 2;
  var LIGHTER = 3;
  var COASTER = 4;

  // 星球推演 · 城市生成器源码/src/vessel-art.ts
  var wood = ["#8e704e", "#95734e", "#826048", "#795a41", "#795640"];
  var decks = ["#c6aa7d", "#b8a17a", "#b79b72", "#aa8e69", "#ad906b"];
  function outline(c, length, beam, kind) {
    const l = length / 2, b = beam / 2;
    c.beginPath();
    if (kind === LIGHTER || kind === FERRY) {
      const end = kind === LIGHTER ? 0.7 : 0.57;
      c.moveTo(l, -b * end);
      c.lineTo(l, b * end);
      c.quadraticCurveTo(l * 0.8, b, l * 0.58, b);
      c.lineTo(-l * 0.66, b);
      c.quadraticCurveTo(-l * 0.89, b, -l, b * end);
      c.lineTo(-l, -b * end);
      c.quadraticCurveTo(-l * 0.89, -b, -l * 0.66, -b);
      c.lineTo(l * 0.58, -b);
      c.quadraticCurveTo(l * 0.8, -b, l, -b * end);
    } else {
      const stern = kind === SKIFF ? 0.1 : kind === COASTER ? 0.47 : 0.34;
      c.moveTo(l, 0);
      c.bezierCurveTo(l * 0.69, b * 0.68, l * 0.25, b, -l * 0.12, b);
      c.quadraticCurveTo(-l * 0.7, b, -l, b * stern);
      c.lineTo(-l, -b * stern);
      c.quadraticCurveTo(-l * 0.7, -b, -l * 0.12, -b);
      c.bezierCurveTo(l * 0.25, -b, l * 0.69, -b * 0.68, l, 0);
    }
    c.closePath();
  }
  function mooringLines(boats, docks) {
    const lines = new Path2D();
    for (let i = 0; i < boats.length; i += BOAT_STRIDE) {
      const x = boats[i], y = boats[i + 1], angle = boats[i + 2];
      const l = boats[i + 3], b = boats[i + 4], tx = Math.cos(angle), ty = Math.sin(angle);
      let best = null, bestDistance = Infinity;
      for (const side of [-1, 1, 0]) {
        const result = [];
        let total = 0;
        for (const station of side === 0 ? [0.47] : [-0.3, 0.24]) {
          const ax = x + station * l * tx - side * 0.3 * b * ty;
          const ay = y + station * l * ty + side * 0.3 * b * tx;
          const lead = side === 0 ? 0 : Math.sign(station) * Math.min(1.45, l * 0.1);
          const sx = ax + tx * lead, sy = ay + ty * lead;
          let gap = Infinity, bx = 0, by = 0;
          for (const dock of docks) {
            if (dock.kind === "mole") continue;
            const p = dock.poly;
            for (let j = 0, k = p.length - 2; j < p.length; k = j, j += 2) {
              const dx = p[j] - p[k], dy = p[j + 1] - p[k + 1];
              const u = Math.max(0, Math.min(1, ((sx - p[k]) * dx + (sy - p[k + 1]) * dy) / (dx * dx + dy * dy || 1)));
              const ex = p[k] + u * dx, ey = p[k + 1] + u * dy;
              const outward = side ? side * ((ex - ax) * -ty + (ey - ay) * tx) : (ex - ax) * tx + (ey - ay) * ty;
              const d2 = (ex - sx) ** 2 + (ey - sy) ** 2;
              if (outward > 0.12 && d2 < gap) {
                gap = d2;
                bx = ex;
                by = ey;
              }
            }
          }
          const distance = Math.hypot(ax - bx, ay - by);
          if (gap === Infinity || distance > 3.4) continue;
          result.push(ax, ay, bx, by);
          total += distance;
        }
        if (!result.length) continue;
        const score = total / (result.length / 4) + (result.length === 8 ? -0.65 : 0);
        if (score < bestDistance) {
          best = result;
          bestDistance = score;
        }
      }
      if (!best) continue;
      for (let j = 0; j < best.length; j += 4) {
        lines.moveTo(best[j], best[j + 1]);
        lines.lineTo(best[j + 2], best[j + 3]);
      }
    }
    return lines;
  }
  function drawMooredFleet(c, boats, scale, lines) {
    if (scale > 0.9) {
      c.strokeStyle = "#776b55";
      c.lineWidth = Math.max(0.16, 0.45 / scale);
      c.stroke(lines);
    }
    for (let i = 0; i < boats.length; i += BOAT_STRIDE) {
      const x = boats[i], y = boats[i + 1], angle = boats[i + 2];
      const l = boats[i + 3], b = boats[i + 4], kind = boats[i + 5], size = scale * l;
      if (size < 0.85) continue;
      c.save();
      c.translate(x, y);
      c.rotate(angle);
      outline(c, l, b, kind);
      c.fillStyle = wood[kind];
      c.fill();
      if (size >= 5) {
        outline(c, l * 0.87, b * 0.71, kind);
        c.fillStyle = decks[kind];
        c.fill();
      }
      if (size >= 8) {
        if (kind === LIGHTER || kind === COASTER) {
          c.fillStyle = "#705c48";
          c.fillRect(-l * 0.23, -b * 0.28, l * 0.44, b * 0.56);
          c.fillStyle = kind === COASTER ? "#d2c4a1" : "#b4976a";
          c.fillRect(-l * 0.22, -b * 0.25, l * 0.42, b * 0.46);
          c.fillStyle = "#8f775a";
          c.fillRect(-l * 0.01, -b * 0.25, l * 0.024, b * 0.49);
          if (kind === COASTER) {
            c.fillStyle = "#a79577";
            c.fillRect(-l * 0.41, -b * 0.21, l * 0.13, b * 0.42);
          }
        } else {
          c.fillStyle = "#785d42";
          for (const station of kind === FERRY ? [-0.28, 0.25] : [-0.23, 0.09]) {
            c.fillRect(l * station, -b * 0.3, l * 0.047, b * 0.6);
          }
          if (kind === FISHING) {
            c.fillStyle = "#8b937e";
            c.fillRect(-l * 0.35, -b * 0.2, l * 0.12, b * 0.41);
          }
        }
      }
      if (size >= 17) {
        c.strokeStyle = "#544637";
        c.lineWidth = 0.22;
        outline(c, l * 0.96, b * 0.94, kind);
        c.stroke();
        if (kind === COASTER || kind === FISHING) {
          c.strokeStyle = "#655340";
          c.lineWidth = 0.25;
          c.beginPath();
          c.moveTo(l * 0.14, b * 0.05);
          c.lineTo(l * 0.37, -b * 0.19);
          c.stroke();
          c.fillStyle = "#e0cc9d";
          c.beginPath();
          c.arc(l * 0.14, b * 0.05, Math.min(0.38, b * 0.1), 0, 2 * Math.PI);
          c.fill();
        }
        if (kind === FERRY || kind === LIGHTER) {
          c.fillStyle = "#847056";
          for (const station of [-0.35, 0.32]) c.fillRect(l * station, -b * 0.28, 0.18, b * 0.56);
        }
      }
      c.restore();
    }
  }

  // 星球推演 · 城市生成器源码/src/landscape-art.js
  var colors = {
    // Valley floor, lower slopes, uplands, woodland, cultivated greens, canopy ink.
    rainforest: ["9cb89a", "7d9b73", "818968", "3d765b", "769f70", "365f49"],
    monsoon: ["bac999", "95ac76", "a0906b", "577f55", "91b376", "466c48"],
    savanna: ["cbb77f", "b49b65", "a18e69", "797e4b", "a3a363", "636f40"],
    desert: ["e3c997", "d7af80", "b29980", "799361", "91ae71", "556f48"],
    steppe: ["c5bf86", "b8a877", "a49a7e", "87935d", "a6ad75", "68794e"],
    mediterranean: ["cec08b", "baa878", "aa967a", "8a9b66", "a5b176", "65794f"],
    temperateRainforest: ["9bad89", "819773", "8d8b69", "547c62", "91ad77", "47674e"],
    grassland: ["c9c28a", "b9ad79", "a09579", "859365", "a5b277", "687c51"],
    alpine: ["b0b68b", "a9a68a", "aaa29a", "6f8b70", "9ba77e", "58745e"],
    ice: ["e5e9e8", "d0d8d8", "b1bcbd", "a6b1a6", "b2bba9", "858f83"],
    temperate: ["aaba70", "96a462", "968c70", "688048", "a9b76a", "58733a"],
    boreal: ["a8b5a1", "91a597", "8a9184", "5f8078", "96ab89", "45665d"],
    tundra: ["bcbbaa", "aca995", "999991", "97a38a", "a7ad94", "788475"]
  };
  var rgb = (hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
  var palettes = Object.fromEntries(Object.entries(colors).map(([zone, swatches]) => {
    const [low, mid, high, forest, garden, canopy] = swatches;
    return [zone, {
      low: rgb(low),
      mid: rgb(mid),
      high: rgb(high),
      forest: rgb(forest),
      garden: rgb(garden),
      dry: rgb("c5a77b"),
      wood: "#" + canopy,
      leaf: "#" + garden,
      park: "#" + garden
    }];
  }));
  function landscapeArt({ zone, cover }) {
    return palettes[cover] || palettes[zone];
  }
  function cropColors(traditional, landscape) {
    const art = landscapeArt(landscape);
    if (art === palettes.temperate) return traditional;
    const crop = art.garden;
    return traditional.map((color) => {
      const base = rgb(color.slice(1)).map((value, i) => Math.round(value * 0.54 + crop[i] * 0.46));
      return "rgb(" + base.join(",") + ")";
    });
  }

  // 星球推演 · 城市生成器源码/src/landscape-paths.ts
  var rosettes = (teeth, inner) => Array.from({ length: 8 }, (_, turn) => Array.from({ length: teeth * 2 }, (_2, i) => {
    const a = (i / teeth + turn / 23) * Math.PI, r = i % 2 ? inner : i % 3 === 0 ? 1 : 0.86;
    return [Math.cos(a) * r, Math.sin(a) * r];
  }));
  var palmLeaves = rosettes(7, 0.25);
  var needleTips = rosettes(6, 0.64);
  function drawCanopy(p, x, y, r, form) {
    if (form === "broad") {
      p.moveTo(x - r, y - r * 0.12);
      p.bezierCurveTo(x - r * 1.2, y - r * 0.75, x - r * 0.55, y - r, x - r * 0.22, y - r * 0.83);
      p.bezierCurveTo(x + r * 0.1, y - r * 1.24, x + r * 0.84, y - r * 1.03, x + r * 0.88, y - r * 0.38);
      p.bezierCurveTo(x + r * 1.38, y - r * 0.12, x + r * 0.94, y + r * 0.72, x + r * 0.44, y + r * 0.75);
      p.bezierCurveTo(x + r * 0.08, y + r * 1.17, x - r * 0.72, y + r * 0.83, x - r * 0.68, y + r * 0.45);
      p.quadraticCurveTo(x - r * 1.16, y + r * 0.32, x - r, y - r * 0.12);
      p.closePath();
    } else if (form === "umbrella" || form === "scrub") {
      const wide = form === "umbrella" ? 1.2 : 1, tall = form === "umbrella" ? 0.66 : 0.82;
      p.moveTo(x + r * wide, y);
      p.ellipse(x, y, r * wide, r * tall, 0, 0, 2 * Math.PI);
      if (form === "scrub") {
        p.moveTo(x + r * 0.09, y - r * 0.45);
        p.arc(x - r * 0.31, y - r * 0.45, r * 0.4, 0, 2 * Math.PI);
      }
    } else if (form === "palm" || form === "needle") {
      const points = (form === "palm" ? palmLeaves : needleTips)[Math.floor(x) + Math.floor(y) & 7];
      p.moveTo(x + r * points[0][0], y + r * points[0][1]);
      for (let i = 1; i < points.length; i++) p.lineTo(x + r * points[i][0], y + r * points[i][1]);
      p.closePath();
    } else {
      p.moveTo(x + r, y);
      p.arc(x, y, r, 0, 2 * Math.PI);
    }
  }
  function ruralPaths(sk) {
    const tiles = /* @__PURE__ */ new Map(), span = 384;
    const tile = (l, t, r, b) => {
      const key = Math.floor((l + r) / (2 * span)) + "," + Math.floor((t + b) / (2 * span));
      let item = tiles.get(key);
      if (!item) {
        item = { fields: [], left: l, top: t, right: r, bottom: b };
        tiles.set(key, item);
      } else {
        item.left = Math.min(item.left, l);
        item.top = Math.min(item.top, t);
        item.right = Math.max(item.right, r);
        item.bottom = Math.max(item.bottom, b);
      }
      return item;
    };
    const { pts, off, tone } = sk.fields;
    for (let k = 0; k < tone.length; k++) {
      const a = off[k] * 2, z = k + 1 < off.length ? off[k + 1] * 2 : pts.length;
      if (z - a < 6) continue;
      let l = pts[a], t = pts[a + 1], r = l, b = t;
      for (let i = a + 2; i < z; i += 2) {
        l = Math.min(l, pts[i]);
        r = Math.max(r, pts[i]);
        t = Math.min(t, pts[i + 1]);
        b = Math.max(b, pts[i + 1]);
      }
      const paths = tile(l, t, r, b).fields, p = paths[tone[k]] ??= new Path2D();
      p.moveTo(pts[a], pts[a + 1]);
      for (let i = a + 2; i < z; i += 2) p.lineTo(pts[i], pts[i + 1]);
      p.closePath();
    }
    const segments = (layer, a) => {
      for (let i = 0; i < a.length; i += 4) {
        const x = a[i], y = a[i + 1], u = a[i + 2], v = a[i + 3];
        const group = tile(Math.min(x, u), Math.min(y, v), Math.max(x, u), Math.max(y, v));
        const p = group[layer] ??= new Path2D();
        p.moveTo(x, y);
        p.lineTo(u, v);
      }
    };
    segments("hedges", sk.hedges);
    segments("furrow", sk.furrows);
    const trees = sk.trees;
    for (let i = 0; i < trees.length; i += 3) {
      const x = trees[i], y = trees[i + 1], r = trees[i + 2], group = tile(x - r * 1.25, y - r * 1.25, x + r * 1.7, y + r * 1.7);
      const canopy = group.trees ??= new Path2D(), shadow = group.treeSh ??= new Path2D(), light = group.treeHi ??= new Path2D();
      const form = sk.landscape.canopy;
      drawCanopy(canopy, x, y, r, form);
      if (form === "palm") {
        drawCanopy(shadow, x + r * 0.3, y + r * 0.38, r, form);
        light.moveTo(x + r * 0.08, y - r * 0.12);
        light.arc(x - r * 0.05, y - r * 0.12, r * 0.13, 0, 2 * Math.PI);
      } else {
        shadow.moveTo(x + r * 1.45, y + r * 0.45);
        shadow.arc(x + r * 0.45, y + r * 0.45, r, 0, 2 * Math.PI);
        light.moveTo(x + r * 0.2, y - r * 0.3);
        light.arc(x - r * 0.25, y - r * 0.3, r * 0.45, 0, 2 * Math.PI);
      }
    }
    const wet = sk.wetlands;
    for (let i = 0; i < wet.length; i += 3) {
      const x = wet[i], y = wet[i + 1], r = wet[i + 2], group = tile(x - r, y - r * 0.4, x + r, y);
      const p = group.wet ??= new Path2D();
      for (let k = -1; k <= 1; k++) {
        const middle = x + k * r * 0.5;
        p.moveTo(middle - r * 0.3, y);
        p.lineTo(middle, y - r * 0.4);
        p.lineTo(middle + r * 0.3, y);
      }
    }
    return [...tiles.values()];
  }
  function visibleRuralPaths(tiles, cam2) {
    const dx = (cam2.w / 2 + 2) / cam2.s + 2, dy = (cam2.h / 2 + 2) / cam2.s + 2;
    return tiles.filter((t) => t.left <= cam2.cx + dx && t.right >= cam2.cx - dx && t.top <= cam2.cy + dy && t.bottom >= cam2.cy - dy);
  }

  // 星球推演 · 城市生成器源码/src/creek-spans.ts
  var creekWidths = [1.6, 3.2, 6];
  function creekBand(width) {
    return width < 2.4 ? 0 : width < 4.6 ? 1 : 2;
  }

  // 星球推演 · 城市生成器源码/src/contract.js
  var BLOCK_KIND = { res: 0, market: 1, civic: 2, harbor: 3, garden: 4, ribbon: 5 };
  var ROOF = { gable: 0, hip: 1, flat: 2, dome: 3, tower: 4, shed: 5, stall: 6, ger: 7, hut: 8 };

  // 星球推演 · 城市生成器源码/src/public-forms.ts
  function gateForm(f, east) {
    if (f.courtGate) return f.courtGate === "private" ? "paired" : "porch";
    if (f.seatGate) return f.s > 16 && east ? "forecourt" : f.s > 10 ? "paired" : "porch";
    if (f.innerGate || f.s < 10) return "porch";
    if (f.s < 17) return "tower";
    const district = Math.abs(Math.floor(f.x / 70) * 19 + Math.floor(f.y / 70) * 13) % 3;
    return ["paired", "forecourt", "shoulders"][district];
  }
  function gatePieces(form) {
    switch (form) {
      case "porch":
        return [[0, 0, 0.36, 0.58]];
      case "paired":
        return [[0, -0.39, 0.4, 0.25], [0, 0.39, 0.4, 0.25], [0, 0, 0.25, 0.31]];
      case "tower":
        return [[0, 0, 0.52, 0.55], [0, -0.49, 0.3, 0.17], [0, 0.49, 0.3, 0.17]];
      case "forecourt":
        return [[0, 0, 0.34, 0.59], [0.42, -0.44, 0.25, 0.13], [0.42, 0.44, 0.25, 0.13]];
      case "shoulders":
        return [[0, 0, 0.28, 0.54], [0, -0.52, 0.38, 0.16], [0, 0.52, 0.38, 0.16]];
    }
  }
  function bridgeForm(road, stone, moat, endpoints) {
    const pts = road.pts, span = Math.hypot(pts[2] - pts[0], pts[3] - pts[1]);
    if (moat) return "moat";
    if (endpoints && Math.abs(endpoints[0] - endpoints[1]) > Math.max(2, span * 0.04)) return "ramp";
    if (!stone && span < 26) return "timber";
    if (stone && (road.cls < 1 || span > 29)) return "plaza";
    return "bank";
  }
  function bridgePieces(form, width, span) {
    const depth = Math.min(span * 0.17, width * 0.92), w = width / 2;
    switch (form) {
      case "timber":
        return [];
      case "plaza":
        return [[0, -0.33, w * 1.05, depth], [1, 0.33, w * 1.05, depth]];
      case "ramp":
        return [[1, 0.45, w * 0.78, depth], [0, -0.16, w * 0.65, depth * 0.56]];
      case "bank":
        return [[0, -0.22, w * 0.8, depth * 0.68], [1, 0.22, w * 0.8, depth * 0.68]];
      case "moat":
        return [[0, -0.28, w * 0.9, depth * 0.6], [1, 0.28, w * 0.9, depth * 0.6]];
    }
  }

  // 星球推演 · 城市生成器源码/src/gatehouse-art.ts
  var MAT = {
    wood: ["#8d6a45", "#4a3523", "#a8865c", "palisade", [0.08, 0.1]],
    log: ["#7a5a3a", "#3f2d1d", "#96764f", "palisade", [0.13, 0.07]],
    halfTimber: ["#9a7a55", "#4e3a28", "#b89a72", "palisade", [0.1, 0.14]],
    earth: ["#b08a5e", "#6a5036", "#c8a77a", "lift", [0.9, 0.25]],
    bambooThatch: ["#a98d62", "#634a30", "#c2a679", "lift", [0.7, 0.3]],
    brick: ["#a65a3f", "#5a2e22", "#c07a5c", "course", [0.3, 0.06]],
    brickTimber: ["#9c6248", "#4f3022", "#b98468", "course", [0.22, 0.1]],
    rubble: ["#8f877a", "#4b453c", "#a9a194", "ashlar", [0.14, 0.2]]
  };
  var STONE_WALL = {
    east: ["#8c877c", "#4e4a44", "#aaa598"],
    mideast: ["#c3aa80", "#7a6448", "#d8c49c"],
    west: ["#9a8e78", "#55493a", "#b9ad94"]
  };
  // 毡帐（蒙古包）：白毡顶、天窗与压绳；圆屋：茅草锥顶与放射草筋
  var GER_FELT = ["#ece6d6", "#e4dcc8", "#f1ecdf", "#dcd2bb", "#e8e1cf", "#efe7d4"];
  function paintRoundHouse(c, dm, px) {
    const { x, y, r } = dm, ger = dm.kind === "ger";
    if (!ger && (dm.tone === 9 || dm.tone === 11)) {
      // 精灵林城的圆舍：玉白穹顶、青色叶脉、金色顶饰
      const base = dm.tone === 9 ? "#d3e0bd" : "#e6e0c6";
      c.fillStyle = shade(base, 0.84);
      c.beginPath();
      c.arc(x, y, r, 0, 6.2832);
      c.fill();
      c.fillStyle = shade(base, 1.06);
      c.beginPath();
      c.arc(x - r * 0.16, y - r * 0.16, r * 0.74, 0, 6.2832);
      c.fill();
      c.strokeStyle = "rgba(58,128,118,.75)";
      c.lineWidth = Math.max(0.12, Math.min(0.45, 0.7 * px));
      c.beginPath();
      for (let k = 0; k < 6; k++) {
        const a = k * 1.0472 + 0.3;
        c.moveTo(x, y);
        c.quadraticCurveTo(x + Math.cos(a + 0.5) * r * 0.6, y + Math.sin(a + 0.5) * r * 0.6, x + Math.cos(a) * r * 0.96, y + Math.sin(a) * r * 0.96);
      }
      c.stroke();
      c.beginPath();
      c.arc(x, y, r, 0, 6.2832);
      c.stroke();
      c.fillStyle = "#c9a24a";
      c.beginPath();
      c.arc(x, y, Math.max(0.3, r * 0.16), 0, 6.2832);
      c.fill();
      return;
    }
    const base = ger ? GER_FELT[dm.tone % GER_FELT.length] : dm.tone >= 6 ? SPECIAL[dm.tone - 6] : ["#c9a86a", "#bf9c5e", "#d2b276", "#b89659", "#c4a265", "#cdb07a"][dm.tone % 6];
    c.fillStyle = shade(base, 0.86);
    c.beginPath();
    c.arc(x, y, r, 0, 6.2832);
    c.fill();
    c.fillStyle = shade(base, 1.08);
    c.beginPath();
    c.arc(x - r * 0.18, y - r * 0.18, r * 0.72, 0, 6.2832);
    c.fill();
    c.strokeStyle = ger ? "rgba(92,74,52,.55)" : "rgba(98,72,38,.5)";
    c.lineWidth = Math.max(0.1, Math.min(0.35, 0.6 * px));
    if (ger) {
      c.beginPath();
      c.arc(x, y, r * 0.62, 0, 6.2832);
      c.stroke();
      c.fillStyle = "rgba(78,60,42,.85)";
      c.beginPath();
      c.arc(x, y, Math.max(r * 0.17, 0.35), 0, 6.2832);
      c.fill();
    } else {
      c.beginPath();
      for (let k = 0; k < 8; k++) {
        const a = k * 0.785;
        c.moveTo(x + Math.cos(a) * r * 0.15, y + Math.sin(a) * r * 0.15);
        c.lineTo(x + Math.cos(a) * r * 0.95, y + Math.sin(a) * r * 0.95);
      }
      c.stroke();
    }
    c.strokeStyle = "rgba(60,44,30,.6)";
    c.beginPath();
    c.arc(x, y, r, 0, 6.2832);
    c.stroke();
  }
  function fortMaterialInk(material, culture) {
    const m = MAT[material];
    if (!m) {
      const c = gateColors[culture] || gateColors.west, [stone, dark, top] = STONE_WALL[culture] || STONE_WALL.west;
      return { base: c.base, edge: c.edge, crown: c.crown, rhythm: "ashlar", dash: [0.18, 0.18], wall: { stone, dark, top } };
    }
    return { base: m[0], edge: m[1], crown: m[2], rhythm: m[3], dash: m[4], wall: { stone: m[0], dark: m[1], top: m[2] } };
  }
  function rhythmPath(r) {
    const t = new Path2D();
    if (r === "palisade") for (let v = -1; v <= 1; v += 0.07) {
      t.moveTo(-1, v);
      t.lineTo(1, v);
    }
    else if (r === "course") {
      let k = 0;
      for (let u = -1; u <= 1; u += 0.06, k++) {
        t.moveTo(u, -1);
        t.lineTo(u, 1);
        for (let v = -1 + k % 2 * 0.06; v <= 1; v += 0.12) {
          t.moveTo(u, v);
          t.lineTo(u + 0.06, v);
        }
      }
    } else if (r === "lift") for (let u = -1; u <= 1; u += 0.16) {
      t.moveTo(u, -1);
      t.lineTo(u, 1);
    }
    return t;
  }
  function fortTexture(mat) {
    if (mat.texture === void 0) mat.texture = mat.rhythm !== "ashlar" ? rhythmPath(mat.rhythm) : null;
    return mat.texture;
  }
  function shape(points) {
    const p = new Path2D();
    p.moveTo(...points[0]);
    for (const point of points.slice(1)) p.lineTo(...point);
    p.closePath();
    return p;
  }
  function box(x, y, dx, dy) {
    const p = new Path2D();
    p.rect(x - dx, y - dy, dx * 2, dy * 2);
    return p;
  }
  function octagon(x, y, r) {
    const c = r * 0.42;
    return shape([
      [x - c, y - r],
      [x + c, y - r],
      [x + r, y - c],
      [x + r, y + c],
      [x + c, y + r],
      [x - c, y + r],
      [x - r, y + c],
      [x - r, y - c]
    ]);
  }
  function hipRoof(depth, span, kickedEave) {
    const eave = kickedEave ? depth * 0.13 : 0;
    const ridge = span - Math.min(span * 0.48, depth * 0.86);
    const edge = new Path2D();
    edge.moveTo(-depth - eave, -span);
    edge.quadraticCurveTo(-depth + eave, 0, -depth - eave, span);
    edge.lineTo(depth + eave, span);
    edge.quadraticCurveTo(depth - eave, 0, depth + eave, -span);
    edge.closePath();
    const sides = [-1, 1].map((sign) => {
      const side = new Path2D();
      side.moveTo(0, -ridge);
      side.lineTo(sign * (depth + eave), -span);
      side.quadraticCurveTo(sign * (depth - eave), 0, sign * (depth + eave), span);
      side.lineTo(0, ridge);
      side.closePath();
      return side;
    });
    const seams = new Path2D();
    for (const sign of [-1, 1]) {
      seams.moveTo(-depth - eave, sign * span);
      seams.lineTo(0, sign * ridge);
      seams.lineTo(depth + eave, sign * span);
    }
    const crest = new Path2D();
    crest.moveTo(0, -ridge);
    crest.lineTo(0, ridge);
    const tiles = new Path2D(), finials = new Path2D();
    if (kickedEave) {
      const rows = Math.max(3, Math.round(ridge * 16));
      for (let k = 1; k < rows; k++) {
        const v = ridge * (2 * k / rows - 1);
        const d = depth + eave * (v / span) ** 2;
        for (const side of [-1, 1]) {
          tiles.moveTo(side * 0.045, v);
          tiles.lineTo(side * (d - 0.035), v);
        }
      }
      for (const side of [-1, 1]) {
        const tip = side * ridge;
        finials.addPath(shape([
          [-depth * 0.09, tip],
          [0, tip - side * depth * 0.12],
          [depth * 0.09, tip],
          [depth * 0.065, tip + side * depth * 0.13],
          [0, tip + side * depth * 0.22],
          [-depth * 0.065, tip + side * depth * 0.13]
        ]));
      }
    }
    return { edge, sides, seams, crest, tiles, finials };
  }
  function gatehousePlan(f, culture) {
    const form = gateForm(f, culture === "east");
    const compact = !!(f.courtGate || f.innerGate && !f.main) || f.s < 7.5;
    const stateGate = !!f.seatGate || !!(f.main && !f.innerGate);
    const opening = Math.max(0.12, (f.passageWidth ?? f.s * 0.36) / (2 * f.s));
    const shoulder = compact ? 0.24 : 0.34;
    const span = Math.max(compact ? 0.5 : 0.66, opening + shoulder);
    const stone = new Path2D(), edge = new Path2D(), stones = new Path2D();
    for (const [u, v, hu, hv] of gatePieces(form)) {
      stone.addPath(box(u, v * span / 0.62, hu, hv * span / 0.62));
    }
    const depth = compact ? 0.34 : 0.44;
    const passage = box(0, 0, Math.max(0.55, depth), opening);
    const arch = new Path2D();
    for (const side of [-1, 1]) {
      stones.addPath(box(0, side * (opening + shoulder * 0.5), depth, shoulder * 0.5));
      for (const end of [-1, 1]) {
        arch.moveTo(end * (depth + 0.018), side * (opening + 0.035));
        arch.lineTo(end * (depth - 0.075), side * (opening + 0.035));
      }
    }
    const towers = new Path2D(), caps = new Path2D();
    if (culture !== "east") {
      const r = compact ? 0.2 : 0.29;
      for (const side of [-1, 1]) {
        const v = side * (opening + r);
        if (culture === "west" && !compact) {
          towers.addPath(octagon(0, v, r));
          caps.addPath(octagon(0, v, r * 0.76));
        } else {
          towers.addPath(box(0, v, depth * 0.85, r));
          caps.addPath(box(0, v, depth * 0.66, r * 0.76));
        }
        const step = compact ? 0.12 : 0.15;
        for (const end of [-1, 1]) for (let i = -1; i <= 1; i++) {
          edge.moveTo(end * depth * 0.74, v + i * step);
          edge.lineTo(end * depth * 0.86, v + i * step);
        }
      }
    }
    const eaves = culture === "east";
    const roofDepth = eaves ? depth * 0.78 : depth * 0.55;
    const roofSpan = eaves ? span * 0.98 : opening + 0.095;
    const lintels = new Path2D();
    if (eaves) for (const side of [-1, 1]) {
      const timberSpan = Math.min(roofSpan * 0.88, opening + 0.2);
      lintels.addPath(box(side * (roofDepth + 0.018), 0, 0.029, timberSpan));
      for (const jamb of [-1, 1]) {
        lintels.addPath(box(side * (roofDepth + 0.035), jamb * (opening + 0.045), 0.043, 0.041));
      }
    }
    const roof = hipRoof(roofDepth, roofSpan, eaves);
    const upper = eaves && stateGate && f.s >= 16 ? hipRoof(roofDepth * 0.51, roofSpan * 0.72, true) : null;
    const clip = new Path2D();
    clip.addPath(stone);
    clip.addPath(stones);
    return {
      f,
      culture,
      stone,
      stones,
      clip,
      passage,
      arch,
      towers,
      caps,
      edge,
      roof,
      upper,
      lintels,
      litSide: Math.cos(f.ang) + Math.sin(f.ang) < 0 ? 1 : 0
    };
  }
  var gateColors = {
    east: { base: "#aca493", edge: "#594f42", crown: "#858784", roof: "#697474", sun: "#87928e", shade: "#596567", ridge: "#c2beb0" },
    west: { base: "#b1a28b", edge: "#5d5144", crown: "#cabba0", roof: "#895c4b", sun: "#a4755a", shade: "#734c41", ridge: "#ceb49b" },
    mideast: { base: "#c6b18b", edge: "#79654a", crown: "#ddcba6", roof: "#b9a37c", sun: "#d8c8a6", shade: "#ab936f", ridge: "#e8d7b1" }
  };
  function paintGatehouses(ctx, gates, scale, mat) {
    const texture = mat ? fortTexture(mat) : null;
    ctx.save();
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    for (const g of gates) {
      const { f } = g, px = 1 / (scale * f.s);
      const col = mat ? { ...gateColors[g.culture], base: mat.base, edge: mat.edge, crown: mat.crown } : gateColors[g.culture];
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.ang);
      ctx.scale(f.s, f.s);
      const ink = Math.max(0.035, Math.min(0.095, 0.65 * px));
      const fill = (path, color) => {
        ctx.fillStyle = color;
        ctx.fill(path);
      };
      const stroke = (path, color, width) => {
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        ctx.stroke(path);
      };
      fill(g.stone, col.base);
      stroke(g.stone, col.edge, ink);
      fill(g.stones, col.base);
      stroke(g.stones, col.edge, ink);
      if (texture && px < 0.08) {
        ctx.save();
        ctx.clip(g.clip);
        ctx.globalAlpha = 0.55;
        stroke(texture, col.edge, mat.rhythm === "lift" ? 0.022 : 0.012);
        ctx.restore();
      }
      fill(g.passage, "#e6d8b9");
      stroke(g.arch, col.edge, ink);
      if (g.culture !== "east") {
        fill(g.towers, col.base);
        stroke(g.towers, col.edge, ink);
        fill(g.caps, col.crown);
        stroke(g.caps, col.edge, ink * 0.63);
        if (px < 0.07) stroke(g.edge, col.edge, 0.035);
      }
      if (g.culture === "east") fill(g.lintels, "#854e3e");
      const roof = (r) => {
        fill(r.edge, col.roof);
        if (px < 0.18) {
          fill(r.sides[g.litSide], col.sun);
          fill(r.sides[1 - g.litSide], col.shade);
        }
        stroke(r.edge, col.edge, ink);
        if (px < 0.04) stroke(r.tiles, "rgba(57,65,65,.46)", 0.012);
        if (px < 0.1) stroke(r.seams, col.edge, 0.025);
        if (px < 0.15) stroke(r.crest, col.ridge, 0.046);
        if (px < 0.065) fill(r.finials, col.ridge);
      };
      roof(g.roof);
      if (g.upper && px < 0.18) roof(g.upper);
      ctx.restore();
    }
    ctx.restore();
  }

  // 星球推演 · 城市生成器源码/src/render.js
  var PAL = {
    west: { stone: ["#b4573e", "#a64b36", "#bf664b", "#9a4b3b", "#b96d4f", "#8e4b3d"], wood: ["#9b7c56", "#8b6b49", "#a98b60", "#7e6348", "#b6745a", "#a2593f"] },
    east: { stone: ["#6f757a", "#60676d", "#7c8287", "#666c71", "#565d63", "#858b90"], wood: ["#5e6367", "#6f6b63", "#50555a", "#7b7369", "#8a5a44", "#676c6f"] },
    mideast: { stone: ["#e2d5b6", "#dacaa6", "#e7dbc0", "#d2c19d", "#eee3ca", "#cbb994"], wood: ["#cfb68e", "#c5a87d", "#d9c39d", "#ba9c73", "#ddc9a7", "#c9ae86"] }
  };
  var SPECIAL = ["#8a7a64", "#c9a46a", "#d1a13a", "#4f7d62", "#7c858e", "#6ea596", "#ece3cc", "#a8483a", "#4b82a8", "#6c655d"];
  var YARD = ["#b3bd72", "#d6c9aa", "#a7b768", "#d2c3a0", "#79a3b5", "#ddd2b6", "#9db35e", "#e4d7b0"];
  var FIELD = ["#d6bf68", "#a3b55c", "#bccb7c", "#c8b27c", "#97ab55", "#a9bb6a", "#7f9450"];
  var FIELD_EAST = ["#bccb7e", "#a4bd6e", "#cdd08c", "#9db56c", "#c9bf7e", "#a3bd6c", "#7f9450"];
  var FIELD_MID = ["#d2c27c", "#b7b468", "#c9b98a", "#a9ab62", "#dccb8e", "#b2b66e", "#8d9a56"];
  function shade(hex, k) {
    const n = parseInt(hex.slice(1), 16), r = n >> 16 & 255, g = n >> 8 & 255, b = n & 255;
    const f = (v) => Math.max(0, Math.min(255, Math.round(k >= 1 ? v + (255 - v) * (k - 1) : v * k)));
    return `rgb(${f(r)},${f(g)},${f(b)})`;
  }
  function polyPath(p, a, off = 0, len = a.length) {
    p.moveTo(a[off], a[off + 1]);
    for (let i = off + 2; i < off + len; i += 2) p.lineTo(a[i], a[i + 1]);
    p.closePath();
  }
  var DBG = typeof location !== "undefined" && location.search ? new URLSearchParams(location.search).get("dbg") || "" : "";
  var TownRenderer = class {
    canvas;
    ctx;
    sk = null;
    img = null;
    P = {};
    blocks = /* @__PURE__ */ new Map();
    bgrid = new Grid(160);
    culture = "west";
    wood = false;
    lastFrame = 0;
    visibleBuildings = 0;
    visibleBlocks = 0;
    showLandmarkLabels = true;
    // 城内地名改名：key 为「种类|原名」；labelHits 记下每帧可双击的标注框（屏幕坐标）
    labelNames = {};
    cityName = "";
    labelHits = [];
    labelAt(x, y) {
      let best = null, area = Infinity;
      for (const h of this.labelHits) {
        if (h.ang !== void 0) {
          const dx = x - h.cx, dy = y - h.cy, u = dx * Math.cos(h.ang) + dy * Math.sin(h.ang), v = -dx * Math.sin(h.ang) + dy * Math.cos(h.ang);
          if (Math.abs(u) > h.tw / 2 + 4 || Math.abs(v) > h.size / 2 + 4) continue;
        } else if (x < h.x0 || x > h.x1 || y < h.y0 || y > h.y1) continue;
        const a = (h.x1 - h.x0) * (h.y1 - h.y0);
        if (a < area) {
          area = a;
          best = h;
        }
      }
      return best;
    }
    constructor(canvas2) {
      this.canvas = canvas2;
      this.ctx = canvas2.getContext("2d", { alpha: false });
    }
    setSkeleton(sk) {
      this.sk = sk;
      this.blocks.clear();
      this.bgrid = new Grid(160);
      this.culture = (sk.params && sk.params.axes || sk.axes).culture;
      this.palette = sk.params && Array.isArray(sk.params.palette) && sk.params.palette.length >= 6 ? sk.params.palette.slice(0, 6) : null;
      this.wood = (sk.params && sk.params.axes || sk.axes).material === "wood";
      this.fortInk = fortMaterialInk(sk.city?.palisade ? "log" : sk.axes.material, this.culture);
      const im = sk.terrainImage, cv = document.createElement("canvas");
      cv.width = im.w;
      cv.height = im.h;
      cv.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(im.px.buffer, im.px.byteOffset, im.px.length), im.w, im.h), 0, 0);
      this.img = cv;
      this.shadeImg = null;
      if (im.shade) {
        const sc = document.createElement("canvas");
        sc.width = im.w;
        sc.height = im.h;
        sc.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(im.shade.buffer, im.shade.byteOffset, im.shade.length), im.w, im.h), 0, 0);
        this.shadeImg = sc;
      }
      const P2 = this.P = {};
      P2.mapFrame = new Path2D();
      P2.mapFrame.rect(-sk.half, -sk.half, 2 * sk.half, 2 * sk.half);
      P2.water = new Path2D();
      for (const w of sk.water) {
        if (w.kind === 4) polyPath(P2.ponds ??= new Path2D(), w.pts);
        else polyPath(P2.water, w.pts);
      }
      P2.river = new Path2D();
      for (const r of sk.rivers) ribbon(P2.river, r);
      P2.openWater = null;
      for (const w of sk.water) if (w.kind === 1 || w.kind === 2) polyPath(P2.openWater ??= new Path2D(), w.pts);
      P2.shore = [];
      for (const ln of sk.shoreLines || []) {
        const p = P2.shore[ln.d] ??= new Path2D();
        p.moveTo(ln.pts[0], ln.pts[1]);
        for (let i = 2; i < ln.pts.length; i += 2) p.lineTo(ln.pts[i], ln.pts[i + 1]);
        if (ln.closed) p.closePath();
      }
      const rk = sk.coastRocks || [], rf = sk.reefs || [];
      if (rk.length || rf.length) {
        const jit = (x, y, i) => {
          const v = Math.sin(x * 12.9898 + y * 78.233 + i * 37.719) * 43758.5453;
          return v - Math.floor(v);
        };
        P2.rock = new Path2D();
        P2.rockFoam = new Path2D();
        P2.rockLit = new Path2D();
        for (let q = 0; q < rk.length; q += 3) {
          const x = rk[q], y = rk[q + 1], r = rk[q + 2], m = 6;
          P2.rockFoam.moveTo(x + r * 1.9, y);
          P2.rockFoam.arc(x, y, r * 1.9, 0, Math.PI * 2);
          for (let i = 0; i <= m; i++) {
            const a = i % m / m * Math.PI * 2 + jit(x, y, 0), rr = r * (0.72 + 0.5 * jit(x, y, i % m + 1));
            if (i) P2.rock.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
            else P2.rock.moveTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
          }
          P2.rock.closePath();
          P2.rockLit.moveTo(x - r * 0.2 + r * 0.32, y - r * 0.28);
          P2.rockLit.arc(x - r * 0.2, y - r * 0.28, r * 0.32, 0, Math.PI * 2);
        }
        P2.reef = new Path2D();
        for (let q = 0; q < rf.length; q += 3) {
          const x = rf[q], y = rf[q + 1], r = rf[q + 2], m = 22;
          // 礁盘边上的碎浪：一圈断续的短弧，内圈再零星几道
          for (const [ring, keep] of [[1, 0.62], [0.55, 0.3]]) for (let i = 0; i < m; i++) {
            if (jit(x, y, i + ring * 40) > keep) continue;
            const a0 = i / m * Math.PI * 2, a1 = a0 + Math.PI * 2 / m * (0.45 + 0.5 * jit(x, y, i + 7));
            const r0 = r * ring * (0.92 + 0.3 * jit(x, y, i + 3)), r1 = r * ring * (0.92 + 0.3 * jit(x, y, i + 4));
            P2.reef.moveTo(x + Math.cos(a0) * r0, y + Math.sin(a0) * r0);
            P2.reef.quadraticCurveTo(x + Math.cos((a0 + a1) / 2) * (r0 + r1) * 0.53, y + Math.sin((a0 + a1) / 2) * (r0 + r1) * 0.53, x + Math.cos(a1) * r1, y + Math.sin(a1) * r1);
          }
        }
      }
      P2.cMinor = new Path2D();
      P2.cMajor = new Path2D();
      for (const c of sk.contours) {
        const p = c.major ? P2.cMajor : P2.cMinor;
        p.moveTo(c.pts[0], c.pts[1]);
        for (let i = 2; i < c.pts.length; i += 2) p.lineTo(c.pts[i], c.pts[i + 1]);
      }
      this.groundArt = landscapeArt(sk.landscape);
      const crops = this.culture === "east" ? FIELD_EAST : this.culture === "mideast" ? FIELD_MID : FIELD;
      this.fieldPal = cropColors(crops, sk.landscape);
      P2.rural = ruralPaths(sk);
      P2.creeks = [new Path2D(), new Path2D(), new Path2D()];
      P2.creekW = creekWidths;
      const creekTip = /* @__PURE__ */ new Map(), tips = sk.creekTips || [];
      for (let i = 0; i + 2 < tips.length; i += 3) creekTip.set(tips[i], [tips[i + 1], tips[i + 2]]);
      (sk.creeks || []).forEach((cr, ci) => {
        for (let i = 3; i < cr.length; i += 3) {
          const b = creekBand(cr[i + 2]);
          P2.creeks[b].moveTo(cr[i - 3], cr[i - 2]);
          P2.creeks[b].lineTo(cr[i], cr[i + 1]);
        }
        const tip = creekTip.get(ci);
        if (tip && cr.length >= 3) {
          // 入水的一截伸进湖海里，被水面盖住，河口便与水面接成一片
          const n = cr.length, b = creekBand(cr[n - 1]);
          P2.creeks[b].moveTo(cr[n - 3], cr[n - 2]);
          P2.creeks[b].lineTo(tip[0], tip[1]);
        }
      });
      // 河口、濠口处的浪花线让开，免得一道白线横在入水口上
      const mouthDiscs = [];
      const backFrom = (x, y, bx, by, d) => {
        const L = Math.hypot(bx - x, by - y), t = L > d ? d / L : 1;
        return [x + (bx - x) * t, y + (by - y) * t];
      };
      (sk.creeks || []).forEach((cr, ci) => {
        const tip = creekTip.get(ci);
        if (!tip || cr.length < 3) return;
        const n = cr.length, w = creekWidths[creekBand(cr[n - 1])];
        mouthDiscs.push([tip[0], tip[1], w + 2.5, w * 2 + 5, cr[n - 3], cr[n - 2]]);
      });
      for (const m of sk.fort?.moats || []) if (m.water && m.closed === false && m.pts.length >= 4) {
        const q = m.pts, n = q.length, [ax, ay] = backFrom(q[0], q[1], q[2], q[3], m.w * 0.6), [bx, by] = backFrom(q[n - 2], q[n - 1], q[n - 4], q[n - 3], m.w * 0.6);
        mouthDiscs.push([q[0], q[1], m.w * 0.75, m.w * 1.2, ax, ay], [q[n - 2], q[n - 1], m.w * 0.75, m.w * 1.2, bx, by]);
      }
      P2.mouths = null;
      if (mouthDiscs.length) {
        const mp = new Path2D(), E = sk.half * 3;
        mp.rect(-E, -E, 2 * E, 2 * E);
        for (const [x, y, r] of mouthDiscs) {
          mp.moveTo(x + r, y);
          mp.arc(x, y, r, 0, Math.PI * 2);
        }
        P2.mouths = mp;
      }
      P2.mouthDiscs = mouthDiscs;
      P2.bridges = [];
      const bridgeJoints = /* @__PURE__ */ new Map();
      const bridgeStone = sk.params.bridgeKind === "stone";
      const roadBands = /* @__PURE__ */ new Map();
      for (const r of sk.roads) {
        if (r.bridge) {
          const [ax2, ay2, bx2, by2] = r.pts, span = Math.hypot(bx2 - ax2, by2 - ay2);
          if (span < 1e-3) continue;
          const moat = sk.fort?.moats.some((m) => {
            const pts = m.pts;
            for (let i = 2; i < pts.length; i += 2) {
              if (segX(ax2, ay2, bx2, by2, pts[i - 2], pts[i - 1], pts[i], pts[i + 1])) return true;
            }
            return m.closed !== false && !!segX(ax2, ay2, bx2, by2, pts.at(-2), pts.at(-1), pts[0], pts[1]);
          });
          const form = bridgeForm(r, bridgeStone, !!moat, r.approachElevation);
          const reverse = form === "ramp" && r.approachElevation[0] > r.approachElevation[1];
          const heading = Math.atan2(by2 - ay2, bx2 - ax2), ux = (bx2 - ax2) / span, uy = (by2 - ay2) / span;
          const heads = bridgePieces(form, r.w, span).filter(([end2]) => r.abutments[reverse ? 1 - end2 : end2]).map(([end2, advance, halfWidth, depth]) => {
            const where = reverse ? 1 - end2 : end2, d = advance * depth * (reverse ? -1 : 1);
            return [(where ? bx2 : ax2) + ux * d, (where ? by2 : ay2) + uy * d, halfWidth, depth];
          });
          for (const [end2, atBank] of r.abutments.entries()) {
            if (atBank) continue;
            const x = r.pts[end2 * 2], y = r.pts[end2 * 2 + 1], key = x + "/" + y;
            if (!bridgeJoints.has(key) || bridgeJoints.get(key).w < r.w) bridgeJoints.set(key, { x, y, w: r.w });
          }
          P2.bridges.push({ ...r, heading, heads });
          continue;
        }
        const [ax, ay, bx, by] = r.pts, [start, end] = r.widths || [r.w, r.w];
        const count = Math.max(1, Math.ceil(Math.abs(end - start) / 0.4));
        for (let i = 0; i < count; i++) {
          const t = i / count, u = (i + 1) / count;
          const w = Math.round((start + (end - start) * (t + u) / 2) * 4) / 4;
          const rural = r.cls === 0 && w < sk.params.wArterial * 0.7;
          const key = r.cls + "/" + w;
          if (!roadBands.has(key)) roadBands.set(key, { cls: r.cls, w, rural, path: new Path2D() });
          const path = roadBands.get(key).path;
          path.moveTo(ax + (bx - ax) * t, ay + (by - ay) * t);
          path.lineTo(ax + (bx - ax) * u, ay + (by - ay) * u);
        }
      }
      P2.bridgeJoints = [...bridgeJoints.values()];
      P2.roadBands = [...roadBands.values()].sort((a, b) => b.cls - a.cls || a.w - b.w);
      P2.moorings = mooringLines(sk.boats, sk.docks);
      P2.docks = harborPaths(sk.docks, sk.params.quayKind === "quay");
      P2.blockFill = new Path2D();
      P2.blockMarket = new Path2D();
      P2.blockCivic = new Path2D();
      P2.blockGarden = new Path2D();
      P2.bareCourts = new Path2D();
      for (const b of sk.blocks) {
        const garden = b.bareCourt ? P2.bareCourts : P2.blockGarden;
        const p = b.kind === BLOCK_KIND.market ? P2.blockMarket : b.kind === BLOCK_KIND.civic ? P2.blockCivic : b.kind === BLOCK_KIND.garden ? garden : P2.blockFill;
        if (b.bankLots) {
          const { pts, off, kind } = b.bankLots;
          for (let i = 0; i < off.length; i++) {
            const start = off[i] * 2, end = i + 1 < off.length ? off[i + 1] * 2 : pts.length;
            polyPath(kind[i] === 2 ? garden : p, pts, start, end - start);
          }
        } else polyPath(p, b.poly);
        if (b.landmarkDetail) this.addDetail(b.landmarkDetail);
        this.bgrid.insertBox(b.id, b.bbox[0], b.bbox[1], b.bbox[2], b.bbox[3]);
      }
      P2.mass = this.massPaths(sk);
      P2.fort = this.fortPaths(sk);
    }
    /** 城防：城墙、塔楼、门楼、瓮城、护城河、鼓楼、城堡 */
    fortPaths(sk) {
      const F = sk.fort;
      if (!F) return null;
      const out = { moatWater: [], moatDry: [], walls: [], towers: new Path2D(), towerRound: new Path2D(), gatehouses: [], barb: new Path2D(), keep: new Path2D(), drum: new Path2D(), drumRidge: new Path2D(), water: new Path2D(), waterSpan: new Path2D() };
      const line2 = (pts, closed) => {
        const p = new Path2D();
        p.moveTo(pts[0], pts[1]);
        for (let i = 2; i < pts.length; i += 2) p.lineTo(pts[i], pts[i + 1]);
        if (closed) p.closePath();
        return p;
      };
      for (const m of F.moats) (m.water ? out.moatWater : out.moatDry).push({ p: line2(m.pts, m.closed !== false), w: m.w });
      for (const w of F.walls) {
        const p = line2(w.pts, w.closed);
        let visible = p;
        if (w.openings?.length) {
          visible = new Path2D();
          visible.moveTo(w.pts[0], w.pts[1]);
          for (let i = 2; i < w.pts.length; i += 2) {
            const ax = w.pts[i-2], ay = w.pts[i-1], x = w.pts[i], y = w.pts[i+1];
            const dx = x-ax, dy = y-ay, length = Math.hypot(dx,dy);
            const openings = w.openings.filter(g => g.edge === i/2-1)
              .map(g => ({at: ((g.x-ax)*dx+(g.y-ay)*dy)/length, half:g.width/2}))
              .sort((a,b) => a.at-b.at);
            for(const g of openings) {
              const left=Math.max(0,g.at-g.half)/length, right=Math.min(length,g.at+g.half)/length;
              visible.lineTo(ax+dx*left,ay+dy*left);
              visible.moveTo(ax+dx*right,ay+dy*right);
            }
            visible.lineTo(x,y);
          }
        }
        out.walls.push({ p: visible, w: w.w, kind: w.kind, open: visible !== p });
        if (w.seatPerimeter) {
          const h = sk.half * 2;
          out.publicStreetArea = new Path2D();
          out.publicStreetArea.rect(-h, -h, 2 * h, 2 * h);
          out.publicStreetArea.addPath(p);
        }
      }
      const rect = (path, x, y, hu, hv, a) => {
        const ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux;
        path.moveTo(x - ux * hu - vx * hv, y - uy * hu - vy * hv);
        path.lineTo(x + ux * hu - vx * hv, y + uy * hu - vy * hv);
        path.lineTo(x + ux * hu + vx * hv, y + uy * hu + vy * hv);
        path.lineTo(x - ux * hu + vx * hv, y - uy * hu + vy * hv);
        path.closePath();
      };
      const T = F.towers;
      for (let i = 0; i < T.length; i += 5) {
        const x = T[i], y = T[i + 1], r = T[i + 2] * 0.62;
        if (T[i + 3] === 1) rect(out.towers, x, y, r, r, T[i + 4]);
        else {
          out.towerRound.moveTo(x + r, y);
          out.towerRound.arc(x, y, r, 0, 6.2832);
        }
      }
      out.wallSteps = new Path2D();
      out.seatAccess = new Path2D();
      out.estateGround = new Path2D();
      out.estateLanes = new Path2D();
      out.gardenWalks = new Path2D();
      for (const f of F.features) {
        if (f.kind === "gardenWalk") {
          for (const pts of f.paths) out.gardenWalks.addPath(line2(pts, false));
        } else if (f.kind === "estatePaving") {
          polyPath(out.estateGround, f.poly);
          for (const patch of f.paths) polyPath(out.estateLanes, patch);
        } else if (f.kind === "gatehouse") {
          if (f.seatGate && f.access) {
            out.seatAccess.moveTo(f.access[0], f.access[1]);
            out.seatAccess.lineTo(f.x, f.y);
            out.seatAccess.lineTo(f.access[4], f.access[5]);
          }
          out.gatehouses.push(gatehousePlan(f, this.culture));
        } else if (f.kind === "wallStep") {
          const ux = Math.cos(f.ang), uy = Math.sin(f.ang), s = f.s;
          rect(out.wallSteps, f.x - ux * s * 0.17, f.y - uy * s * 0.17, s * 0.18, s * 0.48, f.ang);
          rect(out.wallSteps, f.x + ux * s * 0.17, f.y + uy * s * 0.17, s * 0.18, s * 0.36, f.ang);
        } else if (f.kind === "barbican") {
          const a = f.ang, ux = Math.cos(a), uy = Math.sin(a), h = f.s / 2;
          const halfOpening = (f.passageWidth ?? f.s * 0.38) / 2;
          const wing = Math.max(h, halfOpening + 3.5);
          for (const side of [-1, 1]) {
            const v = side * wing, jamb = side * (halfOpening + 1.1);
            out.barb.moveTo(f.x - ux * h * 0.9 - uy * v, f.y - uy * h * 0.9 + ux * v);
            out.barb.lineTo(f.x + ux * h * 0.6 - uy * v, f.y + uy * h * 0.6 + ux * v);
            out.barb.lineTo(f.x + ux * h * 0.6 - uy * jamb, f.y + uy * h * 0.6 + ux * jamb);
          }
        } else if (f.kind === "drumtower") {
          rect(out.drum, f.x, f.y, f.s / 2, f.s / 2, f.ang);
          const a = f.ang, ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux, h = f.s / 2;
          out.drumRidge.moveTo(f.x - ux * h - vx * h, f.y - uy * h - vy * h);
          out.drumRidge.lineTo(f.x + ux * h + vx * h, f.y + uy * h + vy * h);
          out.drumRidge.moveTo(f.x + ux * h - vx * h, f.y + uy * h - vy * h);
          out.drumRidge.lineTo(f.x - ux * h + vx * h, f.y - uy * h + vy * h);
        } else if (f.kind === "keep" && (!f.seatKeep || !this.P.mass.hasSeatKeep)) rect(out.keep, f.x, f.y, f.s / 2, f.s / 2, f.ang || 0.3);
        else if (f.kind === "watergate" || f.kind === "shoreEnds") {
          const [a, b] = f.banks;
          if (f.kind === "watergate") {
            out.waterSpan.moveTo(a[0], a[1]);
            out.waterSpan.lineTo(b[0], b[1]);
          }
          for (const [bank, sign] of [[a, -1], [b, 1]]) {
            const [x, y, ang] = bank, d = sign * F.wallW * 0.32;
            rect(out.water, x + d * Math.cos(ang), y + d * Math.sin(ang), F.wallW * 0.45, F.wallW * 0.66, ang);
          }
        }
      }
      return out;
    }
    /** 远景沿临街边画分段屋面，在小比例尺保留院间缝隙。 */
    massPaths(sk) {
      const pal = this.palette || PAL[this.culture][this.wood ? "wood" : "stone"], out = pal.concat(SPECIAL).map(() => new Path2D());
      out.civic = new Path2D();
      out.hasSeatKeep = false;
      const pip = (x, y, P2) => {
        let c = false;
        for (let i = 0, j = P2.length - 2; i < P2.length; j = i, i += 2) if (P2[i + 1] > y !== P2[j + 1] > y && x < (P2[j] - P2[i]) * (y - P2[i + 1]) / (P2[j + 1] - P2[i + 1]) + P2[i]) c = !c;
        return c;
      };
      for (const b of sk.blocks) {
        if (b.kind !== BLOCK_KIND.civic || !b.role) continue;
        if (b.landmarkDetail) {
          if (b.role === "castle" && b.landmarkDetail.partBld.length) out.hasSeatKeep = true;
          continue;
        }
        if (["castle", "palace", "palace-wing"].includes(b.role)) continue;
        const sp = 22, sz = 12, P2 = b.poly, tgt = out.civic;
        const [x0, y0, x1, y1] = b.bbox;
        for (let y = y0 + sp / 2; y < y1; y += sp) for (let x = x0 + sp / 2; x < x1; x += sp) {
          if (!pip(x, y, P2) || !pip(x - sz / 2 - 4, y - sz / 2 - 4, P2) || !pip(x + sz / 2 + 4, y + sz / 2 + 4, P2)) continue;
          if ((x * 7 + y * 13 | 0) % 5 === 0) continue;
          tgt.rect(x - sz / 2, y - sz * 0.35, sz, sz * 0.7);
        }
      }
      for (const b of sk.blocks) {
        const roofs = b.housingRoofs;
        if (!roofs) continue;
        for (let i = 0; i < roofs.tone.length; i++)
          polyPath(out[roofs.tone[i]], roofs.parts, i * 8, 8);
      }
      return out;
    }
    hasDetail(id) {
      return this.blocks.has(id);
    }
    dropDetail(id) {
      if (!this.sk.blocks[id].landmarkDetail) this.blocks.delete(id);
    }
    addDetail(d) {
      const sk = this.sk;
      if (!sk) return;
      const b = sk.blocks[d.id];
      if (!b) return;
      const pal = this.palette || PAL[this.culture][this.wood ? "wood" : "stone"];
      const B = { d, bareCourt: b.bareCourt, bbox: b.bbox, shadow: new Path2D(), roofs: /* @__PURE__ */ new Map(), outline: new Path2D(), flat: new Path2D(), parapet: new Path2D(), domes: [], lots: new Path2D(), yards: /* @__PURE__ */ new Map(), walls: new Path2D(), trees: new Path2D(), treeShadow: new Path2D(), lanes: new Path2D(), laneW: 3, stalls: new Path2D(), doors: new Path2D(), posts: new Path2D(), ridges: new Path2D(), texture: new Path2D(), eaves: new Path2D(), plaza: null, civic: null, parts: d.partBld.length };
      if (d.civicSurfaces) B.civicArt = TownCivicArt.build(d, ROOF);
      const roof = (color, k) => {
        const key = color + "|" + k.toFixed(2);
        let p = B.roofs.get(key);
        if (!p) B.roofs.set(key, p = new Path2D());
        return p;
      };
      const contrast = this.wood ? 0.24 : 0.13;
      const Lx = -0.7071, Ly = -0.7071;
      const plane = (color, pts, rx, ry) => {
        let cx = 0, cy = 0;
        const m = pts.length / 2;
        for (let i = 0; i < pts.length; i += 2) {
          cx += pts[i];
          cy += pts[i + 1];
        }
        cx /= m;
        cy /= m;
        let fx = cx - rx, fy = cy - ry;
        const fl = Math.hypot(fx, fy) || 1;
        fx /= fl;
        fy /= fl;
        const lum = 1 + contrast * (fx * Lx + fy * Ly);
        const q = Math.round(lum * 10) / 10;
        polyPath(roof(color, q), pts);
      };
      for (let k = 0; k < d.partBld.length; k++) {
        const q = d.parts.subarray(k * 8, k * 8 + 8), rt = d.partRoof[k], tone = d.partTone[k], h = d.partH[k];
        const color = tone < 6 ? pal[tone] : SPECIAL[tone - 6];
        const so = 0.9 + 1 * h, sh = B.shadow;
        if (rt === ROOF.ger || rt === ROOF.hut) {
          // 毡帐与圆屋：圆形屋顶、圆形阴影
          const cx = (q[0] + q[4]) / 2, cy = (q[1] + q[5]) / 2, r = Math.min(Math.hypot(q[2] - q[0], q[3] - q[1]), Math.hypot(q[6] - q[0], q[7] - q[1])) * 0.5;
          sh.moveTo(cx + so + r * 1.04, cy + so);
          sh.arc(cx + so, cy + so, r * 1.04, 0, 6.2832);
          B.outline.moveTo(cx + r, cy);
          B.outline.arc(cx, cy, r, 0, 6.2832);
          B.domes.push({ x: cx, y: cy, r, tone, kind: rt === ROOF.ger ? "ger" : "hut" });
          continue;
        }
        sh.moveTo(q[0] + so, q[1] + so);
        for (let i = 2; i < 8; i += 2) sh.lineTo(q[i] + so, q[i + 1] + so);
        sh.closePath();
        polyPath(B.outline, q);
        const [p0x, p0y, p1x, p1y, p2x, p2y, p3x, p3y] = q;
        if (rt === ROOF.gable || rt === ROOF.hip || rt === ROOF.tower) {
          const ax = d.partAxis[k];
          let m0x, m0y, m1x, m1y;
          if (ax === 0) {
            m0x = (p0x + p3x) / 2;
            m0y = (p0y + p3y) / 2;
            m1x = (p1x + p2x) / 2;
            m1y = (p1y + p2y) / 2;
          } else {
            m0x = (p0x + p1x) / 2;
            m0y = (p0y + p1y) / 2;
            m1x = (p3x + p2x) / 2;
            m1y = (p3y + p2y) / 2;
          }
          const rcx = (m0x + m1x) / 2, rcy = (m0y + m1y) / 2;
          if (rt === ROOF.tower) {
            const cx = (p0x + p2x) / 2, cy = (p0y + p2y) / 2;
            for (let i = 0; i < 8; i += 2) {
              const j = (i + 2) % 8;
              plane(color, [q[i], q[i + 1], q[j], q[j + 1], cx, cy], cx, cy);
            }
            B.ridges.moveTo(p0x, p0y);
            B.ridges.lineTo(p2x, p2y);
            B.ridges.moveTo(p1x, p1y);
            B.ridges.lineTo(p3x, p3y);
            continue;
          }
          let r0x = m0x, r0y = m0y, r1x = m1x, r1y = m1y;
          if (rt === ROOF.hip) {
            const rl = Math.hypot(m1x - m0x, m1y - m0y), sw = ax === 0 ? Math.hypot(p3x - p0x, p3y - p0y) : Math.hypot(p1x - p0x, p1y - p0y), ins = Math.min(rl * 0.45, sw * 0.5);
            const ux = (m1x - m0x) / (rl || 1), uy = (m1y - m0y) / (rl || 1);
            r0x = m0x + ux * ins;
            r0y = m0y + uy * ins;
            r1x = m1x - ux * ins;
            r1y = m1y - uy * ins;
          }
          if (ax === 0) {
            plane(color, [p0x, p0y, p1x, p1y, r1x, r1y, r0x, r0y], rcx, rcy);
            plane(color, [r0x, r0y, r1x, r1y, p2x, p2y, p3x, p3y], rcx, rcy);
            if (rt === ROOF.hip) {
              plane(color, [p0x, p0y, r0x, r0y, p3x, p3y], rcx, rcy);
              plane(color, [p1x, p1y, p2x, p2y, r1x, r1y], rcx, rcy);
            }
          } else {
            plane(color, [p0x, p0y, r0x, r0y, r1x, r1y, p3x, p3y], rcx, rcy);
            plane(color, [r0x, r0y, p1x, p1y, p2x, p2y, r1x, r1y], rcx, rcy);
            if (rt === ROOF.hip) {
              plane(color, [p0x, p0y, p1x, p1y, r0x, r0y], rcx, rcy);
              plane(color, [p3x, p3y, r1x, r1y, p2x, p2y], rcx, rcy);
            }
          }
          B.ridges.moveTo(r0x, r0y);
          B.ridges.lineTo(r1x, r1y);
          if (rt === ROOF.hip) {
            B.ridges.moveTo(r0x, r0y);
            B.ridges.lineTo(p0x, p0y);
            B.ridges.moveTo(r0x, r0y);
            B.ridges.lineTo(ax === 0 ? p3x : p1x, ax === 0 ? p3y : p1y);
            B.ridges.moveTo(r1x, r1y);
            B.ridges.lineTo(p2x, p2y);
            B.ridges.moveTo(r1x, r1y);
            B.ridges.lineTo(ax === 0 ? p1x : p3x, ax === 0 ? p1y : p3y);
          }
          const nT = this.wood ? 6 : 4;
          for (let t = 1; t < nT; t++) {
            const f = t / nT;
            if (this.wood) {
              const ax0 = r0x + (r1x - r0x) * f, ay0 = r0y + (r1y - r0y) * f;
              const e0x = ax === 0 ? p0x + (p1x - p0x) * f : p0x + (p3x - p0x) * f, e0y = ax === 0 ? p0y + (p1y - p0y) * f : p0y + (p3y - p0y) * f;
              const e1x = ax === 0 ? p3x + (p2x - p3x) * f : p1x + (p2x - p1x) * f, e1y = ax === 0 ? p3y + (p2y - p3y) * f : p1y + (p2y - p1y) * f;
              B.texture.moveTo(e0x, e0y);
              B.texture.lineTo(ax0, ay0);
              B.texture.lineTo(e1x, e1y);
            } else {
              const eaves = ax === 0 ? [[p0x, p0y, p1x, p1y], [p3x, p3y, p2x, p2y]] : [[p0x, p0y, p3x, p3y], [p1x, p1y, p2x, p2y]];
              for (const [ex, ey, fx, fy] of eaves) {
                B.texture.moveTo(ex + (m0x - ex) * f, ey + (m0y - ey) * f);
                B.texture.lineTo(fx + (m1x - fx) * f, fy + (m1y - fy) * f);
              }
            }
          }
          if (this.wood && rt !== ROOF.tower) {
            const e = Math.max(0.4, this.sk.params.eave * 0.8), cx = (p0x + p2x) / 2, cy = (p0y + p2y) / 2;
            const ins = (x, y) => {
              const dx = cx - x, dy = cy - y, L = Math.hypot(dx, dy) || 1;
              return [x + dx / L * e * 1.41, y + dy / L * e * 1.41];
            };
            const a = ins(p0x, p0y), b2 = ins(p1x, p1y), c2 = ins(p2x, p2y), d2 = ins(p3x, p3y);
            polyPath(B.eaves, [a[0], a[1], b2[0], b2[1], c2[0], c2[1], d2[0], d2[1]]);
          }
        } else if (rt === ROOF.flat) {
          polyPath(roof(color, 1), q);
          const cx = (p0x + p2x) / 2, cy = (p0y + p2y) / 2, wl = this.sk.params.wall * (this.wood ? 0.8 : 1.1) + 0.2;
          const ins = (x, y) => {
            const dx = cx - x, dy = cy - y, L = Math.hypot(dx, dy) || 1;
            return [x + dx / L * wl * 1.41, y + dy / L * wl * 1.41];
          };
          const a = ins(p0x, p0y), b2 = ins(p1x, p1y), c2 = ins(p2x, p2y), d2 = ins(p3x, p3y);
          polyPath(B.parapet, [a[0], a[1], b2[0], b2[1], c2[0], c2[1], d2[0], d2[1]]);
          const sz = Math.min(Math.hypot(p1x - p0x, p1y - p0y), Math.hypot(p3x - p0x, p3y - p0y));
          if (sz > 5 && (k * 7 + d.id) % 3 === 0) {
            const s2 = Math.min(1.6, sz * 0.15), hx = p0x + (p2x - p0x) * 0.75, hy = p0y + (p2y - p0y) * 0.75;
            polyPath(B.flat, [hx - s2, hy - s2, hx + s2, hy - s2, hx + s2, hy + s2, hx - s2, hy + s2]);
          }
          if (this.wood && sz > 5) {
            for (let t = 1; t < 4; t++) {
              const f = t / 4;
              B.texture.moveTo(a[0] + (b2[0] - a[0]) * f, a[1] + (b2[1] - a[1]) * f);
              B.texture.lineTo(d2[0] + (c2[0] - d2[0]) * f, d2[1] + (c2[1] - d2[1]) * f);
            }
          }
        } else if (rt === ROOF.dome) {
          const cx = (p0x + p2x) / 2, cy = (p0y + p2y) / 2, r = Math.min(Math.hypot(p1x - p0x, p1y - p0y), Math.hypot(p3x - p0x, p3y - p0y)) * 0.48;
          B.domes.push({ x: cx, y: cy, r, tone });
        } else if (rt === ROOF.shed) {
          polyPath(roof(color, 1.08), q);
          const L = Math.hypot(p1x - p0x, p1y - p0y), n = Math.max(2, Math.round(L / 2.6));
          for (let t = 0; t <= n; t++) {
            const f = t / n, x = p3x + (p2x - p3x) * f, y = p3y + (p2y - p3y) * f;
            B.posts.moveTo(x + 0.22, y);
            B.posts.arc(x, y, 0.22, 0, 6.2832);
          }
        }
      }
      for (let k = 0; k < d.lotOff.length; k++) {
        const a = d.lotOff[k] * 2, z = k + 1 < d.lotOff.length ? d.lotOff[k + 1] * 2 : d.lots.length, kind = d.lotKind[k];
        if (kind === 4) {
          B.plaza = B.plaza || new Path2D();
          polyPath(B.plaza, d.lots, a, z - a);
          continue;
        }
        if (kind === 5) {
          B.civic = B.civic || new Path2D();
          polyPath(B.civic, d.lots, a, z - a);
          continue;
        }
        if (kind === 2) {
          let p = B.yards.get("g");
          if (!p) B.yards.set("g", p = new Path2D());
          polyPath(p, d.lots, a, z - a);
        }
        polyPath(B.lots, d.lots, a, z - a);
      }
      for (let k = 0; k < d.yardKind.length; k++) {
        const key = "y" + d.yardKind[k];
        let p = B.yards.get(key);
        if (!p) B.yards.set(key, p = new Path2D());
        polyPath(p, d.yards, k * 8, 8);
        if (d.yardKind[k] === 0) furrows(B.texture, d.yards, k * 8, 2);
      }
      for (let i = 0; i < d.walls.length; i += 4) {
        B.walls.moveTo(d.walls[i], d.walls[i + 1]);
        B.walls.lineTo(d.walls[i + 2], d.walls[i + 3]);
      }
      for (let i = 0; i < d.doors.length; i += 4) {
        const x = d.doors[i], y = d.doors[i + 1], a = d.doors[i + 2], w = d.doors[i + 3], ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux;
        polyPath(B.doors, [x - ux * w / 2, y - uy * w / 2, x + ux * w / 2, y + uy * w / 2, x + ux * w / 2 + vx * 0.7, y + uy * w / 2 + vy * 0.7, x - ux * w / 2 + vx * 0.7, y - uy * w / 2 + vy * 0.7]);
      }
      for (let i = 0; i < d.trees.length; i += 3) {
        const x = d.trees[i], y = d.trees[i + 1], r = d.trees[i + 2];
        drawCanopy(B.trees, x, y, r, this.sk.landscape.canopy);
        B.treeShadow.moveTo(x + r * 1.5, y + r * 0.5);
        B.treeShadow.arc(x + r * 0.5, y + r * 0.5, r, 0, 6.2832);
      }
      for (let i = 0; i < d.lanes.length; i += 5) {
        B.lanes.moveTo(d.lanes[i], d.lanes[i + 1]);
        B.lanes.lineTo(d.lanes[i + 2], d.lanes[i + 3]);
        B.laneW = d.lanes[i + 4];
      }
      for (let i = 0; i < d.stalls.length; i += 8) polyPath(B.stalls, d.stalls, i, 8);
      this.blocks.set(d.id, B);
    }
    visibleIds(cam2, margin = 0) {
      const hw = cam2.w / 2 / cam2.s * (1 + margin), hh = cam2.h / 2 / cam2.s * (1 + margin), out = [];
      this.bgrid.query(cam2.cx - hw, cam2.cy - hh, cam2.cx + hw, cam2.cy + hh, out, null, 0);
      return [...new Set(out)];
    }
    draw(cam2) {
      const t0 = performance.now(), c = this.ctx, sk = this.sk, P2 = this.P, cv = this.canvas;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.fillStyle = "#d9d3b8";
      c.fillRect(0, 0, cv.width, cv.height);
      if (!sk) return;
      const s = cam2.s, k = cam2.dpr * s, px = 1 / s;
      c.setTransform(k, 0, 0, k, cam2.dpr * (cam2.w / 2 - cam2.cx * s), cam2.dpr * (cam2.h / 2 - cam2.cy * s));
      const H = sk.half;
      c.save();
      c.clip(P2.mapFrame);
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = "high";
      c.drawImage(this.img, -H, -H, 2 * H, 2 * H);
      c.lineJoin = "round";
      c.lineCap = "round";
      const far = s < 0.33, near = s >= 1, close2 = s >= 3;
      c.strokeStyle = "rgba(120,98,62,.30)";
      c.lineWidth = Math.max(0.6 * px, 0.8);
      c.stroke(P2.cMinor);
      c.strokeStyle = "rgba(112,88,52,.45)";
      c.lineWidth = Math.max(1.1 * px, 1.4);
      c.stroke(P2.cMajor);
      const FP = this.fieldPal || FIELD;
      const visibleRural = visibleRuralPaths(P2.rural, cam2);
      FP.forEach((col, i) => {
        c.fillStyle = col;
        for (const tile of visibleRural) if (tile.fields[i]) c.fill(tile.fields[i]);
      });
      if (s > 0.3) {
        c.strokeStyle = "rgba(110,100,50,.26)";
        c.lineWidth = Math.max(0.45 * px, 0.5);
        for (const tile of visibleRural) if (tile.furrow) c.stroke(tile.furrow);
      }
      c.strokeStyle = this.culture === "east" ? "rgba(214,206,160,.55)" : "rgba(196,186,130,.5)";
      c.lineWidth = Math.max(0.5 * px, this.culture === "east" ? 0.9 : 0.7);
      if (s > 0.12) FP.forEach((_, i) => {
        for (const tile of visibleRural) if (tile.fields[i]) c.stroke(tile.fields[i]);
      });
      c.strokeStyle = "rgba(96,118,64,.7)";
      c.lineWidth = Math.max(1 * px, 1.6);
      for (const tile of visibleRural) if (tile.hedges) c.stroke(tile.hedges);
      if (s > 0.25) {
        c.strokeStyle = "rgba(70,104,72,.55)";
        c.lineWidth = Math.max(0.6 * px, 0.6);
        for (const tile of visibleRural) if (tile.wet) c.stroke(tile.wet);
      }
      const FT = P2.fort;
      if (!DBG.includes("notrees")) {
        c.fillStyle = "rgba(40,46,24,.28)";
        for (const tile of visibleRural) if (tile.treeSh) c.fill(tile.treeSh);
        c.fillStyle = this.groundArt.wood;
        for (const tile of visibleRural) if (tile.trees) c.fill(tile.trees);
        c.strokeStyle = "rgba(38,52,26,.65)";
        c.lineWidth = Math.max(0.5, 0.4 * px);
        for (const tile of visibleRural) if (tile.trees) c.stroke(tile.trees);
        if (s > 0.3) {
          c.globalAlpha = 0.55;
          c.fillStyle = this.groundArt.leaf;
          for (const tile of visibleRural) if (tile.treeHi) c.fill(tile.treeHi);
          c.globalAlpha = 1;
        }
      }
      if (this.shadeImg && !DBG.includes("noshade")) c.drawImage(this.shadeImg, -H, -H, 2 * H, 2 * H);
      const pal = this.palette || PAL[this.culture][this.wood ? "wood" : "stone"];
      if (FT) {
        c.fillStyle = "#c3b789";
        c.fill(FT.estateGround);
      }
      const camp = ["nomad", "primitive", "tribal"].includes(this.sk.city?.regime) || this.sk.params?.fantasy === "sylvan";
      c.fillStyle = this.culture === "mideast" ? "#ddd0b0" : "#cfc49a";
      if (camp) {
        // 营地与部落聚落没有铺满的街坊：只在草地上压一层踩实的浅土色
        c.globalAlpha = 0.38;
        c.fill(P2.blockFill);
        c.globalAlpha = 1;
      } else c.fill(P2.blockFill);
      c.fill(P2.blockCivic);
      c.fillStyle = "#e1d6bb";
      c.fill(P2.blockMarket);
      c.fillStyle = this.groundArt.park;
      c.fill(P2.blockGarden);
      c.fillStyle = this.sk.landscape.zone === "desert" ? "#cfb88e" : "#bdb99d";
      c.fill(P2.bareCourts);
      if (FT) {
        c.fillStyle = "#e2d3ae";
        c.fill(FT.estateLanes);
      }
      const ids = this.visibleIds(cam2, 0.05);
      if (far) {
        pal.concat(SPECIAL).forEach((col, i) => {
          c.fillStyle = col;
          c.fill(P2.mass[i]);
        });
        c.strokeStyle = "rgba(70,40,28,.35)";
        c.lineWidth = 0.8;
        P2.mass.forEach((p) => c.stroke(p));
        if (P2.mass.civic) {
          c.fillStyle = shade(pal[1], 0.85);
          c.fill(P2.mass.civic);
        }
      } else {
        c.save();
        const ph = new Path2D();
        let any = false;
        for (const id of ids) if (!this.blocks.has(id)) {
          polyPath(ph, sk.blocks[id].poly);
          any = true;
        }
        if (any) {
          c.clip(ph);
          pal.concat(SPECIAL).forEach((col, i) => {
            c.fillStyle = col;
            c.globalAlpha = 0.85;
            c.fill(P2.mass[i]);
          });
          c.globalAlpha = 1;
        }
        c.restore();
      }
      let vb = 0, vbl = 0;
      {
        const list = [];
        for (const id of ids) {
          const B = this.blocks.get(id);
          if (B && (!far || sk.blocks[id].landmarkDetail)) {
            list.push(B);
            vb += B.d.buildings;
            vbl++;
          }
        }
        for (const B of list) {
          if (B.plaza) {
            c.fillStyle = "#e4d8bd";
            c.fill(B.plaza);
          }
          if (B.civic) {
            c.fillStyle = this.culture === "east" ? "#d9cfb2" : "#cfc6a4";
            c.fill(B.civic);
          }
        }
        for (const B of list) for (const [key, p] of B.yards) {
          if (B.civicArt && ["y4", "y5", "y6", "y7"].includes(key)) continue;
          const planted = key === "g" || key === "y0" || key === "y2" || key === "y6";
          c.fillStyle = planted && B.bareCourt ? sk.landscape.zone === "desert" ? "#cfb88e" : "#bdb99d" : key === "g" || key === "y6" ? this.groundArt.park : YARD[+key.slice(1)] || YARD[0];
          c.fill(p);
        }
        for (const B of list) if (B.civicArt) TownCivicArt.ground(c, B.civicArt, s, this.culture, B.bareCourt);
        if (near) {
          c.strokeStyle = "rgba(96,110,52,.45)";
          c.lineWidth = Math.max(0.12, 0.5 * px);
          for (const B of list) c.stroke(B.texture);
        }
        if (far || s > 0.6) {
          if (this.sk.params.yardWall === "wall") {
            c.strokeStyle = "rgba(96,82,66,.85)";
            c.lineWidth = far ? 1.1 : Math.max(0.55, 0.8 * px);
            c.setLineDash([]);
          } else {
            c.strokeStyle = "rgba(110,84,52,.7)";
            c.lineWidth = far ? 0.85 : Math.max(0.16, 0.6 * px);
            c.setLineDash([1.1, 0.7]);
          }
          for (const B of list) c.stroke(B.walls);
          c.setLineDash([]);
        }
        for (const B of list) {
          c.fillStyle = "#d8b378";
          c.fill(B.stalls);
        }
        if (near) {
          c.strokeStyle = "rgba(160,110,60,.8)";
          c.lineWidth = 0.25;
          for (const B of list) c.stroke(B.stalls);
        }
        c.strokeStyle = "#ddd0b2";
        for (const B of list) {
          c.lineWidth = Math.max(B.laneW, 1.2 * px);
          c.stroke(B.lanes);
        }
        for (const B of list) {
          c.fillStyle = "rgba(40,36,24,.22)";
          c.fill(B.treeShadow);
        }
        for (const B of list) {
          c.fillStyle = "rgba(48,34,22,.30)";
          c.fill(B.shadow);
        }
        for (const B of list) {
          c.fillStyle = this.groundArt.wood;
          c.fill(B.trees);
        }
        for (const B of list) {
          for (const [key, p] of B.roofs) {
            const [col, kk] = key.split("|");
            c.fillStyle = shade(col, +kk);
            c.fill(p);
          }
          for (const dm of B.domes) {
            if (dm.kind) {
              paintRoundHouse(c, dm, px);
              continue;
            }
            const col = dm.tone >= 6 ? SPECIAL[dm.tone - 6] : dm.tone === 5 ? "#7fa2a3" : "#ebe4d2";
            c.fillStyle = shade(col, 0.82);
            c.beginPath();
            c.arc(dm.x, dm.y, dm.r, 0, 6.2832);
            c.fill();
            c.fillStyle = shade(col, 1.12);
            c.beginPath();
            c.arc(dm.x - dm.r * 0.25, dm.y - dm.r * 0.25, dm.r * 0.55, 0, 6.2832);
            c.fill();
          }
        }
        c.strokeStyle = "rgba(60,36,26,.55)";
        c.lineWidth = Math.min(1.6, Math.max(0.15, 0.7 * px));
        for (const B of list) c.stroke(B.ridges);
        if (this.culture === "mideast") {
          c.strokeStyle = "rgba(120,98,70,.55)";
          c.lineWidth = Math.max(0.15, 0.5 * px);
          for (const B of list) c.stroke(B.parapet);
          c.fillStyle = "rgba(150,126,92,.6)";
          for (const B of list) c.fill(B.flat);
        }
        if (near && this.wood) {
          c.strokeStyle = "rgba(255,240,210,.35)";
          c.lineWidth = Math.max(0.12, 0.45 * px);
          for (const B of list) c.stroke(B.eaves);
        }
        c.strokeStyle = this.wood ? "rgba(70,46,30,.7)" : "rgba(54,40,34,.9)";
        c.lineWidth = far ? 0.95 : this.wood ? Math.max(0.12, 0.6 * px) : Math.max(this.sk.params.wall * 0.6, 0.8 * px);
        for (const B of list) c.stroke(B.outline);
        if (near) {
          c.fillStyle = "rgba(80,58,38,.9)";
          for (const B of list) c.fill(B.posts);
        }
        if (close2) {
          c.strokeStyle = this.wood ? "rgba(70,50,30,.35)" : "rgba(255,240,220,.22)";
          c.lineWidth = 0.12;
          for (const B of list) c.stroke(B.texture);
          c.fillStyle = this.wood ? "rgba(232,214,170,.95)" : "rgba(46,34,28,.85)";
          for (const B of list) c.fill(B.doors);
        }
        for (const B of list) if (B.civicArt) TownCivicArt.roof(c, B.civicArt, s, B.ridges, B.texture);
      }
      if (FT) {
        c.lineCap = "round";
        c.lineJoin = "round";
        c.strokeStyle = "#b5a47e";
        c.lineWidth = 3.9;
        c.stroke(FT.gardenWalks);
        c.strokeStyle = "#e7dabb";
        c.lineWidth = 3.2;
        c.stroke(FT.gardenWalks);
      }
      if (FT) for (const m of FT.moatDry) {
        c.strokeStyle = "rgba(120,104,70,.55)";
        c.lineWidth = m.w;
        c.stroke(m.p);
        c.strokeStyle = "rgba(160,146,104,.6)";
        c.lineWidth = m.w * 0.55;
        c.stroke(m.p);
      }
      const minW = [2.4 * px, 1.5 * px, far ? 0 : px];
      c.lineCap = "round";
      if (FT?.publicStreetArea) {
        c.save();
        c.clip(FT.publicStreetArea, "evenodd");
      }
      for (const outline2 of [true, false]) {
        // 接街铺面覆盖路缘，再由街面盖住接头末端，门口与大路之间不留横线。
        if (!outline2 && !far) {
          for (const id of ids) {
            const art = this.blocks.get(id)?.civicArt;
            if (art?.streetMouths) TownCivicArt.entrance(c, art, s, this.culture);
          }
        }
        for (const road of P2.roadBands) {
          const min = road.rural ? 2 * px : minW[road.cls];
          if (!min) continue;
          c.lineWidth = Math.max(road.w, min);
          if (outline2) {
            c.strokeStyle = road.rural ? "rgba(150,128,90,.9)" : "rgba(132,112,80,.85)";
            c.lineWidth += road.rural ? 1.2 * px : Math.max(1.4 * px, road.w * 0.18);
          } else c.strokeStyle = road.rural ? "#e2d3ae" : road.cls === 0 ? "#efe4c8" : "#e9ddbf";
          c.stroke(road.path);
        }
      }
      if (FT?.publicStreetArea) c.restore();
      c.strokeStyle = "#d4c99f";
      c.lineWidth = Math.max(6, 4 * px);
      c.stroke(P2.water);
      c.stroke(P2.river);
      c.lineCap = "butt";
      if (FT) for (const m of FT.moatWater) {
        c.lineWidth = m.w + Math.max(3, 2 * px);
        c.stroke(m.p);
      }
      c.strokeStyle = "rgba(52,86,104,.65)";
      c.lineWidth = Math.max(1.6, 1.8 * px);
      c.stroke(P2.water);
      c.stroke(P2.river);
      if (FT) for (const m of FT.moatWater) {
        c.lineWidth = m.w + Math.max(1.3, 1.3 * px);
        c.stroke(m.p);
      }
      c.lineCap = "round";
      P2.creeks.forEach((pp, i) => {
        c.lineWidth = Math.max(P2.creekW[i] + 1.4, 1.5 * px);
        c.stroke(pp);
      });
      // 小河与水濠先画在湖、海、大河水面之下：入水的一截被水面盖住，河口与水面接成一片，岸线也在河口断开
      if (P2.ponds) {
        c.strokeStyle = "rgba(66,92,81,.70)";
        c.lineWidth = Math.max(1.7, 1.7 * px);
        c.stroke(P2.ponds);
      }
      c.fillStyle = c.strokeStyle = "#6795ab";
      c.lineCap = "butt";
      if (FT) for (const m of FT.moatWater) {
        c.lineWidth = m.w;
        c.stroke(m.p);
      }
      c.lineCap = "round";
      P2.creeks.forEach((pp, i) => {
        c.lineWidth = Math.max(P2.creekW[i], 0.9 * px);
        c.stroke(pp);
      });
      if (P2.ponds) {
        c.fillStyle = "#6795ab";
        c.fill(P2.ponds);
        c.save();
        c.clip(P2.ponds);
        c.globalAlpha *= 0.72;
        c.drawImage(this.img, -H, -H, 2 * H, 2 * H);
        c.restore();
      }
      c.fillStyle = c.strokeStyle = "#6795ab";
      c.fill(P2.water, "nonzero");
      c.fill(P2.river, "nonzero");
      if (sk.landscape.archipelago) {
        c.save();
        c.clip(P2.water, "nonzero");
        c.globalAlpha = 0.82;
        c.drawImage(this.img, -H, -H, 2 * H, 2 * H);
        c.restore();
      } else if (P2.openWater && !DBG.includes("noocean")) {
        c.save();
        c.clip(P2.openWater, "nonzero");
        c.globalAlpha = 0.9;
        c.drawImage(this.img, -H, -H, 2 * H, 2 * H);
        c.restore();
      }
      if (P2.mouthDiscs?.length) {
        // 河口、濠口的水色在湖海里晕开一小片，和近岸浅水的颜色过渡开，不留一道硬接缝
        for (const area of [P2.water, P2.ponds]) {
          if (!area) continue;
          c.save();
          c.clip(area, "nonzero");
          for (const [, , , R, x, y] of P2.mouthDiscs) {
            const gr = c.createRadialGradient(x, y, 0, x, y, R);
            gr.addColorStop(0, "rgba(103,149,171,0.8)");
            gr.addColorStop(0.5, "rgba(103,149,171,0.32)");
            gr.addColorStop(1, "rgba(103,149,171,0)");
            c.fillStyle = gr;
            c.beginPath();
            c.arc(x, y, R, 0, Math.PI * 2);
            c.fill();
          }
          c.restore();
        }
        c.fillStyle = c.strokeStyle = "#6795ab";
      }
      if ((P2.shore.length || P2.rock) && !DBG.includes("noshore")) {
        c.save();
        if (P2.openWater) c.clip(P2.openWater, "nonzero");
        if (P2.mouths) c.clip(P2.mouths, "evenodd");
        const ripple = [0.62, 0.36, 0.26, 0.17, 0.11];
        for (let d = P2.shore.length - 1; d >= 0; d--) {
          if (!P2.shore[d] || d >= 3 && s < 0.09) continue;
          c.strokeStyle = `rgba(242,248,244,${ripple[d]})`;
          c.lineWidth = d ? Math.max(0.9 * px, 0.6) : Math.max(1.5 * px, 1.4);
          c.setLineDash(d === 0 ? [] : d === 1 ? [] : [Math.max(10, 9 * px), Math.max(5, 4 * px)]);
          c.stroke(P2.shore[d]);
        }
        c.setLineDash([]);
        if (P2.reef && s > 0.06) {
          c.strokeStyle = "rgba(248,251,247,.7)";
          c.lineWidth = Math.max(1.1 * px, 0.9);
          c.stroke(P2.reef);
        }
        c.restore();
        if (P2.rock && s > 0.07) {
          c.fillStyle = "rgba(246,250,246,.42)";
          c.fill(P2.rockFoam);
          c.fillStyle = "#77705f";
          c.strokeStyle = "#47423a";
          c.lineWidth = Math.max(0.6 * px, 0.35);
          c.fill(P2.rock);
          c.stroke(P2.rock);
          if (s > 0.5) {
            c.fillStyle = "rgba(214,206,186,.55)";
            c.fill(P2.rockLit);
          }
        }
        c.fillStyle = c.strokeStyle = "#6795ab";
      }
      c.lineCap = "round";
      for (const joint of P2.bridgeJoints) {
        const stone = sk.params.bridgeKind === "stone";
        c.beginPath();
        c.arc(joint.x, joint.y, Math.max(joint.w, 2.4 * px) / 2, 0, Math.PI * 2);
        c.strokeStyle = stone ? "#7c6e5c" : "#5d4632";
        c.lineWidth = stone ? 2.4 : 1.2;
        c.stroke();
        c.fillStyle = stone ? "#d7cbb0" : "#a88660";
        c.fill();
      }
      for (const r of P2.bridges) {
        const w = Math.max(r.w, 2.4 * px), stone = sk.params.bridgeKind === "stone";
        c.fillStyle = stone ? "#c8ba9b" : "#aa8c68";
        c.strokeStyle = stone ? "#98856a" : "#74573a";
        c.lineWidth = Math.max(0.55, px * 0.55);
        for (const [x, y, halfWidth, depth] of r.heads) {
          c.save();
          c.translate(x, y);
          c.rotate(r.heading);
          c.beginPath();
          c.rect(-depth, -halfWidth, depth * 2, halfWidth * 2);
          c.fill();
          c.stroke();
          c.restore();
        }
        c.lineCap = "butt";
        c.strokeStyle = stone ? "#7c6e5c" : "#5d4632";
        c.lineWidth = w + (stone ? 2.4 : 1.2);
        line(c, r.pts);
        c.strokeStyle = stone ? "#d7cbb0" : "#a88660";
        c.lineWidth = w;
        line(c, r.pts);
        if (!stone && s > 0.8) {
          c.strokeStyle = "rgba(70,50,30,.6)";
          c.lineWidth = 0.15;
          c.setLineDash([0.25, 0.9]);
          c.lineWidth = w * 0.9;
          line(c, r.pts);
          c.setLineDash([]);
        }
        if (stone && s > 0.5) {
          const dx = r.pts[2] - r.pts[0], dy = r.pts[3] - r.pts[1], L = Math.hypot(dx, dy), n = Math.max(1, Math.round(L / 18));
          c.fillStyle = "#7c6e5c";
          for (let t = 1; t < n; t++) {
            const x = r.pts[0] + dx * t / n, y = r.pts[1] + dy * t / n, nx = -dy / L, ny = dx / L;
            c.beginPath();
            c.moveTo(x + nx * (w / 2 + 2.6), y + ny * (w / 2 + 2.6));
            c.lineTo(x + nx * (w / 2) + dx / L * 1.6, y + ny * (w / 2) + dy / L * 1.6);
            c.lineTo(x + nx * (w / 2) - dx / L * 1.6, y + ny * (w / 2) - dy / L * 1.6);
            c.fill();
            c.beginPath();
            c.moveTo(x - nx * (w / 2 + 2.6), y - ny * (w / 2 + 2.6));
            c.lineTo(x - nx * (w / 2) + dx / L * 1.6, y - ny * (w / 2) + dy / L * 1.6);
            c.lineTo(x - nx * (w / 2) - dx / L * 1.6, y - ny * (w / 2) - dy / L * 1.6);
            c.fill();
          }
        }
        c.lineCap = "round";
      }
      paintHarbor(c, P2.docks, s);
      drawMooredFleet(c, sk.boats, s, P2.moorings);
      if (sk.lights && sk.lights.length) {
        for (let i = 0; i < sk.lights.length; i += 2) {
          const x = sk.lights[i], y = sk.lights[i + 1], r = Math.max(5, 3 * px);
          c.fillStyle = "#e9e1cc";
          c.strokeStyle = "#5a4c3c";
          c.lineWidth = Math.max(0.6, 1 * px);
          c.beginPath();
          c.arc(x, y, r, 0, 6.2832);
          c.fill();
          c.stroke();
          c.fillStyle = "#c8483a";
          c.beginPath();
          c.arc(x, y, r * 0.45, 0, 6.2832);
          c.fill();
        }
      }
      if (FT) {
        const east = this.culture === "east", mid = this.culture === "mideast";
        const { stone, dark, top } = this.fortInk.wall;
        for (const w of FT.walls) {
          const lineCap = c.lineCap;
          if (w.open) c.lineCap = "butt";
          const ww = Math.max(w.w, 2.2 * px), pal2 = w.kind === "palace";
          c.lineJoin = "miter";
          c.strokeStyle = "rgba(40,34,26,.35)";
          c.lineWidth = ww + 2.4 * px;
          c.save();
          c.translate(ww * 0.25, ww * 0.25);
          c.stroke(w.p);
          c.restore();
          c.strokeStyle = pal2 ? "#6e2a22" : dark;
          c.lineWidth = ww + Math.max(1.2 * px, ww * 0.22);
          c.stroke(w.p);
          c.strokeStyle = pal2 ? "#a8483a" : stone;
          c.lineWidth = ww;
          c.stroke(w.p);
          if (s > 0.45 && !pal2) {
            c.strokeStyle = top;
            c.lineWidth = ww * 0.42;
            c.stroke(w.p);
            if (s > 1.1) {
              c.strokeStyle = dark;
              c.lineWidth = Math.max(0.3, ww * 0.06);
              c.setLineDash(this.fortInk.dash.map((k2) => ww * k2));
              c.stroke(w.p);
              c.setLineDash([]);
            }
          }
          c.lineJoin = "round";
          c.lineCap = lineCap;
        }
        if (s > 0.38) {
          c.fillStyle = top;
          c.strokeStyle = dark;
          c.lineWidth = Math.max(0.42, px * 0.55);
          c.fill(FT.wallSteps);
          c.stroke(FT.wallSteps);
        }
        c.strokeStyle = dark;
        c.lineWidth = Math.max(east ? 6 : 3, 2 * px);
        c.lineJoin = "miter";
        c.stroke(FT.barb);
        c.strokeStyle = stone;
        c.lineWidth = Math.max(east ? 4.5 : 2, 1.4 * px);
        c.stroke(FT.barb);
        c.lineJoin = "round";
        c.fillStyle = stone;
        c.strokeStyle = dark;
        c.lineWidth = Math.max(0.65 * px, sk.fort.wallW * 0.16);
        c.stroke(FT.waterSpan);
        c.lineWidth = Math.max(0.8, px);
        for (const tp of [FT.towers, FT.towerRound, FT.keep, FT.water]) {
          c.fill(tp);
          c.stroke(tp);
        }
        c.strokeStyle = "#e2d3ae";
        c.lineWidth = Math.max(3.2, px);
        c.stroke(FT.seatAccess);
        paintGatehouses(c, FT.gatehouses, s, this.fortInk);
        c.fillStyle = east ? "#7a3b2e" : "#8a5a44";
        c.fill(FT.drum);
        c.strokeStyle = "rgba(40,20,14,.8)";
        c.stroke(FT.drum);
        c.stroke(FT.drumRidge);
      }
      c.restore();
      c.setTransform(cam2.dpr, 0, 0, cam2.dpr, 0, 0);
      const font = '"Songti SC","Noto Serif SC","SimSun",serif';
      const boxes = [];
      const free = (x0, y0, x1, y1) => {
        for (const b of boxes) if (x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]) return false;
        boxes.push([x0, y0, x1, y1]);
        return true;
      };
      const hits = this.labelHits = [];
      const shown = (l) => l.kind === "city" && this.cityName ? this.cityName : this.labelNames[l.kind + "|" + l.text] || l.text;
      for (const l of sk.labels) {
        if (!this.showLandmarkLabels && (l.kind === "landmark" || l.kind === "seat-room")) continue;
        if (l.kind === "street" || l.kind === "seat-room" && s < 0.85) continue;
        const sx = cam2.w / 2 + (l.x - cam2.cx) * s, sy = cam2.h / 2 + (l.y - cam2.cy) * s;
        if (sx < -100 || sy < -40 || sx > cam2.w + 100 || sy > cam2.h + 40) continue;
        const big = l.kind === "city", size = big ? Math.max(18, Math.min(30, 16 + s * 10)) : l.kind === "river" ? 14 : l.kind === "gate" || l.kind === "landmark" ? 12 : 13;
        const district = l.role === "daughter-city";
        if (!big && !l.seat && !district && s < 0.2) continue;
        if (l.kind === "landmark" && !l.seat && !district && s < 0.45 || l.kind === "gate" && s < 0.3) continue;
        c.font = `${big ? 700 : 500} ${l.kind === "seat-room" ? 11 : size}px ${font}`;
        const text = shown(l), tw = c.measureText(text).width;
        if (district && l.len * s < tw + 8) continue;
        if ((district || l.kind === "seat-room") && !free(sx - tw / 2 - 4, sy - 8, sx + tw / 2 + 4, sy + 8)) continue;
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.lineWidth = big ? 5 : 3.5;
        c.strokeStyle = "rgba(250,244,226,.92)";
        c.strokeText(text, sx, sy);
        c.fillStyle = l.kind === "river" ? "#2f5f7a" : big ? "#5a2a1a" : "#5a4630";
        if (!district && l.kind !== "seat-room") free(sx - tw / 2 - 2, sy - size / 2 - 2, sx + tw / 2 + 2, sy + size / 2 + 2);
        c.fillText(text, sx, sy);
        hits.push({ l, text, x0: sx - tw / 2 - 3, y0: sy - size / 2 - 3, x1: sx + tw / 2 + 3, y1: sy + size / 2 + 3 });
      }
      if (s >= 0.42) for (const l of sk.labels) {
        if (l.kind !== "street") continue;
        const sx = cam2.w / 2 + (l.x - cam2.cx) * s, sy = cam2.h / 2 + (l.y - cam2.cy) * s;
        if (sx < -100 || sy < -40 || sx > cam2.w + 100 || sy > cam2.h + 40) continue;
        const size = l.cls === 0 ? 12 : 11;
        c.font = `500 ${size}px ${font}`;
        const text = shown(l), tw = c.measureText(text).width;
        if (tw > l.len * s * 0.7) continue;
        const ca = Math.abs(Math.cos(l.ang)), sa = Math.abs(Math.sin(l.ang)), hw = (tw * ca + size * sa) / 2 + 2, hh = (tw * sa + size * ca) / 2 + 2;
        if (!free(sx - hw, sy - hh, sx + hw, sy + hh)) continue;
        hits.push({ l, text, x0: sx - hw, y0: sy - hh, x1: sx + hw, y1: sy + hh, ang: l.ang, cx: sx, cy: sy, tw, size });
        c.save();
        c.translate(sx, sy);
        c.rotate(l.ang);
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.lineWidth = 3;
        c.strokeStyle = "rgba(246,238,214,.9)";
        c.strokeText(text, 0, 0);
        c.fillStyle = "#6b5236";
        c.fillText(text, 0, 0);
        c.restore();
      }
      this.visibleBuildings = vb;
      this.visibleBlocks = vbl;
      this.lastFrame = performance.now() - t0;
    }
  };
  function line(c, p) {
    c.beginPath();
    c.moveTo(p[0], p[1]);
    c.lineTo(p[2], p[3]);
    c.stroke();
  }
  function ribbon(path, r) {
    const n = r.length / 3;
    if (n < 2) return;
    const L = [], R = [];
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), tx = r[b * 3] - r[a * 3], ty = r[b * 3 + 1] - r[a * 3 + 1], tl = Math.hypot(tx, ty) || 1, w = r[i * 3 + 2] / 2;
      L.push(r[i * 3] - ty / tl * w, r[i * 3 + 1] + tx / tl * w);
      R.push(r[i * 3] + ty / tl * w, r[i * 3 + 1] - tx / tl * w);
    }
    path.moveTo(L[0], L[1]);
    for (let i = 2; i < L.length; i += 2) path.lineTo(L[i], L[i + 1]);
    for (let i = R.length - 2; i >= 0; i -= 2) path.lineTo(R[i], R[i + 1]);
    path.closePath();
  }
  function furrows(path, q, o, kind) {
    const ax = q[o], ay = q[o + 1], bx = q[o + 2], by = q[o + 3], cx = q[o + 4], cy = q[o + 5], dx = q[o + 6], dy = q[o + 7];
    const l1 = Math.hypot(bx - ax, by - ay), l2 = Math.hypot(dx - ax, dy - ay);
    const along = l1 >= l2, n = Math.min(18, Math.max(2, Math.round((along ? l2 : l1) / (kind === 2 ? 1.2 : 6))));
    if (kind === 0) return;
    for (let t = 1; t < n; t++) {
      const f = t / n;
      if (along) {
        path.moveTo(ax + (dx - ax) * f, ay + (dy - ay) * f);
        path.lineTo(bx + (cx - bx) * f, by + (cy - by) * f);
      } else {
        path.moveTo(ax + (bx - ax) * f, ay + (by - ay) * f);
        path.lineTo(dx + (cx - dx) * f, dy + (cy - dy) * f);
      }
    }
  }

  // 星球推演 · 城市生成器源码/src/city-bounds.js
  function cityBounds(sk) {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    const include = (x, y) => {
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    };
    const includePath = (pts) => {
      for (let i = 0; i < pts.length; i += 2) include(pts[i], pts[i + 1]);
    };
    const includeBlock = (b) => {
      include(b.bbox[0], b.bbox[1]);
      include(b.bbox[2], b.bbox[3]);
    };
    for (const b of sk.blocks) if (!b.village) includeBlock(b);
    for (const w of sk.fort?.walls || []) includePath(w.pts);
    for (const dock of sk.docks) includePath(dock.poly);
    if (!Number.isFinite(left)) include(sk.center[0], sk.center[1]);
    const reach = Math.max(40, Math.min(right - left, bottom - top) * 0.08);
    const core = [left - reach, top - reach, right + reach, bottom + reach];
    for (const b of sk.blocks) {
      if (!b.suburb) continue;
      const [l, t, r, d] = b.bbox;
      if (l >= core[0] && t >= core[1] && r <= core[2] && d <= core[3]) includeBlock(b);
    }
    return {
      cx: (left + right) / 2,
      cy: (top + bottom) / 2,
      width: Math.max(120, right - left),
      height: Math.max(120, bottom - top)
    };
  }
  function cityFitScale(bounds, w, h) {
    return 0.88 * Math.min(w / bounds.width, h / bounds.height);
  }

  // 星球推演 · 城市生成器源码/src/city-landscape.js
  var coverNames = { ice: "\u51B0\u539F", tundra: "\u82D4\u539F", taiga: "\u9488\u53F6\u6797", grassland: "\u8349\u539F", deciduous: "\u6E29\u5E26\u6797\u5730", temperateRainforest: "\u6E29\u5E26\u96E8\u6797", scrub: "\u5730\u4E2D\u6D77\u704C\u4E1B", desert: "\u8352\u6F20", savanna: "\u7A00\u6811\u8349\u539F", monsoon: "\u70ED\u5E26\u5B63\u96E8\u6797", rainforest: "\u70ED\u5E26\u96E8\u6797", alpine: "\u9AD8\u5C71\u8349\u7538\u4E0E\u88F8\u5CA9" };
  function landscapeLabel(profile, terrain) {
    const ground = profile.oasis ? "\u7EFF\u6D32" : coverNames[profile.cover];
    const shape2 = profile.archipelago ? "\u7FA4\u5C9B" : { plain: "\u5E73\u539F", river: "\u6CB3\u5CB8", hill: "\u4E18\u9675", valley: "\u6CB3\u8C37", mountain: "\u5C71\u5730", pass: "\u5C71\u53E3", estuary: "\u6D77\u5CB8" }[terrain];
    return [ground, shape2, profile.wetland ? "\u6E7F\u5730" : ""].filter(Boolean).join(" \xB7 ");
  }

  // 星球推演 · 城市生成器源码/src/building-traditions.js
  var P = (row, L, court, detached) => ({ row, L, court, detached });
  var TRADITIONS = {
    // —— 三个基础键：自身也对应真实世界库 ——
    east: {
      label: "\u534E\u5317\u5408\u9662\u574A\u5E02",
      family: "east",
      preferredPlan: "axial",
      params: {}
    },
    west: {
      label: "\u897F\u6B27\u65E5\u8033\u66FC\u8857\u9547",
      family: "west",
      preferredPlan: "radial",
      params: {}
    },
    mideast: {
      label: "\u963F\u62C9\u4F2F\u7EFF\u6D32\u8857\u5DF7",
      family: "mideast",
      preferredPlan: "maze",
      params: {}
    },
    // —— 东亚 ——
    jiangnan: {
      label: "\u6C5F\u5357\u6C34\u4E61\u8857\u6CB3",
      family: "east",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.55,
        radialWeight: 0.15,
        cardinal: 0.35,
        jitter: 0.34,
        blockLen: 132,
        blockDepth: 58,
        branchProb: 0.8,
        continueProb: 0.92,
        deadEndLanes: 0.3,
        lotFront: 9,
        lotDepth: 34,
        coverage: 0.62,
        plans: P(0.55, 0.12, 0.28, 0.05),
        roof: "gable",
        ridgeAcross: 0.7,
        fieldKind: "paddy",
        wStreet: 5,
        wLane: 2.6
      }
    },
    shancheng: {
      label: "\u897F\u5357\u5C71\u57CE\u68AF\u8857",
      family: "east",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.25,
        radialWeight: 0.2,
        cardinal: 0.15,
        jitter: 0.5,
        blockLen: 86,
        blockDepth: 54,
        branchProb: 0.7,
        continueProb: 0.75,
        deadEndLanes: 0.4,
        lotFront: 11,
        lotDepth: 18,
        coverage: 0.58,
        plans: P(0.3, 0.3, 0.25, 0.15),
        roof: "hip",
        ridgeAcross: 0.3,
        fieldKind: "paddy",
        wStreet: 4.6,
        wLane: 2.6
      }
    },
    japanese: {
      label: "\u65E5\u672C\u753A\u5C4B\u57CE\u4E0B\u753A",
      family: "east",
      preferredPlan: "grid",
      params: {
        gridWeight: 0.95,
        radialWeight: 0.05,
        cardinal: 0.55,
        jitter: 0.2,
        blockLen: 120,
        blockDepth: 60,
        branchProb: 0.85,
        continueProb: 0.88,
        deadEndLanes: 0.25,
        lotFront: 7,
        lotDepth: 28,
        coverage: 0.6,
        plans: P(0.62, 0.18, 0.05, 0.15),
        roof: "gable",
        ridgeAcross: 0.15,
        fieldKind: "paddy",
        wStreet: 5.5,
        wLane: 2.8
      }
    },
    korean: {
      label: "\u671D\u9C9C\u97E9\u5C4B\u6751\u843D",
      family: "east",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.3,
        radialWeight: 0.15,
        cardinal: 0.3,
        jitter: 0.42,
        blockLen: 98,
        blockDepth: 78,
        branchProb: 0.75,
        continueProb: 0.78,
        deadEndLanes: 0.35,
        lotFront: 18,
        lotDepth: 24,
        coverage: 0.42,
        plans: P(0.08, 0.45, 0.32, 0.15),
        roof: "hip",
        ridgeAcross: 0.1,
        fieldKind: "paddy",
        wStreet: 5,
        wLane: 3
      }
    },
    steppe: {
      label: "\u8349\u539F\u8425\u9547",
      family: "east",
      preferredPlan: "radial",
      params: {
        gridWeight: 0.3,
        radialWeight: 0.6,
        cardinal: 0.4,
        jitter: 0.45,
        blockLen: 140,
        blockDepth: 110,
        branchProb: 0.5,
        continueProb: 0.7,
        deadEndLanes: 0.1,
        lotFront: 22,
        lotDepth: 22,
        coverage: 0.22,
        plans: P(0.05, 0.05, 0.15, 0.75),
        roof: "hip",
        ridgeAcross: 0,
        fieldKind: "strip",
        wStreet: 9,
        wLane: 5
      }
    },
    // —— 欧洲 ——
    mediterranean: {
      label: "\u5730\u4E2D\u6D77\u7F57\u66FC\u57CE\u9547",
      family: "west",
      preferredPlan: "grid",
      params: {
        gridWeight: 0.8,
        radialWeight: 0.35,
        cardinal: 0.3,
        jitter: 0.3,
        blockLen: 78,
        blockDepth: 62,
        branchProb: 0.8,
        continueProb: 0.82,
        deadEndLanes: 0.2,
        lotFront: 10,
        lotDepth: 20,
        coverage: 0.7,
        plans: P(0.48, 0.12, 0.34, 0.06),
        roof: "hip",
        ridgeAcross: 0.5,
        fieldKind: "orchard",
        wStreet: 5,
        wLane: 2.8
      }
    },
    slavic: {
      label: "\u65AF\u62C9\u592B\u8857\u6751\u4E0E\u6728\u57CE",
      family: "west",
      preferredPlan: "radial",
      params: {
        gridWeight: 0.3,
        radialWeight: 0.8,
        cardinal: 0.05,
        jitter: 0.3,
        blockLen: 120,
        blockDepth: 88,
        branchProb: 0.6,
        continueProb: 0.88,
        deadEndLanes: 0.05,
        lotFront: 16,
        lotDepth: 42,
        coverage: 0.34,
        plans: P(0.12, 0.38, 0.1, 0.4),
        roof: "gable",
        ridgeAcross: 0.85,
        fieldKind: "strip",
        wStreet: 8,
        wLane: 3.6
      }
    },
    celtic: {
      label: "\u51EF\u5C14\u7279\u6563\u5C45\u4E0E\u56F4\u573A",
      family: "west",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.1,
        radialWeight: 0.5,
        cardinal: 0,
        jitter: 0.5,
        blockLen: 110,
        blockDepth: 90,
        branchProb: 0.5,
        continueProb: 0.68,
        deadEndLanes: 0.2,
        lotFront: 18,
        lotDepth: 30,
        coverage: 0.28,
        plans: P(0.2, 0.15, 0.1, 0.55),
        roof: "gable",
        ridgeAcross: 0.2,
        fieldKind: "strip",
        wStreet: 5,
        wLane: 3
      }
    },
    boreal: {
      label: "\u5317\u65B9\u6797\u5730\u519C\u5E84",
      family: "west",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.15,
        radialWeight: 0.3,
        cardinal: 0,
        jitter: 0.45,
        blockLen: 130,
        blockDepth: 100,
        branchProb: 0.5,
        continueProb: 0.75,
        deadEndLanes: 0.25,
        lotFront: 24,
        lotDepth: 30,
        coverage: 0.3,
        plans: P(0.05, 0.25, 0.4, 0.3),
        roof: "gable",
        ridgeAcross: 0.4,
        fieldKind: "strip",
        wStreet: 6,
        wLane: 3.4
      }
    },
    fjord: {
      label: "\u5317\u5883\u5CE1\u6E7E\u6E14\u6E2F",
      family: "west",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.2,
        radialWeight: 0.25,
        cardinal: 0,
        jitter: 0.36,
        blockLen: 125,
        blockDepth: 48,
        branchProb: 0.55,
        continueProb: 0.9,
        deadEndLanes: 0.3,
        lotFront: 9,
        lotDepth: 22,
        coverage: 0.5,
        plans: P(0.5, 0.1, 0.05, 0.35),
        roof: "gable",
        ridgeAcross: 0.8,
        fieldKind: "strip",
        wStreet: 5.5,
        wLane: 3
      }
    },
    arctic: {
      label: "\u5317\u6781\u6D77\u5CB8\u51AC\u5C45",
      family: "west",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.15,
        radialWeight: 0.2,
        cardinal: 0,
        jitter: 0.5,
        blockLen: 100,
        blockDepth: 70,
        branchProb: 0.45,
        continueProb: 0.7,
        deadEndLanes: 0.1,
        lotFront: 14,
        lotDepth: 14,
        coverage: 0.25,
        plans: P(0.1, 0.05, 0, 0.85),
        roof: "flat",
        ridgeAcross: 0,
        fieldKind: "strip",
        wStreet: 6,
        wLane: 4
      }
    },
    // —— 西亚、南亚、印度洋 ——
    iranian: {
      label: "\u4F0A\u6717\u9AD8\u539F\u9662\u5B85",
      family: "mideast",
      preferredPlan: "maze",
      params: {
        gridWeight: 0.25,
        radialWeight: 0.35,
        cardinal: 0.25,
        jitter: 0.48,
        blockLen: 96,
        blockDepth: 86,
        branchProb: 0.65,
        continueProb: 0.72,
        deadEndLanes: 0.75,
        lotFront: 16,
        lotDepth: 20,
        coverage: 0.66,
        plans: P(0.06, 0.1, 0.8, 0.04),
        roof: "flat",
        ridgeAcross: 0,
        fieldKind: "orchard",
        wStreet: 5.4,
        wLane: 2.8
      }
    },
    southasian: {
      label: "\u5357\u4E9A\u8857\u533A\u4E0E\u54C8\u7EF4\u5229",
      family: "mideast",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.45,
        radialWeight: 0.3,
        cardinal: 0.4,
        jitter: 0.38,
        blockLen: 100,
        blockDepth: 70,
        branchProb: 0.75,
        continueProb: 0.75,
        deadEndLanes: 0.55,
        lotFront: 10,
        lotDepth: 22,
        coverage: 0.68,
        plans: P(0.42, 0.1, 0.43, 0.05),
        roof: "flat",
        ridgeAcross: 0,
        fieldKind: "paddy",
        wStreet: 5.6,
        wLane: 2.6
      }
    },
    swahili: {
      label: "\u4E1C\u975E\u6D77\u5CB8\u77F3\u57CE",
      family: "mideast",
      preferredPlan: "maze",
      params: {
        gridWeight: 0.2,
        radialWeight: 0.3,
        cardinal: 0.1,
        jitter: 0.5,
        blockLen: 70,
        blockDepth: 60,
        branchProb: 0.7,
        continueProb: 0.72,
        deadEndLanes: 0.6,
        lotFront: 11,
        lotDepth: 16,
        coverage: 0.74,
        plans: P(0.3, 0.1, 0.5, 0.1),
        roof: "flat",
        ridgeAcross: 0,
        fieldKind: "orchard",
        wStreet: 4,
        wLane: 2.2
      }
    },
    archipelago: {
      label: "\u7FA4\u5C9B\u6EE8\u6C34\u6751\u9547",
      family: "east",
      preferredPlan: "organic",
      params: {
        gridWeight: 0.15,
        radialWeight: 0.2,
        cardinal: 0.05,
        jitter: 0.45,
        blockLen: 115,
        blockDepth: 70,
        branchProb: 0.55,
        continueProb: 0.82,
        deadEndLanes: 0.2,
        lotFront: 15,
        lotDepth: 20,
        coverage: 0.3,
        plans: P(0.08, 0.05, 0.02, 0.85),
        roof: "gable",
        ridgeAcross: 0.6,
        fieldKind: "paddy",
        wStreet: 4.6,
        wLane: 3
      }
    },
    // —— 幻想城市风格 ——
    sylvan: {
      label: "\u7CBE\u7075\u6797\u57CE",
      family: "west",
      preferredPlan: "organic",
      fantasy: "sylvan",
      palette: ["#5f7f52", "#6d8c5a", "#4f6f4c", "#7a9a62", "#587a5e", "#83a26d"],
      params: {
        gridWeight: 0.08,
        radialWeight: 0.4,
        cardinal: 0.05,
        jitter: 0.62,
        blockLen: 150,
        blockDepth: 118,
        branchProb: 0.55,
        continueProb: 0.68,
        deadEndLanes: 0.35,
        lotFront: 20,
        lotDepth: 24,
        coverage: 0.3,
        plans: P(0.04, 0.08, 0.13, 0.75),
        roof: "hip",
        ridgeAcross: 0,
        fieldKind: "strip",
        wStreet: 5,
        wLane: 3
      }
    },
    astral: {
      label: "\u661F\u8F89\u6CD5\u57CE",
      family: "west",
      preferredPlan: "radial",
      fantasy: "astral",
      palette: ["#4b5794", "#5a4a8a", "#3f6a96", "#6a5aa0", "#43508a", "#7a6bb0"],
      params: {
        gridWeight: 0.15,
        radialWeight: 1.25,
        cardinal: 0.2,
        jitter: 0.1,
        blockLen: 112,
        blockDepth: 82,
        branchProb: 0.85,
        continueProb: 0.95,
        deadEndLanes: 0.05,
        lotFront: 14,
        lotDepth: 26,
        coverage: 0.6,
        plans: P(0.3, 0.15, 0.45, 0.1),
        roof: "hip",
        ridgeAcross: 0.2,
        wStreet: 7,
        wLane: 3.6
      }
    },
    dwarven: {
      label: "\u77EE\u4EBA\u77F3\u9636\u5C71\u57CE",
      family: "west",
      preferredPlan: "grid",
      fantasy: "dwarven",
      palette: ["#6b6a68", "#7a7672", "#5c5b5a", "#86817a", "#666260", "#8f8a82"],
      params: {
        gridWeight: 1.25,
        radialWeight: 0.05,
        cardinal: 1,
        jitter: 0.04,
        blockLen: 92,
        blockDepth: 68,
        branchProb: 0.95,
        continueProb: 0.98,
        deadEndLanes: 0.02,
        lotFront: 12,
        lotDepth: 22,
        coverage: 0.84,
        plans: P(0.7, 0.15, 0.15, 0),
        roof: "flat",
        ridgeAcross: 0,
        storeys: [2, 3],
        fieldKind: "strip",
        wStreet: 6,
        wLane: 3.2,
        terraces: true
      }
    }
  };

  // 星球推演 · 城市生成器源码/src/building-materials.js
  var MATERIALS = {
    wood: {
      label: "\u6728\u6784",
      family: "wood",
      structure: "\u6728\u6784\u67B6",
      roof: "\u539F\u5C4B\u9762",
      params: { span: 7.2, eave: 0.85, wall: 0.25, sideGap: 1.4, partyWall: false, storeys: [1, 2], yardWall: "fence", bridgeKind: "wood", maxBridgeSpan: 70, quayKind: "pier" },
      palette: null
    },
    stone: {
      label: "\u77F3\u6784",
      family: "stone",
      structure: "\u77F3\u780C\u627F\u91CD\u5899",
      roof: "\u539F\u5C4B\u9762",
      params: { span: 10.5, eave: 0.25, wall: 0.75, sideGap: 0.15, partyWall: true, storeys: [2, 3], yardWall: "wall", bridgeKind: "stone", maxBridgeSpan: 160, quayKind: "quay" },
      palette: null
    },
    brickTimber: {
      label: "\u7816\u6728\uFF08\u9752\u74E6\uFF09",
      family: "wood",
      structure: "\u6728\u6881\u67B6\u627F\u91CD\u3001\u7816\u780C\u56F4\u62A4\u5899",
      roof: "\u9752\u7070\u677F\u74E6",
      params: { span: 8.4, eave: 0.7, wall: 0.4, sideGap: 0.6, partyWall: false, storeys: [1, 2], yardWall: "wall", bridgeKind: "stone", maxBridgeSpan: 110, quayKind: "quay" },
      palette: ["#4f5458", "#5d6266", "#6b6f71", "#777a7a", "#565b5c", "#838581"]
    },
    earth: {
      label: "\u592F\u571F/\u571F\u576F",
      family: "stone",
      structure: "\u592F\u571F\u6216\u571F\u576F\u539A\u5899",
      roof: "\u8349\u6CE5\u5E73\u9876\u6216\u7070\u74E6",
      params: { span: 8, eave: 0.15, wall: 0.9, sideGap: 0.3, partyWall: true, storeys: [1, 1], yardWall: "wall", bridgeKind: "wood", maxBridgeSpan: 60, quayKind: "pier" },
      palette: ["#a8875f", "#b59468", "#9a7b55", "#c2a274", "#8f7250", "#b08a5c"]
    },
    brick: {
      label: "\u7816\u780C",
      family: "stone",
      structure: "\u70E7\u7816\u627F\u91CD\u5899",
      roof: "\u7EA2\u9676\u74E6",
      params: { span: 9, eave: 0.35, wall: 0.55, sideGap: 0, partyWall: true, storeys: [2, 4], yardWall: "wall", bridgeKind: "stone", maxBridgeSpan: 130, quayKind: "quay" },
      palette: ["#8e4a36", "#9c5640", "#7f4232", "#a8624a", "#864d3b", "#94604c"]
    },
    rubble: {
      label: "\u6BDB\u77F3/\u77F3\u7070\u77F3",
      family: "stone",
      structure: "\u6BDB\u77F3\u6216\u77F3\u7070\u77F3\u780C\u5899",
      roof: "\u77F3\u677F\u6216\u7070\u74E6",
      params: { span: 9.6, eave: 0.3, wall: 0.85, sideGap: 0.8, partyWall: false, storeys: [1, 2], yardWall: "wall", bridgeKind: "stone", maxBridgeSpan: 120, quayKind: "quay" },
      palette: ["#6b6a66", "#7a7872", "#5e5d5a", "#8a877f", "#706c63", "#55565a"]
    },
    log: {
      label: "\u539F\u6728",
      family: "wood",
      structure: "\u4E95\u5E72\u5F0F\u539F\u6728\u5899",
      roof: "\u8349\u76AE\u6216\u6728\u74E6",
      params: { span: 6.4, eave: 0.6, wall: 0.35, sideGap: 2.2, partyWall: false, storeys: [1, 2], yardWall: "fence", bridgeKind: "wood", maxBridgeSpan: 55, quayKind: "pier" },
      palette: ["#5e6a45", "#6e7550", "#6b5a42", "#7a6a4e", "#55603f", "#5a4c3a"]
    },
    bambooThatch: {
      label: "\u7AF9\u6728\u8305\u8986",
      family: "wood",
      structure: "\u7AF9\u6728\u5E72\u680F\u8F7B\u67B6",
      roof: "\u8305\u8349/\u68D5\u6988\u53F6",
      params: { span: 6, eave: 1.1, wall: 0.12, sideGap: 2.6, partyWall: false, storeys: [1, 1], yardWall: "fence", bridgeKind: "wood", maxBridgeSpan: 40, quayKind: "pier" },
      palette: ["#a89058", "#b49a60", "#9a844f", "#c0a66b", "#8e7a4a", "#a28b5e"]
    },
    halfTimber: {
      label: "\u534A\u6728\u6784",
      family: "wood",
      structure: "\u6728\u9AA8\u67B6\u586B\u5145\u62B9\u7070",
      roof: "\u9676\u74E6\u6216\u8305\u8349",
      params: { span: 7.8, eave: 0.55, wall: 0.3, sideGap: 0.2, partyWall: true, storeys: [2, 3], yardWall: "fence", bridgeKind: "stone", maxBridgeSpan: 90, quayKind: "quay" },
      palette: ["#8a5a42", "#7a5038", "#94684c", "#a07a52", "#6f4a36", "#8f7a5a"]
    }
  };

  // 星球推演 · 城市生成器源码/src/styles.js
  var labelsOf = (reg) => Object.fromEntries(Object.entries(reg).map(([k, v]) => [k, v.label]));
  var AXIS_LABEL = {
    culture: labelsOf(TRADITIONS),
    material: labelsOf(MATERIALS),
    terrain: { plain: "\u5E73\u539F", river: "\u6CB3\u5CB8", hill: "\u4E18\u9675", valley: "\u6CB3\u8C37", mountain: "\u5C71\u5730", pass: "\u5C71\u53E3", estuary: "\u6D77\u5CB8\u6CB3\u53E3" },
    kind: { town: "\u5E02\u9547", seat: "\u6CBB\u6240", capital: "\u90FD\u57CE", port: "\u6E2F\u57CE", fort: "\u5821\u5792", pass: "\u5173\u9698" },
    plan: { axial: "\u4E2D\u8F74\u65B9\u57CE", grid: "\u65B9\u683C", organic: "\u4F9D\u5730\u5F62", radial: "\u73AF\u5F62\u653E\u5C04", maze: "\u9662\u843D\u5DF7\u57CE" }
  };

  // 星球推演 · 城市生成器源码/src/view.js
  var $ = (root, sel) => root.querySelector(sel);
  var MOBILE = typeof matchMedia !== "undefined" && (matchMedia("(pointer: coarse)").matches || Math.min(screen.width, screen.height) < 700);
  var DETAIL_BUDGET = MOBILE ? 2500 : 7e3;
  var box2 = null;
  var canvas;
  var renderer;
  var worker = null;
  var busy = false;
  var job = 0;
  var opts = null;
  var input = null;
  var skeleton = null;
  var axes = { culture: "auto", material: "auto", terrain: "auto", kind: "auto", plan: "auto" };
  var variant = 0;
  var cam = { cx: 0, cy: 0, s: 0.2, w: 800, h: 600, dpr: 1 };
  var fitted = true;
  var cityExtent = null;
  var raf = 0;
  var detailTimer = 0;
  var requested = /* @__PURE__ */ new Set();
  var lru = [];
  var frames = [];
  var metrics = {};
  var cacheSk = /* @__PURE__ */ new Map();
  function el(html) {
    const t = document.createElement("template");
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }
  var esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  var WIN_KEY = "town-window-v1";
  var LANDMARK_LABELS_KEY = "town-landmark-labels";
  var TOWN_STATE_V = 1;
  var win = null;
  var tagsUI = null;
  var tagsReady = null;
  var tagKey = "";
  var infoOpen = true;
  var extra = null;
  var labelNames = {};
  var SVG = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  var ICON = {
    info: SVG("M3 3h18v18H3zM12 10v7M12 6.5v.5"),
    tag: SVG("M3 3h8l10 10-8 8L3 11zM7.5 7.5h.01"),
    landmark: SVG("M3 20h18M5 20V8l7-4 7 4v12M9 20v-6h6v6"),
    dice: SVG("M4 4h16v16H4zM8.5 8.5h.01M15.5 15.5h.01M12 12h.01"),
    pin: SVG("M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11zM12 10h.01"),
    max: SVG("M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"),
    min: SVG("M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"),
    close: SVG("M6 6l12 12M18 6 6 18")
  };
  function loadWin() {
    try {
      const v = JSON.parse(localStorage.getItem(WIN_KEY) || "null");
      if (v && isFinite(v.x) && isFinite(v.w)) return v;
    } catch (e) {
    }
    return null;
  }
  function saveWin() {
    try {
      localStorage.setItem(WIN_KEY, JSON.stringify(win));
    } catch (e) {
    }
  }
  function placeWin() {
    if (!box2) return;
    const vw = innerWidth, vh = innerHeight;
    if (!win) {
      const w = Math.round(Math.min(780, Math.max(420, vw * 0.5))), h = Math.round(Math.min(620, Math.max(340, vh * 0.68)));
      win = { x: vw - w - 24, y: Math.max(56, Math.round((vh - h) * 0.4)), w, h, max: false };
    }
    win.w = Math.max(360, Math.min(win.w, vw - 16));
    win.h = Math.max(260, Math.min(win.h, vh - 16));
    win.x = Math.max(8 - win.w + 120, Math.min(win.x, vw - 120));
    win.y = Math.max(4, Math.min(win.y, vh - 44));
    box2.classList.toggle("is-max", !!win.max);
    if (tagsUI && tagsUI.isOpen) requestAnimationFrame(placeTagPanel);
    if (win.max) box2.style.cssText = "";
    else box2.style.cssText = `left:${win.x}px;top:${win.y}px;width:${win.w}px;height:${win.h}px`;
    const mb = $(box2, '[data-act="max"]');
    if (mb) {
      mb.innerHTML = win.max ? ICON.min : ICON.max;
      mb.title = win.max ? "\u8FD8\u539F\u6210\u5C0F\u7A97" : "\u94FA\u6EE1\u5730\u56FE\u533A";
    }
  }
  function bindWindow() {
    const bar = $(box2, ".town-bar");
    bar.addEventListener("pointerdown", (e) => {
      if (e.button > 0 || win.max || MOBILE || e.target.closest("button,select,input,.town-name")) return;
      e.preventDefault();
      const x0 = e.clientX, y0 = e.clientY, wx = win.x, wy = win.y;
      box2.classList.add("moving");
      const mv = (ev) => {
        win.x = wx + ev.clientX - x0;
        win.y = wy + ev.clientY - y0;
        placeWin();
      };
      const up = () => {
        removeEventListener("pointermove", mv);
        removeEventListener("pointerup", up);
        removeEventListener("pointercancel", up);
        box2.classList.remove("moving");
        saveWin();
      };
      addEventListener("pointermove", mv);
      addEventListener("pointerup", up);
      addEventListener("pointercancel", up);
    });
    bar.addEventListener("dblclick", (e) => {
      if (e.target.closest("button,select,input,.town-name")) return;
      win.max = !win.max;
      placeWin();
      saveWin();
    });
    for (const h of box2.querySelectorAll(".town-rz")) h.addEventListener("pointerdown", (e) => {
      if (e.button > 0 || win.max) return;
      e.preventDefault();
      e.stopPropagation();
      const d = h.dataset.rz, x0 = e.clientX, y0 = e.clientY, g0 = { ...win };
      box2.classList.add("moving");
      const mv = (ev) => {
        const dx = ev.clientX - x0, dy = ev.clientY - y0;
        if (d.includes("e")) win.w = Math.max(360, g0.w + dx);
        if (d.includes("s")) win.h = Math.max(260, g0.h + dy);
        if (d.includes("w")) {
          const w = Math.max(360, g0.w - dx);
          win.x = g0.x + g0.w - w;
          win.w = w;
        }
        if (d.includes("n")) {
          const hh = Math.max(260, g0.h - dy);
          win.y = g0.y + g0.h - hh;
          win.h = hh;
        }
        placeWin();
      };
      const up = () => {
        removeEventListener("pointermove", mv);
        removeEventListener("pointerup", up);
        removeEventListener("pointercancel", up);
        box2.classList.remove("moving");
        saveWin();
      };
      addEventListener("pointermove", mv);
      addEventListener("pointerup", up);
      addEventListener("pointercancel", up);
    });
    addEventListener("resize", () => {
      if (box2 && !box2.hidden) placeWin();
    });
  }
  function ensureBox() {
    if (box2) return box2;
    const sel = (axis, label) => `<label class="town-axis"><span>${label}</span><select data-axis="${axis}"><option value="auto">\u81EA\u52A8</option>${Object.entries(AXIS_LABEL[axis]).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>`;
    box2 = el(`<section id="townBox" class="town-box" hidden aria-label="\u57CE\u5E02\u5730\u56FE">
    <header class="town-bar" title="\u62D6\u52A8\u79FB\u52A8\u7A97\u53E3\uFF0C\u53CC\u51FB\u94FA\u6EE1\u6216\u8FD8\u539F">
      <div class="town-title"><p class="town-eyebrow"></p><h2 class="town-name" title="\u53CC\u51FB\u6539\u540D"></h2></div>
      <div class="town-actions">
        <button data-act="info" aria-pressed="true" title="\u57CE\u5E02\u6982\u51B5\uFF1A\u4EBA\u53E3\u3001\u4EBA\u53E3\u7EC4\u6210\u4E0E\u57FA\u672C\u60C5\u51B5">${ICON.info}<span>\u6982\u51B5</span></button>
        <button data-act="tags" aria-pressed="false" title="\u5728\u8FD9\u5F20\u57CE\u56FE\u4E0A\u8D34\u6807\u7B7E\uFF08\u6309\u57CE\u4FDD\u5B58\uFF09">${ICON.tag}<span>\u6807\u7B7E</span><b class="town-count" hidden></b></button>
        <button data-act="landmarks" aria-label="\u5730\u6807\u6807\u6CE8" aria-pressed="true" title="\u663E\u793A\u5730\u6807\u53CA\u5EFA\u7B51\u540D\u79F0">${ICON.landmark}<span>\u5730\u6807</span></button>
        <button data-act="locate" title="\u5728\u4E16\u754C\u5730\u56FE\u4E0A\u5B9A\u4F4D">${ICON.pin}</button>
        <button data-act="max" title="\u94FA\u6EE1\u5730\u56FE\u533A">${ICON.max}</button>
        <button data-act="close" class="town-x" title="\u5173\u95ED\uFF08Esc\uFF09">${ICON.close}</button>
      </div>
    </header>
    <div class="town-body">
      <aside class="town-info"></aside>
      <div class="town-stage">
      <canvas class="town-canvas" aria-label="\u57CE\u5E02\u5730\u56FE\uFF0C\u53EF\u62D6\u52A8\u548C\u7F29\u653E"></canvas>
      <output class="town-status" role="status" aria-live="polite"></output>
      <nav class="town-zoom"><button data-z="in" title="\u653E\u5927">\uFF0B</button><button data-z="out" title="\u7F29\u5C0F">\u2212</button><button data-z="fit" title="\u5168\u57CE">\u2302</button></nav>
      <div class="town-scale"><span></span><i></i></div>
      <div class="town-compass" aria-hidden="true">N<b>\u2191</b></div>
      </div>
      <div class="town-axes-src" hidden>${sel("kind", "\u7C7B\u578B")}${sel("plan", "\u5F62\u5236")}${sel("culture", "\u6587\u5316")}${sel("material", "\u7ED3\u6784")}${sel("terrain", "\u5730\u5F62")}</div>
    </div>
    <i class="town-rz" data-rz="n"></i><i class="town-rz" data-rz="s"></i><i class="town-rz" data-rz="e"></i><i class="town-rz" data-rz="w"></i>
    <i class="town-rz" data-rz="ne"></i><i class="town-rz" data-rz="nw"></i><i class="town-rz" data-rz="se"></i><i class="town-rz" data-rz="sw"></i>
  </section>`);
    const host = document.getElementById("stage") && document.getElementById("stage").parentNode || document.body;
    host.appendChild(box2);
    canvas = $(box2, ".town-canvas");
    renderer = new TownRenderer(canvas);
    try {
      renderer.showLandmarkLabels = localStorage.getItem(LANDMARK_LABELS_KEY) !== "off";
    } catch {
    }
    $(box2, '[data-act="landmarks"]').setAttribute("aria-pressed", String(renderer.showLandmarkLabels));
    win = loadWin();
    bindWindow();
    box2.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b || !opts) return;
      const act = b.dataset.act, z = b.dataset.z;
      if (act === "close") close();
      else if (act === "locate") opts.onLocate();
      else if (act === "max") {
        win.max = !win.max;
        placeWin();
        saveWin();
      } else if (act === "variant") {
        variant++;
        saveState();
        regenerate();
      } else if (act === "resetLayout") {
        axes = { culture: "auto", material: "auto", terrain: "auto", kind: "auto", plan: "auto" };
        variant = 0;
        saveState();
        regenerate();
      } else if (act === "info") {
        infoOpen = !infoOpen;
        syncInfo();
      } else if (act === "landmarks") {
        renderer.showLandmarkLabels = !renderer.showLandmarkLabels;
        b.setAttribute("aria-pressed", String(renderer.showLandmarkLabels));
        try {
          localStorage.setItem(LANDMARK_LABELS_KEY, renderer.showLandmarkLabels ? "on" : "off");
        } catch {
        }
        schedule();
      } else if (act === "tags") toggleTags();
      else if (act === "route0" || act === "route1") opts.onRoute?.(act === "route0" ? 0 : 1);
      else if (act === "audit") runAudit();
      else if (z) zoomAt(z === "in" ? 1.8 : z === "out" ? 1 / 1.8 : 0, cam.w / 2, cam.h / 2);
    });
    box2.addEventListener("dblclick", (e) => {
      const el = e.target.closest("[data-town-label]");
      if (!el) return;
      e.preventDefault();
      e.stopPropagation();
      const raw = el.dataset.townLabel, i = raw.indexOf("|");
      renameLabel(raw.slice(0, i), raw.slice(i + 1), e.clientX, e.clientY);
    });
    box2.addEventListener("change", (e) => {
      const s2 = e.target;
      if (!s2.dataset.axis) return;
      axes[s2.dataset.axis] = s2.value;
      variant = 0;
      saveState();
      regenerate();
    });
    bindPointer();
    new ResizeObserver(() => {
      if (!box2.hidden) {
        resize();
        if (fitted) fit();
        schedule();
      }
    }).observe($(box2, ".town-stage"));
    return box2;
  }
  function syncInfo() {
    if (!box2) return;
    const inf = $(box2, ".town-info"), b = $(box2, '[data-act="info"]');
    inf.hidden = !infoOpen;
    b.setAttribute("aria-pressed", String(infoOpen));
    renderInfo();
  }
  // ---- 城内地名改名：双击图上或概况里的名字即可改，存进世界存档里这座城的布局设定 ----
  function cityNameId() {
    return opts ? opts.nameId || "city:" + opts.idx : "";
  }
  function syncLabelNames() {
    renderer.labelNames = labelNames;
    const h = box2 && $(box2, ".town-name");
    renderer.cityName = h ? h.textContent : "";
  }
  function labelText(kind, text) {
    return labelNames[kind + "|" + text] || text;
  }
  function renameLabel(kind, text, cx, cy) {
    const host = opts && opts.host;
    if (kind === "city") {
      const id = cityNameId(), cur = renderer.cityName || text;
      if (host && host.onRename) host.onRename(id, cur, cx, cy);
      return;
    }
    const key = kind + "|" + text, cur = labelNames[key] || text;
    const save = (v) => {
      v = String(v || "").trim().slice(0, 40);
      if (!v || v === text) delete labelNames[key];
      else labelNames[key] = v;
      saveState();
      renderInfo();
      schedule();
    };
    if (host && host.editName) host.editName(cur, cx, cy, save);
    else {
      const v = prompt("\u65B0\u540D\u79F0\uFF08\u7559\u7A7A\u6062\u590D\u539F\u540D\uFF09", cur);
      if (v !== null) save(v || text);
    }
  }
  function saveState() {
    if (!opts || !opts.store) return;
    try {
      opts.store.set({ v: TOWN_STATE_V, axes: { ...axes }, variant, names: { ...labelNames }, at: Date.now() });
    } catch (e) {
      console.warn("\u57CE\u5E02\u5E03\u5C40\u672A\u80FD\u4FDD\u5B58", e);
    }
  }
  function tagAdapter() {
    return {
      get view() {
        return { x: cam.w / 2 - cam.cx * cam.s, y: cam.h / 2 - cam.cy * cam.s, s: cam.s };
      },
      get vw() {
        return cam.w;
      },
      get vh() {
        return cam.h;
      },
      cv: canvas,
      setScaleAt(s2, sx, sy) {
        zoomAt(s2 / cam.s, sx, sy);
      },
      stopMotion() {
      },
      scheduleFrame() {
        schedule();
      },
      fitScale() {
        return fitS();
      },
      zoomRel() {
        return cam.s / fitS();
      },
      flyTo(x, y, rel) {
        fitted = false;
        cam.cx = x;
        cam.cy = y;
        cam.s = rel * fitS();
        schedule();
      },
      draw() {
        schedule();
      }
    };
  }
  function fitS() {
    if (!cityExtent) return 0.3;
    return cityFitScale(cityExtent, cam.w, cam.h);
  }
  function ensureTags() {
    if (tagsUI || !self.makeEvidence || !self.Evidence || !opts) return tagsUI;
    const W0 = self.Evidence;
    const adapter = tagAdapter();
    tagsUI = self.makeEvidence(self, {
      suffix: "Town",
      panelClass: "ev-panel-town",
      noWall: true,
      W: 1e9,
      stage: () => $(box2, ".town-stage"),
      map: () => adapter,
      blocked: () => !box2 || box2.hidden || !skeleton,
      persist: (doc) => {
        if (tagKey) W0.saveTown(tagKey, doc);
      },
      notify: (st) => {
        if (st.open) placeTagPanel();
        const b = box2 && $(box2, '[data-act="tags"]');
        if (!b) return;
        b.setAttribute("aria-pressed", String(!!st.open));
        const cnt = $(b, ".town-count");
        cnt.hidden = !st.count;
        cnt.textContent = st.count;
      },
      onOpen: () => {
        if (W0.isOpen) W0.toggle(false);
      }
    });
    tagsReady = Promise.resolve(tagsUI.init({ data: { W: 1e9, H: 1e9 }, names: opts.host && opts.host.names || {}, map: adapter })).catch((e) => console.warn("\u57CE\u56FE\u6807\u7B7E\u672A\u80FD\u542F\u52A8", e));
    W0.setOnOpen && W0.setOnOpen(() => {
      if (tagsUI && tagsUI.isOpen) tagsUI.toggle(false);
    });
    return tagsUI;
  }
  function placeTagPanel() {
    const pn = document.getElementById("evPanelTown");
    if (!pn || !box2) return;
    const r = box2.getBoundingClientRect(), W2 = 312;
    if (MOBILE || innerWidth < 760) {
      pn.style.cssText = "";
      return;
    }
    let left = r.left - W2 - 8;
    if (left < 8) left = r.right + 8 + W2 <= innerWidth - 8 ? r.right + 8 : r.left + 8;
    pn.style.cssText = `left:${Math.round(left)}px;top:${Math.round(Math.max(8, r.top))}px;bottom:auto;height:${Math.round(Math.max(320, Math.min(r.height, innerHeight - 16)))}px`;
  }
  function loadTags() {
    const T2 = ensureTags();
    if (!T2) return;
    tagKey = opts.tagKey || "";
    const doc = tagKey && self.Evidence.townDoc ? self.Evidence.townDoc(tagKey) : null;
    const o = opts;
    tagsReady.then(() => {
      if (opts === o) T2.load(doc, []);
    });
  }
  function toggleTags() {
    const T2 = ensureTags();
    if (!T2) {
      status("\u6807\u7B7E\u7CFB\u7EDF\u672A\u5C31\u7EEA");
      setTimeout(() => status(""), 1500);
      return;
    }
    if (!skeleton) return;
    tagsReady.then(() => T2.toggle());
  }
  function resize() {
    const st = $(box2, ".town-stage"), dpr = window.AtlasViewport.pixelRatio(MOBILE ? 2 : 2.5);
    cam.w = st.clientWidth || 800;
    cam.h = st.clientHeight || 600;
    cam.dpr = dpr;
    const w = Math.round(cam.w * dpr), h = Math.round(cam.h * dpr);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
  }
  function fit() {
    if (!skeleton) return;
    cam.s = fitS();
    cam.cx = cityExtent.cx;
    cam.cy = cityExtent.cy;
    fitted = true;
  }
  function clampCam() {
    if (!skeleton) return;
    const H = skeleton.half, minS = Math.min(fitS(), Math.min(cam.w, cam.h) / (2 * H) * 0.9);
    cam.s = Math.max(minS, Math.min(12, cam.s));
    cam.cx = Math.max(-H, Math.min(H, cam.cx));
    cam.cy = Math.max(-H, Math.min(H, cam.cy));
  }
  function schedule() {
    if (!raf) raf = requestAnimationFrame(frame);
  }
  function frame() {
    raf = 0;
    if (!box2 || box2.hidden) return;
    clampCam();
    syncLabelNames();
    renderer.draw(cam);
    frames.push(renderer.lastFrame);
    if (frames.length > 240) frames.shift();
    updateScale();
    requestDetails();
    if (tagsUI) tagsUI.sync();
  }
  function updateScale() {
    const mPerPx = 1 / cam.s, nice = [5, 10, 20, 50, 100, 200, 500, 1e3, 2e3, 5e3];
    let v = nice[0];
    for (const n of nice) if (n / mPerPx < 130) v = n;
    $(box2, ".town-scale span").textContent = v >= 1e3 ? v / 1e3 + " km" : v + " m";
    $(box2, ".town-scale i").style.width = Math.round(v / mPerPx) + "px";
  }
  function zoomAt(f, sx, sy) {
    if (f === 0) {
      fit();
      schedule();
      return;
    }
    fitted = false;
    const wx = cam.cx + (sx - cam.w / 2) / cam.s, wy = cam.cy + (sy - cam.h / 2) / cam.s;
    cam.s *= f;
    clampCam();
    cam.cx = wx - (sx - cam.w / 2) / cam.s;
    cam.cy = wy - (sy - cam.h / 2) / cam.s;
    schedule();
  }
  function bindPointer() {
    const pts = /* @__PURE__ */ new Map();
    let last = null, tap = 0;
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      zoomAt(Math.exp(-e.deltaY * 16e-4), e.clientX - r.left, e.clientY - r.top);
    }, { passive: false });
    canvas.addEventListener("pointerdown", (e) => {
      canvas.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      last = null;
      canvas.classList.add("dragging");
      const t = performance.now();
      if (e.pointerType !== "mouse" && t - tap < 300 && pts.size === 1) {
        const r = canvas.getBoundingClientRect();
        zoomAt(2, e.clientX - r.left, e.clientY - r.top);
      }
      tap = t;
    });
    canvas.addEventListener("pointermove", (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      if (pts.size === 1) {
        if (e.clientX !== p.x || e.clientY !== p.y) fitted = false;
        cam.cx -= (e.clientX - p.x) / cam.s;
        cam.cy -= (e.clientY - p.y) / cam.s;
        p.x = e.clientX;
        p.y = e.clientY;
        schedule();
        return;
      }
      p.x = e.clientX;
      p.y = e.clientY;
      const [a, b] = [...pts.values()], d = Math.hypot(a.x - b.x, a.y - b.y), r = canvas.getBoundingClientRect(), mx = (a.x + b.x) / 2 - r.left, my = (a.y + b.y) / 2 - r.top;
      if (last) {
        cam.cx -= (mx - last.mx) / cam.s;
        cam.cy -= (my - last.my) / cam.s;
        zoomAt(d / last.d, mx, my);
      }
      last = { d, mx, my };
    });
    const up = (e) => {
      pts.delete(e.pointerId);
      last = null;
      if (!pts.size) canvas.classList.remove("dragging");
    };
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("dblclick", (e) => {
      const r = canvas.getBoundingClientRect(), hit = renderer.labelAt(e.clientX - r.left, e.clientY - r.top);
      if (hit) {
        e.preventDefault();
        renameLabel(hit.l.kind, hit.l.text, e.clientX, e.clientY);
        return;
      }
      zoomAt(2, e.clientX - r.left, e.clientY - r.top);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (e.buttons) return;
      const r = canvas.getBoundingClientRect(), hit = renderer.labelAt(e.clientX - r.left, e.clientY - r.top);
      const tip = hit ? "\u53CC\u51FB\u6539\u540D\uFF1A" + hit.text : "";
      if (canvas.title !== tip) canvas.title = tip;
      canvas.classList.toggle("on-label", !!hit);
    });
    window.addEventListener("keydown", (e) => {
      if (!box2 || box2.hidden || e.target?.closest?.("input,select,textarea")) return;
      if (e.key === "+" || e.key === "=") zoomAt(1.5, cam.w / 2, cam.h / 2);
      if (e.key === "-") zoomAt(1 / 1.5, cam.w / 2, cam.h / 2);
    });
  }
  function getWorker() {
    if (worker && busy) {
      worker.terminate();
      worker = null;
    }
    if (!worker) {
      worker = new Worker(new URL("town/town-worker.js?build=" + BUILD, document.baseURI).href);
      worker.onmessage = (e) => onWorker(e.data);
      worker.onerror = (e) => {
        busy = false;
        status("\u57CE\u5E02\u751F\u6210\u5931\u8D25\uFF1A" + (e.message || "\u7EBF\u7A0B\u9519\u8BEF"));
      };
    }
    return worker;
  }
  var BUILD = "1641-courtyard-links";
  function onWorker(m) {
    if (m.job !== job) return;
    if (m.type === "error") {
      busy = false;
      status("\u57CE\u5E02\u751F\u6210\u5931\u8D25\uFF1A" + m.message.split("\n")[0]);
      console.error(m.message);
      return;
    }
    if (m.type === "skeleton") {
      busy = false;
      skeleton = m.skeleton;
      cityExtent = cityBounds(skeleton);
      metrics.workerSkeletonMs = skeleton.timings.total;
      metrics.skeletonTimings = skeleton.timings;
      metrics.skeletonMsg = performance.now() - metrics.tSkeletonSent;
      renderer.setSkeleton(skeleton);
      requested.clear();
      lru = [];
      const key = skeleton.key;
      cacheSk.set(key, { input, skeleton, details: /* @__PURE__ */ new Map() });
      while (cacheSk.size > 3) cacheSk.delete(cacheSk.keys().next().value);
      syncAxes();
      resize();
      fit();
      syncLabelNames();
      renderer.draw(cam);
      updateScale();
      if (opts && opts.store && !opts._stored) {
        opts._stored = true;
        saveState();
      }
      syncEyebrow();
      if (opts && !opts._tags) {
        opts._tags = true;
        loadTags();
      }
      requestAnimationFrame(() => {
        if (m.job !== job) return;
        metrics.firstFrameMs = +(performance.now() - metrics.t0).toFixed(1);
        metrics.firstDraw = +renderer.lastFrame.toFixed(2);
        status("");
        renderInfo();
        window.__townReady = metrics.ready = (metrics.ready || 0) + 1;
      });
      schedule();
    } else if (m.type === "details") {
      const c = skeleton && cacheSk.get(skeleton.key);
      let ms = 0;
      for (const d of m.details) {
        requested.delete(d.id);
        renderer.addDetail(d);
        lru.push(d.id);
        ms += d.ms;
        if (c) c.details.set(d.id, d);
      }
      metrics.detailBlocks = (metrics.detailBlocks || 0) + m.details.length;
      metrics.detailWorkerMs = +((metrics.detailWorkerMs || 0) + ms).toFixed(1);
      if (!m.pending && metrics.tDetailReq) {
        metrics.lastDetailLatency = +(performance.now() - metrics.tDetailReq).toFixed(1);
      }
      evict();
      schedule();
    } else if (m.type === "audit") {
      metrics.audit = m.report;
      renderInfo();
      status(m.report.ok ? "\u5408\u6CD5\u6027\u68C0\u67E5\u901A\u8FC7" : "\u5408\u6CD5\u6027\u68C0\u67E5\u53D1\u73B0\u95EE\u9898\uFF0C\u89C1\u8BE6\u60C5");
      setTimeout(() => status(""), 2500);
    }
  }
  function evict() {
    if (renderer.blocks.size <= DETAIL_BUDGET) return;
    const vis = new Set(renderer.visibleIds(cam, 0.5));
    while (renderer.blocks.size > DETAIL_BUDGET && lru.length) {
      const id = lru.shift();
      if (vis.has(id)) {
        lru.push(id);
        if (lru.every((i) => vis.has(i))) break;
        continue;
      }
      renderer.dropDetail(id);
      requested.delete(id);
    }
  }
  function requestDetails() {
    clearTimeout(detailTimer);
    if (!skeleton || busy || cam.s < 0.33 || requested.size) return;
    const detailJob = job;
    detailTimer = setTimeout(() => {
      if (job !== detailJob || !skeleton || !box2 || box2.hidden || busy || cam.s < 0.33 || requested.size) return;
      const ids = renderer.visibleIds(cam, 0.3).filter((id) => !renderer.hasDetail(id));
      if (!ids.length) return;
      const blocks = skeleton.blocks;
      ids.sort((a, b) => dist2(blocks[a].bbox) - dist2(blocks[b].bbox));
      const take = ids.slice(0, MOBILE ? 100 : 240);
      for (const id of take) requested.add(id);
      metrics.tDetailReq = performance.now();
      worker.postMessage({ type: "detail", job, ids: take });
    }, 50);
  }
  function dist2(b) {
    const x = (b[0] + b[2]) / 2 - cam.cx, y = (b[1] + b[3]) / 2 - cam.cy;
    return x * x + y * y;
  }
  async function attachPlan(inp, load) {
    const lib = inp && inp.city && inp.city.lib;
    if (!lib) return;
    const H = self.Home && self.Home.desk, CE = self.CultureExt;
    let L = null;
    if (H) {
      if (load && H.load) await H.load();
      try {
        L = H.list().find((l) => l.id === lib.id) || null;
      } catch (e) {
        L = null;
      }
    }
    const base = L ? JSON.parse(JSON.stringify(L)) : { id: lib.id, cat: lib.cat, label: lib.label };
    const x = CE ? CE.ext(base) : base.x || {};
    const explicit = !!(CE && CE.FAMILY_OF && CE.FAMILY_OF[lib.id]) || !!(L && L.x && (L.x.family || L.x.city)) || !!(self.CITY_LIBRARIES && self.CITY_LIBRARIES[lib.id]);
    lib.plan = explicit && x && x.city ? { ...x.city } : null;
    lib.family = x && x.family || "";
    if (L && L.label) lib.label = L.label;
    const nm = inp.city.naming;
    if (nm) {
      const CL = self.CITY_LIBRARIES && self.CITY_LIBRARIES[lib.id];
      if (L && L.streets && L.streets.length) nm.streets = L.streets.slice(0, 220);
      else if (CL && CL.streets && CL.streets.length) nm.streets = CL.streets.slice(0, 220);
    }
  }
  function regenerate() {
    if (!input || !opts) return;
    try {
      attachPlan(input, false);
    } catch (e) {
    }
    metrics.t0 = performance.now();
    status("\u6B63\u5728\u751F\u6210\u8857\u533A\u2026");
    const w = getWorker();
    job++;
    busy = true;
    metrics.tSkeletonSent = performance.now();
    metrics.detailBlocks = 0;
    metrics.detailWorkerMs = 0;
    w.postMessage({ type: "skeleton", job, input, axes, variant });
  }
  function syncAxes() {
    if (!box2 || !skeleton) return;
    for (const s of box2.querySelectorAll("select[data-axis]")) {
      const ax = s.dataset.axis, auto = skeleton.autoAxes[ax];
      s.querySelector("option[value=auto]").textContent = "\u81EA\u52A8\xB7" + (AXIS_LABEL[ax][auto] || auto || "");
      s.value = axes[ax];
    }
  }
  function status(t) {
    if (box2) $(box2, ".town-status").textContent = t;
  }
  function p95(a) {
    if (!a.length) return 0;
    const s = [...a].sort((x, y) => x - y);
    return s[Math.min(s.length - 1, Math.floor(s.length * 0.95))];
  }
  function syncEyebrow() {
    if (!box2 || !opts) return;
    const parts = (opts.eyebrowParts || [opts.eyebrow]).filter(Boolean).slice();
    const ws = skeleton && skeleton.waterSide;
    if (ws && opts.riverPort && !(ws.riverW >= 12 && ws.riverNear < ws.builtR * 2 + 300) && !ws.harbor) {
      const i = parts.indexOf(opts.riverPort);
      if (i >= 0) parts.splice(i, 1);
    }
    $(box2, ".town-eyebrow").textContent = parts.join(" \xB7 ");
  }
  var fmtN = (n) => n >= 1e4 ? (n / 1e4).toFixed(n >= 1e5 ? 0 : 1) + " \u4E07" : Math.round(n).toLocaleString("zh-CN");
  var MIX_COLORS = ["#ff4f00", "#2f67d6", "#ffb81c", "#9cceac", "#c08bd8", "#848990"];
  function mixBar(label, list) {
    if (!list || !list.length) return "";
    const top = list.slice(0, 5), rest = list.slice(5).reduce((a, b) => a + b[1], 0);
    if (rest > 1e-3) top.push(["\u5176\u4ED6", rest]);
    return `<div class="town-mix"><p><span>${esc(label)}</span></p><div class="town-bar-stack">${top.map(([, v], i) => `<i style="width:${(v * 100).toFixed(2)}%;background:${MIX_COLORS[i % MIX_COLORS.length]}"></i>`).join("")}</div><ul>${top.map(([n, v], i) => `<li><i style="background:${MIX_COLORS[i % MIX_COLORS.length]}"></i>${esc(n)}<b>${(v * 100).toFixed(v < 0.1 ? 1 : 0)}%</b></li>`).join("")}</ul></div>`;
  }
  function renderInfo() {
    if (!box2 || !opts) return;
    const inf = $(box2, ".town-info");
    if (inf.hidden) return;
    const keepOpen = new Set([...inf.querySelectorAll("details[open]")].map((d) => d.dataset.k));
    const scroll = inf.scrollTop;
    const sk = skeleton, st = sk?.stats || {}, a = metrics.audit, X = extra || {};
    const f = (k, v) => `<div><dt>${k}</dt><dd>${v}</dd></div>`;
    const isFort = opts.inputType === "fortInput", fort = input?.city.fort;
    const garrison = isFort && fort?.status === "active";
    const facts = (opts.facts || []).filter(([k]) => k !== "\u4EBA\u53E3" && !(garrison && k === "\u5F53\u671F\u9A7B\u5B88"));
    const popRow = (opts.facts || []).find(([k]) => k === "\u4EBA\u53E3");
    const pop = isFort ? input?.city.population : opts.population;
    const popTitle = garrison ? "\u5F53\u671F\u9A7B\u519B" : isFort && fort?.status === "settlement" ? "\u805A\u843D\u4EBA\u53E3" : "\u4EBA\u53E3";
    const popValue = isFort ? Number.isFinite(pop) ? pop.toLocaleString("zh-CN") + " \u4EBA" : "\u2026" : popRow ? popRow[1] : fmtN(pop || 0);
    const popNote = garrison ? "\u7B2C " + fort.recordedYear + " \u5E74\u9A7B\u9632\u8BB0\u5F55 \xB7 \u5386\u5E74\u6700\u9AD8 " + fort.capacity.toLocaleString("zh-CN") + " \u4EBA" : X.popNote;
    const wallLabel = sk && sk.city ? { rect: "\u65B9\u57CE", follow: "\u987A\u5730\u5F62\u57CE\u5899", round: "\u5706\u57CE", bastion: "\u68F1\u5821", ring: "\u73AF\u57CE\u5927\u8857", none: "\u4E0D\u7B51\u57CE" }[sk.city.wall] || sk.city.wall : "";
    const lm = sk ? sk.labels.filter((l) => l.kind === "landmark" && l.generic) : [];
    const axesHtml = $(box2, ".town-axes-src").innerHTML;
    inf.innerHTML = `<header class="town-info-head"><b>\u6982\u51B5</b><span lang="en">CITY</span><button class="town-ix" data-act="info" title="\u6536\u8D77\u6982\u51B5">${ICON.close}</button></header>
    <section class="town-pop"><p>${popTitle}</p><strong>${esc(popValue)}</strong>${popNote ? `<small>${esc(popNote)}</small>` : ""}</section>
    ${X.mix ? `<section class="town-sec"><h4>\u4EBA\u53E3\u7EC4\u6210</h4>${mixBar("\u79CD\u65CF", X.mix.species)}${mixBar("\u6587\u5316", X.mix.culture)}${mixBar("\u4FE1\u4EF0", X.mix.religion)}${X.mixNote ? `<p class="town-note">${esc(X.mixNote)}</p>` : ""}</section>` : X.mixPending ? `<section class="town-sec"><h4>\u4EBA\u53E3\u7EC4\u6210</h4><p class="town-note">\u6B63\u5728\u8BFB\u53D6\u2026</p></section>` : ""}
    <section class="town-sec"><h4>\u57FA\u672C\u60C5\u51B5</h4><dl class="town-facts">${facts.map(([k, v]) => f(esc(k), esc(v))).join("")}</dl></section>
    ${sk ? `<section class="town-sec"><h4>\u57CE\u5E02</h4><dl class="town-facts">${sk.city ? f("\u7C7B\u578B", AXIS_LABEL.kind[sk.city.kind]) + (input.climate.koppenName ? f("\u6C14\u5019", esc(input.climate.koppenName)) : "") + f("\u5730\u8C8C", landscapeLabel(sk.landscape, sk.axes.terrain)) + f("\u5F62\u5236", AXIS_LABEL.plan[sk.city.plan]) + f("\u5EFA\u7B51\u4F20\u7EDF", esc(AXIS_LABEL.culture[sk.axes.culture])) + f("\u4E3B\u8981\u5EFA\u6750", esc(AXIS_LABEL.material[sk.axes.material])) + f("\u57CE\u9632", sk.city.daughterCity ? "\u5B50\u6BCD\u57CE \xB7 " + wallLabel : wallLabel) + f("\u57CE\u95E8", (sk.fort?.gates.length || 0) + (sk.city.daughterCity?.addedGateCount ?? 0)) : ""}${f("\u8857\u5ED3", st.blocks)}${f("\u5EFA\u6210\u533A", (sk.params.builtArea / 1e6).toFixed(2) + " km\xB2")}${f("\u6865", st.bridges)}${f("\u7801\u5934", st.docks)}${f("\u90CA\u5916\u6751\u843D", (st.villages || 0) + (st.hamlets ? " \xB7 \u5C0F\u805A\u843D " + st.hamlets : ""))}</dl></section>` : ""}
    ${sk && sk.streets && sk.streets.length ? `<section class="town-sec"><h4>\u4E3B\u8981\u8857\u9053</h4><p class="town-chips">${sk.streets.slice(0, 14).map((t) => `<span${t.cls === 0 ? ' class="main"' : ""} data-town-label="street|${esc(t.name)}" title="\u53CC\u51FB\u6539\u540D">${esc(labelText("street", t.name))}</span>`).join("")}</p></section>` : ""}
    ${lm.length ? `<section class="town-sec"><h4>\u5EFA\u7B51${sk.faith ? ` \xB7 ${esc(sk.faith.name)}` : ""}</h4><dl class="town-facts one">${lm.slice(0, 12).map((l) => f(esc(l.generic), `<span data-town-label="${esc(l.kind + "|" + l.text)}" title="\u53CC\u51FB\u6539\u540D">${esc(labelText(l.kind, l.text))}</span>`)).join("")}</dl></section>` : ""}
    <div class="town-route">${opts.onRoute ? `<button data-act="route0">\u4ECE\u8FD9\u91CC\u51FA\u53D1</button><button data-act="route1">\u5230\u8FD9\u91CC\u53BB</button>` : ""}</div>
    <details class="town-more" data-k="layout"${keepOpen.has("layout") ? " open" : ""}><summary>\u5E03\u5C40\u8BBE\u5B9A</summary>
      <p class="town-note">\u8FD9\u5F20\u57CE\u56FE\u7B2C\u4E00\u6B21\u751F\u6210\u65F6\u5C31\u8BB0\u8FDB\u4E86\u4E16\u754C\u5B58\u6863\uFF0C\u4E0B\u6B21\u6253\u5F00\u8FD8\u662F\u8FD9\u4E00\u7248\u3002\u6539\u4E86\u4EE5\u4E0B\u8BBE\u5B9A\u6216\u6362\u4E00\u7248\uFF0C\u4F1A\u8BB0\u6210\u65B0\u7684\u4E00\u7248\u3002</p>
      <div class="town-axes">${axesHtml}</div>
      <div class="town-route"><button data-act="variant">${ICON.dice}\u6362\u4E00\u7248</button><button data-act="resetLayout">\u6062\u590D\u81EA\u52A8</button><span class="town-ver">\u7B2C ${variant + 1} \u7248</span></div>
    </details>
    ${sk ? `<details class="town-more" data-k="notes"${keepOpen.has("notes") ? " open" : ""}><summary>\u63A8\u5BFC\u8BF4\u660E</summary><ul class="town-notes">${sk.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></details>
    <details class="town-more" data-k="perf"${keepOpen.has("perf") ? " open" : ""}><summary>\u6027\u80FD\u4E0E\u68C0\u67E5</summary><dl class="town-facts">${f("\u9996\u56FE", (metrics.firstFrameMs ?? "\u2014") + " ms")}${f("\u4E16\u754C\u8F93\u5165", (metrics.inputMs ?? "\u2014") + " ms")}${f("Worker \u9AA8\u67B6", (metrics.workerSkeletonMs ?? "\u2014") + " ms")}${f("\u7EC6\u8282\u8857\u5ED3", (metrics.detailBlocks || 0) + " \u5757 / " + (metrics.detailWorkerMs || 0) + " ms")}${f("\u53EF\u89C1\u5EFA\u7B51", renderer.visibleBuildings)}${f("\u5E27\u65F6 P95", p95(frames).toFixed(1) + " ms")}</dl><div class="town-route"><button data-act="audit">\u5408\u6CD5\u6027\u68C0\u67E5</button></div>${a ? `<pre class="town-audit">${esc(JSON.stringify({ ok: a.ok, \u6563\u5217: a.hash, \u9053\u8DEF: a.roads, \u5730\u5757: a.lots, \u5EFA\u7B51: a.buildings, \u7801\u5934: a.docks, \u57CE\u9632: a.walls }, null, 1))}</pre>` : ""}</details>` : ""}`;
    for (const s2 of inf.querySelectorAll("select[data-axis]")) {
      const ax = s2.dataset.axis;
      if (sk) s2.querySelector("option[value=auto]").textContent = "\u81EA\u52A8\xB7" + (AXIS_LABEL[ax][sk.autoAxes[ax]] || sk.autoAxes[ax] || "");
      s2.value = axes[ax];
    }
    inf.scrollTop = scroll;
  }
  function runAudit() {
    if (!worker || !skeleton) return;
    status("\u6B63\u5728\u9010\u5757\u751F\u6210\u5E76\u68C0\u67E5\u2026");
    worker.postMessage({ type: "audit", job });
  }
  async function open(o) {
    ensureBox();
    labelNames = {};
    if (tagsUI && tagsUI.isOpen) tagsUI.toggle(false);
    opts = o;
    skeleton = null;
    cityExtent = null;
    input = null;
    extra = null;
    placeWin();
    syncInfo();
    if (o.extra) {
      extra = { mixPending: true };
      Promise.resolve().then(() => o.extra()).then((x) => {
        if (opts !== o) return;
        extra = x || {};
        renderInfo();
      }).catch((e) => {
        console.warn(e);
        if (opts === o) {
          extra = {};
          renderInfo();
        }
      });
    }
    metrics.t0 = o.t0 ?? performance.now();
    metrics.firstFrameMs = void 0;
    metrics.audit = null;
    box2.hidden = false;
    document.body.classList.add("town-open");
    syncEyebrow();
    const h = $(box2, ".town-name");
    h.textContent = o.title;
    h.dataset.nameId = o.nameId || "city:" + o.idx;
    resize();
    renderer.sk = null;
    renderer.draw(cam);
    status("\u6B63\u5728\u8BFB\u53D6\u4E16\u754C\u8F93\u5165\u2026");
    renderInfo();
    const myJob = ++job;
    if (worker && busy) {
      worker.terminate();
      worker = null;
      busy = false;
    }
    const t1 = performance.now();
    const m = await o.host.call(o.inputType || "cityInput", o.inputArgs ? { ...o.inputArgs, worldKey: o.host.worldKey() } : { idx: o.idx, worldKey: o.host.worldKey() });
    if (myJob !== job || opts !== o) return;
    input = m && m.data;
    metrics.inputMs = +(performance.now() - t1).toFixed(1);
    metrics.adapterMs = input && input.adapterMs;
    if (!input) {
      status("\u8BE5\u57CE\u5E02\u6CA1\u6709\u53EF\u7528\u7684\u4E16\u754C\u8F93\u5165");
      return;
    }
    renderInfo();
    axes = { culture: "auto", material: "auto", terrain: "auto", kind: "auto", plan: "auto" };
    variant = 0;
    const saved = o.store && o.store.get();
    labelNames = saved && saved.names && typeof saved.names === "object" ? { ...saved.names } : {};
    if (saved && saved.axes) {
      for (const k of Object.keys(axes)) if (saved.axes[k] && (saved.axes[k] === "auto" || AXIS_LABEL[k] && AXIS_LABEL[k][saved.axes[k]])) axes[k] = saved.axes[k];
      variant = Math.max(0, saved.variant | 0);
      o._stored = true;
    }
    try {
      await attachPlan(input, true);
    } catch (err) {
      console.warn("\u6587\u5316\u5E93\u57CE\u5E02\u89C4\u5212\u8BFB\u53D6\u5931\u8D25", err);
    }
    if (myJob !== job || opts !== o) return;
    for (const s2 of box2.querySelectorAll("select[data-axis]")) s2.value = axes[s2.dataset.axis];
    regenerate();
  }
  function close() {
    if (!box2 || box2.hidden) return;
    if (tagsUI && tagsUI.isOpen) tagsUI.toggle(false);
    box2.hidden = true;
    if (tagsUI) tagsUI.sync();
    document.body.classList.remove("town-open");
    job++;
    if (worker && busy) {
      worker.terminate();
      worker = null;
      busy = false;
    }
    const o = opts;
    opts = null;
    o?.onClose();
  }
  async function classify(host, idx) {
    const m = await host.call("cityInput", { idx, worldKey: host.worldKey() });
    if (!m || !m.data) return null;
    const w = new Worker(new URL("town/town-worker.js?build=" + BUILD, document.baseURI).href);
    try {
      return await new Promise((res, rej) => {
        w.onmessage = (e) => res(e.data.result);
        w.onerror = (e) => rej(e);
        w.postMessage({ type: "classify", job: -9, input: m.data });
      });
    } finally {
      w.terminate();
    }
  }
  function setCamera(s, cx = cam.cx, cy = cam.cy) {
    fitted = false;
    cam.s = s;
    cam.cx = cx;
    cam.cy = cy;
    schedule();
  }
  function setAxes(a, v = variant) {
    axes = { ...axes, ...a };
    variant = v;
    saveState();
    regenerate();
  }
  function frameStats() {
    return { p95: p95(frames), mean: frames.reduce((s, v) => s + v, 0) / (frames.length || 1), n: frames.length };
  }
  var TownView = { open, close, classify, get isOpen() {
    return !!box2 && !box2.hidden;
  }, get skeleton() {
    return skeleton;
  }, metrics, setCamera, setAxes, frameStats, resetFrames() {
    frames.length = 0;
  }, get camera() {
    return { ...cam };
  }, get renderer() {
    return renderer;
  }, audit: runAudit, get pending() {
    if (!box2 || box2.hidden) return false;
    return busy || !skeleton || cam.s >= 0.33 && renderer.visibleIds(cam, 0).some((id) => !renderer.hasDetail(id));
  } };

  // 星球推演 · 城市生成器源码/src/entry-view.js
  self.TownView = TownView;
})();
