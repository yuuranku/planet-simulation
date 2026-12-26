(() => {
  // 星球推演 · 城市生成器源码/src/harbor-paths.ts
  function layers() {
    return { footprint: new Path2D(), borders: new Path2D(), joints: new Path2D(), posts: new Path2D(), freight: new Path2D(), bindings: new Path2D() };
  }
  function harborPaths(docks, stoneQuay) {
    const paths = { timber: layers(), stone: layers(), mole: layers(),
      awning: new Path2D(), awningShade: new Path2D(), awningRidge: new Path2D() };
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
        // 装卸棚靠栈桥一侧，按固定开间放置。另一侧至少留出三米给搬运和通行。
        const span = width >= 8 ? 8 : 6, depthM = span / 2;
        const covered = width - depthM - 1 >= 3 && length >= 36;
        if (covered) {
          const a = 3 / length, b = (3+span) / length;
          const u = 1 / width, v = (1 + depthM) / width, ridge = (u+v)/2;
          const roof = (path, near, far) => {
            path.moveTo(...point(a, near));
            path.lineTo(...point(b, near));
            path.lineTo(...point(b, far));
            path.lineTo(...point(a, far));
            path.closePath();
          };
          roof(paths.awning, u, v);
          roof(paths.awningShade, ridge, v);
          paths.awningRidge.moveTo(...point(a,ridge));
          paths.awningRidge.lineTo(...point(b,ridge));
        }
        const stacks = length >= 50 ? 2 : 1;
        for (let j = 0; j < stacks; j++) {
          const t = Math.max(covered ? (4.5+span)/length : 0, 0.26 + 0.3 * j), depth = Math.min(0.25, 1.7 / width);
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
    if (scale >= .48) {
      ctx.fillStyle = "#c68651";
      ctx.fill(paths.awning);
      ctx.fillStyle = "#8a5139";
      ctx.fill(paths.awningShade);
      ctx.strokeStyle = "#573e31";
      ctx.lineWidth = .4;
      ctx.stroke(paths.awning);
      ctx.strokeStyle = "#e0b37d";
      ctx.stroke(paths.awningRidge);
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
  // 院落裸地、树冠和幸存耕地沿用同一地方材料，保持与城外地表的过渡。
  const realmPaint = {
    "永燃火原":["946844","a59058","69523b","b78c6e"],
    "霜魂冰原":["618582","b4c7b5","819d96","d0dce0"],
    "结晶荒原":["676375","aaa78e","90839c","b6adbc"],
    "古灵森林":["255847","8eb481","609060","b0b395"],
    "虚空裂隙":["51435b","aaa18e","88728c","b6a7ad"],
    "魔瘴沼泽":["4d5c44","97a778","747e60","aaa389"],
    "禁魔区":["676956","b9b08e","94937c","c2baa8"]
  };
  function landscapeArt({ zone, cover, realm, realmShare }) {
    const art=palettes[cover] || palettes[zone], ink=realmPaint[realm];
    if (!ink || realmShare < .2) return art;
    const [wood,leaf,park,bare]=ink;
    return {...art, wood:"#"+wood,leaf:"#"+leaf,park:"#"+park,bare:"#"+bare,garden:rgb(leaf)};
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
  // 每个穹室用分区的实际外接半径封边。相邻壳体截在中间接缝，避免多层玻璃遮住街坊。
  function drawDeepDomes(c,shells,px) {
    const arc=(x,y,r,a=0,b=2*Math.PI)=>{
      c.beginPath(); c.arc(x,y,r,a,b); c.stroke();
    };
    for(const q of shells) {
      const {x,y,r}=q;
      c.save();
      c.translate(x,y);
      for(const other of shells) {
        if(other===q)continue;
        const dx=other.x-x,dy=other.y-y,d=Math.hypot(dx,dy);
        if(d>=r+other.r)continue;
        const angle=Math.atan2(dy,dx),edge=(r*r-other.r*other.r+d*d)/(2*d);
        c.rotate(angle);
        c.beginPath();c.rect(-r-9,-r-9,Math.max(0,r+9+edge),2*r+18);c.clip();
        c.rotate(-angle);
      }
      const glass=c.createRadialGradient(-r*.21,-r*.3,r*.06,0,0,r);
      glass.addColorStop(0,"rgba(235,255,240,.16)");
      glass.addColorStop(.54,"rgba(127,225,219,.04)");
      glass.addColorStop(.84,"rgba(85,208,222,.13)");
      glass.addColorStop(.94,"rgba(183,254,246,.31)");
      glass.addColorStop(1,"rgba(28,114,136,.50)");
      c.fillStyle=glass;
      c.beginPath();c.arc(0,0,r,0,Math.PI*2);c.fill();
      c.strokeStyle="rgba(12,56,79,.71)";c.lineWidth=Math.max(6,3.2*px);arc(0,0,r);
      c.strokeStyle="#85ccd0";c.lineWidth=Math.max(3,2*px);arc(0,0,r);
      c.strokeStyle="#e0fff0";c.lineWidth=Math.max(1.25,.93*px);arc(0,0,r-1.5);
      c.lineCap="round";
      c.strokeStyle="rgba(229,255,252,.56)";c.lineWidth=Math.max(1,r*.035);
      arc(0,0,r*.91,3.59,4.32);arc(0,0,r*.91,4.42,4.51);
      c.strokeStyle="rgba(229,255,252,.50)";c.lineWidth=Math.max(1.1,.74*px);
      arc(0,0,r*.96,3.22,4.84);arc(0,0,r*.93,.36,1.34);
      c.strokeStyle="rgba(245,255,244,.30)";c.lineWidth=r*.067;
      arc(0,0,r*.8,3.94,4.27);
      for(const t of q.gates){
        c.save();c.rotate(t);c.translate(r,0);
        c.fillStyle="#345560";c.fillRect(-5,-9,10,18);
        c.fillStyle="#e2e3bc";c.fillRect(-6,-4.4,12,8.8);
        c.fillStyle="#ffcc75";
        for(const y of [-7,7])c.fillRect(-2.6,y-1.6,5.2,3.2);
        c.restore();
      }
      c.restore();
    }
  }
  // 苔地或礁岩上的群落。预制件只在本层第一次绘制时制版，随地表林木一起分块裁剪。
  const deepArt=new Map();
  function colonyArt(cave,index){
    const id=index+(cave?36:0);
    if(deepArt.has(id))return deepArt.get(id);
    const cv=document.createElement("canvas");
    cv.width=cv.height=88;
    const c=cv.getContext("2d"),kind=Math.floor(index/6),v=index%6;
    const ink=cave?"#413333":"#1a4248",light=cave?"#f1dbac":"#f3ebcb";
    let seed=701+id*133;
    const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    c.translate(44,44);c.scale(v%2?-2:2,2);c.rotate((rand()-.5)*.57);
    c.lineJoin=c.lineCap="round";
    const fill=(color,stroke,w=1.2)=>{
      c.fillStyle=color;c.fill();
      if(stroke){c.strokeStyle=stroke;c.lineWidth=w;c.stroke();}
    };
    const oval=(x,y,a,b,col,pen,ang=0)=>{
      c.beginPath();c.ellipse(x,y,a,b,ang,0,Math.PI*2);fill(col,pen);
    };
    const path=(p,col,pen)=>{
      c.beginPath();c.moveTo(...p[0]);
      for(const pt of p.slice(1))c.lineTo(...pt);
      c.closePath();fill(col,pen);
    };
    oval(.8,3.9,16,11,cave?"#22131b57":"#072c426b");
    const stone=cave?["#806863","#987c63","#766164"]:["#558588","#779a85","#527c73"];
    for(let i=0;i<9;i++){
      const a=i*2.4,r=i*1.72,x=r*Math.cos(a),y=.73*r*Math.sin(a)+2;
      oval(x,y,3+rand()*3,2+rand()*2,stone[i%3],ink,a);
      oval(x-1,y-1,1.6,.8,"#fff4c078",null,a);
    }
    if(kind===0||kind===1&&cave){
      const colors=kind?["#8a7392","#67a09e","#957d8d"]:stone;
      for(let i=0;i<5;i++){
        const x=(i%2?1:-1)*i*2.9,y=i*2.7-2,h=(15-i*2)*(.7+rand()*.53),w=3+rand()*2.3;
        const t=x+rand()*5-2.5;
        path([[x-w,y],[x-w*.72,y-h*.56],[t,y-h],[x+w,y-1],[x+.8,y+3]],colors[v%3],ink);
        path([[x-w,y],[x-w*.72,y-h*.56],[t,y-h],[x,y-1]],kind?"#c6ebd9":"#fff0cb9c");
        path([[x,y-1],[t,y-h],[x+w,y-1],[x+.8,y+3]],"#1d26344c");
      }
    }else if(kind===2){
      // 海带或地下蕨丛，叶片错生。
      for(let i=0;i<10;i++){
        c.save();c.rotate(i*2.4);
        const l=10+rand()*8,w=1.7+rand()*2.5;
        c.beginPath();c.moveTo(0,4);c.bezierCurveTo(-w*2,-3,-w,-l+2,3,-l);
        c.bezierCurveTo(-.6,-l+3,w*2,-3,0,4);
        fill((cave?["#88925f","#778566","#a2a067"]:["#43987c","#568662","#8ba557"])[(v+i)%3],ink,1);
        c.beginPath();c.moveTo(0,1);c.quadraticCurveTo(-1,-6,1,-l+3);c.strokeStyle="#dfefb878";c.lineWidth=.85;c.stroke();
        c.restore();
      }
    }else if(!cave&&kind===5){
      // 扇形鹿角珊瑚
      const fan=new Path2D(),tips=[];
      function branch(x,y,a,len,depth){
        const u=x+Math.sin(a)*len,w=y-Math.cos(a)*len;
        fan.moveTo(x,y);fan.lineTo(u,w);
        if(!depth){tips.push([u,w]);return;}
        branch(u,w,a-.28-.48*rand(),len*.78,depth-1);
        branch(u,w,a+.3+.48*rand(),len*.78,depth-1);
      }
      for(const angle of [-.98,-.08,1.08])branch(0,8,angle,6.4,3);
      c.lineWidth=3.7;c.strokeStyle=ink;c.stroke(fan);
      c.lineWidth=2.1;c.strokeStyle=["#e68767","#cc8974","#d99865"][v%3];c.stroke(fan);
      for(const p of tips)oval(...p,1.1,1.1,light);
    }else{
      const tint=cave?[["#b57755","#d99864"],["#53988e","#93c1a0"],["#946275","#c98c87"]]:
        [["#be7266","#e9a476"],["#b78d56","#e1bc74"],["#987280","#ce928c"]];
      const colors=tint[(v+kind)%3],num=kind===4?8:5;
      for(let i=0;i<num;i++){
        const x=(rand()-.5)*21,y=-5+i*15/num,r=(kind===4?2.4:4.2)+rand()*3;
        if(!cave&&kind===4){
          oval(x,y,r*.86,r,colors[0],ink);
          oval(x,y-r*.74,r*.76,r*.54,"#654235",light);
        }else{
          oval(x+1,y+1,r,.73*r,ink);
          if(cave){
            oval(x,y-1,1.9,r*.93,"#ead9af",ink,.13);
            oval(x,y-r*.85,r,r*.78,colors[0],ink);
            oval(x-1,y-r*1.07,r*.76,r*.49,colors[1]);
            for(let j=0;j<3;j++)oval(x+(rand()-.5)*r,y-r*(.87+rand()*.45),.69,.55,light);
          }else{
            c.beginPath();
            for(let j=0;j<26;j++){
              const a=j*2*Math.PI/26,z=(j%2?.85:1.18)*r;
              c.lineTo(x+Math.cos(a)*z,y-1+Math.sin(a)*z*.8);
            }
            c.closePath();fill(colors[1],ink,.95);
            oval(x,y-1,r*.61,r*.49,colors[0]);
            oval(x-.8,y-2,r*.26,r*.17,light);
          }
        }
      }
    }
    deepArt.set(id,cv);
    return cv;
  }
  function paintColonies(c,deep,tiles){
    const p=deep.colonies;
    c.imageSmoothingQuality="low";
    for(const tile of tiles)if(tile.colonies)for(const i of tile.colonies){
      const r=p[i+2];
      c.drawImage(colonyArt(deep.cave,p[i+3]),p[i]-r,p[i+1]-r,2*r,2*r);
    }
    c.imageSmoothingQuality="high";
  }
  // 树干的内壁交给树城。低枝沿外缘抽生，板根由同一条米制骨架收进根颈。
  // 取景可跨城图边缘，所有路径只按世界树种子构造一次。
  function treeStem({cx,cy,seed,arms,squeeze},roads) {
    const R=()=>((seed=Math.imul(1664525,seed)+1013904223)>>>0)/4294967296;
    // 低枝与叶片按绘制顺序分色合并。近景才绘制叶脉、花蕊。
    const inks=[];
    const layer=(color,fine=false)=>{
      const path=new Path2D();
      inks.push({path,color,fine});
      return path;
    };
    const dark=layer("#41291845"),oak=layer("#7544214b"),fold=layer("#361e1666"),rim=layer("#d4935669");
    const tau=2*Math.PI;
    const lip=(a)=>630+22*Math.sin(3*a+.6)+13*Math.sin(5*a+1.3)+9*Math.cos(8*a+1);
    const edge=(a)=>830+20*Math.cos(a*9)+34*Math.sin(a*5+.3)+12*Math.sin(a*31)+7*Math.cos(a*43+2);
    const point=(a,r)=>[cx+squeeze*r*Math.cos(a),cy+r*Math.sin(a)];
    function ring(p,radius,reverse=false) {
      for(let j=0;j<640;j++){
        const a=(reverse?-1:1)*j*tau/640,pt=point(a,radius(a));
        if(j)p.lineTo(...pt);else p.moveTo(...pt);
      }
      p.closePath();
    }
    const mask=new Path2D();
    mask.rect(cx-1820,cy-1820,3640,3640);
    ring(mask,()=>535,true);
    function contour(p,points,flip) {
      const a=flip?points.reverse():points;
      if(!flip)p.moveTo(...a[0]);else p.lineTo(...a[0]);
      for(let i=1;i<a.length-1;i++) {
        p.quadraticCurveTo(...a[i],(a[i][0]+a[i+1][0])*.5,(a[i][1]+a[i+1][1])*.5);
      }
      p.lineTo(...a.at(-1));
      if(flip)p.closePath();
    }
    // 根颈沿实有板根的弧线隆起。每条树皮沟在不同距离变细，避免中心出现对称的尖角。
    for(const arm of arms) {
      if(arm.length<2)continue;
      function flute(p,offset,size,n) {
        n=Math.min(n,arm.length);
        const a=[],b=[],phase=R()*6.28;
        for(let i=0;i<n;i++){
          const q=arm[i],before=arm[i-1]||q,after=arm[i+1]||q;
          const dx=after.x-before.x,dy=after.y-before.y,L=Math.hypot(dx,dy)||1;
          const f=i/(n-1),w=q.w*Math.min(1,i/12);
          const e=w*(offset+.035*Math.sin(i*.57+phase))*(1-.29*f*f);
          const r=w*size*(1-f*f)**2*(.9+.1*Math.cos(i*.85+phase));
          a.push([q.x-dy*(e+r)/L,q.y+dx*(e+r)/L]);
          b.push([q.x-dy*(e-r)/L,q.y+dx*(e-r)/L]);
        }
        contour(p,a,false);contour(p,b,true);
      }
      flute(dark,.05,.91,arm.length);
      flute(oak,-.1,.75,arm.length-2);
      for(let i=-6;i<=6;i++){
        const offset=i*.082+.032*R(),n=29+Math.floor(17*R());
        flute(fold,offset,.025+R()*.08,n);
        flute(rim,offset-.04,.035+R()*.04,n);
      }
    }
    // 木质外壁的亮棱并不闭合成同心环。纵沟从凹口延至根颈，随根脊起伏。
    const trunk=layer(null),bark=layer("#51321eb5"),raised=layer("#a2754783"),groove=layer("#462d1b80");
    ring(trunk,()=>915);ring(trunk,()=>530,true);
    // 两侧的切线在木纹末梢汇合，树壁向板根过渡的地方保留细碎的亮纹。
    for(let j=0;j<236;j++) {
      const a=tau*(j+R()*.45)/236,delta=.004+.021*R(),end=edge(a)+R()*42;
      const t=lip(a)-R()*85,curve=.016+R()*.043;
      const p1=t+.34*(end-t),p2=t+.68*(end-t);
      const u1=a+curve*.82,u2=a+curve*.28;
      for(const [p,u,w] of [[bark,0,delta],[raised,-delta*.73,delta*.69],[groove,delta*.57,.0023]]) {
        p.moveTo(...point(a+u,t));
        p.bezierCurveTo(...point(u1+u-w,p1),...point(u2+u-w*.63,p2),...point(a+u+curve,end));
        p.bezierCurveTo(...point(u2+u+w*.66,p2),...point(u1+u+w,p1),...point(a+u,t));
        p.closePath();
      }
    }
    const wood=layer("#583720a6"),grain=layer("#b8814f8c");
    const split=inks.length,shadow=layer("#251e187c");
    const tiers=Array.from({length:3},(_,i)=>({
      base:layer(["#243823","#2a462c","#335132"][i]),
      mid:layer(["#395a35","#4a6937","#54753d"][i]),
      shade:layer("#233d2499"),
      light:layer(["#61833f","#759446","#8fa850"][i]),
      twig:layer("#433522aa",true),underside:layer("#2c512dbb",true),
      leaves:layer(["#80a454","#90ae5a","#acbc5f"][i],true),
      veins:layer("#d3d785a8",true),flowers:layer("#e1ac45"),pollen:layer("#ffe997",true)
    }));
    function blade(path,x,y,a,l,w) {
      const dx=Math.cos(a)*l,dy=Math.sin(a)*l,ex=dy*w,ey=-dx*w;
      path.moveTo(x,y);
      path.quadraticCurveTo(x+.55*dx+ex,y+.55*dy+ey,x+dx,y+dy);
      path.quadraticCurveTo(x+.56*dx-.74*ex,y+.56*dy-.74*ey,x,y);
      path.closePath();
    }
    function tuft(ink,x,y,r,a) {
      const clump=(path,x,y,size)=>drawCanopy(path,x,y,size,"broad");
      clump(shadow,x+r*.43+13,y+r*.55+20,r*1.13);
      clump(ink.base,x,y,r*1.06);
      clump(ink.mid,x-r*.13,y-r*.16,r*.91);
      const bloom=R()<.16;
      for(let j=0;j<14;j++) {
        const angle=j*2.4+a,d=r*Math.sqrt(R()),s=r*(.15+.28*R());
        const u=x+d*Math.cos(angle),v=y+d*Math.sin(angle);
        clump(ink.shade,u+s*.12,v+s*.22,s*1.1);
        clump(ink.light,u-s*.14,v-s*.18,s*.83);
        const t=angle+R()*.5,dx=s*Math.cos(t),dy=s*Math.sin(t);
        blade(ink.twig,u-.55*dx,v-.55*dy,t,s*1.4,.045);
        for(let l=0;l<8;l++){
          const A=t+(l%2?-1:1)*(.33+.94*R());
          const px=u+dx*(l*.15-.6),py=v+dy*(l*.15-.6),size=s*(.39+.42*R());
          blade(ink.underside,px+size*.08,py+size*.13,A,size*1.03,.48);
          blade(ink.leaves,px,py,A,size,.38);
          blade(ink.veins,px,py,A,size*.85,.037);
        }
        if(bloom && j%3===0) {
          for(let m=0;m<5;m++)blade(ink.flowers,u,v,m*1.2566+t,2.2+.42*s,.57);
          clump(ink.pollen,u,v,1.1+s*.1);
        }
      }
    }
    // 以实际栈道的最近点为准，低枝及其叶片都绕开入口。
    function clear(x,y,pad) {
      if(roads)for(const {pts:[ax,ay,bx,by]} of roads) {
        const dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1)));
        const u=x-ax-dx*t,v=y-ay-dy*t,d=Math.hypot(u,v);
        if(d<pad && d>0){x+=u*(pad/d-1);y+=v*(pad/d-1);}
      }
      return [x,y];
    }
    for(let k=0;k<37;k++) {
      const angle=tau*(k+R()*.61)/37;
      const level=k%3,base=lip(angle)+81,reach=180+260*R();
      const turn=(R()-.5)*.46;
      const center=clear(...point(angle,base),38);
      const joint=clear(...point(angle+.7*turn,base+reach*.57),92);
      const tip=clear(...point(angle+turn,base+reach),95);
      const tangent=Math.atan2(joint[1]-center[1],joint[0]-center[0]);
      const dx=Math.sin(tangent),dy=-Math.cos(tangent);
      // 枝条从树壁里逐渐隆起，起笔也收成尖端，避免树干上出现平直的切口。
      const baseX=center[0]-dy*83,baseY=center[1]+dx*83;
      wood.moveTo(baseX,baseY);
      wood.quadraticCurveTo(center[0]-dy*39-dx*19,center[1]+dx*39-dy*19,center[0]-dx*22,center[1]-dy*22);
      wood.quadraticCurveTo(joint[0]-dx*15,joint[1]-dy*15,...tip);
      wood.quadraticCurveTo(joint[0]+dx*15,joint[1]+dy*15,center[0]+dx*22,center[1]+dy*22);
      wood.quadraticCurveTo(center[0]-dy*39+dx*19,center[1]+dx*39+dy*19,baseX,baseY);
      wood.closePath();
      blade(grain,baseX,baseY,tangent,reach*.48+75,.072);
      for(let j=0;j<5;j++){
        const a=angle+j*2.4,r=21+R()*72,q=j<2?joint:tip;
        const radius=36+R()*51;
        const [x,y]=clear(q[0]+r*Math.cos(a),q[1]+r*Math.sin(a),radius*1.64+14);
        tuft(tiers[level],x,y,radius,a);
      }
    }
    return {cx,cy,sx:squeeze,mask,wood:inks.slice(0,split),shade:[inks[split]],leaves:inks.slice(split+1)};
  }
  function drawRootWalks(c,tiles,px) {
    c.save();
    c.lineCap="butt";
    for(const tile of tiles)if(tile.walks)for(const [w,path] of tile.walks) {
      c.lineWidth=Math.max(2*px,w)+1.3;
      c.strokeStyle="#513823";c.stroke(path);
      c.lineWidth-=1.3;
      c.strokeStyle="#c7a474";c.stroke(path);
      if(px<1.9) {
        c.setLineDash([.21,1.15]);
        c.strokeStyle="#81613f";c.stroke(path);
        c.setLineDash([]);
      }
    }
    c.restore();
  }
  function drawButtress(c,tiles,px,cam) {
    for(const [name,color] of [["moss","rgba(64,82,36,.67)"],["bark","rgba(63,42,25,.65)"],["rib","rgba(218,172,103,.48)"]]) {
      c.fillStyle=color;
      for(const tile of tiles)if(tile[name])c.fill(tile[name]);
    }
    drawStem(c,tiles,px,cam,"wood");
  }
  // 树影落在林下小树上，露出栈道，最后画高处枝叶。区域和城图共用此顺序。
  function drawStem(c,tiles,px,cam,part) {
    for(const tile of tiles)if(tile.stem) {
      const {cx,cy,sx}=tile.stem;
      if(Math.hypot((Math.abs(cx-cam.cx)+cam.w*px*.5)/sx,Math.abs(cy-cam.cy)+cam.h*px*.5)<531)continue;
      c.save();
      c.clip(tile.stem.mask,"evenodd");
      for(const ink of tile.stem[part]) {
        if(ink.fine && px>3)continue;
        c.globalAlpha=ink.fine?Math.min(1,3-px):1;
        if(ink.color)c.fillStyle=ink.color;
        else {
          // 木质由实心树壁收进隆起的板根，不在两者之间套一圈暗色硬边。
          const g=c.createRadialGradient(cx,cy,602,cx,cy,892);
          g.addColorStop(0,"#704529");
          g.addColorStop(.38,"#785232ed");
          g.addColorStop(.75,"#6940246b");
          g.addColorStop(1,"#613d2500");
          c.fillStyle=g;
        }
        c.fill(ink.path);
      }
      c.restore();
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
    if(sk.deep){
      const p=sk.deep.colonies;
      for(let i=0;i<p.length;i+=4){
        const x=p[i],y=p[i+1],r=p[i+2],cell=tile(x-r,y-r,x+r,y+r);
        (cell.colonies??=[]).push(i);
      }
    }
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
      if(sk.deep?.cave) {
        const group=tile(l,t,r,b);
        const shelf=group.fields[tone[k]] ??= new Path2D();
        const lip=group.lip ??= new Path2D(), clusters=group.clusters ??= new Path2D();
        const spores=group.spores ??= new Path2D();
        let seed=Math.imul(k+1,2654435761);
        const R=()=>((seed=Math.imul(1664525,seed)+1013904223)>>>0)/4294967296;
        const mid=(z+a)/2;
        shelf.moveTo((pts[a]+pts[z-2])/2,(pts[a+1]+pts[z-1])/2);
        for(let i=a;i<z;i+=2){
          const j=i+2<z?i+2:a;
          shelf.quadraticCurveTo(pts[i],pts[i+1],(pts[i]+pts[j])/2,(pts[i+1]+pts[j+1])/2);
        }
        shelf.closePath();
        for(let i=a+2;i<mid-2;i+=2) {
          const j=z-2-(i-a);
          const ratio=pts[i+1]<pts[j+1] ? .88 : .12;
          const L=pts[j]+ratio*(pts[i]-pts[j]), T=pts[j+1]+ratio*(pts[i+1]-pts[j+1]);
          if(i===a+2)lip.moveTo(L,T); else lip.lineTo(L,T);
          if (R()>.68)continue;
          // 成簇分布在湿润基质上，仅近景显出菌盖与亮边。
          const n=1+Math.floor(R()*4);
          for(let m=0;m<n;m++){
            const u=.14+R()*.72, x=pts[j]+u*(pts[i]-pts[j])+R()*2-1, y=pts[j+1]+u*(pts[i+1]-pts[j+1])+R()*2-1;
            const radius=.72+R()*2.23;
            clusters.moveTo(x+radius,y);
            clusters.ellipse(x,y,radius,radius*.82,0,0,2*Math.PI);
            spores.moveTo(x+.39*radius,y-.28*radius);
            spores.arc(x-.15*radius,y-.28*radius,radius*.54,0,2*Math.PI);
          }
        }
        continue;
      }
      const paths = tile(l, t, r, b).fields, p = paths[tone[k]] ??= new Path2D();
      p.moveTo(pts[a], pts[a + 1]);
      for (let i = a + 2; i < z; i += 2) p.lineTo(pts[i], pts[i + 1]);
      p.closePath();
      if (sk.siteGeo?.fieldDistrict?.terrace) for(const hole of sk.siteGeo.fieldDistrict.fields[k].holes) {
        p.moveTo(hole[0],hole[1]);
        for(let i=2;i<hole.length;i+=2) p.lineTo(hole[i],hole[i+1]);
        p.closePath();
      }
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
    const roots=sk.terrainImage.buttress;
    if (roots) {
      for(const name of ["bark","rib","moss"]) {
        const p=roots[name];
        for(let i=0;i<p.length;i+=8) {
          const x=p[i],y=p[i+1],u=p[i+4],v=p[i+5];
          const cell=tile(Math.min(x,u)-9,Math.min(y,v)-9,Math.max(x,u)+9,Math.max(y,v)+9);
          const path=cell[name]??=new Path2D();
          path.moveTo(x,y);path.lineTo(p[i+2],p[i+3]);
          path.lineTo(u,v);path.lineTo(p[i+6],p[i+7]);path.closePath();
        }
      }
      const walks=roots.walks;
      if(walks)for(let i=0;i<walks.length;i+=5) {
        const x=walks[i],y=walks[i+1],u=walks[i+2],v=walks[i+3],w=walks[i+4];
        const cell=tile(Math.min(x,u),Math.min(y,v),Math.max(x,u),Math.max(y,v));
        const list=cell.walks??=new Map();
        if(!list.has(w))list.set(w,new Path2D());
        const path=list.get(w);
        path.moveTo(x,y);path.lineTo(u,v);
      }
      if(roots.stem) {
        const {cx,cy}=roots.stem;
        tile(cx-1750,cy-1750,cx+1750,cy+1750).stem=treeStem(roots.stem,sk.treeGates && sk.roads);
      }
    }
    const basalt=sk.terrainImage.basalt;
    if (basalt) {
      segments("crust",basalt.veins);
      segments("ember",basalt.hot);
      segments("fault",basalt.ribs);
      const stones=basalt.chips;
      for(let k=0;k<stones.length;k+=4) {
        const x=stones[k],y=stones[k+1],r=stones[k+2],a=stones[k+3];
        const dx=r*Math.cos(a),dy=r*Math.sin(a),tileAt=tile(x-r,y-r,x+r,y+r);
        const shadow=tileAt.basaltShadow ??= new Path2D(),light=tileAt.basaltFacet ??= new Path2D();
        shadow.moveTo(x-dx,y-dy);
        shadow.lineTo(x-dx*.43+dy*.58,y-dy*.43-dx*.58);
        shadow.lineTo(x+dx*.57+dy*.33,y+dy*.57-dx*.33);
        shadow.lineTo(x+dx,y+dy);
        shadow.lineTo(x+dx*.24-dy*.44,y+dy*.24+dx*.44);
        shadow.lineTo(x-dx*.65-dy*.32,y-dy*.65+dx*.32);
        shadow.closePath();
        const side=dx>dy?1:-1;
        light.moveTo(x-dx,y-dy);
        light.lineTo(x-dx*.38+dy*side*.48,y-dy*.38-dx*side*.48);
        light.lineTo(x+dx*.86,y+dy*.86);
        light.lineTo(x-dx*.2,y-dy*.2);
        light.closePath();
      }
    }
    segments("hedges", sk.hedges);
    segments("furrow", sk.furrows);
    if(sk.siteGeo?.fieldDistrict?.terrace) segments("bund",sk.siteGeo.fieldDistrict.bunds);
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
    // 大街的过街楼按开间分亭，正楼居中；窄街保留单座门楼。
    const pairs = Math.max(0, Math.ceil((roofSpan / (2.6 * roofDepth) - 1) / 2));
    const pitch = 2 * roofSpan / (2 * pairs + 1);
    const mainSpan = pairs ? pitch * .5 : roofSpan;
    const roof = hipRoof(roofDepth, mainSpan, eaves);
    const sideRoof = pairs ? hipRoof(roofDepth * .78, pitch * .46, eaves) : null;
    const upper = eaves && stateGate && f.s >= 16 ? hipRoof(roofDepth * 0.51, mainSpan * 0.72, true) : null;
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
      sideRoof, pairs, pitch,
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
      for (let i = 1; i <= g.pairs; i++) for (const sign of [-1,1]) {
        ctx.save();
        ctx.translate(0, sign * i * g.pitch);
        roof(g.sideRoof);
        ctx.restore();
      }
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
  // District art is assembled once, in the same road-inset parcels used by the
  // housing pass. Keeping it in world coordinates also keeps detail at overview zoom.
  function drawUrbanAqueduct(c,a){
    const stroke=(p,color,w)=>{c.beginPath();c.moveTo(p[0],p[1]);c.lineTo(p[2],p[3]);c.strokeStyle=color;c.lineWidth=w;c.stroke();};
    c.save();c.lineCap="round";
    for(const p of a.feed){stroke(p,"#ab9675",4.8);stroke(p,"#659ba4",2.5);}
    for(const {line:p,arc,pier} of a.spans){
      const dx=p[2]-p[0],dy=p[3]-p[1],len=Math.hypot(dx,dy);
      if(!(len>1e-6))continue;
      const nx=-dy/len,ny=dx/len;
      if(arc){const s=ny<0?-1:1;
        stroke([p[0]+nx*s*5,p[1]+ny*s*5,p[2]+nx*s*5,p[3]+ny*s*5],"rgba(91,71,46,.29)",7);
        c.beginPath();c.moveTo(p[0]+nx*s*9,p[1]+ny*s*9);
        c.quadraticCurveTo((p[0]+p[2])/2-nx*s*7,(p[1]+p[3])/2-ny*s*7,p[2]+nx*s*9,p[3]+ny*s*9);
        c.strokeStyle="#a78b67";c.lineWidth=3.2;c.stroke();
        if(pier)stroke([p[0],p[1],p[0]+nx*s*10,p[1]+ny*s*10],"#c6af85",5.2);
      }
      stroke(p,"#7e6d56",8);stroke(p,"#e9d9b4",6.4);stroke(p,"#769c9e",2.8);
    }
    const [x,y]=a.src;
    c.fillStyle="#decdab";c.strokeStyle="#927c5d";c.lineWidth=2;c.beginPath();c.ellipse(x,y,16,12,0,0,Math.PI*2);c.fill();c.stroke();
    c.fillStyle="#78a6a7";c.beginPath();c.ellipse(x,y,11.5,7.5,0,0,Math.PI*2);c.fill();
    if(a.lift>1){
      c.beginPath();c.arc(x-12,y,6,0,Math.PI*2);c.strokeStyle='#986b46';c.lineWidth=1.8;c.stroke();
      for(let i=0;i<4;i++){const u=6*Math.cos(i*Math.PI/4),v=6*Math.sin(i*Math.PI/4);stroke([x-12-u,y-v,x-12+u,y+v],'#8d6545',1);}
    }
    c.restore();
  }
  function drawCivicAssembly(c,b,px) {
    const f=b.courtFrame, parts=b.civicAssembly;
    const options={px,culture:parts.culture,mat:parts.mat,seed:b.id+1};
    const kit=self.TownPrefabKit.createKit(c,{...options,state:b.remains?.state});
    const plot=new Path2D();
    polyPath(plot,b.poly);
    c.save();
    const planted=b.remains || b.wonderQuarter==="old-garden" || ["camp","grove","veranda","water","hearth"].includes(parts.layout);
    c.fillStyle=b.wonderQuarter==="rail-station"?"#cabb9f":planted?"#a5b47e":"#dfd2b3";
    c.fill(plot);
    c.lineWidth=1.2;c.strokeStyle="#8e8065";c.stroke(plot);
    kit.pushFrame(f.x,f.y,f.angle);
    kit.assemble(parts.ops);
    kit.popFrame();
    kit.flush();
    if(parts.kept.length){
      const intact=self.TownPrefabKit.createKit(c,options);
      intact.pushFrame(f.x,f.y,f.angle);
      intact.assemble(parts.kept);
      intact.popFrame();
      intact.flush();
    }
    c.restore();
  }

  function drawStationTracks(c,st,s) {
    c.save();c.lineJoin="round";c.lineCap="butt";
    if(st.bridges.length){
      const deck=new Path2D();
      for(const [x,y,u,v] of st.bridges){deck.moveTo(x,y);deck.lineTo(u,v);}
      c.lineCap="round";
      for(const [ink,width] of [["#524b41",9.2],["#e3d5b5",7.9],["#786554",6.2]]){
        c.strokeStyle=ink;c.lineWidth=width;c.stroke(deck);
      }
      c.lineCap="butt";
    }
    const lines=new Path2D(), rails=new Path2D();
    for(const points of st.tracks) {
      lines.moveTo(...points[0]);
      for(const p of points.slice(1))lines.lineTo(...p);
      for(const side of [-.87,.87]){
        let started=false;
        for(let i=0;i<points.length;i++){
          const a=points[Math.max(0,i-1)],b=points[Math.min(i+1,points.length-1)];
          const dx=b[0]-a[0],dy=b[1]-a[1],dlen=Math.hypot(dx,dy);
          if(!(dlen>1e-6))continue;
          const u=side/dlen;
          const x=points[i][0]-u*dy,y=points[i][1]+u*dx;
          if(!started){rails.moveTo(x,y);started=true;}else rails.lineTo(x,y);
        }
      }
    }
    c.strokeStyle="#a2957d";c.lineWidth=4.6;c.stroke(lines);
    if(s>.32){c.strokeStyle="#564938";c.lineWidth=3.45;c.setLineDash([.52,1.07]);c.stroke(lines);c.setLineDash([]);}
    c.strokeStyle="#303739";c.lineWidth=Math.max(.59,Math.min(.92,.8/s));c.stroke(rails);
    if(s>1.2){c.strokeStyle="#e6e2cb";c.lineWidth=.22;c.stroke(rails);}
    // 尽端的短机走线越过道岔，留出换向空间。
    if(!st.through) {
      c.translate(st.x,st.y);c.rotate(st.angle);
      c.fillStyle="#613b2d";c.fillRect(-77,-2.2,1.4,4.4);
      c.fillStyle="#efe6ce";c.fillRect(-76.7,-1,.8,2);
    }
    c.restore();
  }
  function polyPath(p, a, off = 0, len = a.length) {
    p.moveTo(a[off], a[off + 1]);
    for (let i = off + 2; i < off + len; i += 2) p.lineTo(a[i], a[i + 1]);
    p.closePath();
  }
  function remnantPaths(site) {
    const paths = {};
    for (const name of ["courts", "plots", "foundations", "roofs", "walls", "streets", "lanes"])
      paths[name] = new Path2D();
    for (const p of site.plots) polyPath(p.civic ? paths.courts : paths.plots, p.poly);
    for (const key of ["foundations", "roofs"])
      for (let i = 0; i < site[key].length; i += 8) polyPath(paths[key], site[key], i, 8);
    const w = site.walls;
    for (let i = 0; i < w.length; i += 4) {
      paths.walls.moveTo(w[i], w[i + 1]);
      paths.walls.lineTo(w[i + 2], w[i + 3]);
    }
    for (const road of site.lanes) {
      const p = road.cls === 0 ? paths.streets : paths.lanes;
      p.moveTo(road.pts[0], road.pts[1]);
      for (let i = 2; i < road.pts.length; i += 2) p.lineTo(road.pts[i], road.pts[i + 1]);
    }
    return paths;
  }
  function drawRemnants(c, paths, site, px) {
    const { decay } = site;
    const stroke = (p, color, width) => {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.stroke(p);
    };
    c.save();
    c.lineCap = "butt";
    c.globalAlpha = .77 - .5 * decay;
    c.fillStyle = "#baaa81";
    c.fill(paths.plots);
    c.fillStyle = "#d3bd8f";
    c.fill(paths.courts);
    stroke(paths.streets, "#efdfba", 9);
    stroke(paths.lanes, "#e3ceaa", 4);
    c.globalAlpha = .91 - .35 * decay;
    stroke(paths.courts, "#837053", 2.4);
    c.fillStyle = "#a89979";
    c.fill(paths.foundations);
    c.setLineDash([13 - decay * 10, 1 + decay * 4]);
    stroke(paths.foundations, "#615646", Math.max(px * .76, 1.6));
    stroke(paths.foundations, "#e6d2a7", .75);
    c.setLineDash([]);
    c.fillStyle = "#9a6952";
    c.fill(paths.roofs);
    stroke(paths.roofs, "#5e4433", 1);
    c.globalAlpha = .95;
    const width = Math.max(4, site.width || 0);
    stroke(paths.walls, "#564c3b", width + 2);
    stroke(paths.walls, "#bca57c", width);
    c.setLineDash([3.4, .65]);
    stroke(paths.walls, "#e1cba0", width * .48);
    c.restore();
  }
  function drawHeritageGrounds(c, sk, record, px) {
    const plan = sk.sitePlan;
    const [fx, fy] = plan.front || [0, 1];
    const kit = self.TownPrefabKit.createKit(c, { culture: sk.axes.culture, mat: "stone", seed: sk.params.seed, px });
    kit.pushFrame(plan.cx, plan.cy, Math.atan2(-fx, fy));
    const tomb = record.kind === "mausoleum";
    kit.road([0, 0, 0, 78], 6, "paved", false);
    if (tomb) {
      kit.terrace(-36, -66, 72, 72, { steps: 5, h: 8 });
      kit.dome(0, -30, 23, { h: 16, ribs: 10 });
      kit.terrace(-24, 8, 48, 22, { steps: 2, h: 2 });
      kit.hall(-19, 11, 38, 15, { h: 9, doubleEave: true });
      kit.hall(-10, 68, 20, 10, { h: 6 });
    } else {
      kit.terrace(-16, -23, 32, 32, { steps: 3, h: 3 });
      kit.terrace(-6, -13, 12, 12, { steps: 2, h: 4 });
      kit.monolith(0, -7, 3, 14, "stone");
    }
    for (const side of [-1, 1]) {
      if (tomb) kit.hall(side * 31 - 5, 30, 10, 30, { h: 5 });
      for (let i = 0; i < 5; i++) {
        kit.terrace(side * 9 - 1.4, 32 + i * 7, 2.8, 2.8, { h: 3 });
        kit.treeRaw(side * 17, 34 + i * 8, 3.2);
      }
    }
    kit.popFrame();
    kit.flush();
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
    wonderInput = null;
    underground = false;
    focusWonderId = null;
    focusAt = 0;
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
    constructor(canvas2, alpha = false) {
      this.canvas = canvas2;
      this.ctx = canvas2.getContext("2d", { alpha });
    }
    setSkeleton(sk) {
      this.sk = sk;
      this.hollow=sk.treeGates ? self.HollowCity.plan(sk,this.wonderInput) : null;
      this.blocks.clear();
      this.bgrid = new Grid(160);
      this.culture = (sk.params && sk.params.axes || sk.axes).culture;
      this.palette = sk.params && Array.isArray(sk.params.palette) && sk.params.palette.length >= 6 ? sk.params.palette.slice(0, 6) : null;
      this.wood = (sk.params && sk.params.axes || sk.axes).material === "wood";
      this.fortInk = (sk.params && sk.params.wonderWallInk) || fortMaterialInk(sk.city?.palisade ? "log" : sk.axes.material, this.culture);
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
      if (!sk.siteGeo) for (const r of sk.rivers) ribbon(P2.river, r);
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
      const fallow=sk.siteGeo?.fieldDistrict && ["ruin","abandoned","breach"].includes(sk.siteGeo.fieldDistrict.state);
      this.fieldPal = cropColors(fallow ? ["#b4aa80","#a59d72","#b7ad81","#989773","#afa481","#b0a883"] : crops, sk.landscape);
      if (sk.siteGeo?.fieldDistrict?.terrace && !fallow)
        this.fieldPal=["#a3b06a","#c1b774","#96a460","#b3b774","#b6a86a","#90aa92"];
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
        // tip 是为防止断缝而伸到水下的点，浪线应在实际入水处让开。
        const x=cr[n-3], y=cr[n-2];
        mouthDiscs.push([x,y,w + 2.5,w * 2 + 5,x,y]);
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
      const shortSpan = !moat && span <= Math.max(38, r.w * 2.6);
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
      P2.bridges.push({ ...r, heading, heads, span, shortSpan });
          continue;
        }
        const [start, end] = r.widths || [r.w, r.w];
        const segCount = Math.max(1, (r.pts.length >> 1) - 1);
        for (let seg = 0; seg < segCount; seg++) {
          const ax = r.pts[seg * 2], ay = r.pts[seg * 2 + 1], bx = r.pts[seg * 2 + 2], by = r.pts[seg * 2 + 3];
          const s0 = start + (end - start) * (seg / segCount);
          const s1 = start + (end - start) * ((seg + 1) / segCount);
          const count = Math.max(1, Math.ceil(Math.abs(s1 - s0) / 0.4));
          for (let i = 0; i < count; i++) {
            const t = i / count, u = (i + 1) / count;
            const w = Math.round((s0 + (s1 - s0) * (t + u) / 2) * 4) / 4;
            const rural = r.cls === 0 && w < sk.params.wArterial * 0.7;
            const key = r.cls + "/" + w + (r.marketStreet ? "/market" : "");
            if (!roadBands.has(key)) roadBands.set(key, { cls: r.cls, w, rural, market:r.marketStreet, path: new Path2D() });
            const path = roadBands.get(key).path;
            path.moveTo(ax + (bx - ax) * t, ay + (by - ay) * t);
            path.lineTo(ax + (bx - ax) * u, ay + (by - ay) * u);
          }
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
      P2.skyTerrace=null;
      if(sk.params.wonderCityForm==="city-floating"){
        const loops=(sk.fort?.walls||[]).filter(w=>w.closed && w.pts.length>5);
        const area=w=>{let sum=0,p=w.pts;for(let i=0,j=p.length-2;i<p.length;j=i,i+=2)sum+=p[j]*p[i+1]-p[i]*p[j+1];return Math.abs(sum);};
        let ring=loops.sort((a,b)=>area(b)-area(a))[0]?.pts;
        if (sk.params.skyIsland) {
          // 无墙浮岛按各方向最外侧街坊的支撑线求交，给街道和屋檐留出崖边余量。
          const [cx,cy]=sk.center, steps=48, da=2*Math.PI/steps;
          const support=[];
          for (let i=0;i<steps;i++) {
            const x=Math.cos(i*da), y=Math.sin(i*da);
            let extent=sk.sitePlan.radius*.68;
            for (const b of sk.blocks) {
              const box=b.bbox;
              extent=Math.max(extent,(box[x>0?2:0]-cx)*x+(box[y>0?3:1]-cy)*y);
            }
            support.push(extent+Math.max(18,sk.sitePlan.radius*.045));
          }
          ring=[];
          for (let i=0;i<steps;i++) {
            const x=Math.cos(i*da),y=Math.sin(i*da),r=support[i];
            const t=(support[(i+1)%steps]-r*Math.cos(da))/Math.sin(da);
            ring.push(cx+r*x-t*y,cy+r*y+t*x);
          }
        }
        if(ring){
          const rim=new Path2D();polyPath(rim,ring);
          const lift=Math.min(160,Math.max(38,sk.sitePlan.radius*.12)), faces=[];
          const core=sk.center;
          for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2){
            const ax=ring[j],ay=ring[j+1],bx=ring[i],by=ring[i+1];
            const lower=(x,y)=>[core[0]+(x-core[0])*.95+lift*.25,core[1]+(y-core[1])*.95+lift*(.82+.20*Math.sin(x*.024+y*.019))];
            const a=lower(ax,ay),b=lower(bx,by),q=new Path2D();q.moveTo(ax,ay);q.lineTo(bx,by);q.lineTo(...b);q.lineTo(...a);q.closePath();
            faces.push({q,color:Math.sin(Math.atan2(by-ay,bx-ax)-.58)>.14?'#85938c':'#a8afa0'});
          }
          // Only the lower cliff is exposed. Keep the town streets above the cliff face.
          const outside=new Path2D(P2.mapFrame);outside.addPath(rim);
          P2.skyTerrace={rim,outside,faces,lift};
        }
      }
      P2.crags = sk.hachures && Object.fromEntries(Object.entries(sk.hachures).map(([key,pts])=>{
        const path=new Path2D();for(let i=0;i<pts.length;i+=6){path.moveTo(pts[i],pts[i+1]);path.lineTo(pts[i+2],pts[i+3]);path.lineTo(pts[i+4],pts[i+5]);}return [key,path];
      }));
      P2.wonderQuarters = sk.blocks.filter(b=>b.civicAssembly);
      P2.mass = this.massPaths(sk);
      if (sk.remnants) P2.remnants = remnantPaths(sk.remnants);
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
            if (!length) continue;
            const openings = w.openings.filter(g => g.edge === i/2-1)
              .map(g => ({at: ((g.x-ax)*dx+(g.y-ay)*dy)/length, half:g.width/2}))
              .sort((a,b) => a.at-b.at);
            let cut = 0;
            for(const g of openings) {
              const left=Math.max(0,g.at-g.half)/length, right=Math.min(length,g.at+g.half)/length;
              if (right <= cut) continue;
              if (left > cut) visible.lineTo(ax+dx*left,ay+dy*left);
              visible.moveTo(ax+dx*right,ay+dy*right);
              cut = right;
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
      // 墙台的边界仍取实测占地。近看时方台加四坡顶，圆台加一圈女墙和内坪。
      out.towerCaps = new Path2D();
      out.towerHips = new Path2D();
      out.towerRings = new Path2D();
      out.turrets = new Path2D();
      out.ward = sk.city?.kind==="fort" || sk.city?.kind==="pass";
      const T = F.towers;
      for (let i = 0; i < T.length; i += 5) {
        const x = T[i], y = T[i + 1], r = T[i + 2] * 0.62;
        if (T[i + 3] === 1) {
          const ang = T[i + 4], a = r * .78;
          rect(out.towers, x, y, r, r, ang);
          rect(out.towerCaps, x, y, a, a, ang);
          for (const s of [-1,1]) {
            const dx = a * (Math.cos(ang) - s * Math.sin(ang)), dy = a * (Math.sin(ang) + s * Math.cos(ang));
            out.towerHips.moveTo(x-dx, y-dy);
            out.towerHips.lineTo(x+dx, y+dy);
          }
        } else {
          out.towerRound.moveTo(x + r, y);
          out.towerRound.arc(x, y, r, 0, 6.2832);
          out.towerRings.moveTo(x + r * .64, y);
          out.towerRings.arc(x, y, r * .64, 0, 2 * Math.PI);
          if(out.ward) {
            const count=Math.max(7,Math.min(18,Math.round(r*2)));
            for(let j=0;j<count;j++){
              const a=j*2*Math.PI/count;
              rect(out.turrets,x+.82*r*Math.cos(a),y+.82*r*Math.sin(a),r*.126,r*1.62/count,a);
            }
          }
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
          for (const wing of f.cheeks) out.barb.addPath(line2(wing, false));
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
      const B = { d, bareCourt: b.bareCourt, bbox: b.bbox, shadow: new Path2D(), roofs: /* @__PURE__ */ new Map(), outline: new Path2D(), flat: new Path2D(), parapet: new Path2D(), domes: [], lots: new Path2D(), yards: /* @__PURE__ */ new Map(), walls: new Path2D(), trees: new Path2D(), treeShadow: new Path2D(), lanes: new Map(), stalls: new Path2D(), doors: new Path2D(), posts: new Path2D(), ridges: new Path2D(), texture: new Path2D(), eaves: new Path2D(), plaza: null, civic: null, parts: d.partBld.length };
      if (d.civicSurfaces) B.civicArt = TownCivicArt.build(d, ROOF, b.stronghold || b.fortCourt);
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
      let shopIndex = 0;
      for (let i = 0; i < d.doors.length; i += 4) {
        const x = d.doors[i], y = d.doors[i + 1], a = d.doors[i + 2], w = d.doors[i + 3], ux = Math.cos(a), uy = Math.sin(a), vx = -uy, vy = ux;
        polyPath(B.doors, [x - ux * w / 2, y - uy * w / 2, x + ux * w / 2, y + uy * w / 2, x + ux * w / 2 + vx * 0.7, y + uy * w / 2 + vy * 0.7, x - ux * w / 2 + vx * 0.7, y - uy * w / 2 + vy * 0.7]);
        if (d.shopDoors?.[shopIndex] === i) {
          shopIndex++;
          const at=(u,v)=>[x+ux*u+vx*v,y+uy*u+vy*v], span=w*.61;
          polyPath(B.awnings ||= new Path2D(), [...at(-span,.55),...at(span,.55),...at(span,1.85),...at(-span,1.85)]);
        }
      }
      for (let i = 0; i < d.trees.length; i += 3) {
        const x = d.trees[i], y = d.trees[i + 1], r = d.trees[i + 2];
        drawCanopy(B.trees, x, y, r, this.sk.landscape.canopy);
        B.treeShadow.moveTo(x + r * 1.5, y + r * 0.5);
        B.treeShadow.arc(x + r * 0.5, y + r * 0.5, r, 0, 6.2832);
      }
      for (let i = 0; i < d.lanes.length; i += 5) {
        const width=Math.round(d.lanes[i+4]*10)/10;
        if(!B.lanes.has(width)) B.lanes.set(width,new Path2D());
        const line=B.lanes.get(width);
        line.moveTo(d.lanes[i],d.lanes[i+1]);
        line.lineTo(d.lanes[i+2],d.lanes[i+3]);
      }
      for (let i = 0; i < d.stalls.length; i += 8) polyPath(B.stalls, d.stalls, i, 8);
      this.blocks.set(d.id, B);
    }
    visibleIds(cam2, margin = 0) {
      const hw = cam2.w / 2 / cam2.s * (1 + margin), hh = cam2.h / 2 / cam2.s * (1 + margin), out = [];
      this.bgrid.query(cam2.cx - hw, cam2.cy - hh, cam2.cx + hw, cam2.cy + hh, out, null, 0);
      return [...new Set(out)];
    }
    setRegion(r) {
      const R=r.half, H=this.sk?.half || 0;
      if(!this.sk)this.fieldPal=FIELD;
      this.region=r;
      r.rural=ruralPaths({fields:r.fields,terrainImage:{buttress:r.buttress},trees:[],furrows:[],hedges:[],wetlands:[]});
      r.pattern=this.ctx.createPattern(r.crowns,'repeat');
      r.pattern.setTransform(new DOMMatrix().scale(2));
      r.river=new Path2D();
      for(const line of r.rivers) ribbon(r.river,line.flatMap(p=>[p.x,p.y,p.w]));
      r.coast=new Path2D();
      for(const line of r.coastlines) {
        r.coast.moveTo(line[0],line[1]);
        for(let i=2;i<line.length;i+=2)r.coast.lineTo(line[i],line[i+1]);
      }
      const proto=this.wonderInput?.naturalSite?.proto;
      r.rockField=proto==="magic-rift" || proto==="magic-ember";
      r.throughRoads=r.rockField && !this.sk?.roads.length;
      r.tracks=new Map();
      for(const line of r.roads) {
        if(line.length<2)continue;
        const {x,y,w}=line[0];
        if(!r.tracks.has(w))r.tracks.set(w,new Path2D());
        const path=r.tracks.get(w);
        path.moveTo(x,y);
        for(const p of line)path.lineTo(p.x,p.y);
      }
      r.access=new Path2D();
      for(const line of r.paths){
        r.access.moveTo(line[0].x,line[0].y);
        for(let i=1;i<line.length;i++)r.access.lineTo(line[i].x,line[i].y);
      }
      r.outside=new Path2D();
      r.outside.rect(-R,-R,2*R,2*R);
      const B=H*.995;
      r.outside.rect(-B,-B,2*B,2*B);
      r.ground=document.createElement('canvas');
    }
    composeRegion(ctx,cam,px) {
      const r=this.region, H=this.sk.half, cv=this.canvas;
      const k=cam.s*cam.dpr;
      const land=r.ground;
      if(land.width!==cv.width)land.width=cv.width;
      if(land.height!==cv.height)land.height=cv.height;
      const c=land.getContext("2d");
      c.clearRect(0,0,cv.width,cv.height);
      c.save();
      c.setTransform(k,0,0,k,cam.dpr*(cam.w/2-cam.cx*cam.s),cam.dpr*(cam.h/2-cam.cy*cam.s));
      this.drawRegion(c,cam,px);
      c.restore();
      ctx.save();
      ctx.setTransform(k,0,0,k,cam.dpr*(cam.w/2-cam.cx*cam.s),cam.dpr*(cam.h/2-cam.cy*cam.s));
      ctx.globalCompositeOperation='destination-in';
      ctx.drawImage(r.detail,-H,-H,2*H,2*H);
      ctx.setTransform(1,0,0,1,0,0);
      ctx.globalCompositeOperation='destination-over';
      ctx.drawImage(land,0,0);
      ctx.restore();
    }
    drawRegion(c,cam,px) {
      const r=this.region, R=r.half;
      c.save();
      c.drawImage(r.density,-R,-R,2*R,2*R);
      c.globalCompositeOperation='source-in';
      c.fillStyle=r.pattern;
      c.fillRect(-R,-R,2*R,2*R);
      c.globalCompositeOperation='destination-over';
      if(r.texture && r.texture.cam.s<=cam.s*1.5) {
        const {image,cam:t}=r.texture;
        const w=t.w/t.s, h=t.h/t.s;
        if(2*Math.abs(t.cx-cam.cx)+cam.w/cam.s<=w && 2*Math.abs(t.cy-cam.cy)+cam.h/cam.s<=h)
          c.drawImage(image,t.cx-w/2,t.cy-h/2,w,h);
      }
      c.drawImage(r.image,-R,-R,2*R,2*R);
      c.globalCompositeOperation='source-over';
      c.lineJoin=c.lineCap='round';
      if(r.relief.length && cam.s>.012) {
        const dx=cam.w/(2*cam.s),dy=cam.h/(2*cam.s);
        c.strokeStyle="rgba(100,76,45,.32)";
        c.lineWidth=Math.max(.8,px*.73);
        c.globalAlpha=Math.min(1,(cam.s-.012)/.03);
        for(const tile of r.relief) {
          const {x,y,size}=tile;
          if(x>cam.cx+dx || y>cam.cy+dy || x+size<cam.cx-dx || y+size<cam.cy-dy)continue;
          if(!tile.path) {
            const path=tile.path=new Path2D(), pts=tile.points;
            for(let i=0;i<pts.length;) {
              if(pts[i]===-1) {i++;path.moveTo(x+pts[i++],y+pts[i++]);}
              else path.lineTo(x+pts[i++],y+pts[i++]);
            }
            delete tile.points;
          }
          c.stroke(tile.path);
        }
        c.globalAlpha=1;
      }
      const tiles=visibleRuralPaths(r.rural,cam);
      if(r.buttress) {
        drawButtress(c,tiles,px,cam);
        drawStem(c,tiles,px,cam,"shade");
      }
      this.fieldPal.forEach((col,i)=>{
        c.fillStyle=col;
        for(const tile of tiles)if(tile.fields[i])c.fill(tile.fields[i]);
      });
      if(cam.s>.12) {
        c.strokeStyle=this.culture==="east"?"rgba(214,206,160,.55)":"rgba(196,186,130,.5)";
        c.lineWidth=Math.max(.5*px,this.culture==="east"?.9:.7);
        for(const tile of tiles)for(const field of tile.fields)if(field)c.stroke(field);
      }
      c.save();
      c.strokeStyle='rgba(255,248,218,.86)';
      c.lineWidth=Math.max(4,px*1.35); c.stroke(r.coast);
      if(this.sk) {
        c.clip(this.P.mapFrame);
        for(const outline of [true,false])for(const road of this.P.roadBands) {
          c.lineWidth=Math.max(road.w,(road.cls===0?2:1.2)*px)+(outline?.8*px:0);
          c.strokeStyle=outline?'rgba(150,128,90,.68)':road.rural?'#e2d3ae':'#efe4c8';
          c.stroke(road.path);
        }
        // 内外两层都先画溪流，再填干流。两层混合时不能让水下延长段透出来。
        c.fillStyle=c.strokeStyle='#6795ab';
        this.P.creeks.forEach((path,i)=>{
          c.lineWidth=Math.max(this.P.creekW[i],.9*px);
          c.stroke(path);
        });
        if(!this.P.openWater || this.sk.siteGeo?.dam)c.fill(this.P.water);
        c.fill(this.P.river);
        if(this.P.ponds)c.fill(this.P.ponds);
      }
      c.restore();
      // 没有独立街道的断层和熔岩台地沿用原路。只裁水系，不能在地貌边框处截路。
      if(!r.throughRoads)c.clip(r.outside,'evenodd');
      // 支路连续描边，避免逐段圆帽在弯道出现白点。
      const service=!!this.sk?.siteGeo?.dam;
      const width=Math.max(service ? 4 : 3.5,px*(service ? 1.25 : 1.72));
      c.strokeStyle='rgba(150,128,90,.58)';c.lineWidth=width+.8*px;c.stroke(r.access);
      c.strokeStyle=service ? '#e4d6b3' : '#eadfbe';c.lineWidth=width;c.stroke(r.access);
      for(const line of r.streams) {
        c.strokeStyle='#537d93';
        for(let i=1;i<line.length;i++) {
          const a=line[i-1],b=line[i],f=i/line.length;
          // 溪谷往高处收窄。泉水与坡地相接，避免每个源头都是相同的水塘符号。
          const flow=Math.min(1,(1-f)*3.2);
          c.globalAlpha=flow;
          c.lineWidth=Math.max(a.w,px*.95*(1-f*.34))*(.3+.7*flow);
          c.beginPath();c.moveTo(a.x,a.y);c.lineTo(b.x,b.y);c.stroke();
        }
        c.globalAlpha=1;
      }
      for(const p of r.springs) {
        c.save();c.translate(p.x,p.y);c.rotate(p.angle);
        const damp=c.createRadialGradient(0,0,0,0,0,150);
        damp.addColorStop(0,"rgba(78,117,68,.28)");damp.addColorStop(1,"rgba(110,134,70,0)");
        c.scale(1,.5);c.fillStyle=damp;c.fillRect(-150,-150,300,300);c.restore();
      }
      for(const outline of [true,false])for(const [w,path] of r.tracks) {
        c.lineWidth=Math.max(w,(w<3?1.1:2)*px)+(outline?.8*px:0);
        c.strokeStyle=outline?'rgba(150,128,90,.68)':w<3?'#e2d3ae':'#efe4c8';
        c.stroke(path);
      }
      if(r.buttress)drawRootWalks(c,tiles,px);
      if(r.throughRoads)c.clip(r.outside,'evenodd');
      c.strokeStyle='rgba(212,201,159,.67)';c.lineWidth=Math.max(5,2.5*px);c.stroke(r.river);
      c.strokeStyle='rgba(52,86,104,.50)';c.lineWidth=Math.max(1.5,1.1*px);c.stroke(r.river);
      c.fillStyle='#6795ab';c.fill(r.river);
      c.restore();
      if(r.buttress)drawStem(c,tiles,px,cam,"leaves");
      self.RegionWorks.draw(c,r,cam,px);
    }
    draw(cam2) {
      const t0 = performance.now(), c = this.ctx, sk = this.sk, P2 = this.P, cv = this.canvas;
      c.setTransform(1, 0, 0, 1, 0, 0);
      if(this.region || this.overlayMask)c.clearRect(0,0,cv.width,cv.height);
      else {
        c.fillStyle = "#d9d3b8";
        c.fillRect(0, 0, cv.width, cv.height);
      }
      const s = cam2.s, k = cam2.dpr * s, px = 1 / s;
      c.setTransform(k, 0, 0, k, cam2.dpr * (cam2.w / 2 - cam2.cx * s), cam2.dpr * (cam2.h / 2 - cam2.cy * s));
      if(!sk) { this.labelHits = []; return this.region && this.drawRegion(c,cam2,px); }
      const H = sk.half;
      c.save();
      c.imageSmoothingEnabled = true;
      c.clip(P2.mapFrame);
      c.imageSmoothingQuality = "high";
      // 区域尺度的坝区共用整条河谷的地表，近看时才显出工程测图的等高线和树木。
      const damMap=this.region && sk.siteGeo?.dam;
      // 熔岩和断层由屏幕地纹覆盖全视野，近景只叠阴影、等高线及真实的岩石出露。
      const rockField=this.region?.rockField;
      const localLand=rockField ? .10 : damMap ? Math.max(0,Math.min(1,(s-.15)/.32)) :
        this.region && this.wonderInput?.naturalSite ? Math.max(.09,Math.min(1,(s-.035)/.235)) : 1;
      c.globalAlpha=localLand;
      if(localLand)c.drawImage(this.img, -H, -H, 2 * H, 2 * H);
      c.lineJoin = "round";
      c.lineCap = "round";
      const far = s < 0.33, near = s >= 1, close2 = s >= 3;
      c.strokeStyle = "rgba(120,98,62,.30)";
      c.lineWidth = Math.max(0.6 * px, 0.8);
      c.stroke(P2.cMinor);
      c.strokeStyle = "rgba(112,88,52,.45)";
      c.lineWidth = Math.max(1.1 * px, 1.4);
      c.stroke(P2.cMajor);
      if(P2.crags){
        c.lineWidth=Math.max(.65,px*.52);c.strokeStyle="rgba(57,65,70,.40)";c.stroke(P2.crags.ink);
        c.strokeStyle="rgba(250,246,223,.53)";c.stroke(P2.crags.chalk);
      }
      c.globalAlpha=1;
      const FP = sk.deep ? ["#705554","#776056","#665154","#836951"] : this.fieldPal || FIELD;
      const visibleRural = visibleRuralPaths(P2.rural, cam2);
      if(sk.deep){
        // 拉远时按当前城镇缓存一张群落图。放大后只画视窗内的高精度预制件。
        if(s<.36){
          if(!P2.colonyMap){
            const m=document.createElement("canvas"),size=Math.min(2048,Math.ceil(H*.9));
            m.width=m.height=size;
            const g=m.getContext("2d");
            g.setTransform(size/(2*H),0,0,size/(2*H),size/2,size/2);
            paintColonies(g,sk.deep,P2.rural);
            P2.colonyMap=m;
          }
          c.drawImage(P2.colonyMap,-H,-H,2*H,2*H);
        }else paintColonies(c,sk.deep,visibleRural);
      }
      if(sk.terrainImage.buttress)drawButtress(c,visibleRural,px,cam2);
      if (sk.terrainImage.basalt) {
        // 熔沟的冷壳、炽热内壁和断续亮芯沿同一条实际裂谷绘制，放大后仍保留锐利边缘。
        const stroke = (name,color,width) => {
          c.strokeStyle=color;
          c.lineWidth=width;
          for(const tile of visibleRural) if(tile[name]) c.stroke(tile[name]);
        };
        stroke("crust","rgba(52,36,32,.68)",5.8);
        stroke("fault","rgba(61,41,38,.8)",1.42);
        stroke("crust","#aa4228",3.4);
        stroke("ember","#f18439",2.13);
        if(s>.3) {
          stroke("ember","#ffca66",.79);
          c.fillStyle="rgba(51,40,37,.48)";
          for(const tile of visibleRural) if(tile.basaltShadow)c.fill(tile.basaltShadow);
          c.fillStyle="rgba(211,156,108,.56)";
          for(const tile of visibleRural) if(tile.basaltFacet)c.fill(tile.basaltFacet);
        }
      }
      const terrace=sk.siteGeo?.fieldDistrict?.terrace;
      if(sk.deep?.cave) {
        c.save();
        c.globalAlpha=.23;
        c.lineJoin="round";
        c.strokeStyle="#877152"; c.lineWidth=8;
        for(const tile of visibleRural)for(const p of tile.fields)if(p)c.stroke(p);
        c.globalAlpha=.55;
        c.strokeStyle="#4c3831";c.lineWidth=1.65;
        for(const tile of visibleRural)for(const p of tile.fields)if(p)c.stroke(p);
      }
      if(terrace) { c.save(); c.globalAlpha*=.86; }
      FP.forEach((col, i) => {
        c.fillStyle = col;
        for (const tile of visibleRural) if (tile.fields[i]) c.fill(tile.fields[i]);
      });
      if(terrace) c.restore();
      if(sk.deep?.cave) {
        c.lineCap="round";c.lineJoin="round";
        c.lineWidth=1.5;c.strokeStyle="#af9368";
        c.fillStyle="#ca9967";
        c.globalAlpha=.75;
        for(const tile of visibleRural) if(tile.lip){
          c.stroke(tile.lip);
          if(s>.25)c.fill(tile.clusters);
        }
        if(s>.56) {
          c.fillStyle="#f6dba3";
          for(const tile of visibleRural)if(tile.spores)c.fill(tile.spores);
        }
        c.restore();
      }
      if (s > 0.3 && !terrace) {
        c.strokeStyle = "rgba(110,100,50,.26)";
        c.lineWidth = Math.max(0.45 * px, 0.5);
        for (const tile of visibleRural) if (tile.furrow) c.stroke(tile.furrow);
      }
      c.strokeStyle = this.culture === "east" ? "rgba(214,206,160,.55)" : "rgba(196,186,130,.5)";
      c.lineWidth = Math.max(0.5 * px, this.culture === "east" ? 0.9 : 0.7);
      if (!sk.deep && s > 0.12) FP.forEach((_, i) => {
        for (const tile of visibleRural) if (tile.fields[i]) c.stroke(tile.fields[i]);
      });
      if (terrace) {
        // 顺等高带压出背光坎壁和向阳坎顶，近看能见到沿田边弯曲的种植行。
        c.save();
        c.lineJoin="round";
        const edge=(dx,dy,width,color)=>{
          c.save(); c.translate(dx,dy); c.lineWidth=width; c.strokeStyle=color;
          for (const tile of visibleRural) for (const path of tile.fields) if (path) c.stroke(path);
          c.restore();
        };
        if (s>.24) {
          const grain=new Path2D(), wet=new Path2D();
          for (const tile of visibleRural) tile.fields.forEach((path,i)=>(i===5?wet:grain).addPath(path));
          for (const [path,ink] of [[grain,"rgba(77,97,40,.27)"],[wet,"rgba(218,244,232,.43)"]]) {
            c.save(); c.clip(path); c.strokeStyle=ink; c.lineWidth=Math.max(.85,.6*px);
            for (const tile of visibleRural) if(tile.furrow) c.stroke(tile.furrow);
            c.strokeStyle="rgba(98,78,39,.54)"; c.lineWidth=Math.max(1.85,px*.67);
            for(const tile of visibleRural) if(tile.bund) c.stroke(tile.bund);
            c.strokeStyle="#d2c086"; c.lineWidth=Math.max(1.13,px*.41);
            for(const tile of visibleRural) if(tile.bund) c.stroke(tile.bund);
            c.restore();
          }
        }
        edge(.85,1.32,Math.max(2.4,.63*px),"rgba(78,67,38,.46)");
        edge(0,0,Math.max(2.05,.54*px),"#908154");
        edge(-.30,-.54,Math.max(1.1,.34*px),"#d7c990");
        c.restore();
      }
      c.strokeStyle = "rgba(96,118,64,.7)";
      c.lineWidth = Math.max(1 * px, 1.6);
      for (const tile of visibleRural) if (tile.hedges) c.stroke(tile.hedges);
      if (s > 0.25) {
        c.strokeStyle = "rgba(70,104,72,.55)";
        c.lineWidth = Math.max(0.6 * px, 0.6);
        for (const tile of visibleRural) if (tile.wet) c.stroke(tile.wet);
      }
      const FT = P2.fort;
      if (sk.remnants) drawRemnants(c, P2.remnants, sk.remnants, px);
      c.globalAlpha=localLand;
      if (localLand && !DBG.includes("notrees")) {
        c.fillStyle = "rgba(40,46,24,.28)";
        for (const tile of visibleRural) if (tile.treeSh) c.fill(tile.treeSh);
        c.fillStyle = this.groundArt.wood;
        for (const tile of visibleRural) if (tile.trees) c.fill(tile.trees);
        c.strokeStyle = "rgba(38,52,26,.65)";
        c.lineWidth = Math.max(0.5, 0.4 * px);
        for (const tile of visibleRural) if (tile.trees) c.stroke(tile.trees);
        if (s > 0.3) {
          c.globalAlpha = localLand*.55;
          c.fillStyle = this.groundArt.leaf;
          for (const tile of visibleRural) if (tile.treeHi) c.fill(tile.treeHi);
          c.globalAlpha = 1;
        }
      }
      c.globalAlpha=localLand;
      if (localLand && this.shadeImg && !DBG.includes("noshade")) c.drawImage(this.shadeImg, -H, -H, 2 * H, 2 * H);
      c.globalAlpha=1;
      if(sk.terrainImage.buttress)drawStem(c,visibleRural,px,cam2,"shade");
      if (sk.pastures?.length && s > .07) paintPastures(c, sk.pastures, cam2);
      const pal = this.palette || PAL[this.culture][this.wood ? "wood" : "stone"];
      if (FT) {
        c.fillStyle = "#c3b789";
        c.fill(FT.estateGround);
      }
      const camp = ["nomad", "primitive", "tribal"].includes(this.sk.city?.regime) || this.sk.params?.fantasy === "sylvan";
      c.fillStyle = sk.deep ? (sk.deep.cave ? "#97816d" : "#7da6ab") : this.culture === "mideast" ? "#ddd0b0" : "#cfc49a";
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
      c.fillStyle = sk.deep ? (sk.deep.cave ? "#897661" : "#709699") : this.groundArt.bare || (this.sk.landscape.zone === "desert" ? "#cfb88e" : "#bdb99d");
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
          c.fillStyle = planted && B.bareCourt ? this.groundArt.bare || (sk.landscape.zone === "desert" ? "#cfb88e" : "#bdb99d") : key === "g" || key === "y6" ? this.groundArt.park : YARD[+key.slice(1)] || YARD[0];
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
        for (const B of list) for (const [width,line] of B.lanes) {
          c.lineWidth = Math.max(width, 1.2 * px);
          c.stroke(line);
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
        if (near) {
          c.fillStyle = "#d3a054";
          c.strokeStyle = "#88592f";
          c.lineWidth = .25;
          for (const B of list) if (B.awnings) { c.fill(B.awnings); c.stroke(B.awnings); }
        }
        for (const B of list) if (B.civicArt) TownCivicArt.roof(c, B.civicArt, s, B.ridges, B.texture, this.culture);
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
      if(sk.aqueduct)drawUrbanAqueduct(c,sk.aqueduct);
      for(const b of P2.wonderQuarters) {
        const [x0,y0,x1,y1]=b.bbox;
        if(x1<cam2.cx-cam2.w/(2*s)||x0>cam2.cx+cam2.w/(2*s)||y1<cam2.cy-cam2.h/(2*s)||y0>cam2.cy+cam2.h/(2*s))continue;
        drawCivicAssembly(c,b,px);
      }
      const minW = [2.1 * px, 1.25 * px, far ? 0 : px];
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
            c.strokeStyle = road.rural || road.cls === 2 ? "rgba(150,128,90,.68)" : "rgba(132,112,80,.78)";
            c.lineWidth += road.rural || road.cls === 2 ? .8 * px : Math.max(1.1 * px, road.w * 0.15);
          } else c.strokeStyle = road.rural ? "#e2d3ae" : road.market ? "#f2d8a5" : road.cls === 0 ? "#efe4c8" : road.cls === 1 ? "#e9ddbf" : "#dccda9";
          if(sk.deep) {
            c.strokeStyle=sk.deep.cave ? (outline2?"#382a34":road.cls===0?"#d7ac75":"#b69978") :
              (outline2?"#174960":road.cls===0?"#c1e8de":"#83c6c5");
            if(outline2 && sk.deep.sealed)c.lineWidth+=2.8;
          }
          c.stroke(road.path);
          if(!outline2 && sk.deep?.sealed && road.cls<2) {
            c.save();
            c.lineWidth=Math.max(1.1,.4*px);c.strokeStyle="#538999";c.setLineDash([1.4,9]);
            c.stroke(road.path);c.restore();
          }
        }
      }
      if (FT?.publicStreetArea) c.restore();
      if(sk.terrainImage.buttress)drawRootWalks(c,visibleRural,px);
      if (sk.aqueduct && s>.20) {
        c.save(); c.beginPath();
        for(const [ax,ay,bx,by] of sk.aqueduct.pipes){c.moveTo(ax,ay);c.lineTo(bx,by);}
        c.strokeStyle="#648e8e"; c.lineWidth=Math.min(1.6,Math.max(.9,1.05/s));
        c.setLineDash([4,2.8]); c.stroke(); c.restore();
      }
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
      if (sk.siteGeo || sk.landscape.archipelago) {
        c.save();
        c.clip(P2.water, "nonzero");
        c.globalAlpha = 0.82;
        c.drawImage(this.img, -H, -H, 2 * H, 2 * H);
        c.restore();
      } else if (P2.openWater && !DBG.includes("noocean")) {
        c.save();
        // 海岸与内河可以共用一个外轮廓。河道围出的陆地也必须从海面纹理中扣掉。
        c.clip(P2.water, "nonzero");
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
        if (damMap) c.globalAlpha=.17+.83*localLand;
        if (P2.openWater) {
          c.clip(P2.water, "nonzero");
          c.clip(P2.openWater, "nonzero");
        }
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
        if (r.shortSpan) {
          drawShortBridge(c, r, w, stone, px);
          continue;
        }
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
          if (w.open || FT.ward) c.lineCap = "butt";
          const ww = Math.max(w.w, 2.2 * px), pal2 = w.kind === "palace";
          c.lineJoin = "miter";
          c.strokeStyle = "rgba(40,34,26,.35)";
          c.lineWidth = ww + 2.4 * px;
          c.save();
          const drop=FT.ward ? ww*.43 : ww*.25;
          c.translate(drop,drop);
          c.stroke(w.p);
          c.restore();
          c.strokeStyle = pal2 ? "#6e2a22" : dark;
          c.lineWidth = ww + Math.max(1.2 * px, ww * 0.22);
          c.stroke(w.p);
          c.strokeStyle = pal2 ? "#a8483a" : stone;
          c.lineWidth = ww;
          c.stroke(w.p);
          if (s > 0.45 && !pal2) {
            if(FT.ward && s*ww>5) {
              c.strokeStyle=top;
              c.lineWidth=ww*.87;
              c.stroke(w.p);
              c.strokeStyle=dark;
              c.lineWidth=ww*.73;
              c.stroke(w.p);
              c.strokeStyle=stone;
              c.lineWidth=ww*.66;
              c.stroke(w.p);
            }
            c.strokeStyle = top;
            c.lineWidth = ww * 0.42;
            c.stroke(w.p);
            if (s > 1.1) {
              c.strokeStyle = dark;
              c.lineWidth = Math.max(0.3, ww * (FT.ward ? .38 : .06));
              c.setLineDash(FT.ward ? [.054*ww,.57*ww] : this.fortInk.dash.map((k2) => ww * k2));
              c.stroke(w.p);
              c.setLineDash([]);
            }
          }
          if(sk.params.wardColor && !pal2){
            c.save();
            c.strokeStyle=sk.params.wardColor;
            c.lineWidth=ww+4*px; c.globalAlpha=.34; c.stroke(w.p);
            c.globalAlpha=.95; c.strokeStyle="#ffedb2"; c.lineWidth=ww*.58;
            c.setLineDash([ww*.7,ww*1.6,ww*.2,ww*1.6]); c.stroke(w.p);
            c.restore();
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
        c.lineWidth = Math.max(4.2, 1.45 * px);
        c.lineJoin = "round";
        c.stroke(FT.barb);
        c.strokeStyle = stone;
        c.lineWidth = Math.max(3, px);
        c.stroke(FT.barb);
        c.fillStyle = stone;
        c.strokeStyle = dark;
        c.lineWidth = Math.max(0.65 * px, sk.fort.wallW * 0.16);
        c.stroke(FT.waterSpan);
        c.lineWidth = Math.max(0.8, px);
        for (const tp of [FT.towers, FT.towerRound, FT.keep, FT.water]) {
          if(FT.ward) {
            c.save();c.translate(sk.fort.wallW*.43,sk.fort.wallW*.48);
            c.fillStyle="rgba(46,36,27,.32)";c.fill(tp);c.restore();
          }
          c.fill(tp);
          c.stroke(tp);
        }
        if (s * sk.fort.wallW > 4) {
          c.lineWidth = Math.max(.32, px * .65);
          c.fillStyle = top;
          c.fill(FT.towerRings);
          c.stroke(FT.towerRings);
          if(FT.ward) {
            c.lineWidth=Math.max(.19,px*.53);c.fill(FT.turrets);c.stroke(FT.turrets);
          }
          c.fillStyle = gateColors[this.culture].roof;
          c.fill(FT.towerCaps);
          c.stroke(FT.towerCaps);
          c.strokeStyle = gateColors[this.culture].ridge;
          c.stroke(FT.towerHips);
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
      if(P2.skyTerrace){
        const {outside,rim,faces,lift}=P2.skyTerrace;
        c.save();c.clip(outside,"evenodd");c.save();c.translate(lift*.48,lift*1.34);
        c.fillStyle="rgba(67,74,76,.26)";c.fill(rim);c.restore();
        for(const face of faces){c.fillStyle=face.color;c.fill(face.q);c.strokeStyle="rgba(82,88,78,.36)";c.lineWidth=1;c.stroke(face.q);}
        c.restore();
      }
      if(sk.terrainImage.buttress)drawStem(c,visibleRural,px,cam2,"leaves");
      if(this.hollow)self.HollowCity.draw(c,this.hollow,cam2);
      if (sk.station) drawStationTracks(c,sk.station,s);
      if(sk.deep&&!sk.deep.cave) drawDeepDomes(c,sk.deep.shield?[sk.deep.shield]:sk.deep.shells,px);
      if (self.TownWonderGrounds && this.wonderInput) {
        self.TownWonderGrounds.drawWorldLayer(c, sk, this.wonderInput, s, px, this);
      }
      if (self.TownWorkGrounds && this.wonderInput && this.wonderInput.workSite) {
        self.TownWorkGrounds.drawWorldLayer(c, sk, this.wonderInput, s, px, this);
      }
    if (sk.sitePlan?.kind === "heritage" && this.wonderInput) drawHeritageGrounds(c, sk, this.wonderInput.heritage, px);
    if (self.TownNaturalGrounds && this.wonderInput && this.wonderInput.naturalSite) {
        self.TownNaturalGrounds.drawWorldLayer(c, sk, this.wonderInput, s, px, this);
      }
      c.restore();
      if(rockField || this.region && Math.max(Math.abs(cam2.cx)+cam2.w*px/2,Math.abs(cam2.cy)+cam2.h*px/2)>.22*H)
        this.composeRegion(c,cam2,px);
      if(this.overlayMask) {
        c.save();
        c.globalCompositeOperation='destination-in';
        c.drawImage(this.overlayMask,-H,-H,2*H,2*H);
        c.restore();
      }
      c.setTransform(cam2.dpr, 0, 0, cam2.dpr, 0, 0);
      const font = '"Songti SC","Noto Serif SC","SimSun",serif';
      const boxes = [];
      const free = (x0, y0, x1, y1) => {
        for (const b of boxes) if (x0 < b[2] && x1 > b[0] && y0 < b[3] && y1 > b[1]) return false;
        boxes.push([x0, y0, x1, y1]);
        return true;
      };
      const hits = this.labelHits = [];
      const shown = (l) => displayLabel(l, this.cityName, this.labelNames);
      const replacedSeat = !!(sk.wonderPrecincts && sk.wonderPrecincts.some((pr) => pr && pr.replacedSeat));
      const isSpecialSite = !!(this.wonderInput && (this.wonderInput.workSite || this.wonderInput.naturalSite));
      if (!this.underground) for (const l of sk.labels) {
        if (l.kind==="gate" && sk.city.wall==="none") continue;
        if (replacedSeat && (l.seat || l.role === "seat" || l.kind === "seat-room")) continue;
        if (isSpecialSite && (l.kind === "city" || l.kind === "gate" || l.kind === "landmark" || l.kind === "seat-room")) continue;
        if (l.kind !== "city" && l.kind !== "river" && self.TownWonderGrounds && self.TownWonderGrounds.isInsideWonder(this, l.x, l.y)) continue;
        if (!this.showLandmarkLabels && (l.kind === "landmark" || l.kind === "seat-room")) continue;
        if (l.kind === "street") continue;
        if (this.region && s<.17 && (l.seat || l.signature)) continue;
        if (l.kind === "seat-room" && s < (sk.city.kind === "fort" ? (sk.params.capacity < 80 ? 10 : 2.7) : .85)) continue;
        const sx = cam2.w / 2 + (l.x - cam2.cx) * s;
        let sy = cam2.h / 2 + (l.y - cam2.cy) * s - (l.signature ? Math.min(78,12*s+8) : 0);
        // 名称让出树中城屋面。定位仍用建筑中心，点选框跟随名称。
        if (l.roofRadius) {
          if (l.roofRadius * s < 19) continue;
          sy -= l.roofRadius * s + 10;
        }
        if (sx < -100 || sy < -40 || sx > cam2.w + 100 || sy > cam2.h + 40) continue;
        const big = l.kind === "city", size = big ? Math.max(18, Math.min(30, 16 + s * 10)) : l.kind === "river" ? 14 : l.kind === "gate" || l.kind === "landmark" ? 12 : 13;
        const district = l.role === "daughter-city";
        if (!big && !l.seat && !district && !l.signature && s < 0.2) continue;
        if (l.kind === "landmark" && !l.seat && !district && !l.signature && s < 0.45 || l.kind === "gate" && s < 0.3) continue;
        c.font = `${big ? 700 : 500} ${l.kind === "seat-room" ? 11 : size}px ${font}`;
        const text = shown(l), tw = c.measureText(text).width;
        if (district && l.len * s < tw + 8) continue;
        // 所有地标先占位。相邻院落的长名错一行，命中框和后续道路避让使用同一坐标。
        if (!isSpecialSite) {
          const margin = size / 2 + 3, step = 2 * margin + 1;
          const fits = y => free(sx - tw/2 - 4, y - margin, sx + tw/2 + 4, y + margin);
          if (!fits(sy)) {
            if (l.kind !== "landmark" || district) continue;
            if (fits(sy-step)) sy-=step;
            else if (fits(sy+step)) sy+=step;
            else continue;
          }
        }
        c.textAlign = "center";
        c.textBaseline = "middle";
        c.lineWidth = big ? 5 : 3.5;
        c.strokeStyle = "rgba(250,244,226,.92)";
        c.strokeText(text, sx, sy);
        c.fillStyle = l.kind === "river" ? "#2f5f7a" : big ? "#5a2a1a" : "#5a4630";
        if (isSpecialSite) free(sx - tw / 2 - 2, sy - size / 2 - 2, sx + tw / 2 + 2, sy + size / 2 + 2);
        c.fillText(text, sx, sy);
        hits.push({ l, text, x0: sx - tw / 2 - 3, y0: sy - size / 2 - 3, x1: sx + tw / 2 + 3, y1: sy + size / 2 + 3 });
      }
      if (!this.underground && s >= (this.hollow ? .82 : .42)) for (const l of sk.labels) {
        if (l.kind !== "street") continue;
        if (self.TownWonderGrounds && self.TownWonderGrounds.isInsideWonder(this, l.x, l.y)) continue;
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
      if (self.TownWonderGrounds && this.wonderInput) {
        self.TownWonderGrounds.drawScreenLayer(c, sk, this.wonderInput, cam2, this, boxes, hits);
      }
      if (self.TownWorkGrounds && this.wonderInput?.workSite && (!this.region || s>.34)) {
        self.TownWorkGrounds.drawScreenLayer(c, sk, this.wonderInput, cam2, this, boxes, hits);
      }
      if (self.TownNaturalGrounds && this.wonderInput && this.wonderInput.naturalSite) {
        self.TownNaturalGrounds.drawScreenLayer(c, sk, this.wonderInput, cam2, this, boxes, hits);
      }
      this.visibleBuildings = vb;
      this.visibleBlocks = vbl;
      this.lastFrame = performance.now() - t0;
    }
  };
  function drawShortBridge(c, r, w, stone, px) {
    const len = r.span, rail = Math.max(1.45, Math.min(2.6, px * 1.45));
    const shade = stone ? "#605649" : "#61442d";
    const cap = stone ? "#f5e5bf" : "#d8af79";
    c.save();
    c.translate(r.pts[0], r.pts[1]);
    c.rotate(r.heading);
    c.fillStyle = "rgba(44,39,28,.32)";
    c.fillRect(0, -w/2, len, w + rail * 2);
    c.fillStyle = stone ? "#dac8a6" : "#b69267";
    c.fillRect(-.2, -w/2, len+.4, w);
    if (px < 1.6) {
      c.fillStyle = stone ? "#a5957c" : "#76583b";
      const n = Math.ceil(len / (stone ? 2.5 : 1.2));
      for (let i = 1; i < n; i++) c.fillRect(i * len / n, -w/2, .25, w);
    }
    // 在连续桥段的接点留出转弯面，只有真正落岸的端点有桥柱。
    const x0 = r.abutments[0] ? 0 : w/2, x1 = r.abutments[1] ? len : len-w/2;
    for (const sign of [-1, 1]) {
      const y = sign * w / 2;
      if (x1 > x0) {
        c.fillStyle = shade;
        c.fillRect(x0, y-rail*.7, x1-x0, rail*1.4);
        c.fillStyle = cap;
        c.fillRect(x0, y-rail*.45, x1-x0, rail*.55);
      }
      for (let i = 0; i < 2; i++) if (r.abutments[i]) {
        const x = i * len;
        c.fillStyle = shade;
        c.fillRect(x-rail, y-rail, 2*rail, 2*rail);
        c.fillStyle = cap;
        c.fillRect(x-.55*rail, y-.65*rail, 1.1*rail, 1.1*rail);
      }
    }
    c.restore();
  }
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
    if (sk.spring) {
      const {x,y,r,heading}=sk.spring;
      const rx = (1.15 + .75*Math.abs(Math.sin(heading)))*r;
      const ry = (1.15 + .75*Math.abs(Math.cos(heading)))*r;
      include(x-rx,y-ry); include(x+rx,y+ry);
    }
    // 关城初始视野围绕两道门和街坊，远端山脊翼墙可缩小查看。
    for (const w of sk.fort?.walls || []) if (sk.city?.kind!=="pass" || w.kind!=="wing") includePath(w.pts);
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
      width: Math.max(sk.city?.kind==="fort"?78:120, right - left),
      height: Math.max(sk.city?.kind==="fort"?78:120, bottom - top)
    };
  }
  function layoutBounds(skeleton, input) {
    if(skeleton.treeGates)return {cx:0,cy:0,width:1060,height:1060};
    const { wonderSite, workSite, naturalSite } = input.city;
    const sp = skeleton.sitePlan;
    const cx = sp?.cx ?? skeleton.center[0], cy = sp?.cy ?? skeleton.center[1];
    if (skeleton.remnants || sp?.kind === "heritage") {
      const span = Math.max(300, (sp?.radius || 120) * 2.7);
      return { cx, cy, width: span, height: span };
    }
    if (wonderSite) {
      const radius = sp?.radius || wonderSite.compoundRadius || Math.max(wonderSite.size?.w || 140, wonderSite.size?.d || 140);
      const span = Math.max(660, Math.min(skeleton.half * 1.45, radius * 3.2));
      return { cx, cy, width: span, height: span };
    }
    if (workSite && skeleton.siteGeo?.fieldDistrict) {
      const { focus, extent: [l, t, r, b] } = skeleton.siteGeo.fieldDistrict;
      return { cx: focus[0], cy: focus[1], width: Math.max(160, r - l), height: Math.max(160, b - t) };
    }
    if (workSite) {
      const coast = skeleton.siteGeo?.landward || skeleton.siteGeo?.coast;
      const atCoast = coast && ["work-levee", "work-seawall", "work-breakwater", "work-coast-defense"].includes(workSite.proto);
      const span = workSite.proto === "work-coast-defense" ? 730 : Math.max(680, Math.min(skeleton.half * 1.45, (sp?.radius || 260) * 3.1));
      return { cx: atCoast ? coast.x : cx, cy: atCoast ? coast.y : cy, width: span, height: span };
    }
    if (naturalSite) {
      const span = Math.max(820, Math.min(skeleton.half * 1.55, (sp?.radius || 320) * 3.1));
      return { cx, cy, width: span, height: span };
    }
    if (skeleton.navigation) {
      const { center, radius } = skeleton.navigation;
      return { cx: center[0], cy: center[1], width: radius * 2.22, height: radius * 1.54 };
    }
    return cityBounds(skeleton);
  }
  function cityFitScale(bounds, w, h) {
    return 0.88 * Math.min(w / bounds.width, h / bounds.height);
  }

  // 星球推演 · 城市生成器源码/src/city-landscape.js
  var coverNames = { ice: "\u51B0\u539F", tundra: "\u82D4\u539F", taiga: "\u9488\u53F6\u6797", grassland: "\u8349\u539F", deciduous: "\u6E29\u5E26\u6797\u5730", temperateRainforest: "\u6E29\u5E26\u96E8\u6797", scrub: "\u5730\u4E2D\u6D77\u704C\u4E1B", desert: "\u8352\u6F20", savanna: "\u7A00\u6811\u8349\u539F", monsoon: "\u70ED\u5E26\u5B63\u96E8\u6797", rainforest: "\u70ED\u5E26\u96E8\u6797", alpine: "\u9AD8\u5C71\u8349\u7538\u4E0E\u88F8\u5CA9" };
  function paintPastures(c, fields, cam) {
    const s = cam.s, w = cam.w / (2 * s), h = cam.h / (2 * s);
    const coats = ["#995930", "#683b23", "#443634", "#b47a42", "#e0d4b9", "#865235"];
    const horse = new Path2D("M-1 0 Q-1.01 -.46 -.49 -.42 L.37 -.38 Q.6 -.39 .73 -.2 L1.16 -.35 1.56 -.28 1.56 -.07 .99 .08 .56 .32 Q.31 .43 -.48 .4 Q-.99 .46 -1 0");
    const mane = new Path2D("M-.99 -.05 Q-1.58 -.33 -1.78 .26 Q-1.52 .02 -.9 .12 Z M.2 0 Q.64 -.21 1.11 -.23 L1 -.39 1.22 -.25 1.14 -.11 1.02 .04 1.03 -.09 Q.8 .06 .2 0");
    function paddock(a,b) {
      c.lineCap = "round";
      c.lineJoin = "round";
      c.fillStyle = "#aca769";
      c.beginPath(); c.roundRect(-a,-b,2*a,2*b,2); c.fill();
      c.strokeStyle = "#d1b982";
      c.lineWidth = 1.5;
      c.beginPath(); c.roundRect(2-a,2-b,2*a-4,2*b-4,Math.min(5,b*.55)); c.stroke();
      c.fillStyle = "#d4bb87";
      c.beginPath(); c.ellipse(0,b-1,4,2.3,0,0,Math.PI*2); c.fill();
      // 带开口的矮木栏和两段短拴马栏。
      const rails = new Path2D(), posts = new Path2D();
      const row = (x0,y0,x1,y1) => {
        rails.moveTo(x0,y0); rails.lineTo(x1,y1);
        const n = Math.round(Math.hypot(x1-x0,y1-y0)/3);
        for (let j=0;j<=n;j++) posts.rect(x0+(x1-x0)*j/n-.32, y0+(y1-y0)*j/n-.32,.64,.64);
      };
      row(-a,b,-a,-b); row(-a,-b,a,-b); row(a,-b,a,b); row(-a,b,-3,b); row(3,b,a,b);
      row(-a+2,b+2,-a+8,b+2); row(a-8,b+2,a-2,b+2);
      c.save(); c.translate(.46,.74); c.strokeStyle = "#62422760"; c.lineWidth = .74; c.stroke(rails); c.restore();
      c.strokeStyle = "#563f28"; c.lineWidth = Math.max(.65, .84/s); c.stroke(rails);
      if (s > 1.2) {
        c.strokeStyle = "#e2b879"; c.lineWidth = .29; c.stroke(rails);
        c.fillStyle = "#543821"; c.fill(posts);
        c.fillStyle = "#66432b"; c.fillRect(-3,1-b,6,1.3);
        c.fillStyle = "#85a6a4"; c.fillRect(-2.75,1.24-b,5.5,.82);
      }
    }
    const scale = Math.min(1.62,Math.max(1.14,3.1/s));
    for (const {x,y,a,b,r,angle,horses,open} of fields) {
      if (Math.abs(x-cam.cx) > w+r || Math.abs(y-cam.cy) > h+r) continue;
      c.save();
      c.translate(x,y);
      c.rotate(angle);
      if (!open) paddock(a,b);
      for (const [u,v,turn,tone,size] of horses) {
        c.save(); c.translate(u,v); c.rotate(turn); c.scale(size*scale,size*scale);
        c.save(); c.translate(.33*Math.sin(turn+angle)+.18*Math.cos(turn+angle),.33*Math.cos(turn+angle)-.18*Math.sin(turn+angle));
        c.fillStyle = "#51352670"; c.fill(horse); c.restore();
        c.fillStyle = coats[tone]; c.fill(horse);
        if (s > 1.1) {
          c.fillStyle = "#3a2922"; c.fill(mane); c.fillRect(1.4,-.245,.19,.19);
          c.fillStyle = "#f8daac9e"; c.beginPath(); c.ellipse(-.53,-.16,.25,.085,0,0,Math.PI*2); c.fill();
        }
        c.restore();
      }
      c.restore();
    }
  }
  function landscapeLabel(profile, terrain) {
    if(profile.deep)return profile.deep;
    const ground = profile.oasis ? "\u7EFF\u6D32" : coverNames[profile.cover];
    const shape2 = profile.archipelago ? "\u7FA4\u5C9B" : { plain: "\u5E73\u539F", river: "\u6CB3\u5CB8", hill: "\u4E18\u9675", valley: "\u6CB3\u8C37", mountain: "\u5C71\u5730", pass: "\u5C71\u53E3", estuary: "\u6D77\u5CB8" }[terrain];
    return [profile.ancient, profile.realm, ground, shape2, profile.wetland ? "\u6E7F\u5730" : ""].filter(Boolean).join(" \xB7 ");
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
  function defaultAxes() {
    return { culture: "auto", material: "auto", terrain: "auto", kind: "auto", plan: "auto" };
  }
  var axes = defaultAxes();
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
  // 独立实景没有分块详情，重访可直接复用地形和构筑物。每个世界只保留最近三幅。
  const siteCache = new WeakMap();
  let siteKey = null;
  let workerSyncedJob = -1;
  let pendingAudit = false;
  function viewKind() {
    if(opts?.inputType==="deepCityInput")return opts.inputArgs.layerKind==="cave"?"地下城镇":"海底城镇";
    if (opts?.inputType === "naturalInput") return "自然奇观";
    if (opts?.inputType === "workInput") return "重大工程";
    if (opts?.inputType === "wonderInput" || opts?.wonderView || input?.city.wonderCity) return "奇观";
    if (opts?.inputType === "fortInput") return "要塞";
    return "街区";
  }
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
    under: SVG("M4 8l8-4 8 4-8 4zM4 13l8 4 8-4M4 18l8 4 8-4"),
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
        <button data-act="underground" hidden aria-pressed="false" title="\u5207\u6362\u5730\u4E0B\u57CE\u591A\u5C42\u5CA9\u5385\u6D4B\u7ED8\u89C6\u56FE">${ICON.under}<span>\u5730\u4E0B\u5C42</span></button>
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
        axes = defaultAxes();
        variant = 0;
        saveState();
        regenerate();
      } else if (act === "underground") {
        renderer.underground = !renderer.underground;
        b.setAttribute("aria-pressed", String(renderer.underground));
        b.querySelector("span").textContent = renderer.underground ? "\u5730\u8868\u57CE" : "\u5730\u4E0B\u5C42";
        schedule();
      } else if (act === "linkedCity") {
        const city = Number(b.dataset.city);
        close();
        self.City.open(city);
      } else if (act === "iceFort" && opts.idx>=0) {
        self.City.openFort({refugeIndex:opts.idx});
      } else if (act === "focusCivic") {
        const l=skeleton?.labels[Number(b.dataset.index)];
        if(l){
          fitted=false;cam.cx=l.x;cam.cy=l.y;
          if(l.ruinSite){
            const b=skeleton.blocks.find(b=>b.remains),[x,y,r,h]=b.bbox;
            cam.cx=(x+r)/2;cam.cy=(y+h)/2;
            cam.s=Math.max(fitS(),Math.min(cam.w/(r-x+80),cam.h/(h-y+80)));
          }else cam.s=Math.max(fitS(),Math.min(cam.w,cam.h)/150);
          schedule();
        }
      } else if (act === "stationView") {
        focusWonder("station");
      } else if (act === "focusWonder") {
        focusWonder(b.dataset.wid);
        renderInfo();
      } else if (act === "wonderTimeline") {
        const w = opts.host && opts.host.data && (opts.host.data.wonders || []).find((x) => x.id === b.dataset.wid);
        if (w && opts.host && opts.host.jumpToHistoryYear) {
          close();
          opts.host.jumpToHistoryYear(w.done || w.start, w.x, w.y);
        }
      } else if (act === "wonderPin") {
        const w = opts.host && opts.host.data && (opts.host.data.wonders || []).find((x) => x.id === b.dataset.wid);
        if (w && opts.host && opts.host.addPoiMarker) {
          const nm = opts.host.nameOf ? opts.host.nameOf("wonder:" + w.id, w.name) : w.name;
          opts.host.addPoiMarker(w.x, w.y, `${nm} \xB7 ${w.form || "\u5947\u89C2"}`);
          opts.host.toast && opts.host.toast(`\u5DF2\u5728\u5730\u56FE\u4E0A\u6807\u8BB0\u300C${nm}\u300D`);
        }
      } else if (act === "workSeg") {
        const wk = opts.host && opts.host.data && (opts.host.data.works || []).find((x) => x.id === b.dataset.wkid);
        const segIdx = Number(b.dataset.seg || 0);
        if (wk && self.City && self.City.openWorkSite) self.City.openWorkSite(wk, segIdx, Infinity);
      } else if (act === "workTimeline") {
        const wk = opts.host && opts.host.data && (opts.host.data.works || []).find((x) => x.id === b.dataset.wkid);
        const ws = input && input.city && input.city.workSite;
        if (wk && opts.host && opts.host.jumpToHistoryYear) {
          close();
          opts.host.jumpToHistoryYear((ws && ws.start) || (wk.segs && wk.segs[0] && wk.segs[0].start) || 2000, wk.x, wk.y);
        }
      } else if (act === "workPin") {
        const wk = opts.host && opts.host.data && (opts.host.data.works || []).find((x) => x.id === b.dataset.wkid);
        if (wk && opts.host && opts.host.addPoiMarker) {
          const nm = opts.host.nameOf ? opts.host.nameOf("work:" + wk.id, wk.name) : wk.name;
          opts.host.addPoiMarker(wk.x, wk.y, `${nm} \xB7 \u91CD\u5927\u5DE5\u7A0B`);
          opts.host.toast && opts.host.toast(`\u5DF2\u5728\u5730\u56FE\u4E0A\u6807\u8BB0\u300C${nm}\u300D`);
        }
      } else if (act === "naturalPin") {
        const nat = opts.host && opts.host.data && (opts.host.data.naturals || []).find((x) => x.id === b.dataset.nid);
        if (nat && opts.host && opts.host.addPoiMarker) {
          const nm = opts.host.nameOf ? opts.host.nameOf("natural:" + nat.id, nat.name) : nat.name;
          opts.host.addPoiMarker(nat.x, nat.y, `${nm} \xB7 \u81EA\u7136\u80DC\u666F`);
          opts.host.toast && opts.host.toast(`\u5DF2\u5728\u5730\u56FE\u4E0A\u6807\u8BB0\u300C${nm}\u300D`);
        }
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
  function displayLabel(l, name, edits) {
    if (l.kind === "city" && name) return name;
    const edited = edits?.[l.kind + "|" + l.text];
    if (edited || !name || !l.citySuffix) return edited || l.text;
    const overlap = /[市镇府县]$/.test(name) && l.citySuffix.startsWith(name.at(-1));
    return name + (overlap ? l.citySuffix.slice(1) : l.citySuffix);
  }
  function refreshCityName() {
    syncLabelNames();
    renderInfo();
    schedule();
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
    const key = kind + "|" + text;
    const l = skeleton && skeleton.labels ? skeleton.labels.find(l=>l.kind===kind && l.text===text) : null;
    const original = l ? displayLabel(l, renderer.cityName) : text;
    const cur = labelNames[key] || original;
    const save = (v) => {
      v = String(v || "").trim().slice(0, 40);
      if (!v || v === original) delete labelNames[key];
      else labelNames[key] = v;
      saveState();
      renderInfo();
      schedule();
    };
    if (host && host.editName) host.editName(cur, cx, cy, save);
    else {
      const v = prompt("\u65B0\u540D\u79F0\uFF08\u7559\u7A7A\u6062\u590D\u539F\u540D\uFF09", cur);
      if (v !== null) save(v);
    }
  }
  function saveState() {
    if (!opts || !opts.store) return;
    try {
      opts.store.set({ v: TOWN_STATE_V, axes: { ...axes }, variant, names: { ...labelNames }, wonderSig: input && input.city ? input.city.wonderSig || "" : "", at: Date.now() });
    } catch (e) {
      console.warn("\u57CE\u5E02\u5E03\u5C40\u672A\u80FD\u4FDD\u5B58", e);
    }
  }
  function syncUndergroundBtn() {
    if (!box2) return;
    const ub = $(box2, '[data-act="underground"]');
    if (!ub) return;
    const isUg = !!(input && input.city && input.city.wonderCity && input.city.wonderCity.kind === "underground");
    ub.hidden = !isUg;
    if (!isUg) renderer.underground = false;
    ub.setAttribute("aria-pressed", String(!!renderer.underground));
    ub.querySelector("span").textContent = renderer.underground ? "\u5730\u8868\u57CE" : "\u5730\u4E0B\u5C42";
  }
  function fitLock() {
    const half=skeleton.half;
    cam.s=Math.max(cam.s,cam.w/(2*half),cam.h/(2*half));
    const mx=Math.max(0,half-cam.w/(2*cam.s)), my=Math.max(0,half-cam.h/(2*cam.s));
    cam.cx=Math.max(-mx,Math.min(mx,cam.cx));
    cam.cy=Math.max(-my,Math.min(my,cam.cy));
  }
  function focusWonder(wid) {
    if (!wid || !skeleton) return;
    const str = String(wid);
    if (str==="station" && skeleton.station) {
      const st=skeleton.station;
      fitted=false;cam.cx=st.x;cam.cy=st.y;
      cam.s=Math.max(fitS(),Math.min(cam.w,cam.h)/285);
      schedule();return;
    }
    if (str.startsWith("work:")) {
      if (skeleton.siteGeo?.fieldDistrict) {
        fit();
      } else {
        const anc = self.TownWorkGrounds?.anchorOf(renderer, str) || {
          x: cityExtent.cx, y: cityExtent.cy, radius: skeleton.sitePlan?.radius || 220
        };
        fitted=false;
        cam.cx=anc.x;
        cam.cy=anc.y;
        const span=Math.max(240,(anc.radius||220)*2.1);
        cam.s=Math.max(fitS()*1.05,Math.min(1.55,Math.min(cam.w,cam.h)*.85/span));
        if (skeleton.siteGeo?.lock) fitLock();
      }
      schedule();
      return;
    }
    if (str.startsWith("natural:")) {
      const anc = (self.TownNaturalGrounds && self.TownNaturalGrounds.anchorOf(renderer, str)) || (skeleton.sitePlan ? { x: skeleton.sitePlan.cx, y: skeleton.sitePlan.cy, radius: skeleton.sitePlan.radius || 260 } : { x: skeleton.center[0], y: skeleton.center[1], radius: 260 });
      fitted = false;
      cam.cx = anc.x;
      cam.cy = anc.y;
      const span = Math.max(300, (anc.radius || 260) * 2.1);
      const ns=input?.city?.naturalSite;
      const extent=ns?.proto==="nat-mesa"?1.39:ns?.proto==="nat-summit"?1.38:ns?.geoMeta?.isIce?1.57:0;
      cam.s = extent ? Math.min(cam.w/(skeleton.half*extent*1.24),cam.h/(skeleton.half*extent)) :
        Math.max(fitS()*1.02, Math.min(1.35,Math.min(cam.w,cam.h)*.56/span));
      schedule();
      return;
    }
    if (!self.TownWonderGrounds) return;
    const clean = str.replace(/^wonder:/, "");
    self.TownWonderGrounds.ensurePlacements(renderer, skeleton, input && input.city);
    const p = self.TownWonderGrounds.placementOf(renderer, clean);
    renderer.focusWonderId = clean;
    renderer.focusAt = performance.now();
    if (p) {
      renderer.underground = false;
      syncUndergroundBtn();
      fitted = false;
      cam.cx = p.x;
      cam.cy = p.y;
      const isWildSite = !!(input && input.city && input.city.wonderSite);
      // 野外奇观按自身真实尺度合理取景（小尺度巨石圈/石墓不再缩成屏幕中央一粒芝麻，兼顾主体与周边自然地貌）
      const span = isWildSite ? Math.max(Math.max(p.bw, p.bd) * 1.9, Math.min(p.compoundR || 180, 260) * 1.35) : Math.max(p.bw, p.bd);
      cam.s = isWildSite
        ? Math.max(fitS() * 1.25, Math.min(4.8, Math.min(cam.w, cam.h) * 0.89 / span))
        : Math.max(fitS() * 1.65, Math.min(5.2, Math.min(cam.w, cam.h) * 0.56 / span));
    }
    schedule();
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
    if (skeleton?.siteGeo?.fieldDistrict) {
      const w=cam.w/cityExtent.width, h=cam.h/cityExtent.height;
      // 适配宽屏时先保全田区，再用可用的外圈地形填满画框。
      const cover=Math.max(cam.w,cam.h)/(2*skeleton.half);
      return Math.min(1.55,w,h,Math.max(cover,Math.min(.91*w,.89*h)));
    }
    return cityFitScale(cityExtent, cam.w, cam.h)*(skeleton?.city?.kind==="pass" ? .84 : 1);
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
    if (T2.flush) T2.flush();
    const nextKey = opts.tagKey || "";
    tagKey = nextKey;
    const doc = tagKey && self.Evidence.townDoc ? self.Evidence.townDoc(tagKey) : null;
    const o = opts;
    tagsReady.then(() => {
      if (opts === o && tagKey === nextKey) T2.load(doc, []);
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
    if (skeleton?.siteGeo?.lock && !fitted) fitLock();
    const w = Math.round(cam.w * dpr), h = Math.round(cam.h * dpr);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
  }
  function fit() {
    if (!skeleton) return;
    cam.s = fitS();
    cam.cx = cityExtent.cx;
    cam.cy = cityExtent.cy;
    if (skeleton.siteGeo?.fieldDistrict) {
      const limit=px=>Math.max(0,skeleton.half-px/(2*cam.s));
      const mx=limit(cam.w),my=limit(cam.h);
      cam.cx=Math.max(-mx,Math.min(mx,cam.cx));
      cam.cy=Math.max(-my,Math.min(my,cam.cy));
    }
    fitted = true;
  }
  function clampCam() {
    if (!skeleton) return;
    const H = skeleton.half, minS = Math.min(fitS(), Math.min(cam.w, cam.h) / (2 * H) * 0.9);
    if (!Number.isFinite(cam.s) || cam.s <= 0) cam.s = minS;
    if (!Number.isFinite(cam.cx)) cam.cx = 0;
    if (!Number.isFinite(cam.cy)) cam.cy = 0;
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
    if (renderer.focusWonderId && performance.now() - renderer.focusAt < 2600) schedule();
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
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch (_err) {}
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
        if (last.d > 1e-3 && d > 1e-3) {
          zoomAt(d / last.d, mx, my);
        } else {
          schedule();
        }
      }
      last = { d, mx, my };
    });
    const up = (e) => {
      pts.delete(e.pointerId);
      last = null;
      if (!pts.size) canvas.classList.remove("dragging");
    };
    const clearPointers = () => {
      pts.clear();
      last = null;
      canvas.classList.remove("dragging");
    };
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("lostpointercapture", up);
    window.addEventListener("blur", clearPointers);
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
  function createRenderer(canvas) {
    return new TownRenderer(canvas, true);
  }
  function createWorker() {
    return new Worker(new URL("town/town-worker.js?build=" + BUILD, document.baseURI).href);
  }
  function getWorker() {
    if (worker && busy) {
      worker.terminate();
      worker = null;
    }
    if (!worker) {
      worker = createWorker();
      const onWorkerFailure = (msg) => {
        busy = false;
        syncOnlyJob = -1;
        requested.clear();
        pendingAudit = false;
        workerSyncedJob = -1;
        if (worker) {
          try { worker.terminate(); } catch (_err) {}
          worker = null;
        }
        status(viewKind() + "生成失败：" + (msg || "线程错误"));
      };
      worker.onmessage = (e) => onWorker(e.data);
      worker.onerror = (e) => onWorkerFailure(e.message || "线程错误");
      worker.onmessageerror = () => onWorkerFailure("消息解码失败");
    }
    return worker;
  }
  var BUILD = "1711-town11";
  let syncOnlyJob = -1;
  function onWorker(m) {
    if (m.job !== job) return;
    if (m.type === "error") {
      busy = false;
      syncOnlyJob = -1;
      requested.clear();
      pendingAudit = false;
      status(viewKind() + "生成失败：" + String(m.message || "未知错误").split("\n")[0]);
      console.error(m.message);
      return;
    }
    if (m.type === "skeleton") {
      busy = false;
      const isSyncOnly = m._syncOnly || syncOnlyJob === job;
      if (syncOnlyJob === job) syncOnlyJob = -1;
      if (!m._fromCache) workerSyncedJob = job;
      if (isSyncOnly) {
        if (pendingAudit) {
          pendingAudit = false;
          if (worker) worker.postMessage({ type: "audit", job });
        }
        requestDetails();
        return;
      }
      skeleton = m.skeleton;
      cityExtent = layoutBounds(skeleton, input);
      metrics.workerSkeletonMs = metrics.cacheHit ? 0 : skeleton.timings.total;
      metrics.skeletonTimings = skeleton.timings;
      metrics.skeletonMsg = performance.now() - metrics.tSkeletonSent;
      renderer.wonderInput = input && input.city || null;
      renderer.setSkeleton(skeleton);
      syncUndergroundBtn();
      requested.clear();
      lru = [];
      if (siteKey) {
        const cache = opts?.host?.data && siteCache.get(opts.host.data);
        if (cache) {
          cache.delete(siteKey);
          cache.set(siteKey, skeleton);
          if (cache.size > 3) cache.delete(cache.keys().next().value);
        }
      }
      syncAxes();
      resize();
      fit();
      if (opts && opts.focus) {
        focusWonder(opts.focus);
      } else if (input && input.city && input.city.wonderSite) {
        focusWonder(input.city.wonderSite.id);
      } else if (input && input.city && input.city.workSite) {
        focusWonder("work:" + input.city.workSite.id);
      } else if (input && input.city && input.city.naturalSite) {
        focusWonder("natural:" + input.city.naturalSite.id);
      }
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
      let ms = 0;
      for (const fid of m.failedIds || []) requested.delete(fid);
      for (const d of m.details) {
        requested.delete(d.id);
        renderer.addDetail(d);
        lru.push(d.id);
        ms += d.ms;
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
  function ensureWorkerSynced(forAudit) {
    if (worker && workerSyncedJob === job) return true;
    if (!input) return false;
    if (forAudit) pendingAudit = true;
    if (busy) return false;
    const w = getWorker();
    busy = true;
    syncOnlyJob = job;
    w.postMessage({ type: "skeleton", job, input, axes, variant });
    return false;
  }
  function requestDetails() {
    clearTimeout(detailTimer);
    if (!skeleton || busy || cam.s < 0.33 || requested.size) return;
    const detailJob = job;
    detailTimer = setTimeout(() => {
      if (job !== detailJob || !skeleton || !box2 || box2.hidden || busy || cam.s < 0.33 || requested.size) return;
      const ids = renderer.visibleIds(cam, 0.3).filter((id) => !renderer.hasDetail(id));
      if (!ids.length) return;
      if (!ensureWorkerSynced(false)) return;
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
    if(inp?.city?.deep)return;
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
    if (!L && lib.plan) return;
    const base = L ? JSON.parse(JSON.stringify(L)) : { id: lib.id, cat: lib.cat, label: lib.label };
    const x = CE ? CE.ext(base) : base.x || {};
    const explicit = !!(CE && CE.FAMILY_OF && CE.FAMILY_OF[lib.id]) || !!(L && L.x && (L.x.family || L.x.city)) || !!(self.CITY_LIBRARIES && self.CITY_LIBRARIES[lib.id]);
    lib.plan = explicit && x && x.city ? { ...x.city, custom: !!L && (!L.builtin || L.edited) } : null;
    lib.family = x && x.family || "";
    if (L && L.label) lib.label = L.label;
    const nm = inp.city.naming;
    if (nm) {
      const CL = self.CITY_LIBRARIES && self.CITY_LIBRARIES[lib.id];
      if (L && L.streets && L.streets.length) nm.streets = L.streets.slice(0, 220);
      else if (CL && CL.streets && CL.streets.length) nm.streets = CL.streets.slice(0, 220);
    }
  }
  async function prepareLayout(input, saved) {
    const axes = defaultAxes();
    const labelNames = saved?.names && typeof saved.names === "object" ? { ...saved.names } : {};
    const restored = !!saved?.axes && (saved.wonderSig === undefined || saved.wonderSig === (input.city.wonderSig || ""));
    if (restored) {
      for (const k of Object.keys(axes)) {
        const choice = saved.axes[k];
        if (choice === "auto" || AXIS_LABEL[k]?.[choice]) axes[k] = choice;
      }
    }
    try {
      await attachPlan(input, true);
    } catch (err) {
      console.warn("文化库城市规划读取失败", err);
    }
    return { axes, variant: restored ? Math.max(0, saved.variant | 0) : 0, labelNames, restored };
  }
  function regenerate() {
    if (!input || !opts) return;
    try {
      attachPlan(input, false);
    } catch (e) {
    }
    submitLayout();
  }
  function submitLayout() {
    metrics.t0 = performance.now();
    status("正在生成" + viewKind() + "…");
    job++;
    pendingAudit = false;
    syncOnlyJob = -1;
    if (worker && busy) {
      worker.terminate();
      worker = null;
      busy = false;
      workerSyncedJob = -1;
    } else if (worker) {
      worker.postMessage({ type: "cancel" });
      workerSyncedJob = -1;
    }
    metrics.tSkeletonSent = performance.now();
    metrics.detailBlocks = 0;
    metrics.detailWorkerMs = 0;
    const city = input.city, site = city.heritage || city.naturalSite || city.workSite || city.wonderSite;
    const cacheableSite = site && (!city.heritage || city.heritage.ruined != null);
    siteKey = null;
    metrics.cacheHit = false;
    if (cacheableSite && opts?.host?.data) {
      const world = opts.host.data;
      if (!siteCache.has(world)) siteCache.set(world, new Map());
      siteKey = JSON.stringify([input.key, site, city.lib, axes, variant]);
      const cached = siteCache.get(world).get(siteKey);
      if (cached) {
        metrics.cacheHit = true;
        onWorker({ type: "skeleton", job, skeleton: cached, _fromCache: true });
        return;
      }
    }
    const w = getWorker();
    busy = true;
    pendingAudit = false;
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
  function heritageSummary(sk) {
    const b=sk?.blocks.find(b=>b.remains);
    if(!b)return "";
    return '<p class="town-poi-prose">旧宫城 · 残损　约 '+(b.area/10000).toFixed(1)+' 公顷<br>正殿只余台基和柱础。断墙内仍留有御道、院址和后苑遗池。</p>';
  }
  function housingPanel(h, population, fact) {
    if (!h) return "";
    const number = n => n.toLocaleString("zh-CN");
    const use = h.capacity>=population ? fact("估算空置率", Math.round(h.vacancy*100)+"%") :
      fact("人均楼面",(h.floorArea/population).toFixed(1)+" m²");
    return `<section class="town-sec"><h4>城内住宅</h4><dl class="town-facts">
      ${fact("住宅楼栋",number(h.buildings))}${fact("平均层数",h.meanFloors.toFixed(1))}
      ${fact("住宅占地",number(h.footprint)+" m²")}${fact("住宅楼面",number(h.floorArea)+" m²")}
      ${fact("参考容量",number(h.capacity)+" 人")}${use}
      </dl><p class="town-poi-prose">按每户 ${h.household} 人、${h.unitArea} 平方米楼面估算。只计城内和沿街近郊住宅，扣除店面、货栈及公共建筑。${h.capacity<population?"居民较密，图内住宅低于参考面积标准。":""}</p></section>`;
  }
  function refugePanel(r) {
    if (!r?.rows?.length) return "";
    const heat={mana:"魔力炉井",geothermal:"地热泉",ley:"灵脉暖塔"}[r.heatSource];
    const supply=r.supplySource==="coast"?"海岸":"谷地";
    const name={monastery:"白昼隐修城",geothermal:"地热谷城",dome:"冰穹城"}[r.kind];
    const rows=r.rows.map(a=>`<tr><td>${a.month}</td><td>${a.production}</td><td>${a.arrival}</td><td>${a.stock}</td><td>${a.heat}</td><td style="color:${a.displaced?'#ff995f':'inherit'}">${a.displaced}</td></tr>`).join("");
    return `<section class="town-sec"><h4>${name}</h4><p class="town-poi-prose">${heat} · ${supply}补给地距此 ${r.supplyKm} km</p>
        <p class="town-poi-prose">每月需粮 ${r.rows[0].demand} 份，最低可供暖 ${Math.min(...r.rows.map(a=>a.heat))} 人。全年单月最多有 ${r.peakDisplaced} 人需要救济。</p>
        ${opts.idx>=0?'<div class="town-poi-list"><button type="button" data-act="iceFort">霜晶守望堡</button></div>':''}
        <details><summary style="cursor:pointer;color:#ecc796">越冬收支 · 十二个月</summary>
        <div style="overflow:auto"><table style="width:100%;font-size:11px;text-align:right;font-variant-numeric:tabular-nums"><thead><tr><th>月</th><th>自给</th><th>到货</th><th>余粮</th><th>暖位</th><th>缺口</th></tr></thead><tbody>${rows}</tbody></table></div>
        <p class="town-poi-prose">按本区当年粮食分配估算。一份供一人一月，缺粮与缺暖人数合并去重。</p></details></section>`;
  }
  function magicPanel(m,sk) {
    if (!m) return "";
    const line=[m.legendary?"传说方位":"",m.level,m.wind,"本地魔力 "+m.mana+"/100",m.node].filter(Boolean).map(esc).join(" · ");
    const colleges=sk?.labels.filter(l=>l.magicKey==="college").length;
    const count=colleges ? " · 魔法学院 "+colleges+" 所" : "";
    const lore=sk && !sk.labels.some(l=>l.magicKey===m.key) ? "没有可供"+m.institution+"独立建院的临街地块。" : m.lore;
    return '<section class="town-sec"><h4>'+esc(m.kind)+count+'</h4><p class="town-poi-prose">'+line+'</p><p class="town-poi-prose">'+esc(lore)+'</p></section>';
  }
  const isService = l => l.kind==="landmark" && (l.municipal || l.role==="townhall" || l.role==="yamen");
  function municipalList(sk) {
    if (!sk) return "";
    const services=sk.labels.map((l,index)=>({l,index})).filter(({l})=>isService(l));
    if (!services.length) return "";
    const seen=new Map();
    const buttons=services.map(({l,index})=>{
      let name=displayLabel(l, renderer.cityName, labelNames);
      if(services.some(q=>q.index!==index && q.l.text===l.text)){
        const n=(seen.get(l.text)||0)+1;seen.set(l.text,n);name+=" "+n;
      }
      return '<button type="button" data-act="focusCivic" data-index="'+index+'" title="'+esc(l.generic || name)+'">'+esc(name)+'</button>';
    }).join("");
    return '<section class="town-sec"><h4>公共建筑</h4><div class="town-route">'+buttons+'</div></section>';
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
    const wallLabel = sk && sk.city ? { rect: "\u65B9\u57CE", follow: "\u987A\u5730\u5F62\u57CE\u5899", round: "\u5706\u57CE", bastion: "\u68F1\u5821", none: "\u4E0D\u7B51\u57CE" }[sk.city.wall] || sk.city.wall : "";
    const lm = sk ? sk.labels.filter((l) => l.kind === "landmark" && l.generic && !isService(l)) : [];
    const axesHtml = $(box2, ".town-axes-src").innerHTML;
    const wc = input && input.city && input.city.wonderCity;
    const ws = input && input.city && input.city.wonderSite;
    const cwList = (input && input.city && input.city.wonders || []).filter((w) => w && w.base !== "city");
    const mwList = input && input.city && input.city.microWorks || [];
    const stLabel = self.PoiUI && self.PoiUI.STATE_LABEL || { whole: "\u5B8C\u597D", hurt: "\u6B8B\u635F", ruin: "\u5E9F\u589F", lost: "\u6E6E\u706D", unfinished: "\u672A\u7ADF", convert: "\u6539\u5B97" };
    const fmtD = (y) => self.HistoryDate ? self.HistoryDate.shortLabel(y) : "\u7B2C " + y + " \u5E74";
    // 城外奇观圣域：与城市同款极简暗黑侧栏（概况 WONDER），加载阶段即进入 WONDER 骨架，绝不闪现人口/堡垒/城门等无关项
    if (ws || opts.inputType === "wonderInput") {
      if (!ws) {
        const preFacts = (opts.facts || []).filter(([k]) => k !== "\u4EBA\u53E3");
        inf.innerHTML = `<header class="town-info-head"><b>\u6982\u51B5</b><span lang="en">WONDER</span><button class="town-ix" data-act="info" title="\u6536\u8D77\u6982\u51B5">${ICON.close}</button></header>
        <section class="town-pop"><p>\u5947\u89C2\u5723\u57DF</p><strong>\u2026</strong><small>\u6B63\u5728\u6D4B\u7ED8\u5730\u8C8C\u4E0E\u5EFA\u7B51\u2026</small></section>
        ${preFacts.length ? `<section class="town-sec"><h4>\u57FA\u672C\u60C5\u51B5</h4><dl class="town-facts">${preFacts.map(([k, v]) => f(esc(k), esc(v))).join("")}</dl></section>` : ""}`;
        inf.scrollTop = scroll;
        return;
      }
      const wFacts = [
        ["\u5F62\u5236", ws.form || "\u5947\u89C2"],
        ["\u72B6\u6001", stLabel[ws.now] || ws.now || "\u5B8C\u597D"],
        ["\u8425\u9020\u56FD", (ws.builder && ws.builder.country || "\u53E4\u56FD") + (ws.builder && ws.builder.ruler ? " \xB7 " + ws.builder.ruler : "")],
        ["\u8425\u9020\u5E74\u4EE3", `${fmtD(ws.start)} \u2013 ${ws.done ? fmtD(ws.done) : "\u672A\u7ADF"}`],
        ["\u4E3B\u4F53\u5C3A\u5EA6", ws.size ? `${ws.size.w}\xD7${ws.size.d} m \xB7 \u9AD8 ${ws.size.h} m` : "\u2014"],
        ["\u603B\u8425\u9020\u5E08", ws.builder && ws.builder.architect && ws.builder.architect.name || "\u65E0\u540D\u5DE7\u5320"]
      ];
      if (sk && input && input.climate && input.climate.koppenName) wFacts.push(["\u6C14\u5019", input.climate.koppenName]);
      if (sk) wFacts.push(["\u5730\u8C8C", landscapeLabel(sk.landscape, sk.axes.terrain)]);
      const trChips = (ws.traits || []).map((t) => `<span>${esc(t.name || t.id)}</span>`).join("");
      const logHtml = (ws.log || []).map(([yr, , txt]) => `<li><b>${esc(fmtD(yr))}</b>${esc(txt)}</li>`).join("");
      inf.innerHTML = `<header class="town-info-head"><b>\u6982\u51B5</b><span lang="en">WONDER</span><button class="town-ix" data-act="info" title="\u6536\u8D77\u6982\u51B5">${ICON.close}</button></header>
      <section class="town-pop"><p>\u58F0\u671B\u8BC4\u5B9A</p><strong>${esc(String(ws.prestige || 80))} <small style="font-size:13px;font-weight:400">/ 100</small></strong><small>${esc(ws.core || ws.form || "")}</small></section>
      <section class="town-sec"><h4>\u57FA\u672C\u60C5\u51B5</h4><dl class="town-facts">${wFacts.map(([k, v]) => f(esc(k), esc(v))).join("")}</dl></section>
      ${trChips ? `<section class="town-sec"><h4>\u5EFA\u7B51\u7279\u5F81</h4><p class="town-chips">${trChips}</p></section>` : ""}
      ${ws.legend ? `<section class="town-sec"><h4>\u53F2\u5FD7\u4E0E\u4F20\u8BF4</h4><p class="town-poi-prose">${esc(ws.legend)}</p></section>` : ""}
      ${logHtml ? `<details class="town-more" data-k="wlog"${keepOpen.has("wlog") ? " open" : ""}><summary>\u4E00\u751F\u6CBF\u9769\uFF08${ws.log.length}\uFF09</summary><ul class="poi-log">${logHtml}</ul></details>` : ""}
      <div class="town-route"><button data-act="wonderTimeline" data-wid="${esc(ws.id)}">\u65F6\u95F4\u7EBF\u56DE\u671B</button><button data-act="wonderPin" data-wid="${esc(ws.id)}">\u6807\u8BB0</button></div>
      ${sk ? `<details class="town-more" data-k="notes"${keepOpen.has("notes") ? " open" : ""}><summary>\u63A8\u5BFC\u8BF4\u660E</summary><ul class="town-notes">${sk.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></details>` : ""}`;
      inf.scrollTop = scroll;
      return;
    }
    // 重大工程微观测绘实景侧栏（概况 WORK）
    const wSite = input && input.city && input.city.workSite;
    if (wSite || opts.inputType === "workInput") {
      if (!wSite) {
        const preFacts = (opts.facts || []).filter(([k]) => k !== "\u4EBA\u53E3");
        inf.innerHTML = `<header class="town-info-head"><b>\u6982\u51B5</b><span lang="en">WORK</span><button class="town-ix" data-act="info" title="\u6536\u8D77\u6982\u51B5">${ICON.close}</button></header>
        <section class="town-pop"><p>\u91CD\u5927\u5DE5\u7A0B\u5B9E\u666F</p><strong>\u2026</strong><small>\u6B63\u5728\u6D4B\u7ED8\u5730\u8C8C\u4E0E\u5DE5\u7A0B\u6784\u7B51\u7269\u2026</small></section>
        ${preFacts.length ? `<section class="town-sec"><h4>\u57FA\u672C\u60C5\u51B5</h4><dl class="town-facts">${preFacts.map(([k, v]) => f(esc(k), esc(v))).join("")}</dl></section>` : ""}`;
        inf.scrollTop = scroll;
        return;
      }
      const DW = self.DataWorks || { CATS: {}, BY_ID: {} };
      const proto = DW.BY_ID[wSite.proto] || { name: wSite.proto };
      const cat = DW.CATS[wSite.cat] || { name: "\u5DE5\u7A0B" };
      const kpiLabel = wSite.geom === "line" ? "全线总长" : wSite.areaKm2 ? "影响范围" : "工程定位";
      const kpiVal = wSite.geom === "line"
        ? `${(wSite.lenKm || 0).toLocaleString("zh-CN")} km`
        : wSite.areaKm2 ? `${wSite.areaKm2.toLocaleString("zh-CN")} km\xB2` : (proto.name || "\u6838\u5FC3\u67A2\u7EBD");
      const effChips = self.PoiUI.workEffects(wSite.effect, wSite.now);
      const links = self.PoiUI.cityLinks(opts.host, wSite.cities, "关联城镇");
      const wkFacts = [
        ["\u7C7B\u522B", `${cat.name} \xB7 ${proto.name || wSite.proto}`],
        ["\u72B6\u6001", stLabel[wSite.now] || wSite.now || "\u901A\u7545\u4F7F\u7528"],
        ["\u4E3B\u4FEE\u56FD", (wSite.builder && wSite.builder.country) || "\u5386\u4EE3\u738B\u671D"],
        ["\u59CB\u4FEE\u5E74\u4EE3", wSite.start != null ? fmtD(wSite.start) : "\u2014"]
      ];
      if (wSite.proto === "work-coast-defense" && sk) wkFacts.push(["实景范围", "沿岸聚落与附近岸段（图幅宽 " + (sk.half * .002).toFixed(1) + " 公里）"]);
      if (wSite.locks) wkFacts.push(["\u8239\u95F8\u6570", `${wSite.locks} \u5EA7`]);
      if (wSite.riverW > 0) wkFacts.push(["\u6CB3\u9053\u5BBD\u5EA6", `${Math.round(wSite.riverW)} m`]);
      if (sk && input && input.climate && input.climate.koppenName) wkFacts.push(["\u6C14\u5019", input.climate.koppenName]);
      if (sk) wkFacts.push(["\u5730\u8C8C", landscapeLabel(sk.landscape, sk.axes.terrain)]);
      const segBtns = (wSite.segsMeta || []).length > 1
        ? `<section class="town-sec"><h4>\u5DE5\u7A0B\u5206\u6BB5\u5207\u6362\uFF08${wSite.segsMeta.length}\uFF09</h4><div class="town-poi-list">${wSite.segsMeta.map((sm, idx) => `<button class="town-poi-item${idx === (wSite.segIndex | 0) ? " on" : ""}" data-act="workSeg" data-wkid="${esc(wSite.id)}" data-seg="${idx}"><span>\u7B2C ${idx + 1} \u6BB5 \xB7 ${esc(sm.country || "\u53E4\u56FD")}</span><em>${esc(stLabel[sm.now] || sm.now || "")}</em></button>`).join("")}</div></section>`
        : "";
      inf.innerHTML = `<header class="town-info-head"><b>\u6982\u51B5</b><span lang="en">WORK</span><button class="town-ix" data-act="info" title="\u6536\u8D77\u6982\u51B5">${ICON.close}</button></header>
      <section class="town-pop"><p>${esc(kpiLabel)}</p><strong>${esc(kpiVal)}</strong><small>${esc((wSite.segCount || 1) > 1 ? `\u5F53\u524D\u7B2C ${(wSite.segIndex | 0) + 1} / ${wSite.segCount} \u6BB5 \xB7 ` : "")}${esc(stLabel[wSite.now] || wSite.now || "")}</small></section>
      <section class="town-sec"><h4>\u57FA\u672C\u60C5\u51B5</h4><dl class="town-facts">${wkFacts.map(([k, v]) => f(esc(k), esc(v))).join("")}</dl></section>
      ${effChips.length ? `<section class="town-sec"><h4>\u5DE5\u7A0B\u6548\u7528</h4><p class="town-chips">${effChips.map((t) => `<span class="main">${esc(t)}</span>`).join("")}</p></section>` : ""}
      ${links ? `<div class="town-route" style="align-items:center;flex-wrap:wrap">${links}</div>` : ""}
      ${segBtns}
      ${(wSite.legend || proto.desc) ? `<section class="town-sec"><h4>\u5DE5\u7A0B\u5FD7\u7565</h4><p class="town-poi-prose">${esc(wSite.legend || proto.desc)}</p></section>` : ""}
      <div class="town-route"><button data-act="workTimeline" data-wkid="${esc(wSite.id)}">\u65F6\u95F4\u7EBF\u56DE\u671B</button><button data-act="workPin" data-wkid="${esc(wSite.id)}">\u6807\u8BB0</button></div>
      ${sk && sk.notes && sk.notes.length ? `<details class="town-more" data-k="notes"${keepOpen.has("notes") ? " open" : ""}><summary>\u63A8\u5BFC\u8BF4\u660E</summary><ul class="town-notes">${sk.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></details>` : ""}`;
      inf.scrollTop = scroll;
      return;
    }
    // 地理奇观/自然胜景微观测绘实景侧栏（概况 NATURAL）
    const nSite = input && input.city && input.city.naturalSite;
    if (nSite || opts.inputType === "naturalInput") {
      if (!nSite) {
        const preFacts = (opts.facts || []).filter(([k]) => k !== "\u4EBA\u53E3");
        inf.innerHTML = `<header class="town-info-head"><b>\u6982\u51B5</b><span lang="en">NATURAL</span><button class="town-ix" data-act="info" title="\u6536\u8D77\u6982\u51B5">${ICON.close}</button></header>
        <section class="town-pop"><p>\u81EA\u7136\u80DC\u666F\u5B9E\u666F</p><strong>\u2026</strong><small>\u6B63\u5728\u6D4B\u7ED8\u5730\u8C8C\u7B49\u9AD8\u7EBF\u4E0E\u6C34\u7CFB\u2026</small></section>
        ${preFacts.length ? `<section class="town-sec"><h4>\u57FA\u672C\u60C5\u51B5</h4><dl class="town-facts">${preFacts.map(([k, v]) => f(esc(k), esc(v))).join("")}</dl></section>` : ""}`;
        inf.scrollTop = scroll;
        return;
      }
      const DN = self.DataNaturals || { CATS: {}, BY_ID: {} };
      const cat = DN.CATS[nSite.cat] || { name: "\u81EA\u7136\u80DC\u666F" };
      const proto = DN.BY_ID[nSite.proto] || { name: nSite.proto };
      const m = nSite.metrics || {};
      let kpiLabel = "\u6D4B\u7ED8\u58F0\u671B", kpiVal = `${Math.round(nSite.prestige || 80)} / 100`;
      if (m.drop > 0) {
        kpiLabel = nSite.proto === "nat-canyon" ? "\u5CE1\u8C37\u6DF1\u5207" : "\u5782\u76F4\u843D\u5DEE";
        kpiVal = `${Math.round(m.drop).toLocaleString("zh-CN")} m`;
      } else if (m.areaKm2 > 0) {
        kpiLabel = nSite.proto === "magic-maelstrom" ? "涡流范围" :
          nSite.siteMode === "magic-ground" ? "地貌面积" : nSite.proto === "nat-delta" ? "\u6D32\u57DF\u9762\u79EF" : nSite.proto === "nat-reef" ? "\u7901\u6D77\u9762\u79EF" : "\u6C34\u57DF\u9762\u79EF";
        kpiVal = `${Math.round(m.areaKm2).toLocaleString("zh-CN")} km\xB2`;
      } else if (m.elev > 0) {
        kpiLabel = nSite.proto === "nat-rift" ? "\u8C37\u5E95\u6D77\u62D4" : "\u6D4B\u7ED8\u6D77\u62D4";
        kpiVal = `${Math.round(m.elev).toLocaleString("zh-CN")} m`;
      }
      const links = self.PoiUI.naturalLinks(opts.host, nSite);
      const nFacts = [
        ["\u5730\u8C8C\u5206\u7C7B", `${cat.name} \xB7 ${nSite.proto === "nat-forest" && m.isIce ? "\u6781\u5883\u51B0\u5DDD" : (proto.name || "\u81EA\u7136\u5947\u89C2")}`],
        ["\u58F0\u671B", `${Math.round(nSite.prestige || 80)} / 100`]
      ];
      if (m.elev > 0) nFacts.push(["\u6D77\u62D4", `${Math.round(m.elev).toLocaleString("zh-CN")} m`]);
      if (m.drop > 0) nFacts.push(["\u843D\u5DEE", `${Math.round(m.drop).toLocaleString("zh-CN")} m`]);
      if (nSite.holyName) nFacts.push(["\u5B97\u6559\u5723\u5730", nSite.holyName]);
      if (sk && input && input.climate && input.climate.koppenName) nFacts.push(["\u6C14\u5019", input.climate.koppenName]);
      if (sk) nFacts.push(["\u5730\u8C8C", landscapeLabel(sk.landscape, sk.axes.terrain)]);
      inf.innerHTML = `<header class="town-info-head"><b>\u6982\u51B5</b><span lang="en">NATURAL</span><button class="town-ix" data-act="info" title="\u6536\u8D77\u6982\u51B5">${ICON.close}</button></header>
      <section class="town-pop"><p>${esc(kpiLabel)}</p><strong>${esc(kpiVal)}</strong><small>${esc(nSite.holyName ? `\u5723\u5730 \xB7 ${nSite.holyName}` : `${cat.name} \xB7 \u539F\u751F\u5730\u8C8C\u6D4B\u7ED8`)}</small></section>
      <section class="town-sec"><h4>\u57FA\u672C\u60C5\u51B5</h4><dl class="town-facts">${nFacts.map(([k, v]) => f(esc(k), esc(v))).join("")}</dl></section>
      ${nSite.impact ? `<section class="town-sec"><h4>对周边的影响</h4><p class="town-poi-prose">${esc(nSite.impact)}</p></section>` : ""}
      ${(nSite.text || nSite.legend) ? `<section class="town-sec"><h4>\u5C71\u5DDD\u5FD7\u7565</h4><p class="town-poi-prose">${esc(nSite.text || nSite.legend)}</p></section>` : ""}
      ${links ? `<div class="town-route" style="align-items:center;flex-wrap:wrap">${links}</div>` : ""}
      <div class="town-route"><button data-act="naturalPin" data-nid="${esc(nSite.id)}">\u6807\u8BB0</button></div>
      ${sk && sk.notes && sk.notes.length ? `<details class="town-more" data-k="notes"${keepOpen.has("notes") ? " open" : ""}><summary>\u63A8\u5BFC\u8BF4\u660E</summary><ul class="town-notes">${sk.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul></details>` : ""}`;
      inf.scrollTop = scroll;
      return;
    }
    const selW = cwList.find((w) => w.id === renderer.focusWonderId) || cwList[0] || null;
    const selectedPlot = sk?.wonderPrecincts?.find(pr => pr.wonderId === selW?.id);
    const plotDimensions = selectedPlot && ['urban', 'suburban', 'harbor'].includes(selectedPlot.mode)
      ? f("园区用地", Math.round(selectedPlot.bw) + " × " + Math.round(selectedPlot.bd) + " m") : "";
    const hostName = (k, fb) => opts && opts.host && typeof opts.host.nameOf === "function" ? opts.host.nameOf(k, fb) : fb;
    const wonderBlock = cwList.length || mwList.length ? `<section class="town-sec">
      ${cwList.length ? `<h4>\u57CE\u4E2D\u5947\u89C2</h4><div class="town-poi-list">${cwList.map((w) => `<button class="town-poi-item${selW && selW.id === w.id ? " on" : ""}" data-act="focusWonder" data-wid="${esc(w.id)}"><span>${esc(hostName("wonder:" + w.id, w.name))}</span><em>${esc(stLabel[w.now] || w.form || "")}</em></button>`).join("")}</div>` : ""}
      ${selW ? `<dl class="town-facts" style="margin-top:8px">${f("\u5F62\u5236", esc(selW.form || "\u5947\u89C2"))}${f("\u8425\u9020\u5E74\u4EE3", esc(`${fmtD(selW.start)}\u2013${selW.done ? fmtD(selW.done) : "\u672A\u7ADF"}`))}${f("\u8425\u9020\u56FD", esc(selW.builder && selW.builder.country || "\u2014"))}${f("史载主体尺度", esc(selW.size ? `${selW.size.w}\xD7${selW.size.d}m \xB7 \u9AD8${selW.size.h}m` : "\u2014"))}${plotDimensions}</dl>${selW.legend ? `<p class="town-poi-prose">${esc(selW.legend)}</p>` : ""}<div class="town-route" style="margin-top:6px"><button data-act="wonderTimeline" data-wid="${esc(selW.id)}">\u65F6\u95F4\u7EBF\u56DE\u671B</button><button data-act="wonderPin" data-wid="${esc(selW.id)}">\u6807\u8BB0</button></div>` : ""}
      ${mwList.length ? `<h4 style="margin-top:8px">\u4F34\u751F\u57CE\u57DF\u5DE5\u7A0B</h4><p class="town-chips">${mwList.map((m) => `<span class="main">${esc(hostName("work:" + m.id, m.name))}</span>`).join("")}</p>` : ""}
    </section>` : "";
    const nearby = [];
    if (!isFort && opts.idx >= 0) {
      for (const nat of opts.host.data.naturals || []) {
        if (nat.cities?.includes(opts.idx)) nearby.push([hostName("natural:" + nat.id, nat.name), nat.impact]);
      }
      for (const work of opts.host.data.works || []) {
        const seg = work.segs.find(s => s.cities?.includes(opts.idx) && self.DataWorks.strength(s.now));
        if (!seg) continue;
        const effect = self.DataWorks.effects(self.DataWorks.BY_ID[work.proto], seg.now, seg);
        nearby.push([hostName("work:" + work.id, work.name), self.PoiUI.workEffects(effect, seg.now).join("，")]);
      }
    }
    const factsWithWc = wc ? [["\u5947\u89C2\u57CE", (wc.nick || wc.name) + (wc.kind === "underground" ? "\uFF08\u53EF\u5207\u6362\u5730\u4E0B\u5C42\uFF09" : "")], ...facts] : facts;
    inf.innerHTML = `<header class="town-info-head"><b>\u6982\u51B5</b><span lang="en">CITY</span><button class="town-ix" data-act="info" title="\u6536\u8D77\u6982\u51B5">${ICON.close}</button></header>
    <section class="town-pop"><p>${popTitle}</p><strong>${esc(popValue)}</strong>${popNote ? `<small>${esc(popNote)}</small>` : ""}</section>
    ${sk?.station ? '<section class="town-sec"><h4>铁路车站</h4><p class="town-poi-prose">'+esc(sk.station.line)+' · '+esc(sk.station.name)+'<br>'+(sk.station.through?'中途站 · 双向贯通':'终点站 · 到发线与机车折返线')+'</p><div class="town-route"><button data-act="stationView">查看站区</button></div></section>' : ''}
    ${input?.city?.formerCapital ? '<section class="town-sec"><h4>'+esc(input.city.formerCapital.name)+'</h4><p class="town-poi-prose">'+esc(input.city.formerCapital.history)+'</p>'+heritageSummary(sk)+'</section>' : ''}
    ${refugePanel(input?.city?.refuge)}${magicPanel(input?.city?.magicCity,sk)}
    ${wonderBlock}
    ${municipalList(sk)}
    ${nearby.length ? `<section class="town-sec"><h4>周边山川与工程</h4>${nearby.map(([name, impact]) => `<p class="town-poi-prose"><b>${esc(name)}</b> · ${esc(impact)}</p>`).join("")}</section>` : ""}
    ${X.mix ? `<section class="town-sec"><h4>\u4EBA\u53E3\u7EC4\u6210</h4>${mixBar("\u79CD\u65CF", X.mix.species)}${mixBar("\u6587\u5316", X.mix.culture)}${mixBar("\u4FE1\u4EF0", X.mix.religion)}${X.mixNote ? `<p class="town-note">${esc(X.mixNote)}</p>` : ""}</section>` : X.mixPending ? `<section class="town-sec"><h4>\u4EBA\u53E3\u7EC4\u6210</h4><p class="town-note">\u6B63\u5728\u8BFB\u53D6\u2026</p></section>` : ""}
    <section class="town-sec"><h4>\u57FA\u672C\u60C5\u51B5</h4><dl class="town-facts">${factsWithWc.map(([k, v]) => f(esc(k), esc(v))).join("")}</dl></section>
    ${sk ? `<section class="town-sec"><h4>\u57CE\u5E02</h4><dl class="town-facts">${sk.city ? f("\u7C7B\u578B", AXIS_LABEL.kind[sk.city.kind]) + (input.climate.koppenName ? f("\u6C14\u5019", esc(input.climate.koppenName)) : "") + f("\u5730\u8C8C", landscapeLabel(sk.landscape, sk.axes.terrain)) + f("\u5F62\u5236", AXIS_LABEL.plan[sk.city.plan]) + f("\u5EFA\u7B51\u4F20\u7EDF", esc(AXIS_LABEL.culture[sk.axes.culture])) + f("\u4E3B\u8981\u5EFA\u6750", esc(AXIS_LABEL.material[sk.axes.material])) + f("\u57CE\u9632", sk.city.daughterCity ? "\u5B50\u6BCD\u57CE \xB7 " + wallLabel : wallLabel) + f("\u57CE\u95E8", (sk.fort?.gates.length || 0) + (sk.city.daughterCity?.addedGateCount ?? 0)) : ""}${f("\u8857\u5ED3", st.blocks)}${f("\u5EFA\u6210\u533A", sk.params.builtArea<1e4 ? Math.round(sk.params.builtArea).toLocaleString("zh-CN")+" m²" : (sk.params.builtArea / 1e6).toFixed(2) + " km\xB2")}${f("\u6865", st.bridges)}${f("\u7801\u5934", st.docks)}${f("\u90CA\u5916\u6751\u843D", (st.villages || 0) + (st.hamlets ? " \xB7 \u5C0F\u805A\u843D " + st.hamlets : ""))}</dl></section>` : ""}
    ${housingPanel(st.housing, input?.city.population, f)}
    ${sk && sk.streets && sk.streets.length ? `<section class="town-sec"><h4>\u4E3B\u8981\u8857\u9053</h4><p class="town-chips">${sk.streets.slice(0, 14).map((t) => `<span${t.cls === 0 ? ' class="main"' : ""} data-town-label="street|${esc(t.name)}" title="\u53CC\u51FB\u6539\u540D">${esc(labelText("street", t.name))}</span>`).join("")}</p></section>` : ""}
    ${lm.length ? `<section class="town-sec"><h4>\u5EFA\u7B51${sk.faith ? ` \xB7 ${esc(sk.faith.name)}` : ""}</h4><dl class="town-facts one">${lm.slice(0, 12).map((l) => f(esc(l.generic), `<span data-town-label="${esc(l.kind + "|" + l.text)}" title="\u53CC\u51FB\u6539\u540D">${esc(displayLabel(l, renderer.cityName, labelNames))}</span>`)).join("")}</dl></section>` : ""}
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
    if (!skeleton) return;
    status("\u6B63\u5728\u9010\u5757\u751F\u6210\u5E76\u68C0\u67E5\u2026");
    if (!ensureWorkerSynced(true)) return;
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
    renderer.labelHits = [];
    pendingAudit = false;
    renderer._workAnchor = renderer._naturalAnchor = null;
    renderer.wonderInput = null;
    renderer.underground = false;
    renderer.focusWonderId = null;
    syncUndergroundBtn();
    renderer.draw(cam);
    status("正在读取" + viewKind() + "地形…");
    renderInfo();
    const myJob = ++job;
    syncOnlyJob = -1;
    if (worker && busy) {
      worker.terminate();
      worker = null;
      busy = false;
      workerSyncedJob = -1;
    } else if (worker) {
      worker.postMessage({ type: "cancel" });
      workerSyncedJob = -1;
    }
    const t1 = performance.now();
    let m;
    try {
      m = await o.host.call(o.inputType || "cityInput", o.inputArgs ? { ...o.inputArgs, worldKey: o.host.worldKey() } : { idx: o.idx, worldKey: o.host.worldKey() });
    } catch (err) {
      if (myJob !== job || opts !== o) return;
      status(viewKind() + "载入失败：" + (err?.message || "地形读取出错"));
      console.error(err);
      return;
    }
    if (myJob !== job || opts !== o) return;
    input = m && m.data;
    metrics.inputMs = +(performance.now() - t1).toFixed(1);
    metrics.adapterMs = input && input.adapterMs;
    if (!input) {
      status(viewKind() + "缺少地形数据");
      return;
    }
    renderInfo();
    let layout;
    try {
      layout = await prepareLayout(input, o.store?.get());
    } catch (err) {
      if (myJob !== job || opts !== o) return;
      status(viewKind() + "载入失败：" + (err?.message || "布局参数出错"));
      console.error(err);
      return;
    }
    if (myJob !== job || opts !== o) return;
    ({ axes, variant, labelNames } = layout);
    o._stored = layout.restored;
    for (const s2 of box2.querySelectorAll("select[data-axis]")) s2.value = axes[s2.dataset.axis];
    submitLayout();
  }
  function close() {
    if (!box2 || box2.hidden) return;
    if (tagsUI) {
      if (tagsUI.flush) tagsUI.flush();
      if (tagsUI.isOpen) tagsUI.toggle(false);
    }
    tagKey = "";
    box2.hidden = true;
    if (tagsUI) tagsUI.sync();
    document.body.classList.remove("town-open");
    job++;
    syncOnlyJob = -1;
    if (worker && busy) {
      worker.terminate();
      worker = null;
      busy = false;
      workerSyncedJob = -1;
    } else if (worker) {
      worker.postMessage({ type: "cancel" });
      workerSyncedJob = -1;
    }
    const o = opts;
    opts = null;
    o?.onClose();
  }
  async function classify(host, idx) {
    const m = await host.call("cityInput", { idx, worldKey: host.worldKey() });
    if (!m || !m.data) return null;
    const w = createWorker();
    try {
      return await new Promise((res, rej) => {
        w.onmessage = (e) => {
          if (e.data && e.data.type === "error") rej(new Error(e.data.message || "分类计算失败"));
          else res(e.data && e.data.result);
        };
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
  var TownView = { open, close, classify, refreshCityName, createRenderer, createWorker, layoutBounds, prepareLayout, landscapeLabel, displayLabel, AXIS_LABEL, get isOpen() {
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
