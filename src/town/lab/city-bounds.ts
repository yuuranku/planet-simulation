  // 星球推演 · 城市生成器源码/src/city-bounds.js
interface CityBoundsBlock {
    bbox: number[];
    village?: boolean;
    suburb?: boolean;
    [key: string]: any;
}
interface CityBoundsSkeleton {
    blocks: CityBoundsBlock[];
    fort?: { walls?: Array<{ pts: number[]; [key: string]: any }> } | null;
    docks: Array<{ poly: number[]; [key: string]: any }>;
    center: number[];
    [key: string]: any;
}
interface CityBounds {
    cx: number;
    cy: number;
    width: number;
    height: number;
}
  function cityBounds(sk: CityBoundsSkeleton): CityBounds {
    let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
    const include = (x: number, y: number) => {
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x);
      bottom = Math.max(bottom, y);
    };
    const includePath = (pts: number[]) => {
      for (let i = 0; i < pts.length; i += 2) include(pts[i], pts[i + 1]);
    };
    const includeBlock = (b: CityBoundsBlock) => {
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
  function cityFitScale(bounds: CityBounds, w: number, h: number): number {
    return 0.88 * Math.min(w / bounds.width, h / bounds.height);
  }

