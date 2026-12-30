// A wall has one tangent axis. A perpendicular street would run into it.
// Look half a block ahead so that the next segment turns before a bend.
function rockStreetHeading(site: InstanceType<typeof Site>, beds: RockBed[], depth: number) {
    const { cos, sin, atan2, hypot, min, max } = Math;
    const range = depth * 2;
    const walls = new Grid<InstanceType<typeof LfLine>>(range);
    for (const { ring, bounds: [l, t, r, b] } of beds) {
        const line = new LfLine([...ring, ring[0], ring[1]]);
        walls.insertBox(line, l - range, t - range, r + range, b + range);
    }
    return (x: number, y: number, heading: number): number => {
        const step = depth * 0.54;
        const u = x + step * cos(heading),
            v = y + step * sin(heading);
        const dx = site.elevAt(u + step, v) - site.elevAt(u - step, v);
        const dy = site.elevAt(u, v + step) - site.elevAt(u, v - step);
        const grade = min(1, hypot(dx, dy) / 2);
        const contour = 2 * atan2(dx, -dy);
        let c = grade * cos(contour),
            s = grade * sin(contour);
        for (const wall of walls.query(u, v, u, v, [])) {
            const near = wall.near(u, v, range);
            if (!near) continue;
            const [ax, ay] = wall.at((near.s + wall.length - step) % wall.length);
            const [bx, by] = wall.at((near.s + step) % wall.length);
            const tangent = 2 * atan2(by - ay, bx - ax);
            const weight = 3 * (1 - near.d / range) ** 2;
            c += cos(tangent) * weight;
            s += sin(tangent) * weight;
        }
        const turn = atan2(s, c) - 2 * heading;
        const delta = atan2(sin(turn), cos(turn)) / 2;
        return heading + max(-0.67, min(0.67, delta * min(0.74, hypot(c, s))));
    };
}

// Lead a street from the live town network along the inhabited side of an outcrop.
function joinRockLanes(
    g: InstanceType<typeof RoadGraph>,
    beds: RockBed[],
    streetWidth: number,
    marketNode: number,
    segOK: (ax: number, ay: number, bx: number, by: number, buf: number, step: number) => boolean
): void {
    if (!beds.length || !g.adj[marketNode]?.length) return;
    const { abs, hypot, min, max } = Math;
    const pad = streetWidth / 2 + 1;
    const live = new Set([marketNode]);
    for (const node of live) for (const e of g.adj[node]) if (g.alive[e]) live.add(g.other(e, node));

    // Keep the chosen junction as the only crossing, including near parallel roads and piers.
    type Point = { x: number; y: number };
    function clear(a: Point, b: Point, source = -1, junction = -1): boolean {
        const d = pad + 10;
        for (const e of g.edgesNear(min(a.x, b.x) - d, min(a.y, b.y) - d, max(a.x, b.x) + d, max(a.y, b.y) + d)) {
            const u = g.ea[e],
                v = g.eb[e];
            if (source === e || u === junction || v === junction) continue;
            if (distSegSeg(a.x, a.y, b.x, b.y, g.x[u], g.y[u], g.x[v], g.y[v]) < pad + g.ew[e] / 2) return false;
        }
        return segOK(a.x, a.y, b.x, b.y, pad, 3);
    }

    // Each stretch of a long wall has its own low landing, including the far side.
    const landings = [];
    for (const bed of beds) {
        const outward = max(6, pad + 3);
        const rim = insetEdges(bed.ring, Array(bed.ring.length / 2).fill(-outward))?.inner;
        if (!rim) continue;
        const contour = new LfLine([...rim, rim[0], rim[1]]);
        const span = contour.length / Math.ceil(contour.length / 118);
        const low = new Map<number, { s: number; z: number; distance: number }>();
        for (const { a, b, angle } of bed.ledges) {
            const x = (a.x + b.x) / 2 - 12 * Math.sin(angle);
            const y = (a.y + b.y) / 2 + 12 * Math.cos(angle);
            const mid = contour.near(x, y, Infinity);
            if (!mid) continue;
            const k = Math.floor(mid.s / span);
            if (a.z < (low.get(k)?.z ?? Infinity))
                low.set(k, { s: mid.s, z: a.z, distance: hypot(x - g.x[marketNode], y - g.y[marketNode]) });
        }
        for (const mid of low.values()) landings.push({ mid, contour, span });
    }
    // Work outwards. A lane already joined to the market can serve the next landing.
    for (const { mid, contour, span } of landings.sort((a, b) => a.mid.distance - b.mid.distance)) {
        const front = min(contour.length * 0.18, span * 0.56);
        const step = front / max(1, Math.ceil(front / 11));
        const reach = min(front + 45, contour.length * 0.34);
        const points: Point[] = [];
        const count = Math.floor(reach / step);
        for (let i = -count; i <= count; i++) {
            const [x, y] = contour.at((mid.s + contour.length + step * i) % contour.length);
            points.push({ x, y });
        }
        const [l, t, r, s] = bbox(points.flatMap(({ x, y }) => [x, y]));
        const candidates: { edge: number; node: number; from: Point; index: number; score: number }[] = [];
        let served = false;
        for (const e of g.edgesNear(l - 120, t - 120, r + 120, s + 120)) {
            const u = g.ea[e],
                v = g.eb[e];
            if (g.ebridge[e] || !live.has(u)) continue;
            const x = g.x[u],
                y = g.y[u],
                ex = g.x[v] - x,
                ey = g.y[v] - y,
                span = hypot(ex, ey);
            if (span < 0.1) continue;
            for (const [i, p] of points.entries()) {
                const offset = abs(i - count) * step;
                const f = projSeg(p.x, p.y, x, y, g.x[v], g.y[v]);
                const gap = hypot(p.x - x - f * ex, p.y - y - f * ey);
                if (offset <= front * 0.65 && gap < pad + g.ew[e] / 2 + 2) {
                    served = true;
                    break;
                }
                if (gap > 106 || gap < pad + g.ew[e] / 2) continue;
                const node = span * min(f, 1 - f) < max(6, streetWidth) ? (f < 0.5 ? u : v) : -1;
                const from = node >= 0 ? { x: g.x[node], y: g.y[node] } : { x: x + f * ex, y: y + f * ey };
                if (
                    node >= 0 &&
                    (g.degree(node) >= 4 || g.minAngleAt(node, p.x - from.x, p.y - from.y) < minStreetAngle)
                )
                    continue;
                const score = hypot(p.x - from.x, p.y - from.y) + max(0, offset - front) + offset * 0.15;
                candidates.push({ edge: e, node, from, index: i, score });
            }
            if (served) break;
        }
        if (served || !candidates.length) continue;
        // Check the frontage before splitting a live road. A blocked approach leaves no stub.
        const usable = points.slice(1).map((p, i) => clear(points[i], p));
        for (const { edge, node, from, index } of candidates.sort((a, b) => a.score - b.score)) {
            const p = points[index];
            const arm = (dir: number) => {
                let k = index;
                while ((k - count) * step * dir < front && usable[dir === 1 ? k : k - 1]) {
                    const q = points[k + dir];
                    if (
                        k === index &&
                        (q.x - p.x) * (from.x - p.x) + (q.y - p.y) * (from.y - p.y) >
                            Math.cos(minStreetAngle) * hypot(q.x - p.x, q.y - p.y) * hypot(from.x - p.x, from.y - p.y)
                    )
                        break;
                    k += dir;
                }
                return k;
            };
            const left = arm(-1),
                right = arm(1);
            if (left === right || left > count || right < count || !clear(from, p, edge, node)) continue;
            const root = node >= 0 ? node : g.splitEdge(edge, from.x, from.y);
            live.add(root);
            const start = g.addSegment(root, p.x, p.y, streetWidth, 2, false, 0.05);
            live.add(start);
            for (const end of [left, right]) {
                let current = start;
                const dir = Math.sign(end - index);
                for (let j = index; j !== end; j += dir) {
                    const q = points[j + dir];
                    current = g.addSegment(current, q.x, q.y, streetWidth, 2, false, 0.05);
                    live.add(current);
                }
                g.nodeKeep[current] = 1;
            }
            break;
        }
    }
}
