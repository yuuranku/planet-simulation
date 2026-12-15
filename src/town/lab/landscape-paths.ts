  // 星球推演 · 城市生成器源码/src/landscape-paths.ts
interface RuralTile {
    fields: Path2D[];
    left: number;
    top: number;
    right: number;
    bottom: number;
    hedges?: Path2D;
    furrow?: Path2D;
    trees?: Path2D;
    treeSh?: Path2D;
    treeHi?: Path2D;
    wet?: Path2D;
    [key: string]: any;
}
interface RuralPathsSkeleton {
    fields: { pts: ArrayLike<number>; off: ArrayLike<number>; tone: ArrayLike<number> };
    hedges: ArrayLike<number>;
    furrows: ArrayLike<number>;
    trees: ArrayLike<number>;
    wetlands: ArrayLike<number>;
    landscape: { canopy: string; [key: string]: any };
    [key: string]: any;
}
interface RuralCamera {
    w: number;
    h: number;
    s: number;
    cx: number;
    cy: number;
    [key: string]: any;
}
  var rosettes = (teeth: number, inner: number): Array<Array<[number, number]>> => Array.from({ length: 8 }, (_, turn) => Array.from({ length: teeth * 2 }, (_2, i) => {
    const a = (i / teeth + turn / 23) * Math.PI, r = i % 2 ? inner : i % 3 === 0 ? 1 : 0.86;
    return [Math.cos(a) * r, Math.sin(a) * r];
  }));
  var palmLeaves = rosettes(7, 0.25);
  var needleTips = rosettes(6, 0.64);
  function drawCanopy(p: Path2D, x: number, y: number, r: number, form: string) {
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
  function ruralPaths(sk: RuralPathsSkeleton): RuralTile[] {
    const tiles = /* @__PURE__ */ new Map<string, RuralTile>(), span = 384;
    const tile = (l: number, t: number, r: number, b: number): RuralTile => {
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
    const segments = (layer: string, a: ArrayLike<number>) => {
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
  function visibleRuralPaths(tiles: RuralTile[], cam: RuralCamera): RuralTile[] {
    const dx = (cam.w / 2 + 2) / cam.s + 2, dy = (cam.h / 2 + 2) / cam.s + 2;
    return tiles.filter((t) => t.left <= cam.cx + dx && t.right >= cam.cx - dx && t.top <= cam.cy + dy && t.bottom >= cam.cy - dy);
  }

