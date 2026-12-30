// All positions are in town metres. z is absolute terrain elevation before vertical exaggeration.
// A home's x,y is the centre of its footprint, angle is the bearing of the local X axis.
// The door (+Y) meets the walkway just beyond depth / 2. z is its floor (walkway surface).
// Links meet at their endpoints. Rock rings have positive signed area, bottom first.
interface TerracePoint {
    x: number;
    y: number;
    z: number;
}
interface TerraceHome extends TerracePoint {
    angle: number;
    width: number;
    depth: number;
    floors: number;
    tone: number;
}
interface TerraceLink {
    a: TerracePoint;
    b: TerracePoint;
    width: number;
    entry?: boolean;
    kind: 'walk' | 'stair' | 'bridge';
}
interface TerraceRock {
    rings: TerracePoint[][];
}
interface TerraceWard {
    seed: number;
    cave: boolean;
    sealed: boolean;
    rocks: TerraceRock[];
    homes: TerraceHome[];
    links: TerraceLink[];
}

interface TerracePlot {
    id: number;
    kind: number;
    area: number;
    poly: ArrayLike<number>;
    bbox: [number, number, number, number];
    terrace?: TerraceWard;
}
interface TerraceStreet {
    pts: ArrayLike<number>;
    w: number;
    bridge?: boolean;
}
interface RockLedge {
    a: TerracePoint;
    b: TerracePoint;
    seat: TerracePoint;
    angle: number;
    breadth: number;
    depth: number;
}
interface RockBed {
    mode: 'rock';
    seed: number;
    ring: number[];
    bounds: [number, number, number, number];
    rocks: TerraceRock[];
    ledges: RockLedge[];
}

// Project the actual ribs, ledges and landings into the strike of the rock.
// Each section encloses the points of BOTH adjacent intervals. This preserves
// the inlets of a long wall instead of claiming the entire valley in its bend.
function rockEnvelope(points: TerracePoint[], cs: number, sn: number): number[] {
    if (!points.length) return [];
    const samples = points.map(({ x, y }) => ({ u: x * cs + y * sn, v: y * cs - x * sn }));
    let left = Infinity,
        right = -Infinity;
    for (const { u } of samples) {
        left = Math.min(left, u - 1);
        right = Math.max(right, u + 1);
    }
    const count = Math.max(1, Math.ceil((right - left) / 16));
    const step = (right - left) / count;
    const hi = Array<number>(count + 1).fill(-Infinity);
    const lo = Array<number>(count + 1).fill(Infinity);
    for (const { u, v } of samples) {
        const i = Math.min(count - 1, Math.max(0, Math.floor((u - left) / step)));
        for (const j of [i, i + 1]) {
            lo[j] = Math.min(lo[j], v - 1.2);
            hi[j] = Math.max(hi[j], v + 1.2);
        }
    }
    const ring: number[] = [];
    function add(i: number, v: number) {
        const u = left + step * i;
        ring.push(cs * u - sn * v, sn * u + cs * v);
    }
    for (let i = 0; i <= count; i++) if (Number.isFinite(lo[i])) add(i, lo[i]);
    for (let i = count; i >= 0; i--) if (Number.isFinite(hi[i])) add(i, hi[i]);
    return ring;
}

// Grow the backbone first. The bed bends along the local bedding or current.
// The high points and the low skirts have separate noise scales. Only wide,
// sufficiently separated shelves on the outside of the spine can be occupied.
function erodeRockBed(
    site: DeepTownSite,
    seed: number,
    x: number,
    y: number,
    axis: number,
    a: number,
    b: number
): RockBed {
    const { cave, sealed, ridge } = site.fine.deep;
    const roll = rng(seed),
        cs = Math.cos(axis),
        sn = Math.sin(axis);
    const phase = roll.range(0, Math.PI * 2);
    const bend = Math.min(a * 0.25, cave ? 39 : 31);
    const wave = roll.range(0.011, 0.017);
    const curl = (u: number) => bend * (Math.sin(u * wave + phase) + 0.34 * Math.sin(u * wave * 2.24 - phase));
    const at = (u: number, v: number) => {
        const offset = v + curl(u);
        const px = x + u * cs - offset * sn,
            py = y + u * sn + offset * cs;
        return { x: px, y: py, z: site.groundAt(px, py) };
    };
    const rocks: TerraceRock[] = [],
        ledges: RockLedge[] = [],
        edge: TerracePoint[] = [];
    const strength = site.fbil(ridge, x, y) / 255;
    const uplift = (sealed ? 14 : cave ? 35 : 22) * roll.range(0.85, 1.23) * (1 + 0.32 * strength);
    const spine: { p: TerracePoint; r: number }[] = [];
    const reach = a - b * 0.65;
    // Skirts overlap even on the outside of a bend. A second set of ribs
    // grows out of the same rock face instead of scattering detached pinnacles.
    function rib(p: TerracePoint, r: number, peak: number) {
        const ribs = Array.from({ length: 11 }, (_, j) => {
            const t = ((j + roll.range(-0.27, 0.27)) * 2 * Math.PI) / 11;
            const radius = r * roll.range(0.84, 1);
            return {
                dx: radius * Math.cos(t),
                dy: radius * Math.sin(t),
                h: peak * (cave ? roll.range(0.73, 1.14) : roll.range(0.87, 1.02))
            };
        });
        const rings = [0, 0.4, 0.76, 1].map((t) =>
            ribs.map(({ dx, dy, h }) => {
                const k = cave ? 1 - 0.39 * t * t : 1 - 0.3 * t + 0.21 * t ** 5;
                return { x: p.x + dx * k, y: p.y + dy * k, z: p.z - 4 + (4 + h) * t };
            })
        );
        rocks.push({ rings });
        edge.push(...rings[0]);
        spine.push({ p, r });
    }
    const taper = (u: number) => Math.sqrt(Math.max(0, 1 - (u / a) ** 6));
    function spur(u: number, side: number) {
        const drift =
            Math.sin(u * (cave ? 0.045 : 0.037) + side * phase) + 0.51 * Math.sin(u * 0.087 - phase * 1.7 + side);
        return b * (cave ? 0.61 : 1.88) * Math.max(0, drift) * taper(u);
    }
    const n = Math.max(2, Math.ceil((2 * reach) / (b * 0.43)));
    for (let i = 0; i <= n; i++) {
        const u = reach * ((2 * i) / n - 1);
        const p = at(u, roll.range(-0.09, 0.09) * b);
        const peak =
            uplift *
            (0.94 +
                0.29 * Math.cos(u * 0.042 + phase) +
                0.21 * Math.sin(0.075 * u - phase * 2) +
                roll.range(-0.19, 0.21));
        rib(p, b * roll.range(0.54, 0.68), peak);
        for (const side of [-1, 1]) {
            const spread = spur(u, side);
            if (spread < b * 0.32) continue;
            const fingers = Math.ceil(spread / (b * 0.57));
            for (let j = 1; j <= fingers; j++) {
                const offset = (spread * j) / fingers;
                rib(at(u, side * offset), b * roll.range(0.43, 0.55), peak * roll.range(0.44, 0.93));
            }
        }
    }
    // Follow the two shores and their rounded headlands by arc length.
    const flank = (t: number) => {
        const u = a * Math.cos(t),
            side = Math.sign(Math.sin(t));
        const v = b * Math.sin(t) * Math.sqrt(1 + (u / a) ** 2 + (u / a) ** 4);
        const height = 1.08 + 0.105 * Math.sin(0.09 * u + phase * side);
        return at(u, v * height + side * spur(u, side));
    };
    const start = roll.range(0, 2 * Math.PI);
    let pitch = 0,
        last = flank(start);
    const samples = Math.max(160, Math.ceil(3.2 * a));
    for (let i = 0; i < samples; i++) {
        const t = start - (i * 2 * Math.PI) / samples,
            p = flank(t);
        pitch -= Math.hypot(p.x - last.x, p.y - last.y);
        last = p;
        if (pitch > 0) continue;
        const prev = flank(t + 4 / a),
            next = flank(t - 4 / a);
        const angle = Math.atan2(next.y - prev.y, next.x - prev.x) + roll.range(-0.16, 0.16);
        const ux = Math.cos(angle),
            uy = Math.sin(angle);
        const width = roll.range(7.3, 9.8),
            depth = roll.range(6.5, 8);
        const radius = Math.hypot(width, depth) * 0.5;
        if (
            spine.some(({ p: q, r }) => Math.hypot(p.x - q.x, p.y - q.y) < r + radius + 0.7) ||
            ledges.some(
                (q) => Math.hypot(p.x - q.seat.x, p.y - q.seat.y) < radius + Math.hypot(q.breadth, q.depth) * 0.5 + 1.65
            )
        )
            continue;
        const level =
            0.13 +
            0.5 * (0.5 + 0.5 * Math.sin(t * 2 + phase + a * 0.03 * Math.cos(t))) +
            0.16 * Math.sin(t * 3 - phase) +
            roll.range(-0.14, 0.14);
        const z = p.z + Math.max(3.1, level * uplift);
        const pos = (u: number, v: number, h = z) => ({ x: p.x + u * ux - v * uy, y: p.y + u * uy + v * ux, z: h });
        const rim = Array.from({ length: 10 }, (_, j) => {
            const theta = ((j + roll.range(-0.12, 0.12)) * Math.PI) / 5;
            const r = roll.range(0.91, 1.05);
            return { u: Math.cos(theta) * r * (width * 0.5 + 0.73), v: Math.sin(theta) * r * (depth * 0.5 + 0.58) };
        });
        // Erode the front of each spur back into the spine. The root remains
        // continuous with the parent ridge, even on high overhanging ledges.
        const gap = (q: (typeof spine)[number]) => Math.hypot(p.x - q.p.x, p.y - q.p.y) - q.r * 0.6;
        const anchor = spine.reduce((l, r) => (gap(l) < gap(r) ? l : r)).p;
        const rings = [0, 0.39, 0.75, 1].map((t) =>
            rim.map(({ u, v }) => {
                const flare = 1 + (1 - t) * roll.range(0.35, 0.66);
                const h = t === 1 ? z - 0.16 : p.z - 3.6 + t * (z - p.z + 3.44);
                const q = pos(u * flare, v * flare, h);
                const extension = Math.max(0, (-v / depth) * 2) * (0.86 - 0.62 * t) + 0.07 * (1 - t);
                return { x: q.x + extension * (anchor.x - p.x), y: q.y + extension * (anchor.y - p.y), z: h };
            })
        );
        const ledge = width * 0.34,
            front = depth / 2 + 1.25;
        const L = { a: pos(-ledge, front), b: pos(ledge, front), angle, seat: { ...p, z }, breadth: width, depth };
        ledges.push(L);
        rocks.push({ rings });
        edge.push(...rings.flat(), pos(-ledge - 2.3, front + 6), pos(ledge + 2.3, front + 6));
        for (const side of [-1, 1]) edge.push(pos(side * (width / 2 + 0.5), -depth / 2 - 0.5));
        pitch = roll.range(10.2, 14.3);
    }
    // A tall spur can lean over a lower shelf in a re-entrant bay. Limit
    // each rib to the near side of the neighbouring shelf's clearance plane.
    for (const [i, ledge] of ledges.entries()) {
        const p = ledge.seat;
        const { rings } = rocks[spine.length + i];
        for (const other of ledges) {
            if (other === ledge || other.seat.z >= p.z) continue;
            const dx = other.seat.x - p.x,
                dy = other.seat.y - p.y;
            const distance = Math.hypot(dx, dy);
            const limit = distance * (distance - Math.hypot(other.breadth, other.depth) / 2 - 0.65);
            for (const layer of rings)
                for (const q of layer) {
                    const reach = (q.x - p.x) * dx + (q.y - p.y) * dy;
                    if (reach <= limit) continue;
                    q.x = p.x + ((q.x - p.x) * limit) / reach;
                    q.y = p.y + ((q.y - p.y) * limit) / reach;
                }
        }
    }
    const ring = rockEnvelope(edge, cs, sn);
    return { mode: 'rock', seed, rocks, ledges, ring, bounds: bbox(ring) };
}

function reserveRockBeds(
    site: DeepTownSite,
    seed: number,
    center: number[],
    radius: number,
    urbanAt: (x: number, y: number) => number,
    wallGap: (x: number, y: number) => number
) {
    const { cave, cs, sn, ridge, glow } = site.fine.deep;
    const field = noise2(hash32(seed, 'shelf')),
        roll = rng(hash32(seed, 'outcrops'));
    const beds: RockBed[] = [],
        index = new Grid<RockBed>(100);
    const target = Math.PI * radius * radius * (cave ? 0.38 : 0.4);
    let total = 0;
    const prospects = [];
    // The local strike is shared across neighbouring peaks. Trace the long,
    // unbroken formations first, before a short spur can occupy their path.
    const strike = Math.atan2(sn, cs) + roll.range(-0.36, 0.36);
    // Inspect the inhabited cells, including secondary basins across rivers.
    // A circle around the market misses the ends of a long valley.
    const stride = Math.max(1, Math.round(19 / site.cell));
    for (let j = 0; j < site.n; j += stride)
        for (let i = 0; i < site.n; i += stride) {
            const x = site.X(i),
                y = site.Y(j);
            if (urbanAt(x, y) < 0.44 || site.wet(x, y, 14)) continue;
            const relief = site.fbil(ridge, x, y) / 255,
                bank = site.fbil(glow, x, y) / 255;
            const score = relief + 0.49 * bank + field(x / 135, y / 135) * 0.49 + roll() * 0.46;
            prospects.push({ x, y, score, id: j * site.n + i });
        }
    const marketGap = Math.min(46, radius * 0.16);
    const dry = (x: number, y: number, r: number) =>
        wallGap(x, y) >= r + 11 &&
        !site.wet(x, y, r + 5) &&
        Math.hypot(x - center[0], y - center[1]) >= marketGap + r &&
        urbanAt(x, y) > 0.18;
    for (const { x, y, id } of prospects.sort((p, q) => q.score - p.score)) {
        const b = roll.range(15, cave ? 22 : 25);
        const gx = site.groundAt(x + 24, y) - site.groundAt(x - 24, y),
            gy = site.groundAt(x, y + 24) - site.groundAt(x, y - 24);
        const axis =
            strike +
            Math.atan2(-0.08 * (gx * cs + gy * sn), 1 + 0.08 * Math.abs(gy * cs - gx * sn)) +
            field(x / 250 + 3, y / 250) * (cave ? 0.84 : 1.18);
        const ux = Math.cos(axis),
            uy = Math.sin(axis);
        const reach = Math.min(cave ? 310 : 182, radius * roll.range(cave ? 0.44 : 0.22, cave ? 0.8 : 0.54));
        const reachBox = reach + 170;
        const near = [...new Set(index.query(x - reachBox, y - reachBox, x + reachBox, y + reachBox, []))];
        const free = (u: number) => {
            const px = x + ux * u,
                py = y + uy * u;
            if (!dry(px, py, b + 7)) return false;
            return !near.some(({ ring }) => distPolySeg(ring, px, py, px, py) < b + 33);
        };
        if (!free(0)) continue;
        let lo = 0,
            hi = 0;
        while (lo > -reach && free(lo - 20)) lo -= 20;
        while (hi < reach && free(hi + 20)) hi += 20;
        const minimum = Math.min(radius * 0.21, cave ? 70 : 59);
        const length = (hi - lo) / 2;
        if (length < minimum) continue;
        const mid = (hi + lo) / 2;
        const cx = x + mid * ux,
            cy = y + mid * uy;
        const key = hash32(seed, id, 'reef');
        for (let a = length; a >= minimum; a -= 40) {
            const bed = erodeRockBed(site, key, cx, cy, axis, a, b);
            const ring = bed.ring;
            let clear = bed.ledges.length >= 3;
            for (let i = 0, j = ring.length - 2; clear && i < ring.length; j = i, i += 2) {
                const u = ring[i],
                    v = ring[i + 1];
                clear =
                    dry(u, v, 2) &&
                    site.segDry(u, v, ring[j], ring[j + 1], 4, 5) &&
                    !near.some((other) => distPolySeg(other.ring, u, v, ring[j], ring[j + 1]) < 20);
            }
            if (!clear) continue;
            index.insertBox(bed, ...bed.bounds);
            beds.push(bed);
            total += area(ring);
            break;
        }
        if (total >= target) break;
    }
    return beds;
}

// Only the outer lip of each shelf is walkable. A cleft or a blind corner
// stops the gallery; unreachable ledges stay as bare rock.
function settleRockBed(
    site: DeepTownSite,
    bed: RockBed,
    streets: TerraceStreet[],
    plots: TerracePlot[]
): TerraceWard {
    const { cave, sealed } = site.fine.deep;
    const { rocks, seed, ledges } = bed;
    const ward: TerraceWard = { rocks, seed, cave, sealed, homes: [], links: [] };
    const clear = (a: TerracePoint, b: TerracePoint) => {
        for (const h of ledges) {
            const s = Math.sin(h.angle),
                c = Math.cos(h.angle);
            const u = (p: TerracePoint) => (p.x - h.seat.x) * c + (p.y - h.seat.y) * s;
            const v = (p: TerracePoint) => (p.y - h.seat.y) * c - (p.x - h.seat.x) * s;
            const x = u(a),
                y = v(a),
                dx = u(b) - x,
                dy = v(b) - y;
            let lo = 0,
                hi = 1;
            for (const [p, d, r] of [
                [x, dx, h.breadth / 2 + 1.24],
                [y, dy, h.depth / 2 + 1.21]
            ]) {
                if (Math.abs(d) < 1e-6) {
                    if (Math.abs(p) > r) hi = -1;
                    continue;
                }
                const t = -p / d,
                    span = r / Math.abs(d);
                lo = Math.max(lo, t - span);
                hi = Math.min(hi, t + span);
            }
            if (hi > lo) return false;
        }
        for (let i = 0; i < rocks.length - ledges.length; i++) {
            const rim = rocks[i].rings[0].flatMap((p) => [p.x, p.y]);
            if (distPolySeg(rim, a.x, a.y, b.x, b.y) < 1.4) return false;
        }
        return true;
    };
    const options: { score: number; i: number; link: TerraceLink }[] = [];
    const routes: { i: number; j: number; path: TerraceLink[] }[] = [];
    const span = (a: TerracePoint, b: TerracePoint): TerraceLink => ({
        a,
        b,
        width: 2.48,
        kind: Math.abs(a.z - b.z) > 0.18 * Math.hypot(a.x - b.x, a.y - b.y) ? 'stair' : 'bridge'
    });
    for (const [i, ledge] of ledges.entries()) {
        const j = (i + 1) % ledges.length;
        const a = ledge.b,
            b = ledges[j].a;
        const length = Math.hypot(a.x - b.x, a.y - b.y),
            rise = Math.abs(a.z - b.z);
        if (length > 2.5 && length < 32 && rise < length * 0.91 && clear(a, b)) {
            routes.push({ i, j, path: [span(a, b)] });
        } else if (length > 2.5 && length < 35) {
            // A gallery can turn a sharp corner on an outboard landing.
            const mid = (p: TerracePoint, q: TerracePoint) => ({
                x: (p.x + q.x) / 2,
                y: (p.y + q.y) / 2,
                z: (p.z + q.z) / 2
            });
            const center = mid(a, b);
            const da = ledge.angle,
                db = ledges[j].angle;
            for (const offset of [3, 5]) {
                const turn = {
                    x: center.x - offset * (Math.sin(da) + Math.sin(db)) * 0.5,
                    y: center.y + offset * (Math.cos(da) + Math.cos(db)) * 0.5,
                    z: center.z
                };
                const left = Math.hypot(a.x - turn.x, a.y - turn.y),
                    right = Math.hypot(b.x - turn.x, b.y - turn.y);
                if (
                    Math.min(left, right) < 2.5 ||
                    rise > (left + right) * 0.98 ||
                    !pointInPoly(turn.x, turn.y, bed.ring) ||
                    !clear(a, turn) ||
                    !clear(turn, b)
                )
                    continue;
                turn.z = a.z + ((b.z - a.z) * left) / (left + right);
                routes.push({ i, j, path: [span(a, turn), span(turn, b)] });
                break;
            }
        }
        for (const end of [ledge.a, ledge.b])
            for (const road of streets) {
                if (road.bridge) continue;
                const [x, y, r, s] = Array.from(road.pts);
                const t = projSeg(end.x, end.y, x, y, r, s);
                const foot = { x: x + t * (r - x), y: y + t * (s - y), z: 0 };
                const dx = foot.x - end.x,
                    dy = foot.y - end.y,
                    len = Math.hypot(dx, dy);
                if (len < 4 || len > 38) continue;
                const forward = -Math.sin(ledge.angle) * dx + Math.cos(ledge.angle) * dy;
                if (forward < len * 0.55) continue;
                foot.z = site.groundAt(foot.x, foot.y);
                const slope = (end.z - foot.z) / len;
                if (slope < 0 || slope > 0.95) continue;
                options.push({
                    i,
                    score: len - forward * 0.35 + Math.abs(slope - 0.44) * 12 + slope * 8,
                    link: { a: foot, b: end, width: 2.55, entry: true, kind: 'stair' }
                });
            }
    }
    const reached = new Set<number>();
    const grow = (start: number) => {
        reached.add(start);
        for (const i of reached)
            for (const route of routes) {
                if (route.i !== i && route.j !== i) continue;
                const next = route.i === i ? route.j : route.i;
                if (reached.has(next)) continue;
                if (
                    route.path.some(({ a, b }) =>
                        ward.links.some(
                            (l) =>
                                l.a !== a &&
                                l.b !== a &&
                                l.a !== b &&
                                l.b !== b &&
                                distSegSeg(l.a.x, l.a.y, l.b.x, l.b.y, a.x, a.y, b.x, b.y) < 2.42
                        )
                    )
                )
                    continue;
                reached.add(next);
                ward.links.push(...route.path);
            }
    };
    for (const { i, link } of options.sort((p, q) => p.score - q.score)) {
        if (reached.has(i)) continue;
        const { a, b } = link;
        if (
            !site.segDry(a.x, a.y, b.x, b.y, 1.35, 3) ||
            !clear(a, b) ||
            plots.some((p) => p.poly !== bed.ring && distPolySeg(Array.from(p.poly), a.x, a.y, b.x, b.y) < 1.5) ||
            ward.links.some((l) => distSegSeg(l.a.x, l.a.y, l.b.x, l.b.y, a.x, a.y, b.x, b.y) < 2.6)
        )
            continue;
        ward.links.push(link);
        grow(i);
    }
    const roll = rng(hash32(seed, 'inhabit'));
    for (const i of reached) {
        const { seat, angle, breadth, depth, a, b } = ledges[i];
        ward.links.push({ a, b, width: 2.95, kind: 'walk' });
        ward.homes.push({
            ...seat,
            angle,
            width: breadth * roll.range(0.87, 0.98),
            depth,
            floors: 1 + roll.int(cave ? 3 : 2),
            tone: roll.int(6)
        });
    }
    return ward;
}

function planDeepTerraces(
    site: DeepTownSite,
    beds: RockBed[],
    blocks: TerracePlot[],
    streets: TerraceStreet[]
) {
    const roads = new Grid<TerraceStreet>(60);
    for (const road of streets) {
        const [x, y, r, s] = Array.from(road.pts);
        roads.insertBox(road, Math.min(x, r), Math.min(y, s), Math.max(x, r), Math.max(y, s));
    }
    const totals = { wards: 0, homes: 0, bridges: 0 };
    const plots = new Grid<TerracePlot>(60);
    for (const block of blocks) plots.insertBox(block, ...block.bbox);
    const reserved = beds.map(({ ring, bounds }, index) => ({
        id: blocks.length + index,
        poly: ring,
        bbox: bounds,
        kind: BLOCK_KIND.res,
        area: area(ring),
        edgeCls: new Uint8Array(ring.length / 2).fill(255),
        density: 1,
        wealth: 0.5
    }));
    for (const lot of reserved) plots.insertBox(lot, ...lot.bbox);
    for (const [i, bed] of beds.entries()) {
        const [x, y, r, s] = bed.bounds;
        const bounds: [number, number, number, number] = [x - 40, y - 40, r + 40, s + 40];
        const near = Array.from(new Set(roads.query(...bounds, [])));
        const neighbors = Array.from(new Set(plots.query(...bounds, [])));
        const terrace = settleRockBed(site, bed, near, neighbors);
        const lot = { ...reserved[i], poly: Float32Array.from(bed.ring), terrace };
        blocks.push(lot);
        if (!terrace.homes.length) continue;
        totals.wards++;
        totals.homes += terrace.homes.length;
        totals.bridges += terrace.links.filter((l) => l.kind === 'bridge').length;
    }
    totals.bridges += bridgeGalleries(site, blocks, roads);
    return totals;
}

interface GalleryEnd {
    block: TerracePlot;
    p: TerracePoint;
    dx: number;
    dy: number;
}

// Pair exposed gallery ends across a road. Both abutments already have
// access to the ground. Neither end needs a new pillar in the street.
function bridgeGalleries(
    site: InstanceType<typeof Site>,
    blocks: TerracePlot[],
    roads: InstanceType<typeof Grid<TerraceStreet>>
) {
    const landings = new Grid<GalleryEnd>(40);
    const plots = new Grid<TerracePlot>(55);
    for (const plot of blocks) plots.insertBox(plot, ...plot.bbox);
    const used = new Set<TerracePoint>(),
        spans: TerraceLink[] = [];
    for (const block of blocks) {
        const ward = block.terrace;
        if (!ward || ward.sealed) continue;
        const ends = new Map<TerracePoint, GalleryEnd>();
        for (const { a, b, kind } of ward.links) {
            if (kind === 'stair') continue;
            for (const [p, q] of [
                [a, b],
                [b, a]
            ]) {
                if (ends.has(p)) {
                    ends.delete(p);
                    continue;
                }
                const len = Math.hypot(p.x - q.x, p.y - q.y);
                if (len < 1e-6) continue;
                ends.set(p, { block, p, dx: (p.x - q.x) / len, dy: (p.y - q.y) / len });
            }
        }
        const candidates: { a: TerracePoint; b: TerracePoint; cost: number }[] = [];
        for (const end of ends.values()) {
            const a = end.p;
            for (const prev of landings.query(a.x - 38, a.y - 38, a.x + 38, a.y + 38, [])) {
                const b = prev.p;
                const x = b.x - a.x,
                    y = b.y - a.y,
                    len = Math.hypot(x, y),
                    rise = Math.abs(a.z - b.z);
                if (used.has(b) || len > 38 || len < 8 || rise > 0.14 * len) continue;
                if (x * end.dx + y * end.dy < len * 0.56 || x * prev.dx + y * prev.dy > -len * 0.56) continue;
                const bounds: [number, number, number, number] = [
                    Math.min(a.x, b.x) - 2,
                    Math.min(a.y, b.y) - 2,
                    Math.max(a.x, b.x) + 2,
                    Math.max(a.y, b.y) + 2
                ];
                if (
                    !roads
                        .query(...bounds, [])
                        .some((s) => !s.bridge && segX(a.x, a.y, b.x, b.y, s.pts[0], s.pts[1], s.pts[2], s.pts[3], 0))
                )
                    continue;
                const nearby = new Set(plots.query(...bounds, []));
                let clear = true;
                for (let u = 1; u < len; u += 1.6) {
                    const px = a.x + (x * u) / len,
                        py = a.y + (y * u) / len;
                    if (a.z + ((b.z - a.z) * u) / len - site.groundAt(px, py) < 6) {
                        clear = false;
                        break;
                    }
                    for (const lot of nearby) {
                        if (lot !== block && lot !== prev.block) {
                            if (pointInPoly(px, py, lot.poly)) clear = false;
                            continue;
                        }
                        const w = lot.terrace!;
                        if (
                            w.homes.some(
                                (h) => Math.hypot(px - h.x, py - h.y) < Math.hypot(h.width, h.depth) / 2 + 1.15
                            )
                        )
                            clear = false;
                        if (
                            w.links.some(
                                (l) =>
                                    l.a !== a &&
                                    l.b !== a &&
                                    l.a !== b &&
                                    l.b !== b &&
                                    distPtSeg(px, py, l.a.x, l.a.y, l.b.x, l.b.y) < 3
                            )
                        )
                            clear = false;
                        if (
                            w.rocks.some((r) =>
                                r.rings.some((layer) => layer.some((p) => Math.hypot(px - p.x, py - p.y) < 2.4))
                            )
                        )
                            clear = false;
                    }
                    if (!clear) break;
                }
                if (clear) candidates.push({ a, b, cost: len + rise * 2 });
            }
        }
        for (const { a, b } of candidates.sort((p, q) => p.cost - q.cost)) {
            if (used.has(a) || used.has(b)) continue;
            if (spans.some((l) => distSegSeg(a.x, a.y, b.x, b.y, l.a.x, l.a.y, l.b.x, l.b.y) < 4)) continue;
            const span: TerraceLink = { a, b, kind: 'bridge', width: 2.7 };
            spans.push(span);
            ward.links.push(span);
            used.add(a);
            used.add(b);
            break;
        }
        for (const end of ends.values()) landings.insertBox(end, end.p.x, end.p.y, end.p.x, end.p.y);
    }
    return spans.length;
}
