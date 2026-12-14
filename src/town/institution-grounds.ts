type CivicPoint = [number, number];
type CivicRoofForm = "hall" | "wing" | "tower" | "dome" | "flat" | "shed";
type CivicSurface = "stone" | "earth" | "garden" | "water" | "terrace" | "steps";
type CivicPlot = [left: number, back: number, right: number, front: number];

interface CivicKitBuilder {
    roof(left: number, back: number, right: number, front: number, form: CivicRoofForm, height?: number, axis?: 0 | 1): void;
    court(left: number, back: number, right: number, front: number, surface: CivicSurface): void;
    wall(u0: number, v0: number, u1: number, v1: number): void;
    path(u0: number, v0: number, u1: number, v1: number, width?: number): void;
}
interface CivicGroundYard {
    poly: number[];
    kind: number;
    surface?: "walk" | "terrace" | "steps";
    streetLink?: boolean;
}
interface CivicGroundRoof { poly: number[]; height: number; }
interface CivicWalk {
    a: CivicPoint;
    b: CivicPoint;
    poly: number[];
    half: number;
    entry: boolean;
}
interface CivicGroundPlan {
    roofs: CivicGroundRoof[];
    yards: CivicGroundYard[];
    walls?: number[][];
    walks?: CivicWalk[];
    doors?: number[];
}
interface CivicFront {
    fx: number;
    fy: number;
    W: number;
    D: number;
}
interface CivicFrontDir {
    fx: number;
    fy: number;
}
interface CivicWalkStart {
    a: CivicPoint;
    half: number;
}
interface CivicBlock {
    bbox: number[];
    poly: number[];
}
interface CivicLanding {
    landing: CivicPoint;
}
interface CivicDoorThreshold {
    end: CivicPoint;
    landing: CivicPoint;
    pad: number[];
    half: number;
    door: number[];
    facing: number;
}
interface CivicAnchor {
    point: CivicPoint;
    distance: number;
    parent: CivicAnchor | null;
    goal: any;
    done: boolean;
}

function civicEnclosure(p: CivicKitBuilder, gate: number, halfGap: number) {
    const left = .053, right = .947, back = .065, front = .951;
    p.wall(left, front, left, back);
    p.wall(left, back, right, back);
    p.wall(right, back, right, front);
    p.wall(left, front, gate - halfGap, front);
    p.wall(gate + halfGap, front, right, front);
}

function civicHall(p: CivicKitBuilder, roof: CivicPlot, platform: CivicPlot, stairs: CivicPlot, height: number) {
    p.roof(...roof, "hall", height, 0);
    p.court(...platform, "terrace");
    p.court(...stairs, "steps");
}

const civicWaterCourt = {
    name: "水庭侧殿",
    minWidth: 23,
    minDepth: 22,
    aspect: "wide",
    terrain: ["coast", "estuary", "river", "island", "lake"],
    build(p: CivicKitBuilder) {
        civicEnclosure(p, .38, .068);
        civicHall(p, [.12, .158, .64, .375], [.103, .138, .657, .418], [.315, .412, .445, .486], 5);
        p.roof(.728, .158, .887, .342, "wing", 2, 0);
        p.roof(.106, .448, .179, .727, "shed", 1, 1);
        p.roof(.725, .775, .876, .869, "wing", 2, 0);
        p.court(.2, .453, .621, .82, "stone");
        p.court(.66, .423, .909, .73, "stone");
        p.court(.689, .453, .879, .678, "water");
        p.court(.744, .347, .868, .419, "terrace");
        p.court(.219, .842, .3, .927, "garden");
        p.court(.475, .843, .598, .926, "garden");
        p.path(.38, .981, .38, .79, 3.55);
        p.path(.599, .718, .776, .718, 2.55);
        p.path(.805, .436, .805, .401, 2.25);
        p.path(.801, .728, .801, .773, 2.25);
    }
};

const civicAcademyCourts = {
    name: "讲堂与藏书并院",
    minWidth: 27,
    minDepth: 20,
    aspect: "wide",
    build(p: CivicKitBuilder, site: { width: number; depth: number }) {
        civicEnclosure(p, .42, .064);
        civicHall(p, [.17, .145, .67, .363], [.155, .129, .686, .407], [.354, .4, .486, .476], 4);
        p.roof(.727, .151, .889, .422, "wing", 3, 1);
        p.roof(.727, .628, .892, .802, "wing", 2, 0);
        p.roof(.109, .46, .201, .766, "shed", 1, 1);
        p.court(.223, .443, .672, .816, "stone");
        p.court(.725, .458, .895, .595, "garden");
        p.court(.737, .817, .875, .912, "earth");
        p.path(.42, .983, .42, .787, 3.25);
        p.path(.65, .557, .742, .557, 2.35);
        p.path(.7, .553, .7, .82, 2.35);
        p.path(.7, .816, .812, .816, 2.35);
        p.path(.7, .444, .7, .553, 2.35);
        p.path(.7, .443, .805, .443, 2.35);
        if (site.width >= 43 && site.depth >= 39) {
            p.roof(.222, .846, .33, .923, "wing", 2, 0);
            p.roof(.52, .846, .628, .923, "wing", 2, 0);
        }
        else {
            p.court(.23, .844, .332, .919, "garden");
            p.court(.52, .843, .623, .919, "garden");
        }
    }
};

const civicShrineCourt = {
    name: "巷口折进祠",
    minWidth: 17,
    minDepth: 19,
    build(p: CivicKitBuilder) {
        civicEnclosure(p, .73, .07);
        civicHall(p, [.231, .14, .769, .36], [.214, .12, .786, .402], [.431, .397, .569, .481], 4);
        p.roof(.108, .466, .219, .757, "wing", 2, 1);
        p.roof(.789, .477, .891, .747, "shed", 1, 1);
        p.court(.242, .448, .758, .789, "stone");
        p.court(.225, .839, .397, .915, "garden");
        p.court(.819, .788, .905, .917, "garden");
        p.path(.73, .982, .73, .842, 3.25);
        p.path(.73, .842, .5, .842, 2.8);
        p.path(.5, .842, .5, .764, 2.8);
    }
};

// 将院门投向真实街道路面。接街段可以越出本院地块，但全宽必须避开邻地、水岸和墙体。
function connectCivicStreet(
    plan: CivicGroundPlan,
    starts: CivicWalkStart[],
    frame: CivicFrontDir,
    ctx: any,
    blocks: CivicBlock[],
    wallDistance: (quad: number[], x: number, y: number, X: number, Y: number) => number,
    overlap: (left: number[], right: number[], tolerance?: number) => boolean,
    makeWalk: (start: CivicPoint, end: CivicPoint, half: number, overlap: number) => number[] | null,
    blocked: (quad: number[]) => boolean,
) {
    const { graph, site } = ctx.st,
        own = ctx.b;
    const [left, top, right, bottom] = own.bbox;
    const reach = Math.min(150, Math.max(37, Math.hypot(right - left, bottom - top) + 22));
    const nearby = blocks.filter(
        (other) =>
            other !== own &&
            other.bbox[0] < right + reach &&
            other.bbox[2] > left - reach &&
            other.bbox[1] < bottom + reach &&
            other.bbox[3] > top - reach
    );
    const options: Array<{ start: CivicWalkStart; to: CivicPoint; score: number }> = [];
    for (const start of starts) {
        const [x, y] = start.a;
        for (const e of graph.edgesNear(x - reach, y - reach, x + reach, y + reach)) {
            if (graph.ebridge[e]) continue;
            const a = graph.ea[e],
                b = graph.eb[e];
            const ax = graph.x[a],
                ay = graph.y[a],
                dx = graph.x[b] - ax,
                dy = graph.y[b] - ay;
            const length2 = dx * dx + dy * dy;
            if (length2 < 0.1) continue;
            const nearest = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length2));
            const det = frame.fx * dy - frame.fy * dx;
            const axial = Math.abs(det) < 1e-7 ? -1 : ((ax - x) * frame.fy - (ay - y) * frame.fx) / det;
            for (const f of [nearest, axial]) {
                if (f < 0 || f > 1) continue;
                const sx = ax + dx * f - x,
                    sy = ay + dy * f - y,
                    distance = Math.hypot(sx, sy);
                if (distance < 0.1 || distance > reach) continue;
                const forward = (sx * frame.fx + sy * frame.fy) / distance;
                const normal = Math.abs(sx * dy - sy * dx) / (distance * Math.sqrt(length2));
                const cover = Math.max(0, graph.ew[e] / 2 - 0.9);
                // 斜接街道时，用街道法向距离计算两种铺面的相交深度。
                const trim =
                    f === nearest ? cover : Math.min(cover / Math.max(normal, 0.15), distance - 0.4);
                const len = Math.max(0.4, distance - trim);
                const to: CivicPoint = [x + (sx * len) / distance, y + (sy * len) / distance];
                options.push({ start, to, score: len + (1 - forward) * 12 });
            }
        }
    }
    options.sort((a, b) => a.score - b.score);
    for (const { start, to } of options) {
        const q = makeWalk(start.a, to, start.half, 0.2);
        if (!q || blocked(q) || !site.polyDry(q, 0.18, 3)) continue;
        if ((ctx.wallSegments || []).some(([x, y, X, Y, w]: number[]) => wallDistance(q, x, y, X, Y) < w))
            continue;
        const x0 = Math.min(q[0], q[2], q[4], q[6]),
            x1 = Math.max(q[0], q[2], q[4], q[6]);
        const y0 = Math.min(q[1], q[3], q[5], q[7]),
            y1 = Math.max(q[1], q[3], q[5], q[7]);
        if (
            nearby.some(
                (other) =>
                    other.bbox[0] < x1 &&
                    other.bbox[2] > x0 &&
                    other.bbox[1] < y1 &&
                    other.bbox[3] > y0 &&
                    overlap(q, other.poly)
            )
        )
            continue;
        const yard: CivicGroundYard = { poly: q, kind: 5, surface: "walk", streetLink: true };
        plan.yards.push(yard);
        return yard;
    }
    return null;
}

function civicCenter(q: number[]): CivicPoint {
    return [(q[0] + q[4]) * 0.5, (q[1] + q[5]) * 0.5];
}

function civicReachable(yards: CivicGroundYard[], start: CivicGroundYard, overlap: (left: number[], right: number[], tolerance?: number) => boolean) {
    const network = [start],
        seen = new Set(network);
    for (const yard of network) {
        for (const next of yards) {
            if (
                !seen.has(next) &&
                (next.kind === 5 || next.kind === 7) &&
                overlap(yard.poly, next.poly, -0.11)
            ) {
                network.push(next);
                seen.add(next);
            }
        }
    }
    return network;
}

// 错位院门或狭长地块可能需要多次转向，使用屋角和墙端的可视通路绕行。
function aroundCivicObstacles(plan: CivicGroundPlan, network: CivicGroundYard[], thresholds: CivicLanding[], clear: (quad: number[]) => boolean, makeWalk: (start: CivicPoint, end: CivicPoint, half: number, overlap: number) => number[] | null) {
    const half = 0.76,
        margin = half + 0.38;
    const anchors: CivicAnchor[] = [];
    function add(x: number, y: number, distance: number, goal: any) {
        const node: CivicAnchor = { point: [x, y], distance, parent: null, goal, done: false };
        anchors.push(node);
        return node;
    }
    for (const yard of network) {
        const polygon = yard.poly,
            center = civicCenter(polygon);
        add(...center, 0, null);
        for (let i = 0; i < 8; i += 2) {
            const j = (i + 2) % 8;
            add(
                center[0] * 0.06 + (polygon[i] + polygon[j]) * 0.47,
                center[1] * 0.06 + (polygon[i + 1] + polygon[j + 1]) * 0.47,
                0,
                null
            );
        }
    }
    const startCount = anchors.length;
    for (const threshold of thresholds) add(...threshold.landing, Infinity, threshold);
    for (const o of [...plan.roofs, ...plan.yards.filter((y) => y.kind === 4)]) {
        const polygon = o.poly;
        for (let i = 0; i < 8; i += 2) {
            const j = (i + 2) % 8,
                k = (i + 6) % 8;
            const dx = polygon[i] - polygon[j],
                dy = polygon[i + 1] - polygon[j + 1],
                ex = polygon[i] - polygon[k],
                ey = polygon[i + 1] - polygon[k + 1];
            const a = Math.hypot(dx, dy) || 1,
                b = Math.hypot(ex, ey) || 1;
            add(
                polygon[i] + margin * (dx / a + ex / b),
                polygon[i + 1] + margin * (dy / a + ey / b),
                Infinity,
                null
            );
        }
    }
    for (const [x, y, X, Y] of plan.walls!) {
        const length = Math.hypot(X - x, Y - y) || 1,
            dx = (X - x) / length,
            dy = (Y - y) / length;
        for (const [a, b, sign] of [
            [x, y, -1],
            [X, Y, 1]
        ] as Array<[number, number, number]>)
            for (const side of [-1, 1])
                add(
                    a + margin * (sign * dx - side * dy),
                    b + margin * (sign * dy + side * dx),
                    Infinity,
                    null
                );
    }
    while (true) {
        let best: CivicAnchor | null = null;
        for (const n of anchors)
            if (!n.done && Number.isFinite(n.distance) && (!best || n.distance < best.distance)) best = n;
        if (!best) return null;
        best.done = true;
        if (best.goal) {
            const route: number[][] = [];
            for (let cursor = best; cursor.parent; cursor = cursor.parent)
                route.push(makeWalk(cursor.parent.point, cursor.point, half, 0.12)!);
            return { threshold: best.goal, route: route.reverse() };
        }
        const [x, y] = best.point;
        for (let i = startCount; i < anchors.length; i++) {
            const next = anchors[i];
            if (next.done) continue;
            const distance = Math.hypot(next.point[0] - x, next.point[1] - y);
            const cost = best.distance + distance + 0.55;
            if (distance < 0.18 || cost >= next.distance) continue;
            const polygon = makeWalk(best.point, next.point, half, 0.12);
            if (!polygon || !clear(polygon)) continue;
            next.parent = best;
            next.distance = cost;
        }
    }
}

// 石庭和夯土场也供人通行。优先从院边垂直接到最近的已通铺面，保留两侧绿地。
function connectCivicCourts(plan: CivicGroundPlan, entry: CivicGroundYard, network: CivicGroundYard[], overlap: (left: number[], right: number[], tolerance?: number) => boolean, clear: (quad: number[]) => boolean, makeWalk: (start: CivicPoint, end: CivicPoint, half: number, overlap: number) => number[] | null) {
    const courts = plan.yards.filter(
        (yard) => (yard.kind === 5 || yard.kind === 7) && yard.surface !== "walk"
    );
    for (const court of courts) {
        if (network.includes(court)) continue;
        const q = court.poly,
            center = civicCenter(q);
        const landings: CivicLanding[] = [];
        const options: Array<{ from: CivicPoint; landing: CivicPoint; distance: number }> = [];
        for (let i = 0; i < 8; i += 2) {
            const j = (i + 2) % 8;
            const x = (q[i] + q[j]) / 2,
                y = (q[i + 1] + q[j + 1]) / 2;
            const inward = Math.hypot(center[0] - x, center[1] - y);
            if (inward < 0.4) continue;
            const landing: CivicPoint = [
                x + (0.35 * (center[0] - x)) / inward,
                y + (0.35 * (center[1] - y)) / inward
            ];
            landings.push({ landing });
            for (const yard of network) {
                const p = yard.poly;
                for (let k = 0; k < 8; k += 2) {
                    const l = (k + 2) % 8;
                    const dx = p[l] - p[k],
                        dy = p[l + 1] - p[k + 1];
                    const len2 = dx * dx + dy * dy;
                    if (len2 < 0.1) continue;
                    const t = Math.max(0, Math.min(1, ((x - p[k]) * dx + (y - p[k + 1]) * dy) / len2));
                    const from: CivicPoint = [p[k] + t * dx, p[k + 1] + t * dy];
                    const distance = Math.hypot(landing[0] - from[0], landing[1] - from[1]);
                    if (distance > 0.14) options.push({ from, landing, distance });
                }
            }
        }
        options.sort((a, b) => a.distance - b.distance);
        let route: number[][] | undefined;
        for (const { from, landing } of options) {
            const walk = makeWalk(from, landing, 0.95, 0.42);
            if (walk && clear(walk)) {
                route = [walk];
                break;
            }
        }
        if (!route) route = aroundCivicObstacles(plan, network, landings, clear, makeWalk)?.route;
        if (!route?.length) continue;
        for (const poly of route) plan.yards.push({ poly, kind: 5, surface: "walk" });
        network = civicReachable(plan.yards, entry, overlap);
    }
    return network;
}

// 门落在真实外墙的中部。已有铺装可直接借用；空缺处先试直达或一次转弯。
function connectCivicDoors(plan: CivicGroundPlan, frame: CivicFrontDir, entry: CivicGroundYard, clear: (quad: number[]) => boolean, overlap: (left: number[], right: number[], tolerance?: number) => boolean, makeWalk: (start: CivicPoint, end: CivicPoint, half: number, overlap: number) => number[] | null) {
    const doors: number[] = [];
    let network = civicReachable(plan.yards, entry, overlap);
    const roofs = plan.roofs.slice().sort((a, b) => b.height - a.height);
    for (const roof of roofs) {
        const polygon = roof.poly,
            thresholds: CivicDoorThreshold[] = [];
        for (let i = 0; i < 8; i += 2) {
            const j = (i + 2) % 8,
                dx = polygon[j] - polygon[i],
                dy = polygon[j + 1] - polygon[i + 1],
                length = Math.hypot(dx, dy);
            if (length < 1.65) continue;
            const x = (polygon[i] + polygon[j]) / 2,
                y = (polygon[i + 1] + polygon[j + 1]) / 2,
                nx = dy / length,
                ny = -dx / length;
            const half = Math.min(1.1, length * 0.23);
            const end: CivicPoint = [x + nx * 0.16, y + ny * 0.16],
                landing: CivicPoint = [x + nx * 0.9, y + ny * 0.9];
            const pad = makeWalk(end, landing, half, 0);
            if (pad && clear(pad))
                thresholds.push({
                    end,
                    landing,
                    pad,
                    half,
                    door: [x, y, Math.atan2(dy, dx), half * 1.75],
                    facing: nx * frame.fx + ny * frame.fy
                });
        }
        thresholds.sort((a, b) => b.facing - a.facing);
        let selected = thresholds.find((threshold) =>
            network.some((y) => overlap(threshold.pad, y.poly, -0.06))
        );
        if (!selected) {
            const options: Array<{ from: CivicPoint; threshold: CivicDoorThreshold; distance: number; score: number }> = [];
            for (const y of network) {
                const polygon = y.poly,
                    center = civicCenter(polygon);
                const origins: CivicPoint[] = [center];
                for (let i = 0; i < 8; i += 2) {
                    const j = (i + 2) % 8;
                    origins.push([
                        center[0] * 0.08 + (polygon[i] + polygon[j]) * 0.46,
                        center[1] * 0.08 + (polygon[i + 1] + polygon[j + 1]) * 0.46
                    ]);
                }
                for (const from of origins)
                    for (const threshold of thresholds) {
                        const distance = Math.hypot(
                            from[0] - threshold.landing[0],
                            from[1] - threshold.landing[1]
                        );
                        options.push({
                            from,
                            threshold,
                            distance,
                            score: distance + (1 - threshold.facing) * 1.1
                        });
                    }
            }
            options.sort((a, b) => a.score - b.score);
            for (const { from, threshold, distance } of options) {
                if (distance < 0.12) continue;
                const to = threshold.landing,
                    d = (to[0] - from[0]) * frame.fx + (to[1] - from[1]) * frame.fy;
                const turns: Array<CivicPoint | null> = [
                    null,
                    [from[0] + frame.fx * d, from[1] + frame.fy * d],
                    [to[0] - frame.fx * d, to[1] - frame.fy * d]
                ];
                for (const turn of turns) {
                    const route: number[][] = [],
                        points = turn ? [from, turn, to] : [from, to];
                    let good = true;
                    for (let j = 1; j < points.length; j++) {
                        if (Math.hypot(points[j][0] - points[j - 1][0], points[j][1] - points[j - 1][1]) < 0.18)
                            continue;
                        const path = makeWalk(points[j - 1], points[j], threshold.half, 0.12);
                        if (!path || !clear(path)) {
                            good = false;
                            break;
                        }
                        route.push(path);
                    }
                    if (!good || !route.length) continue;
                    for (const poly of route) plan.yards.push({ poly, kind: 5, surface: "walk" });
                    selected = threshold;
                    break;
                }
                if (selected) break;
            }
        }
        if (!selected && thresholds.length) {
            const detour = aroundCivicObstacles(plan, network, thresholds, clear, makeWalk);
            if (detour) {
                for (const poly of detour.route) plan.yards.push({ poly, kind: 5, surface: "walk" });
                selected = detour.threshold;
            }
        }
        if (!selected) continue;
        doors.push(...selected.door);
        plan.yards.push({ poly: selected.pad, kind: 5, surface: "walk" });
        network = civicReachable(plan.yards, entry, overlap);
    }
    plan.doors = doors;
    const reachable = new Set(connectCivicCourts(plan, entry, network, overlap, clear, makeWalk));
    plan.yards = plan.yards.filter((y) => y.surface !== "walk" || reachable.has(y));
}

function civicGroundFinish(plan: CivicGroundPlan, frame: CivicFrontDir | null, fits: (shape: number[]) => boolean, overlap: (left: number[], right: number[], tolerance?: number) => boolean, makeWalk: (start: CivicPoint, end: CivicPoint, half: number, overlap: number) => number[] | null, ctx: any, blocks: CivicBlock[], wallDistance: (quad: number[], x: number, y: number, X: number, Y: number) => number) {
    const pools = plan.yards.filter((y) => y.kind === 4);
    const barriers = plan.walls!
        .map(([x, y, X, Y]) => makeWalk([x, y], [X, Y], 0.16, 0))
        .filter(Boolean) as number[][];
    const blocked = (q: number[]) =>
        plan.roofs.some((r) => overlap(q, r.poly)) ||
        pools.some((p) => overlap(q, p.poly)) ||
        barriers.some((w) => overlap(q, w));
    const clear = (q: number[]) => !blocked(q) && fits(q);
    const walks = plan.walks || [];
    delete plan.walks;
    plan.yards = plan.yards.filter((y) => y.surface !== "walk" || clear(y.poly));
    if (plan.roofs.length && !plan.yards.some((y) => y.surface === "terrace")) {
        const area = (r: CivicGroundRoof) =>
            Math.abs(
                (r.poly[2] - r.poly[0]) * (r.poly[7] - r.poly[1]) -
                (r.poly[3] - r.poly[1]) * (r.poly[6] - r.poly[0])
            ) *
            (1 + 0.16 * r.height);
        addCivicPlatform(
            plan,
            plan.roofs.reduce((a, b) => (area(a) > area(b) ? a : b)),
            pools,
            fits,
            overlap
        );
    }
    const primary = walks.filter((w) => w.entry).map((w) => ({ a: w.a, half: w.half }));
    const secondary: CivicWalkStart[] = [];
    if (!frame) {
        const front = ctx.b.front || [0, 1];
        frame = { fx: front[0], fy: front[1] };
    }
    // 狭长或被地形裁切的院落可能没有模板院门，从现有步道和公共庭院边缘寻找入口。
    for (const yard of plan.yards.filter(
        (y) => y.surface === "walk" || y.kind === 5 || y.kind === 7
    )) {
        const p = yard.poly;
        for (let i = 0; i < 8; i += 2) {
            const j = (i + 2) % 8;
            secondary.push({ a: [(p[i] + p[j]) / 2, (p[i + 1] + p[j + 1]) / 2] as CivicPoint, half: 1.05 });
        }
    }
    if (!primary.length && !secondary.length)
        for (const roof of plan.roofs) {
            const p = roof.poly;
            for (let i = 0; i < 8; i += 2) {
                const j = (i + 2) % 8,
                    dx = p[j] - p[i],
                    dy = p[j + 1] - p[i + 1],
                    len = Math.hypot(dx, dy);
                if (len > 2.3)
                    secondary.push({
                        a: [
                            (p[i] + p[j]) / 2 + (dy / len) * 0.45,
                            (p[i + 1] + p[j + 1]) / 2 - (dx / len) * 0.45
                        ] as CivicPoint,
                        half: 0.82
                    });
            }
        }
    // 优先接到模板院门，再检查开放铺地可用的边缘。
    const connect = (candidates: CivicWalkStart[]) =>
        connectCivicStreet(
            plan,
            candidates,
            frame as CivicFrontDir,
            ctx,
            blocks,
            wallDistance,
            overlap,
            makeWalk,
            blocked
        );
    const entry = (primary.length && connect(primary)) || (secondary.length && connect(secondary));
    if (entry) connectCivicDoors(plan, frame as CivicFrontDir, entry, clear, overlap, makeWalk);
}

function addCivicPlatform(
    plan: CivicGroundPlan, major: CivicGroundRoof, pools: CivicGroundYard[],
    fits: (shape: number[]) => boolean, overlap: (left: number[], right: number[]) => boolean,
) {
    const q = major.poly;
    const dx = q[2] - q[0], dy = q[3] - q[1], ex = q[6] - q[0], ey = q[7] - q[1];
    const width = Math.hypot(dx, dy), depth = Math.hypot(ex, ey);
    if (width < 5 || depth < 4)
        return;
    const rim = Math.min(1.18, Math.min(width, depth) * .16);
    const ux = dx / width * rim, uy = dy / width * rim, vx = ex / depth * rim, vy = ey / depth * rim;
    const terrace = [q[0] - ux - vx, q[1] - uy - vy, q[2] + ux - vx, q[3] + uy - vy,
        q[4] + ux + vx, q[5] + uy + vy, q[6] - ux + vx, q[7] - uy + vy];
    if (fits(terrace) && !plan.roofs.some(roof => roof !== major && overlap(terrace, roof.poly))
        && !pools.some(pool => overlap(terrace, pool.poly))) {
        plan.yards.push({ poly: terrace, kind: 5, surface: "terrace" });
    }
}

const townCivicGrounds = { waterCourt: civicWaterCourt, academyCourts: civicAcademyCourts, shrineCourt: civicShrineCourt, finish: civicGroundFinish };
Object.defineProperty(globalThis, "TownCivicGrounds", { value: townCivicGrounds });
