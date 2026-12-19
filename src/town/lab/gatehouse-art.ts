  // 星球推演 · 城市生成器源码/src/gatehouse-art.ts
  var MAT: Record<string, [string, string, string, string, [number, number]]> = {
    wood: ["#8d6a45", "#4a3523", "#a8865c", "palisade", [0.08, 0.1]],
    log: ["#7a5a3a", "#3f2d1d", "#96764f", "palisade", [0.13, 0.07]],
    halfTimber: ["#9a7a55", "#4e3a28", "#b89a72", "palisade", [0.1, 0.14]],
    earth: ["#b08a5e", "#6a5036", "#c8a77a", "lift", [0.9, 0.25]],
    bambooThatch: ["#a98d62", "#634a30", "#c2a679", "lift", [0.7, 0.3]],
    brick: ["#a65a3f", "#5a2e22", "#c07a5c", "course", [0.3, 0.06]],
    brickTimber: ["#9c6248", "#4f3022", "#b98468", "course", [0.22, 0.1]],
    rubble: ["#8f877a", "#4b453c", "#a9a194", "ashlar", [0.14, 0.2]]
  };
  var STONE_WALL: Record<string, string[]> = {
    east: ["#8c877c", "#4e4a44", "#aaa598"],
    mideast: ["#c3aa80", "#7a6448", "#d8c49c"],
    west: ["#9a8e78", "#55493a", "#b9ad94"]
  };
  function fortMaterialInk(material: string, culture: string) {
    const m = MAT[material];
    if (!m) {
      const c = gateColors[culture] || gateColors['west'], [stone3, dark, top] = STONE_WALL[culture] || STONE_WALL['west'];
      return { base: c.base, edge: c.edge, crown: c.crown, rhythm: "ashlar", dash: [0.18, 0.18], wall: { stone: stone3, dark, top } };
    }
    return { base: m[0], edge: m[1], crown: m[2], rhythm: m[3], dash: m[4], wall: { stone: m[0], dark: m[1], top: m[2] } };
  }
  function rhythmPath(r: string) {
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
  function fortTexture(mat: any) {
    if (mat.texture === void 0) mat.texture = mat.rhythm !== "ashlar" ? rhythmPath(mat.rhythm) : null;
    return mat.texture;
  }
  function shape(points: [number, number][]) {
    const p = new Path2D();
    p.moveTo(...points[0]);
    for (const point of points.slice(1)) p.lineTo(...point);
    p.closePath();
    return p;
  }
  function box2(x: number, y: number, dx: number, dy: number) {
    const p = new Path2D();
    p.rect(x - dx, y - dy, dx * 2, dy * 2);
    return p;
  }
  function octagon(x: number, y: number, r: number) {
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
  function hipRoof(depth: number, span: number, kickedEave: boolean) {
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
  function gatehousePlan(f: any, culture: string) {
    const form = gateForm(f, culture === "east");
    const compact = !!(f.courtGate || f.innerGate && !f.main) || f.s < 7.5;
    const stateGate = !!f.seatGate || !!(f.main && !f.innerGate);
    const opening = Math.max(0.12, (f.passageWidth ?? f.s * 0.36) / (2 * f.s));
    const shoulder = compact ? 0.24 : 0.34;
    const span = Math.max(compact ? 0.5 : 0.66, opening + shoulder);
    const stone3 = new Path2D(), edge = new Path2D(), stones = new Path2D();
    for (const [u, v, hu, hv] of gatePieces(form)) {
      stone3.addPath(box2(u, v * span / 0.62, hu, hv * span / 0.62));
    }
    const depth = compact ? 0.34 : 0.44;
    const passage = box2(0, 0, Math.max(0.55, depth), opening);
    const arch = new Path2D();
    for (const side of [-1, 1]) {
      stones.addPath(box2(0, side * (opening + shoulder * 0.5), depth, shoulder * 0.5));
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
          towers.addPath(box2(0, v, depth * 0.85, r));
          caps.addPath(box2(0, v, depth * 0.66, r * 0.76));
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
      lintels.addPath(box2(side * (roofDepth + 0.018), 0, 0.029, timberSpan));
      for (const jamb of [-1, 1]) {
        lintels.addPath(box2(side * (roofDepth + 0.035), jamb * (opening + 0.045), 0.043, 0.041));
      }
    }
    const roof2 = hipRoof(roofDepth, roofSpan, eaves);
    const upper = eaves && stateGate && f.s >= 16 ? hipRoof(roofDepth * 0.51, roofSpan * 0.72, true) : null;
    const clip = new Path2D();
    clip.addPath(stone3);
    clip.addPath(stones);
    return {
      f,
      culture,
      stone: stone3,
      stones,
      clip,
      passage,
      arch,
      towers,
      caps,
      edge,
      roof: roof2,
      upper,
      lintels,
      litSide: Math.cos(f.ang) + Math.sin(f.ang) < 0 ? 1 : 0
    };
  }
  var gateColors: Record<string, { base: string; edge: string; crown: string; roof: string; sun: string; shade: string; ridge: string }> = {
    east: { base: "#aca493", edge: "#594f42", crown: "#858784", roof: "#697474", sun: "#87928e", shade: "#596567", ridge: "#c2beb0" },
    west: { base: "#b1a28b", edge: "#5d5144", crown: "#cabba0", roof: "#895c4b", sun: "#a4755a", shade: "#734c41", ridge: "#ceb49b" },
    mideast: { base: "#c6b18b", edge: "#79654a", crown: "#ddcba6", roof: "#b9a37c", sun: "#d8c8a6", shade: "#ab936f", ridge: "#e8d7b1" }
  };
  function paintGatehouses(ctx: CanvasRenderingContext2D, gates: any[], scale: number, mat: any) {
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
      const fill = (path: Path2D, color: string) => {
        ctx.fillStyle = color;
        ctx.fill(path);
      };
      const stroke = (path: Path2D, color: string, width: number) => {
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
      const roof2 = (r: { edge: Path2D; sides: Path2D[]; tiles: Path2D; seams: Path2D; crest: Path2D; finials: Path2D }) => {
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
      roof2(g.roof);
      if (g.upper && px < 0.18) roof2(g.upper);
      ctx.restore();
    }
    ctx.restore();
  }

