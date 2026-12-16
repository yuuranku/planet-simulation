  // 星球推演 · 城市生成器源码/src/berth-clearance.ts
interface BerthClearanceSite {
    half: number;
    wet(x: number, y: number): boolean;
    [key: string]: any;
}
interface BerthBridge {
    a: number[];
    b: number[];
    width: number;
    [key: string]: any;
}
  function berthReach(site: BerthClearanceSite, x: number, y: number, nx: number, ny: number): number {
    let width = 520;
    for (const angle of [0, -0.35, 0.35]) {
      const c = Math.cos(angle), s = Math.sin(angle);
      const dx = nx * c - ny * s, dy = nx * s + ny * c;
      let far = 0;
      for (let d = 2; d <= width + 4; d += 4) {
        const px = x + dx * d, py = y + dy * d;
        if (Math.max(Math.abs(px), Math.abs(py)) >= site.half) break;
        if (site.wet(px, py)) far = d;
        else if (far || d >= 10) break;
      }
      width = Math.min(width, far);
      if (!width) break;
    }
    return width * 0.2;
  }
  function clearOfBridge(poly: number[], bridges: BerthBridge[]): boolean {
    return bridges.every((b) => distPolySeg(poly, b.a[0], b.a[1], b.b[0], b.b[1]) > b.width / 2 + 12);
  }
  function hullBounds(x: number, y: number, tx: number, ty: number, length: number, beam: number): number[] {
    const ax = tx * length / 2, ay = ty * length / 2;
    const bx = -ty * beam / 2, by = tx * beam / 2;
    return [x - ax - bx, y - ay - by, x + ax - bx, y + ay - by, x + ax + bx, y + ay + by, x - ax + bx, y - ay + by];
  }
