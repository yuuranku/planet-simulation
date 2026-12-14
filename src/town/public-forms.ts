  // 星球推演 · 城市生成器源码/src/public-forms.ts
type CourtPiece = [number, number, number, number, string];
interface WallStepLine {
    length: number;
    at(s: number): [number, number, number, number];
}
interface WallStepFeature {
    kind: "wallStep";
    x: number;
    y: number;
    s: number;
    ang: number;
}

  function marketForm(hu: number, hv: number, fill: number, seed: number): string {
    const ratio = hu / Math.max(1, hv);
    const eligible = fill < 0.72 ? ["corner", "ribbon", "nodes"] : ratio > 2.1 ? ["ribbon", "aisle", "nodes"] : Math.min(hu, hv) < 10 ? ["ribbon", "aisle"] : ["aisle", "rim", "nodes", "ribbon"];
    return eligible[seed % eligible.length];
  }
  function marketStations(form: string, hu: number, hv: number, step: number): Array<[number, number]> {
    const stations: Array<[number, number]> = [];
    const nu = Math.floor(hu * 2 / step), nv = Math.floor(hv * 2 / step);
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const u = (i - nu / 2) * step, v = (j - nv / 2) * step;
      const side = Math.floor(nv * 0.7);
      if (form === "ribbon") {
        if (j !== side) continue;
      } else if (form === "aisle") {
        if (j !== Math.floor(nv * 0.25) && j !== Math.ceil(nv * 0.75)) continue;
      } else if (form === "corner") {
        const gap = (j - nv / 2) * 0.85 - (i - nu / 2) * 0.42;
        if (Math.abs(gap) < 0.9 || gap < 0 && i > nu * 0.7 || gap > 0 && j < nv * 0.62) continue;
      } else if (form === "rim") {
        if (i > 0 && i < nu && j > 0 && j < nv || i === Math.floor(nu / 2) && Math.abs(v) >= hv * 0.5) continue;
      } else if (Math.abs(u) < hu * 0.23 || Math.abs(v) < step * 0.64) continue;
      stations.push([u, v]);
    }
    return stations;
  }
  function courtForm(culture: string, rise: number, seed: number): string {
    if (rise > 3.1) return seed % 2 ? "terrace" : "stone";
    const options = culture === "mideast" ? ["cloister", "earth", "orchard"] : culture === "east" ? ["stone", "orchard", "terrace", "earth"] : ["orchard", "stone", "cloister", "earth"];
    return options[seed % options.length];
  }
  var COURT_PIECES: Record<string, CourtPiece[]> = {
    stone: [
      [0.1, 0.9, 0.28, 0.72, "paving"],
      [0.2, 0.29, 0.15, 0.85, "stair"],
      [0.39, 0.48, 0.2, 0.8, "stair"],
      [0.58, 0.67, 0.24, 0.76, "stair"],
      [0.78, 0.87, 0.28, 0.72, "stair"]
    ],
    earth: [
      [0.12, 0.83, 0.1, 0.88, "sand"],
      [0.14, 0.44, 0.13, 0.32, "shelter"],
      [0.5, 0.78, 0.13, 0.29, "shelter"],
      [0.24, 0.78, 0.72, 0.8, "paving"]
    ],
    cloister: [
      [0.13, 0.87, 0.16, 0.84, "paving"],
      [0.25, 0.75, 0.23, 0.77, "lawn"],
      [0.4, 0.6, 0.36, 0.64, "pool"],
      [0.23, 0.77, 0.13, 0.22, "shelter"],
      [0.23, 0.77, 0.78, 0.87, "shelter"]
    ],
    orchard: [
      [0.12, 0.88, 0.14, 0.86, "paving"],
      [0.2, 0.8, 0.22, 0.44, "trees"],
      [0.2, 0.8, 0.56, 0.78, "trees"],
      [0.16, 0.84, 0.84, 0.89, "wall"]
    ],
    terrace: [
      [0.11, 0.83, 0.19, 0.76, "paving"],
      [0.1, 0.43, 0.17, 0.71, "trees"],
      [0.54, 0.9, 0.27, 0.85, "lawn"],
      [0.54, 0.69, 0.58, 0.84, "shelter"],
      [0.14, 0.85, 0.44, 0.51, "paving"],
      [0.4, 0.47, 0.16, 0.44, "wall"]
    ]
  };
  function courtPieces(form: string): CourtPiece[] {
    return COURT_PIECES[form];
  }
  function wallStepLevels(line: WallStepLine, width: number, ground: (x: number, y: number) => number, clear: (x: number, y: number) => boolean): WallStepFeature[] {
    const parts: WallStepFeature[] = [];
    const stride = Math.max(9, width * 1.6), stepHeight = Math.max(3.2, width * 0.42);
    const start = line.at(Math.min(stride, line.length / 2));
    let level = ground(start[0], start[1]), previous = -stride * 2;
    for (let s = stride * 1.5; s < line.length - stride; s += stride * 0.5) {
      const [x, y, tx, ty] = line.at(s), z = ground(x, y);
      if (Math.abs(z - level) < stepHeight) continue;
      const [px, py] = line.at(s - stride * 0.5);
      const localRise = Math.abs(z - ground(px, py));
      if (localRise < 0.55 || s - previous < stride * 1.25 || !clear(x, y)) continue;
      const uphill = z > level ? 0 : Math.PI;
      parts.push({ kind: "wallStep", x, y, s: width, ang: Math.atan2(ty, tx) + uphill });
      level = z;
      previous = s;
    }
    return parts;
  }

