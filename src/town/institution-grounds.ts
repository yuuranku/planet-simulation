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
}
interface CivicFront {
    fx: number;
    fy: number;
    W: number;
    D: number;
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
        } else {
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

/** First intersection moving outward from the entrance, measured along its frontage normal. */
function distanceToFront(parcel: ArrayLike<number>, origin: CivicPoint, direction: CivicPoint) {
    const [dx, dy] = direction;
    let nearest = Infinity;
    for (let from = parcel.length - 2, to = 0; to < parcel.length; from = to, to += 2) {
        const ex = parcel[to] - parcel[from], ey = parcel[to + 1] - parcel[from + 1];
        const det = dx * ey - dy * ex;
        if (Math.abs(det) < 1e-8) continue;
        const x = parcel[from] - origin[0], y = parcel[from + 1] - origin[1];
        const along = (x * ey - y * ex) / det, edge = (x * dy - y * dx) / det;
        if (along > .08 && edge >= 0 && edge <= 1) nearest = Math.min(nearest, along);
    }
    return nearest;
}


function civicCenter(q: number[]): CivicPoint {
    return [(q[0] + q[4]) * .5, (q[1] + q[5]) * .5];
}

function connectCivicHall(
    plan: CivicGroundPlan,
    frame: CivicFront,
    first: CivicWalk,
    hall: CivicGroundRoof,
    cleared: (quad: number[]) => boolean,
    overlap: (left: number[], right: number[], tolerance?: number) => boolean,
    makeWalk: (start: CivicPoint, end: CivicPoint, half: number, overlap: number) => number[] | null,
) {
    const paved = plan.yards.filter(yard => yard.kind === 5 || yard.kind === 7);
    const start = paved.find(yard => yard.poly === first.poly);
    if (!start) return;
    const linked = new Set([start]), reachable = [start];
    for (let i = 0; i < reachable.length; i++) {
        for (const next of paved) {
            if (!linked.has(next) && overlap(reachable[i].poly, next.poly, -.12)) {
                linked.add(next);
                reachable.push(next);
            }
        }
    }
    if (reachable.some(yard => overlap(yard.poly, hall.poly, -.62))) return;

    const barriers = (plan.walls ?? []).map(([ax, ay, bx, by]) => makeWalk([ax, ay], [bx, by], .12, 0))
        .filter((wall): wall is number[] => !!wall && !paved.some(yard => overlap(wall, yard.poly)));
    const half = Math.max(.82, Math.min(1.35, first.half));
    const threshold: CivicPoint[] = [];
    for (let i = 0; i < 8; i += 2) {
        const j = (i + 2) % 8, q = hall.poly, dx = q[j] - q[i], dy = q[j + 1] - q[i + 1];
        const length = Math.hypot(dx, dy);
        if (length < 3.1) continue;
        threshold.push([(q[i] + q[j]) * .5 + dy * .56 / length, (q[i + 1] + q[j + 1]) * .5 - dx * .56 / length]);
    }
    const origins = [first.b, ...reachable.map(yard => civicCenter(yard.poly))];
    const ordered = origins.flatMap(from => threshold.map(to => ({ from, to, distance: Math.hypot(to[0] - from[0], to[1] - from[1]) })))
        .sort((a, b) => a.distance - b.distance);
    for (const { from, to, distance } of ordered.slice(0, 18)) {
        if (distance < .2 || distance > Math.hypot(frame.W, frame.D) * .65) continue;
        const [ax, ay] = from, [bx, by] = to;
        const along = (bx - ax) * frame.fx + (by - ay) * frame.fy;
        const elbow: CivicPoint = [ax + frame.fx * along, ay + frame.fy * along];
        const other: CivicPoint = [bx - frame.fx * along, by - frame.fy * along];
        for (const corner of [elbow, other]) {
            const points = [from, corner, to];
            const route: number[][] = [];
            let blocked = false;
            for (let i = 1; i < points.length; i++) {
                const a = points[i - 1], b = points[i];
                if (Math.hypot(b[0] - a[0], b[1] - a[1]) < .12) continue;
                const path = makeWalk(a, b, half, .24);
                if (!path || !cleared(path) || barriers.some(wall => overlap(wall, path))) {
                    blocked = true;
                    break;
                }
                route.push(path);
            }
            if (!blocked && route.length) {
                for (const poly of route) plan.yards.push({ poly, kind: 5, surface: "walk" });
                return;
            }
        }
    }
}

function civicGroundFinish(
    plan: CivicGroundPlan,
    frame: CivicFront | null,
    parcel: ArrayLike<number>,
    fits: (shape: number[]) => boolean,
    overlap: (left: number[], right: number[], tolerance?: number) => boolean,
    makeWalk: (start: CivicPoint, end: CivicPoint, half: number, overlap: number) => number[] | null,
) {
    const pools = plan.yards.filter(yard => yard.kind === 4);
    const cleared = (quad: number[]) => fits(quad)
        && !plan.roofs.some(roof => overlap(quad, roof.poly))
        && !pools.some(pool => overlap(quad, pool.poly));
    const walks = plan.walks ?? [];
    delete plan.walks;
    // Only pave segments that still fit after the terrain and roof checks.
    plan.yards = plan.yards.filter(yard => yard.surface !== "walk" || cleared(yard.poly));
    let entry: CivicWalk | undefined;
    if (frame) {
        for (const walk of walks) {
            if (!walk.entry || !plan.yards.some(yard => yard.poly === walk.poly)) continue;
            entry ??= walk;
            const { a, half } = walk, normal: CivicPoint = [frame.fx, frame.fy];
            const side: CivicPoint = [-normal[1] * half, normal[0] * half];
            const left: CivicPoint = [a[0] + side[0], a[1] + side[1]], right: CivicPoint = [a[0] - side[0], a[1] - side[1]];
            const reach = Math.min(distanceToFront(parcel, left, normal), distanceToFront(parcel, right, normal)) - .45;
            if (!Number.isFinite(reach) || reach < .4 || reach > frame.D * 1.25) continue;
            const start: CivicPoint = [a[0] - normal[0] * .35, a[1] - normal[1] * .35];
            const end: CivicPoint = [a[0] + normal[0] * reach, a[1] + normal[1] * reach];
            const link = makeWalk(start, end, half, 0);
            if (!link || !cleared(link)) continue;
            plan.yards.push({ poly: link, kind: 5, surface: "walk" });
            entry = walk;
            break;
        }
    }
    if (!plan.roofs.length) return;
    const scale = (roof: CivicGroundRoof) => {
        const q = roof.poly;
        return Math.abs((q[2] - q[0]) * (q[7] - q[1]) - (q[3] - q[1]) * (q[6] - q[0])) * (1 + .16 * roof.height);
    };
    const major = plan.roofs.reduce((a, b) => scale(b) > scale(a) ? b : a);
    if (!plan.yards.some(yard => yard.surface === "terrace")) addCivicPlatform(plan, major, pools, fits, overlap);
    if (frame && entry) connectCivicHall(plan, frame, entry, major, cleared, overlap, makeWalk);
}

function addCivicPlatform(
    plan: CivicGroundPlan, major: CivicGroundRoof, pools: CivicGroundYard[],
    fits: (shape: number[]) => boolean, overlap: (left: number[], right: number[]) => boolean,
) {
    const q = major.poly;
    const dx = q[2] - q[0], dy = q[3] - q[1], ex = q[6] - q[0], ey = q[7] - q[1];
    const width = Math.hypot(dx, dy), depth = Math.hypot(ex, ey);
    if (width < 5 || depth < 4) return;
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
