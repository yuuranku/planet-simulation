  // 星球推演 · 城市生成器源码/src/creek-roads.ts
interface CreekHit {
    edge: number;
    distance: number;
    angle: number;
}
interface CreekApproach {
    node: number;
    cut: number[];
    trim: boolean;
    edge: number;
    bank: number;
}
  function findCrossings(g: any, creek: any): CreekHit[] {
    const hits: CreekHit[] = [];
    for (let i = 2; i < creek.P.length; i += 2) {
      const [x, y, bx, by] = creek.P.slice(i - 2, i + 2);
      const dx = bx - x, dy = by - y, length = Math.hypot(dx, dy);
      if (!length) continue;
      for (const edge of g.edgesNear(Math.min(x, bx), Math.min(y, by), Math.max(x, bx), Math.max(y, by))) {
        if (g.ebridge[edge]) continue;
        const a = g.ea[edge], b = g.eb[edge];
        const cross = segX(g.x[a], g.y[a], g.x[b], g.y[b], x, y, bx, by);
        if (!cross) continue;
        const rx = g.x[b] - g.x[a], ry = g.y[b] - g.y[a];
        hits.push({
          edge,
          distance: creek.acc[i / 2 - 1] + cross[1] * length,
          angle: Math.abs(rx * dy - ry * dx) / (Math.hypot(rx, ry) * length)
        });
      }
    }
    hits.sort((a, b) => a.distance - b.distance);
    return hits.filter((h, i) => !i || hits[i - 1].edge !== h.edge || h.distance - hits[i - 1].distance > 0.5);
  }
  function insideCircle(a: number[], b: number[], center: number[], radius: number): number[] | null {
    const dx = b[0] - a[0], dy = b[1] - a[1], length2 = dx * dx + dy * dy;
    const x = center[0] - a[0], y = center[1] - a[1];
    const t = (x * dx + y * dy) / length2;
    const reach2 = (radius * radius - (x - t * dx) ** 2 - (y - t * dy) ** 2) / length2;
    if (!(reach2 > 0)) return null;
    const reach = Math.sqrt(reach2), from = Math.max(0, t - reach), to = Math.min(1, t + reach);
    return to - from > 1e-5 ? [from, to] : null;
  }
  function arrangeCrossing(g: any, site: any, creek: any, hits: CreekHit[], maxSpan: number, clear: any): void {
    const first = hits[0].distance, last = hits[hits.length - 1].distance, middle = (first + last) / 2;
    const [x, y] = creek.at(middle), [ax, ay] = creek.at(middle - 12), [bx, by] = creek.at(middle + 12);
    const length = Math.hypot(bx - ax, by - ay);
    if (!length) return;
    const nx = (ay - by) / length, ny = (bx - ax) / length;
    const main = hits.reduce((best, hit) => g.ecls[hit.edge] < g.ecls[best.edge] || g.ecls[hit.edge] === g.ecls[best.edge] && g.ew[hit.edge] > g.ew[best.edge] ? hit : best);
    const width = g.ew[main.edge], reach = (last - first) / 2 + Math.max(20, width * 2.2);
    const center = [x, y], cd = site.fine.cd;
    const creekGap = (a: number[]): number => site.fbil(cd, a[0], a[1]);
    // 先量两岸桥头位置。汇合点必须落在裁切圆内，否则支路会折返并穿过已接好的邻路。
    let radius = reach;
    const bankPoints = [-1, 1].map(sign => {
      const at = (d: number): [number, number] => [x + sign * nx * d, y + sign * ny * d];
      let distance = 2;
      while (distance <= reach && creekGap(at(distance)) < 1.5) distance += 2;
      if (distance > reach) return null;
      const setback = distance + width / 2 + 4;
      radius = Math.max(radius, setback + width);
      return { foot: at(distance), junction: at(setback) };
    });
    const dry3 = (a: number[], b: number[], roadWidth: number): boolean => {
      if (!clear(a, b, roadWidth)) return false;
      const steps2 = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2));
      for (let i = 0; i <= steps2; i++) {
        const t = i / steps2;
        if (creekGap([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]) < roadWidth / 2) return false;
      }
      return true;
    };
    const queue2 = hits.map((h) => h.edge), visited: Set<number> = /* @__PURE__ */ new Set(), replace: number[] = [], approaches: CreekApproach[] = [];
    for (let i = 0; i < queue2.length; i++) {
      const edge = queue2[i];
      if (visited.has(edge)) continue;
      visited.add(edge);
      const a = g.ea[edge], b = g.eb[edge], from = [g.x[a], g.y[a]], to = [g.x[b], g.y[b]];
      const range = insideCircle(from, to, center, radius);
      if (!range) continue;
      const pointAt = (t: number): number[] => [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
      const begin = pointAt(range[0]), end = pointAt(range[1]);
      if (g.ebridge[edge] || !clear(begin, end, g.ew[edge])) return;
      replace.push(edge);
      const ends: [number, number[], boolean][] = [[a, begin, range[0] > 0], [b, end, range[1] < 1]];
      for (const [node2, cut, trim] of ends) {
        if (trim || g.degree(node2) === 1 && g.nodeKeep[node2]) {
          const bank = (cut[0] - x) * nx + (cut[1] - y) * ny < 0 ? 0 : 1;
          approaches.push({ node: node2, cut, trim, edge, bank });
        } else queue2.push(...g.adj[node2]);
      }
    }
    if (approaches.length < 2) return;
    const banks = [approaches.filter((a) => a.bank === 0), approaches.filter((a) => a.bank === 1)];
    const cutsToConnect = (a: CreekApproach): number => {
      if (!a.trim) return a.node;
      const node2 = g.addNode(...a.cut);
      g.link(a.node, node2, g.ew[a.edge], g.ecls[a.edge], false);
      return node2;
    };
    if ((!banks[0].length || !banks[1].length) && approaches.length === 2 && dry3(approaches[0].cut, approaches[1].cut, width)) {
      for (const edge of replace) g.removeEdge(edge);
      const [a, b] = approaches.map(cutsToConnect);
      g.addSegment(a, g.x[b], g.y[b], width, g.ecls[main.edge], false, 0.05);
      return;
    }
    const landings = banks.map((bank, i) => {
      const points = bankPoints[i];
      if (!bank.length || !points) return null;
      const { foot, junction } = points;
      if (!clear(foot, junction, width) || !bank.every((a) => dry3(a.cut, junction, g.ew[a.edge]))) return null;
      return { foot, junction, bank };
    });
    if (banks.some((bank, i) => bank.length && !landings[i])) return;
    const [left, right] = landings;
    if (left && right && (Math.hypot(right.foot[0] - left.foot[0], right.foot[1] - left.foot[1]) > maxSpan || !bridgeAvoidsOpenWater(site, ...left.foot, ...right.foot) || !clear(left.foot, right.foot, width))) return;
    for (const edge of replace) g.removeEdge(edge);
    const ends = landings.map((landing) => {
      if (!landing) return -1;
      const { foot, junction, bank } = landing;
      const meeting = g.locate(...junction, 0.05);
      for (const a of bank) g.addSegment(cutsToConnect(a), g.x[meeting], g.y[meeting], g.ew[a.edge], g.ecls[a.edge], false, 0.05);
      return left && right ? g.addSegment(meeting, ...foot, width, g.ecls[main.edge], false, 0.05) : -1;
    });
    if (left && right) g.addSegment(ends[0], g.x[ends[1]], g.y[ends[1]], width, g.ecls[main.edge], true, 0.05);
  }
  function organizeCreekCrossings(g: any, site: any, maxSpan: number, clear: any): void {
    for (const stream of site.input.hydro?.creeks || []) {
      const points: number[] = [];
      for (let i = 0; i < stream.length; i += 3) points.push(stream[i], stream[i + 1]);
      const creek = new LfLine(points);
      const hits = findCrossings(g, creek);
      for (let i = 0; i < hits.length; ) {
        const first = hits[i];
        const spacing = Math.max(36, g.ew[first.edge] * 3, first.angle < 0.55 ? 76 : 0);
        let j = i + 1;
        while (j < hits.length && hits[j].distance - first.distance < spacing) j++;
        const group = hits.slice(i, j).filter((h) => g.alive[h.edge]);
        // 岸线内有转弯或交叉口时，先把各支路汇到岸上，再用一段连续的桥面过溪。
        const atBend = ({edge,angle}: CreekHit): boolean => {
          if (angle < .65) return true;
          const setback = g.ew[edge] / 2 + 4;
          return [g.ea[edge],g.eb[edge]].some((n: number) => site.fbil(site.fine.cd,g.x[n],g.y[n]) < setback);
        };
        if (group.length > 1 || group.some(atBend)) arrangeCrossing(g, site, creek, group, maxSpan, clear);
        i = j;
      }
    }
  }

