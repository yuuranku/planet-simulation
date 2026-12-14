"use strict";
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
