  // 星球推演 · 城市生成器源码/src/harbor-basin.ts
interface HarborBasinSite {
    waterKindAt(x: number, y: number): number;
    riverDist(x: number, y: number): number;
    wet(x: number, y: number, margin?: number): boolean;
}
interface HarborBasinDock {
    poly: any;
    kind: string;
}
interface HarborBasin {
    reaches: number[];
    stone?: boolean;
    apronBuilt: Uint8Array;
    alongBank(i: number): boolean;
    site: HarborBasinSite;
    line: number[];
    nrm: number[];
    bridges: BerthBridge[];
    docks: HarborBasinDock[];
    bayDepth: number;
}
  function planBreakwater(h: HarborBasin): { mole: { poly: Float32Array; kind: string }[]; light: number[]; fairway: number[] } | null {
    const width = h.stone ? 10 : 7;
    // 桥孔、溪口和未接通的岸段会截断码头。只从连续成岸的两端起堤，优先保护长岸段。
    const ends: { end: number; other: number; span: number }[] = [];
    for (let i = 0; i < h.apronBuilt.length; i++) {
      if (!h.apronBuilt[i]) continue;
      const first = i;
      while (i < h.apronBuilt.length && h.apronBuilt[i]) i++;
      const span = Math.hypot(h.line[2 * i] - h.line[2 * first], h.line[2 * i + 1] - h.line[2 * first + 1]);
      if (span < 125) continue;
      ends.push({ end: first, other: i, span }, { end: i, other: first, span });
    }
    ends.sort((a, b) => b.span - a.span || h.reaches[b.end] - h.reaches[a.end]);
    const isSea = (x: number, y: number) => h.site.waterKindAt(x, y) === 1 && h.site.riverDist(x, y) > 16;
    for (const { end, other, span } of ends) {
      if (h.alongBank(end) || h.reaches[end] < 55) continue;
      const x = h.line[2 * end], y = h.line[2 * end + 1], nx = h.nrm[2 * end], ny = h.nrm[2 * end + 1];
      const dx = h.line[2 * other] - x, dy = h.line[2 * other + 1] - y;
      const tx = dx / span, ty = dy / span;
      const out = Math.min(h.reaches[end] * 0.95, span * 0.22, 30 + h.bayDepth * 0.9);
      const hook = Math.min(span * 0.26, Math.max(24, out * 1.1));
      const stations = [
        [x, y],
        [x + nx * out * 0.66, y + ny * out * 0.66],
        [x + nx * out * 0.9 + tx * hook * 0.19, y + ny * out * 0.9 + ty * hook * 0.19],
        [x + nx * out + tx * hook * 0.48, y + ny * out + ty * hook * 0.48],
        [x + nx * out + tx * hook, y + ny * out + ty * hook]
      ];
      const mole: { poly: Float32Array; kind: string }[] = [];
      let open = true;
      for (let j = 1; open && j < stations.length; j++) {
        const [ax2, ay2] = stations[j - 1], [bx2, by2] = stations[j];
        const len = Math.hypot(bx2 - ax2, by2 - ay2);
        if (len < 1) {
          open = false;
          break;
        }
        const ux = (bx2 - ax2) / len, uy = (by2 - ay2) / len, ox = -uy * width / 2, oy = ux * width / 2;
        const steps2 = Math.ceil(len / 5);
        for (let k = 1; open && k <= steps2; k++) {
          const s = k / steps2, cx = ax2 + (bx2 - ax2) * s, cy = ay2 + (by2 - ay2) * s;
          if (!isSea(cx, cy) || !h.site.wet(cx + ox, cy + oy) || !h.site.wet(cx - ox, cy - oy)) open = false;
        }
        const q = [
          ax2 + ox - ux,
          ay2 + oy - uy,
          bx2 + ox + ux,
          by2 + oy + uy,
          bx2 - ox + ux,
          by2 - oy + uy,
          ax2 - ox - ux,
          ay2 - oy - uy
        ];
        if (!clearOfBridge(q, h.bridges) || h.docks.some((d) => d.kind === "pier" && satDepth(d.poly, q) > 0)) open = false;
        mole.push({ poly: Float32Array.from(area(q) > 0 ? q : [q[6], q[7], q[4], q[5], q[2], q[3], q[0], q[1]]), kind: "mole" });
      }
      if (!open) continue;
      const light = stations[stations.length - 1];
      const mx = light[0] + tx * 34, my = light[1] + ty * 34;
      const ax = mx - nx * 18, ay = my - ny * 18, bx = mx + nx * 46, by = my + ny * 46;
      if ([...h.docks, ...mole].some((d) => distPolySeg(d.poly, ax, ay, bx, by) < 12)) continue;
      const fairway = [ax - ny * 12, ay + nx * 12, bx - ny * 12, by + nx * 12, bx + ny * 12, by - nx * 12, ax + ny * 12, ay - nx * 12];
      if (!clearOfBridge(fairway, h.bridges)) continue;
      for (let t = -18; open && t <= 46; t += 4) for (const w of [-12, 0, 12]) {
        const cx = mx + nx * t - ny * w, cy = my + ny * t + nx * w;
        if (!isSea(cx, cy) || !h.site.wet(cx, cy, -1)) open = false;
      }
      if (open) return { mole, light, fairway };
    }
    return null;
  }

