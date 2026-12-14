  // 星球推演 · 城市生成器源码/src/frontage.ts
interface FrontageBlock {
    poly: Float32Array;
    edgeCls: Uint8Array;
    area: number;
    face?: any;
    id?: number;
    [key: string]: any;
}
interface FrontageSite {
    polyDry(poly: any, a: number, b: number): boolean;
    [key: string]: any;
}
interface FrontagePlan {
    lot: FrontageBlock;
    remainder: FrontageBlock | null;
}
  function planFrontage(block: FrontageBlock, minArea: number, maxArea: number, site: FrontageSite): FrontagePlan | null {
    if (maxArea < minArea || block.area < minArea) return null;
    if (block.area <= maxArea && block.edgeCls.some((c) => c !== 255) && site.polyDry(block.poly, 0.3, 4))
      return { lot: block, remainder: null };
    const p = block.poly, cls = block.edgeCls, n = cls.length;
    const target = Math.min(maxArea * 0.9, block.area * 0.3);
    if (target < minArea) return null;
    let best: FrontagePlan | null = null, bestScore = -Infinity;
    const section = (points: number[], classes: number[]): FrontageBlock => {
      const poly = Float32Array.from(points);
      return { ...block, poly, edgeCls: Uint8Array.from(classes), area: area(poly as any), bbox: bbox(poly as any), face: poly };
    };
    for (let i = 0; i < n; i++) {
      const prev = (i + n - 1) % n, next = (i + 1) % n;
      if (cls[i] === 255 && cls[prev] === 255) continue;
      const x = p[2 * i], y = p[2 * i + 1];
      const ax = p[2 * next] - x, ay = p[2 * next + 1] - y, bx = p[2 * prev] - x, by = p[2 * prev + 1] - y;
      const a = Math.hypot(ax, ay), b = Math.hypot(bx, by);
      const sine = (ax * by - ay * bx) / (a * b);
      if (sine < 0.65 || !(a > 10 && b > 10)) continue;
      for (const scale of [1, 0.8]) {
        const size = Math.sqrt(target / sine) * scale;
        const front = Math.min(size, a - 2), depth = Math.min(size * size / front, b - 2, front * 1.5);
        const width = Math.min(size * size / depth, a - 2, depth * 1.5);
        if (width * depth * sine < minArea) continue;
        const qx = x + ax * width / a, qy = y + ay * width / a;
        const ux = x + bx * depth / b, uy = y + by * depth / b;
        const tx = qx + ux - x, ty = qy + uy - y;
        if (!pointInPoly(tx, ty, p as any)) continue;
        const lot = section([x, y, qx, qy, tx, ty, ux, uy], [cls[i], 255, 255, cls[prev]]);
        if (!site.polyDry(lot.poly, 0.3, 4)) continue;
        const points: number[] = [qx, qy], classes: number[] = [cls[i]];
        for (let j = next; j !== i; j = (j + 1) % n) {
          points.push(p[2 * j], p[2 * j + 1]);
          classes.push(cls[j]);
        }
        points.push(ux, uy, tx, ty);
        classes.push(255, 255);
        const remainder = section(points, classes);
        remainder.face = block.face;
        if (!isSimple(remainder.poly as any) || remainder.area < 260 || lot.area > maxArea || Math.abs(remainder.area + lot.area - block.area) > Math.max(0.1, block.area * 1e-5)) continue;
        const score = lot.area / target + sine * 0.15 - Math.min(cls[i], cls[prev]) * 0.025;
        if (score > bestScore) {
          best = { lot, remainder };
          bestScore = score;
        }
        break;
      }
    }
    return best;
  }
  function commitFrontage(blocks: FrontageBlock[], block: FrontageBlock, plan2: FrontagePlan): FrontageBlock {
    if (!plan2.remainder) return block;
    Object.assign(block, plan2.remainder);
    plan2.lot.id = blocks.length;
    blocks.push(plan2.lot);
    return plan2.lot;
  }
