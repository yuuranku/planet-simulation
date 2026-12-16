  // 星球推演 · 城市生成器源码/src/vessel-art.ts
interface VesselDock {
    poly: ArrayLike<number>;
    kind: string;
    [key: string]: any;
}
  var wood = ["#8e704e", "#95734e", "#826048", "#795a41", "#795640"];
  var decks = ["#c6aa7d", "#b8a17a", "#b79b72", "#aa8e69", "#ad906b"];
  function outline(c: CanvasRenderingContext2D, length: number, beam: number, kind: number) {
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
  function mooringLines(boats: ArrayLike<number>, docks: VesselDock[]): Path2D {
    const lines = new Path2D();
    for (let i = 0; i < boats.length; i += BOAT_STRIDE) {
      const x = boats[i], y = boats[i + 1], angle = boats[i + 2];
      const l = boats[i + 3], b = boats[i + 4], tx = Math.cos(angle), ty = Math.sin(angle);
      let best: number[] | null = null, bestDistance = Infinity;
      for (const side of [-1, 1, 0]) {
        const result: number[] = [];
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
          const distance4 = Math.hypot(ax - bx, ay - by);
          if (gap === Infinity || distance4 > 3.4) continue;
          result.push(ax, ay, bx, by);
          total += distance4;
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
  function drawMooredFleet(c: CanvasRenderingContext2D, boats: ArrayLike<number>, scale: number, lines: Path2D) {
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

