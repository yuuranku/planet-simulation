interface HollowPlan {
    at(a: number, r: number): [number, number];
    shore(a: number): [number, number];
    ring: number[];
    spokes: number[];
    bridges: { a: number }[];
    docks: { a: number; pos: [number, number] }[];
    gates: { a: number; pos: [number, number]; target: [number, number]; w: number }[];
    walks: { start: [number, number]; end: [number, number]; width: number }[];
    houses: { x: number; y: number; size: number; floors: number; tint: number; a: number; style: number }[];
    buildings: { x: number; y: number; a: number; size: number; role: number }[];
    trees: [number, number, number, number, number][];
}

// The worker owns all geology. These meshes add objects above the measured
// surface, with the same anchors as the plan view and the city shadow pass.
const CityNaturals = (function (scope: NoiseCoreScope) {
    'use strict';
    const G = scope as NoiseCoreScope & {
        TownNaturalGrounds: {
            shrineSite(sg: Survey, x: number, y: number, half: number): number[] | null;
            skyStreamX(f: Outlet, t: number): number;
            skyStreamRadius(f: Outlet, t: number): number;
        };
    };
    type XY = [number, number];
    type Ring = [x: number, y: number, z: number, r: number, tint: number, opacity?: number];
    interface Outlet {
        dx: number;
        lip: number;
        drop: number;
        drift: number;
        poolY: number;
        poolRX: number;
        poolRY: number;
        channel: number;
    }
    interface Isle {
        x: number;
        y: number;
        r: number;
        grain: number;
        north: number[];
        south: number[];
        toe: number[];
        fall?: Outlet;
    }
    interface Stem {
        cx: number;
        cy: number;
        squeeze: number;
        seed: number;
        arms: { x: number; y: number; w: number }[][];
    }
    interface Survey {
        half: number;
        n: number;
        cell: number;
        land: Float32Array;
        slope: Float32Array;
        elev: Float32Array;
        creekDist: Float32Array;
        oldGrowth?: number[][];
        outcrops?: Float32Array;
        vents?: Float32Array;
        spring?: Float32Array;
        ley?: { points: number[]; paths?: number[][] };
        edges?: number[][];
        current?: { eyeX: number; eyeY: number; angle: number; twist: number };
        isles?: Isle[];
        topography?: WonderTopography;
        waterfall?: { x: number; y: number; heading: number; width: number; profile: number[][] };
    }
    interface Plan {
        cityMesh: CityHeightGrid;
        siteGeo?: Survey;
        sitePlan?: { cx: number; cy: number; heading?: number };
        treeGates?: number[][];
        terrainImage?: { buttress?: { stem?: Stem } };
        reefs?: Float32Array;
    }
    const tau = 2 * Math.PI,
        cos = Math.cos,
        sin = Math.sin;
    const { mulberry32 } = G.NoiseCore;
    const mix = (a: number, b: number, t: number) => a + (b - a) * t;

    // A fixed anchor keeps each crown and each island level. The roots and
    // shore deposits instead sample the DEM at every vertex. Negative colours
    // denote self-lit details such as falling water, hot vents and crystal tips.
    class Relief {
        readonly verts: number[] = [];
        readonly ids: number[] = [];
        readonly membranes: number[] = [];
        // Translucent surfaces share the atmospheric pass and never cast a solid shadow.
        outcrop(
            faces: readonly LandmarkFace[],
            x: number,
            y: number,
            ux: number,
            uy: number,
            size: number,
            anchor: XY,
            conform = false,
            cell = 0
        ): void {
            let banks: readonly LandmarkBank[] | undefined;
            for (const [ink, a, b, c] of faces) {
                if (a.banks && cell) {
                    if (a.banks === banks) continue;
                    banks = a.banks;
                    const strip = banks.map<LandmarkBank>(([u, v, tint]) => [
                        x + ux * u - uy * v,
                        y + uy * u + ux * v,
                        tint
                    ]);
                    for (let i = 2; i < strip.length; i += 2)
                        this.drape([strip[i - 2], strip[i], strip[i + 1], strip[i - 1]], cell);
                    continue;
                }
                const batch = a.alpha === undefined ? this.ids : this.membranes;
                for (const p of [a, b, c]) {
                    const [u, v, z] = p;
                    batch.push(
                        this.point(
                            x + ux * u - uy * v,
                            y + uy * u + ux * v,
                            z * size,
                            p.tint === undefined ? ink : -p.tint,
                            anchor,
                            conform || p.onBed ? 0 : p.alpha === undefined ? 1 : 2 + p.alpha
                        )
                    );
                }
            }
        }
        // Cut the back stream along the real mesh edges, including the x+y
        // diagonal used by cityGround. Sampling only the original vertices
        // would bridge troughs and bury the middle of a face under a crest.
        private drape(poly: LandmarkBank[], cell: number, axis = 0): void {
            for (let d = axis; d < 3; d++) {
                const along = poly.map(([x, y]) => (d === 0 ? x : d === 1 ? y : x + y));
                const edge = (Math.floor(Math.min(...along) / cell + 1e-7) + 1) * cell;
                if (Math.max(...along) <= edge + 1e-7) continue;
                const low: LandmarkBank[] = [],
                    high: LandmarkBank[] = [];
                for (let i = 0; i < poly.length; i++) {
                    const j = (i + 1) % poly.length,
                        a = poly[i],
                        b = poly[j];
                    const u = along[i] - edge,
                        v = along[j] - edge;
                    if (u <= 0) low.push(a);
                    if (u >= 0) high.push(a);
                    if (u * v >= 0) continue;
                    const t = u / (u - v);
                    const channel = (s: number) => Math.round(mix((a[2] >> s) & 255, (b[2] >> s) & 255, t));
                    const cut: LandmarkBank = [
                        mix(a[0], b[0], t),
                        mix(a[1], b[1], t),
                        (channel(16) << 16) | (channel(8) << 8) | channel(0)
                    ];
                    low.push(cut);
                    high.push(cut);
                }
                this.drape(low, cell, d + 1);
                this.drape(high, cell, d);
                return;
            }
            // With no shared anchor, each point samples its own ground height.
            const base = this.verts.length / 7;
            for (const [x, y, tint] of poly) this.point(x, y, 0.15, -tint);
            for (let i = 2; i < poly.length; i++) this.ids.push(base, base + i - 1, base + i);
        }
        point(x: number, y: number, z: number, tint: number, anchor?: XY, weight = 1): number {
            this.verts.push(x, y, z, tint, anchor?.[0] ?? x, anchor?.[1] ?? y, weight);
            return this.verts.length / 7 - 1;
        }
        quad(a: number, b: number, c: number, d: number): void {
            this.ids.push(a, b, c, a, c, d);
        }
        loft(rows: Ring[], n: number, anchor?: XY, phase = 0, aspect = 1): void {
            let last = 0;
            for (const [k, [x, y, z, r, rgb, opacity]] of rows.entries()) {
                const first = this.verts.length / 7;
                for (let i = 0; i < n; i++) {
                    const a = phase + (tau * i) / n;
                    this.point(x + r * cos(a), y + r * aspect * sin(a), z, rgb, anchor,
                        opacity === undefined ? 1 : 2 + opacity);
                }
                if (k)
                    for (let i = 0; i < n; i++) {
                        const j = (i + 1) % n;
                        this.quad(last + i, last + j, first + j, first + i);
                    }
                if (k === 0 || k === rows.length - 1)
                    for (let j = 2; j < n; j++) this.ids.push(first, first + j - 1, first + j);
                last = first;
            }
        }
        // A cut gemstone, growing obliquely along the bedding plane.
        shard(x: number, y: number, r: number, h: number, a: number, rock: number, face: number, tip: number): void {
            const dx = 0.27 * h * cos(a),
                dy = 0.27 * h * sin(a);
            this.loft(
                [
                    [x, y, -r, r * 0.92, rock],
                    [x, y, h * 0.17, r, rock],
                    [x + dx, y + dy, h * 0.78, r * 0.75, face],
                    [x + 1.3 * dx, y + 1.3 * dy, h, r * 0.038, tip]
                ],
                6,
                [x, y],
                a
            );
        }
        crown(x: number, y: number, z: number, r: number, root: XY, tint: number, turn: number): void {
            this.loft(
                [
                    [x, y, z - r * 0.5, 0.44 * r, 0x274c3e],
                    [x, y, z, r, tint],
                    [x - r * 0.13, y, z + r * 0.42, 0.71 * r, tint],
                    [x - r * 0.2, y, z + r * 0.61, 0.28 * r, tint]
                ],
                6,
                root,
                turn,
                0.91
            );
        }
        elder(x: number, y: number, r: number, seed: number, magic: boolean): void {
            const random = mulberry32(seed),
                root: XY = [x, y],
                h = r * (1.38 + 0.77 * random());
            const bark = magic ? 0x584444 : 0x654632;
            const leaves = magic ? [0x317761, 0x3a8a76, 0x72ae79, 0x549774] : [0x3d6543, 0x4b7440, 0x749445, 0x607f41];
            this.loft(
                [
                    [x, y, -0.26 * r, 0.28 * r, bark],
                    [x, y, 0.31 * r, 0.147 * r, bark],
                    [x, y, h, 0.081 * r, bark]
                ],
                7,
                root
            );
            for (let i = 0; i < 5; i++) {
                const a = (tau * i) / 5 + seed,
                    dx = r * cos(a),
                    dy = r * sin(a);
                this.loft(
                    [
                        [x + 0.46 * dx, y + 0.46 * dy, -0.07 * r, 0.096 * r, bark],
                        [x + 0.12 * dx, y + 0.12 * dy, 0.31 * r, 0.083 * r, bark],
                        [x, y, 0.45 * h, 0.096 * r, bark],
                        [x + 0.56 * dx, y + 0.56 * dy, h * 0.92, 0.048 * r, bark]
                    ],
                    4,
                    root,
                    a
                );
                this.crown(
                    x + 0.5 * dx,
                    y + 0.5 * dy,
                    h * (0.85 + random() * 0.17),
                    r * (0.45 + 0.16 * random()),
                    root,
                    leaves[i % 4],
                    a
                );
            }
            this.crown(x, y, h + 0.27 * r, r * 0.73, root, leaves[2], seed);
        }
    }

    // The 2D plan owns every footprint and the curvature of the galleries.
    function hollowTown(m: Relief, plan: HollowPlan): void {
        const wood = 0x845139,
            gold = 0xe1ac63,
            deck = 0xbf905e;
        const roofs = [0x35978c, 0x536eaa, 0x916caa, 0x61996e];
        const bed = ([x, y]: XY) => 5 + Math.max(0, Math.hypot(x, y) - 210) * 0.028;
        function pier(pos: XY, z: number, width: number, top = gold): void {
            const [x, y] = pos;
            m.loft(
                [
                    [x, y, -1, width, wood],
                    [x, y, z - 0.8, width * 0.89, wood],
                    [x, y, z, width, top]
                ],
                6,
                pos
            );
        }

        // Each cross section shares both inner and outer edges with the next.
        function walk(
            path: (t: number) => XY,
            n: number,
            w: number,
            rise?: (t: number) => number,
            closed = false
        ): void {
            let last: number[] = [];
            const bridge = !!rise,
                wide = w >= 9;
            for (let i = 0; i <= n; i++) {
                const t = i / n,
                    pos = path(t),
                    [x, y] = pos;
                const a = path(Math.max(0, t - 0.002)),
                    b = path(Math.min(1, t + 0.002));
                const angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
                const z = rise ? rise(t) : bed(pos) + (closed ? 0.84 : wide ? 0.32 : 0);
                const point = (d: number, h: number, c: number) =>
                    m.point(x - d * sin(angle), y + d * cos(angle), z + h, c, pos);
                const edge = w * 0.5,
                    lip = bridge ? 2.8 : 0.2;
                const plank = i % 2 === 0 ? deck : 0xd2a872;
                const row = [
                    point(-edge, -2.2, wood),
                    point(-edge, lip, gold),
                    point(1 - edge, lip, 0xffdc98),
                    point(1 - edge, 0, plank),
                    point(edge - 1, 0, plank),
                    point(edge - 1, lip, 0xffdc98),
                    point(edge, lip, gold),
                    point(edge, -2.2, wood)
                ];
                if (i)
                    for (let j = 0; j < row.length; j++) {
                        const k = (j + 1) % row.length;
                        m.quad(last[j], last[k], row[k], row[j]);
                    }
                if (bridge ? i % 3 === 0 : wide ? i % 4 === 0 : i === 1) {
                    if (bridge) {
                        for (const side of [-1, 1])
                            pier(
                                [x - side * (edge - 0.5) * sin(angle), y + side * (edge - 0.5) * cos(angle)],
                                z + 4,
                                1.12
                            );
                    } else pier(pos, z - 0.4, w * 0.29);
                }
                last = row;
            }
        }
        const { at, ring } = plan;
        for (const r of ring) walk((t) => at(t * tau, r), 192, r === ring[0] ? 17 : 12, undefined, true);
        for (const a of plan.spokes) walk((t) => at(a, mix(ring[0], ring[3], t)), 24, 14);
        for (const { start, end, width } of plan.walks)
            walk((t) => [mix(start[0], end[0], t), mix(start[1], end[1], t)], 2, width + 1);
        for (const { a, pos, target, w } of plan.gates)
            walk((t) => [mix(target[0], pos[0] + 95 * cos(a), t), mix(target[1], pos[1] + 95 * sin(a), t)], 10, w);
        for (const { a } of plan.bridges)
            walk(
                (t) => at(a, 72 + 138 * t),
                24,
                17,
                (t) => mix(12, 5.5, t) + 10 * sin(t * Math.PI)
            );
        for (const { a, pos } of plan.docks) {
            walk(
                (t) => at(a, 160 + 50 * t),
                9,
                9,
                () => 5.45
            );
            pier(pos, 5.85, 8, deck);
        }
        // Gilded edge around the scalloped island, with a single solid timber floor.
        const centre = m.point(0, 0, 12, 0xd5b887);
        let prev: number[] = [];
        for (let j = 0; j <= 128; j++) {
            const [x, y] = plan.shore((j * tau) / 128);
            const row = [m.point(0.96 * x, 0.96 * y, -2, wood), m.point(x, y, 9, wood), m.point(x, y, 12, gold)];
            if (j) {
                m.quad(prev[0], row[0], row[1], prev[1]);
                m.quad(prev[1], row[1], row[2], prev[2]);
                m.ids.push(prev[2], row[2], centre);
            }
            prev = row;
        }

        // Small houses have a gallery between storeys and a flared leaf roof.
        for (const { x, y, size: r, a, floors, tint, style } of plan.houses) {
            const root: XY = [x, y],
                z = bed(root) + 0.4,
                h = 5.9 * floors,
                color = roofs[tint];
            const rows: Ring[] = [
                [x, y, -1, r * 0.79, wood],
                [x, y, z - 1, r, wood],
                [x, y, z, r, gold]
            ];
            for (let f = 0; f < floors; f++) {
                const floor = z + 5.9 * f;
                rows.push(
                    [x, y, floor, r * 0.73, wood],
                    [x, y, floor + 1.5, r * 0.73, 0xf4da9a],
                    [x, y, floor + 4.7, r * 0.73, 0xffe5a8],
                    [x, y, floor + 5.9, r * 0.83, wood]
                );
            }
            const top = z + h,
                slope = (0.8 + 0.14 * style) * r;
            rows.push(
                [x, y, top, r * 1.09, gold],
                [x, y, top + 1.3, r * 1.09, color],
                [x, y, top + slope * 0.39, r * (style === 0 ? 0.93 : 0.62), color],
                [x, y, top + slope, r * (style === 2 ? 0.35 : 0.14), color],
                [x, y, top + slope + 2, 0.4, gold]
            );
            m.loft(rows, 8, root, a + style * 0.23);
            for (let j = 0; j < 8; j++) {
                const b = a + style * 0.23 + (j * tau) / 8,
                    u = x + 0.73 * r * cos(b),
                    v = y + 0.73 * r * sin(b);
                m.loft(
                    [
                        [u, v, z, 0.66, wood],
                        [u, v, top, 0.56, wood]
                    ],
                    4,
                    root,
                    b
                );
            }
        }

        // The ridge and the two valleys of each petal are separate folded faces.
        function hall(
            x: number,
            y: number,
            z: number,
            r: number,
            turn: number,
            n: number,
            tint: number,
            main = false
        ): void {
            const base: XY = [x, y],
                paint = roofs[tint],
                h = r * (main ? 0.7 : 1.1);
            m.loft(
                [
                    [x, y, z, r, wood],
                    [x, y, z + 0.12 * r, r, gold],
                    [x, y, z + 0.17 * r, 0.67 * r, wood],
                    [x, y, z + h * 0.34, 0.67 * r, 0x957353],
                    [x, y, z + h * 0.38, 0.7 * r, gold],
                    [x, y, z + h * 0.4, 0.67 * r, 0x28575e],
                    [x, y, z + h * 0.77, 0.67 * r, 0x68bcb3],
                    [x, y, z + h * 0.81, 0.7 * r, gold],
                    [x, y, z + h, 0.7 * r, wood]
                ],
                n * 2,
                base,
                turn
            );
            for (let i = 0; i < n; i++) {
                const a = turn + (tau * i) / n,
                    u = x + 0.83 * r * cos(a),
                    v = y + 0.83 * r * sin(a);
                if (main) {
                    const p = x + 0.676 * r * cos(a),
                        q = y + 0.676 * r * sin(a);
                    m.loft(
                        [
                            [p, q, z + 9, 0.026 * r, wood],
                            [p, q, z + h, 0.026 * r, gold]
                        ],
                        5,
                        base,
                        a
                    );
                    const b = a + Math.PI / n,
                        sx = x + 0.87 * r * cos(b),
                        sy = y + 0.87 * r * sin(b);
                    m.loft(
                        [
                            [sx, sy, z + h * 0.61, 1.3, wood],
                            [sx, sy, z + h * 0.69, 2.3, 0xffd581],
                            [sx, sy, z + h * 0.79, 2.3, 0xffec9d],
                            [sx, sy, z + h * 0.84, 1.1, wood],
                            [sx, sy, z + h, 0.44, gold]
                        ],
                        6,
                        base,
                        b
                    );
                }
                m.loft(
                    [
                        [u, v, z, 0.072 * r, gold],
                        [u, v, z + 0.19 * r, 0.045 * r, wood],
                        [u, v, z + h, 0.045 * r, gold]
                    ],
                    6,
                    base,
                    a
                );
            }
            let top = z + h;
            for (let layer = 0; layer < (main ? 2 : 1); layer++) {
                const radius = layer ? r * 0.64 : r;
                const eave = top;
                top += radius * 0.59;
                m.loft(
                    [
                        [x, y, eave - radius * 0.1, 0.84 * radius, wood],
                        [x, y, eave, 0.84 * radius, gold],
                        [x, y, top, 0.29 * radius, paint]
                    ],
                    n,
                    base,
                    turn + (tau * (layer + 0.5)) / (2 * n)
                );
                for (let j = 0; j < n; j++) {
                    const a = turn + (tau * (j + layer * 0.5)) / n;
                    const tip = (length: number, offset: number, height: number, color: number) =>
                        m.point(
                            x + radius * length * cos(a + offset),
                            y + radius * length * sin(a + offset),
                            eave + radius * height,
                            color,
                            base
                        );
                    const end = tip(1.18, 0, 0.215, paint),
                        apex = tip(0.12, 0, 0.77, paint);
                    for (const side of [-1, 1]) {
                        const valley = tip(0.88, (side * Math.PI) / n, 0.016, paint),
                            mid = tip(0.58, (side * Math.PI) / n, 0.32, paint);
                        const edge = tip(0.88, (side * Math.PI) / n, -0.034, gold);
                        const ridge = tip(0.65, side * 0.037, 0.36, paint),
                            peak = tip(0.65, 0, 0.37, 0xffe39d);
                        m.quad(end, valley, mid, ridge);
                        m.ids.push(ridge, mid, apex, apex, peak, ridge, end, ridge, peak, end, edge, valley);
                    }
                }
            }
            m.loft(
                [
                    [x, y, top, 0.29 * r, gold],
                    [x, y, top + 0.09 * r, 0.27 * r, gold],
                    [x, y, top + 0.12 * r, 0.21 * r, 0x207f83],
                    [x, y, top + 0.37 * r, 0.13 * r, 0x6be8cb],
                    [x, y, top + 0.49 * r, 0.045 * r, gold],
                    [x, y, top + 0.64 * r, 0.005 * r, gold]
                ],
                10,
                base
            );
        }
        hall(0, 0, 12, 55, -0.26, 10, 1, true);
        for (let i = 0; i < 8; i++) {
            const a = ((i + 0.46) * tau) / 8;
            hall(71 * cos(a), 71 * sin(a), 12, 8.8, a, 5, 0);
        }
        for (const { x, y, size: r, a, role } of plan.buildings) {
            const z = bed([x, y]) + 0.55;
            pier([x, y], z, r * 1.1, deck);
            if (role === 1 || role === 6) {
                hall(x, y, z, r * 0.34, a, 6, role === 1 ? 1 : 3);
                for (const side of [-1, 1])
                    for (let i = -2; i <= 2; i++) {
                        const u = i * r * 0.316,
                            v = side * r * (0.56 - 0.048 * i * i),
                            X = x - u * sin(a) - v * cos(a),
                            Y = y + u * cos(a) - v * sin(a);
                        if (role === 6) m.crown(X, Y, z + 4, 4, [x, y], 0x83ac56, a);
                        else
                            m.loft(
                                [
                                    [X, Y, z, 3.9, wood],
                                    [X, Y, z + 5, 3.9, deck],
                                    [X, Y, z + 5, 5.5, side > 0 ? 0x328385 : 0xae594d],
                                    [X, Y, z + 8, 1.2, gold]
                                ],
                                4,
                                [x, y],
                                a + Math.PI / 4
                            );
                    }
            } else {
                const wings = role === 0 ? 4 : role === 3 ? 3 : role === 7 ? 1 : 2;
                const tint = [0, 1, 2, 1, 3, 0, 2, 2][role];
                hall(x, y, z, r * (wings === 1 ? 0.79 : 0.66), a, 5 + (role % 4), tint);
                for (let j = 0; j < wings; j++) {
                    const b = a + Math.PI / 2 + (j * tau) / wings + (wings === 4 ? Math.PI / 4 : 0);
                    hall(x + r * 0.815 * cos(b), y + r * 0.815 * sin(b), z, r * 0.248, b, 5, tint);
                }
            }
        }
        const leaves = [0x699d51, 0xdb86aa, 0x449a87, 0xa189ce];
        for (const [x, y, r, t, a] of plan.trees) {
            // The bark surrounds the outer planting belt in the cutaway.
            if (Math.hypot(x, y) > 546) continue;
            const pos: XY = [x, y],
                h = r * 1.8;
            m.loft(
                [
                    [x, y, -1, r * 0.16, wood],
                    [x, y, h, r * 0.098, wood]
                ],
                5,
                pos
            );
            m.crown(x, y, h, r, pos, leaves[t], a);
            m.crown(x - 0.22 * r, y, h + 0.38 * r, r * 0.68, pos, leaves[t] + 0x161205, a + 0.4);
        }
    }

    type BoughPoint = [x: number, y: number, z: number, radius: number];

    // Sweep a fluted cross section along each fork. Adjacent sections share
    // vertices, so the grain follows the bend all the way into the branches.
    function bough(m: Relief, root: XY, path: BoughPoint[], n: number, twist: number) {
        // Resin follows a few of the bark ridges. Each sap line shares the
        // branch's sampled cross-sections and tapers back into the wood.
        const seams: Ring[][] = Array.from({ length: Math.floor(n / 18) }, () => []);
        const phase = Math.atan2(path[path.length - 1][1] - path[0][1], path[path.length - 1][0] - path[0][0]);
        for (const [i, [x, y, z, r]] of path.entries()) {
            const q = path[Math.max(0, i - 1)],
                p = path[Math.min(path.length - 1, i + 1)];
            const dx = p[0] - q[0],
                dy = p[1] - q[1],
                dz = p[2] - q[2];
            // Project a transverse vector onto the plane normal to the tangent.
            const len = Math.hypot(dx, dy, dz) || 1,
                u = dx / len,
                v = dy / len,
                w = dz / len;
            const a = phase + (twist * i) / path.length;
            let vx = -w * cos(a),
                vy = -w * sin(a),
                vz = u * cos(a) + v * sin(a);
            let vLen = Math.hypot(vx, vy, vz);
            if (vLen < 1e-5) {
                vx = -v;
                vy = u;
                vz = 0;
                vLen = Math.hypot(vx, vy, vz) || 1;
            }
            const factor = 1 / vLen;
            const ex = vx * factor,
                ey = vy * factor,
                ez = vz * factor;
            const first = m.verts.length / 7;
            for (let j = 0; j < n; j++) {
                const t = (tau * j) / n;
                const groove = sin(7 * t + 0.3 * i) + 0.62 * cos(15 * t + twist) + 0.35 * sin(31 * t + i * 0.5);
                const radius = r * (1 + 0.084 * groove + 0.07 * cos(t * 3 + 0.31 * i));
                const b = radius * cos(t),
                    c = radius * sin(t);
                const tint = groove < -0.8 ? 0x392c34 : groove < 0.08 ? 0x563936 : groove < 0.9 ? 0x76503d : 0x946948;
                const X = x + b * ex + c * (v * ez - w * ey),
                    Y = y + b * ey + c * (w * ex - u * ez),
                    Z = z + b * ez + c * (u * ey - v * ex);
                m.point(X, Y, Z, tint, root);
                if (j % 18 === 4) {
                    const f = i / (path.length - 1);
                    const width = (r * 0.019 + 1.6) * sin(f * Math.PI) + 0.12;
                    seams[Math.floor(j / 18)]?.push([X, Y, Z, width, f < 0.35 ? -0xda823e : -0xffdb83]);
                }
                if (i) {
                    const k = (j + 1) % n;
                    m.quad(first - n + j, first - n + k, first + k, first + j);
                }
            }
        }
        for (const vein of seams) m.loft(vein, 5, root, phase);
    }

    // A paired, folded blade. Keeping the ridge separate from the face makes
    // the amber midrib readable while the two sides catch light independently.
    function blade(
        m: Relief,
        root: XY,
        x: number,
        y: number,
        z: number,
        a: number,
        span: number,
        rise: number,
        tint: number,
        vein = false
    ) {
        const u = cos(a),
            v = sin(a);
        const node = (f: number, w: number, h: number, color: number) =>
            m.point(x + span * (u * f - v * w), y + span * (v * f + u * w), z + rise * f + span * h, color, root);
        const start = node(0, 0, 0, 0x17565a),
            ridge = node(0.52, 0, 0.18, tint),
            tip = node(1, 0, 0, tint);
        for (const sign of [-1, 1]) {
            const edge = node(0.39, sign * 0.29, 0.05, sign < 0 ? tint : 0x287770);
            const point = node(0.76, sign * 0.16, 0.04, tint);
            m.ids.push(start, edge, ridge, ridge, edge, point, point, tip, ridge);
        }
        if (vein) {
            const p = node(0.01, 0, 0.012, -0xe39e40),
                q = node(0.52, -0.041, 0.19, -0xffeb93),
                r = node(0.52, 0.041, 0.19, -0xffdd70),
                t = node(0.96, 0, 0.022, -0xffefac);
            m.ids.push(p, q, r, q, r, t);
        }
    }

    // Strands hang in groups, with long golden seed pods below the shorter leaves.
    function tendril(m: Relief, root: XY, x: number, y: number, z: number, a: number, length: number, pod: boolean) {
        const width = Math.min(8, length * 0.029);
        const line: Ring[] = [];
        const steps = length < 180 ? 4 : 6;
        for (let j = 0; j <= steps; j++) {
            const f = j / steps;
            const p = x + width * f * 2.8 * sin(f * 4 + a),
                q = y + width * f * 2.3 * cos(f * 5 - a);
            const h = z - f * length;
            line.push([p, q, h, width * (1 - 0.65 * f), f < 0.5 ? 0x184e53 : 0x498c79]);
            if (j > 1 && j < steps)
                blade(m, root, p, q, h, a + j * 2.4, width * (6.6 - 0.5 * j), -length * 0.18, 0x7cc29a);
        }
        m.loft(line, 4, root, a);
        if (!pod) return;
        const [p, q, h] = line[steps];
        m.loft(
            [
                [p, q, h, width, 0x9e6229],
                [p, q, h - width * 4, width * 2.3, -0xffcd63],
                [p, q, h - width * 7, width * 1.6, -0xffefa7],
                [p, q, h - width * 11, width * 0.12, -0xeda844]
            ],
            5,
            root,
            a
        );
    }

    // Both the intact crown and the open canopy around the hollow use the same
    // overlapping fans. The underside stays dark against the brightly lit shoots.
    function canopyFan(
        m: Relief,
        root: XY,
        x: number,
        y: number,
        z: number,
        r: number,
        a: number,
        rand: () => number,
        hollow = false
    ) {
        const tone = rand();
        const light = tone < 0.38 ? 0x5eb59c : tone < 0.8 ? 0x65ac84 : 0x91be75;
        const mid = tone < 0.38 ? 0x177567 : tone < 0.8 ? 0x277556 : 0x478258;
        const moss = tone < 0.38 ? 0x18575c : 0x1b6554;
        const shade = 0x163d47;
        const u = cos(a),
            v = sin(a);
        m.loft(
            [
                [x, y, z - r * 0.44, r * 0.23, shade],
                [x, y, z - r * 0.13, r * 0.82, moss],
                [x + u * r * 0.07, y + v * r * 0.07, z + r * 0.11, r * 0.99, mid],
                [x - u * r * 0.04, y - v * r * 0.04, z + r * 0.34, r * 0.61, light]
            ],
            9,
            root,
            a,
            0.91
        );
        const count = hollow ? 9 : 19;
        for (let i = 0; i < count; i++) {
            const t = a + i * 2.4,
                spread = Math.sqrt(i / (count - 1));
            const d = r * spread,
                p = x + d * cos(t),
                q = y + d * 0.9 * sin(t);
            const h = z + r * (0.38 - 0.39 * spread ** 2 + 0.16 * (rand() - 0.5));
            const s = r * (0.23 + rand() * 0.19);
            const sun = spread * (0.76 * cos(t) + 0.5 * sin(t)) < 0.28;
            const top = sun ? light : mid;
            m.loft(
                [
                    [p, q, h - s * 0.63, 0.3 * s, shade],
                    [p, q, h - s * 0.21, 0.86 * s, sun ? mid : moss],
                    [p + s * 0.11 * cos(t), q + s * 0.11 * sin(t), h + s * 0.21, s, sun ? light : mid],
                    [p, q, h + s * 0.51, 0.53 * s, top]
                ],
                6,
                root,
                t,
                0.87
            );
            const gold = rand() < 0.09;
            for (let k = -1; k <= 1; k++) {
                const tint = gold ? (k === 0 ? 0xffdb76 : 0xe6a548) : k === 0 && sun ? 0x92cb91 : top;
                blade(
                    m,
                    root,
                    p,
                    q,
                    h + s * 0.29,
                    t + k * 0.57,
                    s * (k ? 1.03 : 1.38),
                    s * (0.19 + rand() * 0.32),
                    tint,
                    gold && !k
                );
            }
        }
        if (rand() < 0.28) return;
        const side = a + rand() - 0.5,
            l = 0.88 + rand() * 0.54;
        for (let j = -2; j <= 2; j++) {
            const t = side + 0.17 * j;
            const length = r * (l + 0.49 * rand() - Math.abs(j) * 0.28);
            tendril(
                m,
                root,
                x + r * 0.78 * cos(t),
                y + r * 0.71 * sin(t),
                z,
                t,
                hollow ? Math.min(length, z * 0.56) : length,
                j === 0 || (j === 2 && rand() < 0.58)
            );
        }
    }

    function treeCanopy(m: Relief, stem: Stem, form: number) {
        const crown = LandmarkKits.treeCrown(form);
        const { cx, cy, squeeze, seed } = stem,
            root: XY = [cx, cy],
            rand = mulberry32(seed);
        const phase = tau * rand();
        const at = (a: number, d: number, z: number, w: number): BoughPoint => [
            cx + cos(a) * d * squeeze,
            cy + sin(a) * d,
            z,
            w
        ];
        // Wind bends the leader twice. Branches grow out of its actual joints.
        const trunk = [
            at(phase, 0, -106, 730),
            at(phase, 18, 96, 575),
            at(phase + 0.25, 85, 287, 414),
            at(phase + 0.41, 115, 490, 339),
            at(phase + 0.63, 33, 687, 277),
            at(phase + 0.14, -117, 911, 237),
            at(phase - 0.27, -134, 1110, 184),
            at(phase - 0.38, -44, 1315, 128),
            at(phase - 0.27, 128, 1570, 83),
            at(phase + 0.23, 202, 1791, 37)
        ];
        bough(m, root, trunk, 96, 1.17);
        for (let i = 0; i < 11; i++) {
            const tier = i % 4;
            const a = phase + 2.4 * i + 0.31 * rand();
            const reach = LandmarkTerrain.branchReach(crown === 'spire', tier, rand());
            const turn = (i % 2 ? 1 : -1) * (0.25 + 0.42 * rand());
            const join = trunk[3 + tier],
                h = join[2] + rand() * 139;
            const fork = at(a + turn * 0.32, reach * 0.59, h + 392, 93);
            const tip = at(a + turn, reach, h + 744, 24);
            bough(
                m,
                root,
                [
                    [join[0], join[1], join[2], 184],
                    at(a, 267, h + 52, 161),
                    at(a - turn * 0.15, reach * 0.4, h + 225, 117),
                    fork,
                    at(a + turn * 0.83, reach * 0.78, h + 465, 69),
                    at(a + turn * 1.07, reach * 0.96, h + 592, 48),
                    tip
                ],
                18,
                0.39
            );
            for (const side of [-1, 0, 1]) {
                const t = a + turn + side * (0.28 + 0.08 * rand());
                const d = reach * (0.78 + rand() * 0.3);
                const end = side ? at(t, d, h + 565 + 145 * rand(), 19) : tip;
                if (side)
                    bough(
                        m,
                        root,
                        [
                            fork,
                            at(t - 0.19 * side, d * 0.76, h + 421, 67),
                            at(t + 0.042 * side, d * 0.96, h + 490, 41),
                            end
                        ],
                        10,
                        0.38
                    );
                const radius = side ? 242 + rand() * 89 : LandmarkTerrain.leafRadius(rand());
                canopyFan(m, root, end[0], end[1], end[2] + 54, radius, t, rand);
            }
        }
        const leader = trunk[9];
        for (let i = 0; i < 6; i++) {
            const a = phase + i * 2.4;
            const fork = crown === 'fork',
                spread = crown === 'broad';
            const branch = fork ? phase + (i % 2) * Math.PI + 0.28 * Math.sin(i) : a;
            const reach = fork ? 438 + 64 * i : i * (spread ? 129 : 87);
            const p = at(branch, reach, (spread ? 1720 : 1840) - i * (spread ? 19 : 29), 21);
            if (fork || i > 1) bough(m, root, [trunk[8], at(branch, reach * 0.59, 1602, 61), p], 9, 0.19);
            canopyFan(
                m,
                root,
                i || fork ? p[0] : leader[0],
                i || fork ? p[1] : leader[1],
                p[2] + 37,
                328 + 116 * rand(),
                a,
                rand
            );
        }
    }
    // Overlapping root flares lead into the surveyed ridges. The tip sinks
    // below the terrain and each side follows the ground independently.
    function treeRoots(m: Relief, stem: Stem, hollow: boolean) {
        const { cx, cy, squeeze, arms } = stem;
        for (const [j, arm] of arms.entries()) {
            const rand = mulberry32(stem.seed + j * 61);
            let prev: number[] = [];
            for (const [i, q] of arm.entries()) {
                const d = Math.hypot((q.x - cx) / squeeze, q.y - cy);
                if (hollow && d < 700) continue;
                const p = arm[Math.max(0, i - 2)],
                    r = arm[Math.min(i + 2, arm.length - 1)];
                const a = Math.atan2(r.y - p.y, r.x - p.x);
                const taper = Math.min(1, (arm.length - 1 - i) / 13);
                const baseJoin = hollow ? 0 : Math.max(0, 1 - i / 14) ** 2;
                const flare = Math.max(0, 1 - (d - 490) / 670) ** 2;
                const radius = (0.65 * q.w + 76 * flare) * Math.sqrt(taper) * (1 - 0.7 * baseJoin);
                const h = (q.w * (0.46 + 0.053 * sin(i * 0.34 + j)) + flare * (hollow ? 96 : 510)) * taper;
                const row: number[] = [];
                for (let k = 0; k <= 20; k++) {
                    const t = (Math.PI * k) / 20,
                        bark = 0.072 * sin(9 * t + 0.14 * i) + 0.042 * cos(13 * t - 0.13 * i);
                    const w = radius * ((1 + bark) * cos(t) + 0.058 * sin(i * 0.44 + j)),
                        z = h * sin(t) * (1 + bark) - 8;
                    const moss = sin(t * 8 + i * 0.38) + 0.52 * sin(i * 0.8 + j) > 1 && sin(t) < 0.79;
                    row.push(
                        m.point(
                            mix(q.x, cx, 0.76 * baseJoin) - w * sin(a),
                            mix(q.y, cy, 0.76 * baseJoin) + w * cos(a),
                            z,
                            moss ? 0x3d6450 : bark < -0.054 ? 0x432e35 : bark > 0.06 ? 0x8c5e42 : 0x664433
                        )
                    );
                    if (prev.length && k) m.quad(prev[k - 1], row[k - 1], row[k], prev[k]);
                }
                if (!hollow && i > 19 && i < arm.length - 9 && i % 11 === 0) {
                    const side = i % 2 ? 1 : -1;
                    const x = q.x - side * radius * 0.68 * sin(a),
                        y = q.y + side * radius * 0.68 * cos(a);
                    const angle = a + side * (0.31 + rand() * 0.31),
                        length = radius * (1.36 + 0.55 * rand());
                    const end = (t: number, z: number, w: number): BoughPoint => [
                        x + length * t * cos(angle - 0.23 * t * side),
                        y + length * t * sin(angle - 0.23 * t * side),
                        z,
                        w
                    ];
                    bough(
                        m,
                        [x, y],
                        [end(0, h * 0.55, 43), end(0.27, h * 0.28, 32), end(0.69, 1, 24), end(1, -35, 10)],
                        9,
                        0.47
                    );
                    for (let k = 0; k < 7; k++) {
                        const l = rand() * 0.64,
                            [u, v, z] = end(l, h * (0.56 - l * 0.78) + 24, 0);
                        m.crown(
                            u + 14 * cos(k),
                            v + 19 * sin(k),
                            z,
                            12 + rand() * 23,
                            [x, y],
                            k % 2 ? 0x428969 : 0x226454,
                            k
                        );
                    }
                }
                prev = row;
            }
        }
    }

    // A hollow coastal tree has a large, accessible interior. Lift the bark
    // over roads at the measured tree gates; keep foliage outside the hollow.
    function motherTree(m: Relief, stem: Stem, form:number,gates?: number[][]): void {
        const { cx, cy, squeeze, seed } = stem,
            random = mulberry32(seed);
        const n = 416,
            wood = 0x593b36;
        treeRoots(m, stem, !!gates);
        if (!gates) {
            treeCanopy(m,stem,form);
            return;
        }
        let last: number[] = [];
        for (let i = 0; i <= n; i++) {
            const a = (tau * i) / n,
                u = cos(a) * squeeze,
                v = sin(a);
            const edge = 830 + 20 * cos(9 * a) + 34 * sin(5 * a + 0.3) + 12 * sin(31 * a) + 7 * cos(43 * a + 2);
            const lip = 568 + 17 * sin(3 * a + 0.6) + 13 * sin(5 * a + 1.3);
            const h = 211 + 54 * sin(5 * a) + 52 * cos(7 * a) + 15 * sin(23 * a) + 15 * cos(71 * a);
            const bark = wood + (i % 5 === 0 ? 0x140d07 : 0);
            const portal = gates.some(([gx, gy, w]) => gx * u + gy * v > 0 && Math.abs(gx * v - gy * u) < w + 16);
            const bottom = portal ? 38 : -8;
            const section = [
                [lip, bottom, 0x362830],
                [lip + 12, h * 0.46, bark],
                [lip + 29, h * 0.83, i % 17 === 0 ? 0x48694d : 0x986143],
                [lip + 51, h, 0xc18e50],
                [edge - 101, h * 1.14, 0x91613d],
                [edge - 62, h * 0.6, bark],
                [edge, bottom, wood]
            ];
            const now = section.map(([r, z, tint]) => m.point(cx + r * u, cy + r * v, z, tint));
            if (i)
                for (let j = 0; j < now.length; j++) {
                    const k = (j + 1) % now.length;
                    m.quad(last[j], last[k], now[k], now[j]);
                }
            last = now;
            if (i % 17 === 4 && !portal && h > 134) {
                const d = lip - 12 - random() * 11;
                const top = h * 0.72;
                const x = cx + d * u,
                    y = cy + d * v;
                const anchor: XY = [x, y];
                // A spray of leaves grows out of the wall and carries a seed pod.
                for (let side = -1; side <= 1; side++) {
                    const b = a + side * 0.35;
                    const reach = Math.min((top - 45) / 1.32, top * (side ? 0.38 : 0.67));
                    blade(
                        m,
                        anchor,
                        x + 52 * u,
                        y + 52 * v,
                        top + 24,
                        b + Math.PI,
                        68,
                        -36,
                        side ? 0x48895c : 0x8fc383
                    );
                    tendril(m, anchor, x - 15 * side * v, y + 15 * side * u, top, b, reach, side === 0);
                }
            }
        }
        // Leave an oculus over the floor. The low fork sits on the outer rim,
        // then both arms lean outwards so they cannot cover the city centre.
        for (let i = 0; i < 18; i++) {
            const a = (tau * (i + random() * 0.63)) / 18;
            const root: XY = [cx + 682 * cos(a) * squeeze, cy + 682 * sin(a)];
            const at = (b: number, d: number, z: number, w: number): BoughPoint => [
                cx + d * cos(b) * squeeze,
                cy + d * sin(b),
                z,
                w
            ];
            const h = 183 + 162 * random(),
                spread = 1047 + 338 * random();
            const direction = i % 2 ? 1 : -1;
            const fork = at(a - 0.033 * direction, 856, h * 0.67, 65);
            bough(
                m,
                root,
                [
                    at(a, 690, 121, 61),
                    at(a, 761, h * 0.32 + 68, 64),
                    fork,
                    at(a + 0.084 * direction, spread * 0.84, h * 0.81, 45),
                    at(a + 0.159 * direction, spread, h + 38, 22)
                ],
                11,
                0.32
            );
            for (const side of [-1, 1]) {
                const t = a + 0.159 * side * direction;
                const end = at(t, side > 0 ? spread : 998, side > 0 ? h + 38 : h * 0.87, 25);
                if (side < 0) bough(m, root, [fork, at(a, 915, h * 0.8, 44), end], 8, 0.23);
                canopyFan(m, root, end[0], end[1], end[2] + 35, side > 0 ? 255 : 183, t, random, true);
            }
        }
    }

    type Drop = NonNullable<Survey['waterfall']>;
    // The surveyed profiles run along the river. Positive transverse distance
    // is to the left, opposite the cross axis in shapeSiteLand.
    function cascadeGeometry(m: Relief, fall: Drop, reverse: boolean) {
        const { x, y, width, profile, heading } = fall,
            u = cos(heading),
            v = sin(heading);
        const rand = mulberry32(Math.round(width * 176));
        const lip = (d: number) => -16 * Math.exp(-((d / 79) ** 2)) - 6 * sin(d / 36) - 3 * sin(d / 17);
        const at = (s: number, d: number): XY => [x + s * u + d * v, y + s * v - d * u];
        const verts: number[] = [],
            ids: number[] = [];
        const quad = (a: number, b: number, c: number, d: number) => ids.push(a, b, c, a, c, d);
        const columns = Math.min(176, Math.max(38, Math.ceil(width / 1.83)));
        const splits = [
            [0.035, 0.055],
            [0.215 + rand() * 0.064, 0.048],
            [0.621 + rand() * 0.06, 0.071],
            [0.863, 0.027],
            [0.985, 0.05]
        ];
        const current = (f: number) => {
            let q = 0.93 + 0.06 * cos(f * 34) + 0.09 * sin(f * 76);
            for (const [a, r] of splits) q -= 1.01 * Math.exp(-(((f - a) / r) ** 2));
            return Math.min(1, Math.max(0, q));
        };
        // One connected skin from the headwater through the plunge pool.
        // Collapse the projection where a measured cross-section runs dry.
        let prev = -1;
        for (const [s, l, r] of profile) {
            if (r - l < 3) {
                prev = -1;
                continue;
            }
            const row = verts.length / 8;
            for (let i = 0; i <= columns; i++) {
                const f = i / columns,
                    d = mix(l, r, f),
                    [px, py] = at(s, d);
                const edge = Math.min(f, 1 - f) * (r - l);
                const rate = current(f) * Math.min(1, edge / 10);
                const t = (s - lip(d) + 12) / 60;
                verts.push(px, py, 0.19, 0, d + width * 0.5, t, rate, edge);
                if (i && prev >= 0) quad(prev + i - 1, prev + i, row + i, row + i - 1);
            }
            prev = row;
        }
        // Meter-sized UV patches. Mist and droplets face the camera, while
        // eddies are tangent to the water, independently of the viewing angle.
        function patch(kind: number, s: number, d: number, z: number, w: number, h: number) {
            const [px, py] = at(s, d),
                start = verts.length / 8;
            const seed = rand() * 11;
            for (const [a, b] of [
                [-1, -1],
                [1, -1],
                [1, 1],
                [-1, 1]
            ]) {
                const dx = kind === 2 ? w * a : 0,
                    dy = kind === 2 ? h * b : 0;
                verts.push(px + dx * v + dy * u, py - dx * u + dy * v, z, kind, a, b, kind === 2 ? seed : w, h);
            }
            quad(start, start + 1, start + 2, start + 3);
        }
        const span = (s: number) => {
            if (profile.length < 2) return profile[0] ?? [0, -10, 10];
            const step = profile[1][0] - profile[0][0];
            if (!(Math.abs(step) > 1e-6)) return profile[0];
            const i = Math.max(
                0,
                Math.min(profile.length - 1, Math.round((s - profile[0][0]) / step))
            );
            return profile[i];
        };
        // Split the sheet around groups of ledges rather than laying one
        // uniform bright strip over the entire upstream lip.
        function ledge(s: number, d: number, w: number, h: number) {
            const anchor = at(s, d),
                start = m.verts.length / 7;
            const rock = rand() < 0.5 ? 0x746751 : 0x6b5b49;
            const toe = 0.27 + 0.24 * rand();
            for (let j = 0; j < 7; j++) {
                const theta = (tau * j) / 7,
                    reach = w * (0.75 + 0.36 * rand());
                const ds = reach * toe * cos(theta),
                    dd = reach * sin(theta);
                const low = at(s + ds, d + dd);
                const mid = at(s + ds * 0.92, d + dd * 0.94);
                const high = at(s + ds * 0.73, d + dd * 0.75);
                m.point(...low, -3, 0x383335);
                m.point(...mid, h * 0.46, 0x554b43, anchor, 0.8);
                m.point(...high, h * (0.72 + 0.21 * sin(theta) + 0.12 * rand()), rock, anchor, 0.95);
                const a = start + 3 * j,
                    b = start + 3 * ((j + 1) % 7);
                m.quad(a, b, b + 1, a + 1);
                m.quad(a + 1, b + 1, b + 2, a + 2);
            }
            const centre = m.point(...anchor, h, rand() < 0.17 ? 0x758050 : 0x9a8869);
            for (let j = 0; j < 7; j++) m.ids.push(centre, start + 3 * j + 2, start + 3 * ((j + 1) % 7) + 2);
        }
        for (const [f, breadth] of splits) {
            const [, l, r] = span(-13);
            const d = mix(l, r, f),
                radius = Math.min(13, width * breadth);
            for (let j = 0; j < 9; j++) {
                const dr = (rand() - 0.5) * radius * 1.92,
                    q = d + dr;
                const s = lip(q) - 15 + rand() * 7;
                const k = radius * (0.34 + rand() * 0.66),
                    h = k * (0.42 + rand() * 0.54);
                ledge(s, q, k, h);
                if (j < 5) ledge(s - 14 * rand(), q + (rand() - 0.5) * radius, k * 0.51, h * 0.54);
            }
            // A single fluted spur connects the outcrops to the ledge.
            // Its submerged heel narrows where the falling water rejoins.
            const length = 6 + rand() * 9 + (f < 0.09 || f > 0.94 ? 6 : 0),
                rib = radius * (0.76 + 0.42 * rand());
            let last = -1;
            for (let j = 0; j <= 17; j++) {
                const t = j / 17,
                    q = d + rib * 0.24 * sin(t * 5 + f * 27),
                    s = lip(d) - 13 + t * length;
                const w = rib * (1 - t ** 5) * (0.87 + 0.3 * rand()),
                    h = 8 + rand() * 4 - 18 * t ** 7;
                const start = m.verts.length / 7;
                for (const [dx, z, rgb] of [
                    [-1, -2, 0x373333],
                    [-0.69, h * 0.69, 0x504b40],
                    [-0.21, h, 0x6d6252],
                    [0.28, h * 0.88, 0x66594a],
                    [0.72, h * 0.56, 0x4e4841],
                    [1, -2, 0x393839]
                ]) {
                    m.point(...at(s, q + dx * w), z, rgb);
                }
                if (j) for (let k = 1; k < 6; k++) m.quad(last + k - 1, last + k, start + k, start + k - 1);
                last = start;
            }
            if (f < 0.1 || f > 0.84) {
                for (let k = 0; k < 9; k++) {
                    const q = d + 0.94 * radius * (rand() - 0.5);
                    ledge(lip(q) + 48 + rand() * 21, q, radius * (0.32 + rand() * 0.52), 2 + rand() * 6);
                }
            }
        }
        for (let i = 0; i < 28; i++) {
            const f = rand(),
                [, l, r] = span(71),
                d = mix(l, r, f);
            const s = lip(d) + 66 + rand() * 44,
                rad = 8 + rand() * 22;
            if (Math.min(d - l, r - d) > rad) patch(2, s, d, 0.39, rad, rad * (0.62 + rand() * 0.4));
        }
        // The centre of each plume follows the actual foot of a high-flow
        // channel. Its height and extent vary with its discharge.
        const blasts = Math.min(90, Math.ceil(width * 0.32));
        for (let i = 0; i < blasts; i++) {
            const f = rand(),
                p = current(f);
            if (p < 0.13) continue;
            const [, l, r] = span(51),
                d = mix(l, r, f),
                s = lip(d) + 50 + rand() * 12;
            const size = (6 + rand() * 22) * (0.38 + 0.62 * p);
            patch(1, s, d, size * 0.46, size * 1.21, size * 1.04);
            patch(1, s + rand() * 13, d + rand() * 7, size * 0.14, size * 0.91, size * 0.46);
            if (i % 3 === 0) patch(1, s + 9, d, Math.min(33, size * 1.35), size * 1.67, size * 2.48);
            for (let j = 0; j < 13; j++) {
                const t = rand(),
                    dz = 4 * t * (1 - t) * size * (0.38 + rand() * 0.56),
                    radius = 0.21 + rand() ** 3 * 0.72;
                patch(3, s + t * 18, d + (rand() - 0.5) * 14, dz, radius, radius * 1.34);
            }
            if (reverse)
                for (let j = 0; j < 6; j++) {
                    const h = rand() * 146,
                        radius = 0.36 + rand() * 0.87;
                    patch(3, s - 6 + sin(h * 0.1) * 4, d + cos(h * 0.12) * 5, 18 + h, radius, radius * 2.31);
                }
        }
        return { verts: new Float32Array(verts), ids: new Uint16Array(ids) };
    }

    const cascadeVertex = `#version 300 es
precision highp float;
${cityProjectionGLSL}
layout(location=0) in vec4 point;
layout(location=1) in vec4 shape;
uniform vec2 along;
out vec4 chart;
flat out float kind;
void main(){
    kind=point.w;
    chart=shape;
    vec2 xy=point.xy;
    float bed=cityGround(xy),z=bed+point.z;
    if(kind==0.){
        float t=clamp(shape.y,0.,1.);
        float head=cityGround(xy-60.*along*t);
        float foot=cityGround(xy+60.*along*(1.-t));
        // Depart the lip almost horizontally, then accelerate under gravity.
        // In narrow side channels the film stays close to the rock face.
        float body=clamp(shape.z*(.9+.12*sin(shape.x*.27+t)),0.,1.);
        z+=max(0.,mix(head,foot,t*t)-bed)*body;
        z+=2.96*(1.-smoothstep(.12,.39,abs(shape.y-.11)))*smoothstep(0.,6.,shape.w);
        z+=sin(t*3.14159265)*body*(1.34+.44*cos(shape.x*.51+3.*t));
    }else if(kind!=2.){
        vec3 right=vec3(citySpin.x,-citySpin.y,0.);
        vec3 up=vec3(-citySpin.yx*citySpin.z,citySpin.w);
        vec3 offset=right*shape.x*shape.z+up*shape.y*shape.w;
        xy+=offset.xy;
        z+=offset.z;
        chart.zw=point.xy;
    }
    gl_Position=cityProject(vec3(xy,z));
}`;
    const cascadeFragment = `#version 300 es
precision highp float;
in vec4 chart;
flat in float kind;
out vec4 color;
float hash(vec2 p){
    vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
    a+=dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
}
float grain(vec2 p){
    vec2 q=floor(p),u=fract(p);
    u=u*u*(3.-2.*u);
    return mix(mix(hash(q),hash(q+vec2(1,0)),u.x),
               mix(hash(q+vec2(0,1)),hash(q+1.),u.x),u.y);
}
void main(){
    vec2 uv=chart.xy;
    if(kind!=0.){
        float r=length(uv);
        if(r>=1.)discard;
        if(kind==3.){
            color=vec4(.94,1.,.99,.81*(1.-smoothstep(.26,.99,r)));
        }else if(kind==1.){
            vec2 p=chart.zw*.47+uv*2.84;
            float density=grain(p)*.66+grain(p*2.65)*.34;
            float a=1.-smoothstep(.06,1.,r+.34*(density-.5));
            color=vec4(mix(vec3(.7,.88,.88),vec3(.99,1.,1.),density),a*.31);
        }else{
            vec2 p=uv*3.+chart.z;
            float d=r+.137*(grain(p)-.5)+.056*(grain(p*3.)-.5);
            float swirl=cos(23.*d+uv.x*4.+chart.z);
            float arc=smoothstep(.69,1.,swirl)*smoothstep(.41,.79,grain(p+2.));
            color=vec4(.79,.98,.96,arc*.43*smoothstep(.12,.44,d)*(1.-smoothstep(.73,1.,r)));
        }
        return;
    }
    float t=uv.y;
    float q=chart.z;
    // Slow broad variations describe the volume. Elongated foam flecks
    // appear intermittently within each wider, wind-sheared veil of water.
    vec2 p=vec2(uv.x,t);
    float eddy=grain(p*vec2(.085,3.1));
    float roll=grain(p*vec2(.18,6.3));
    float bend=(eddy-.5)*3.3+(roll-.5)*1.6;
    float across=p.x+bend;
    float large=grain(vec2(across*.103,t*1.75));
    float fine=grain(vec2(across*.37,t*4.1));
    float thread=grain(vec2(across*1.1,t*7.4));
    float moisture=.44*large+.36*fine+.2*thread;
    float depth=smoothstep(.01,.89,q+(large-.5)*.44);
    vec3 water=mix(vec3(.104,.327,.37),vec3(.204,.536,.58),depth);
    water=mix(water,vec3(.74,.912,.875),smoothstep(.32,.79,moisture));
    float breakup=t+.19*(eddy-.5)+.11*(fine-.5);
    float crest=1.-smoothstep(.018,.19,abs(breakup-.055));
    float lace=smoothstep(.59,.83,.53*fine+.28*thread+.19*roll);
    float plunge=smoothstep(.54,1.07,breakup+.26*(roll-.5));
    float glint=smoothstep(.54,.74,moisture+.14*crest);
    float vein=grain(vec2(across*2.44,t*17.32));
    float fleck=grain(vec2(across*1.4,t*57.3));
    float fresh=smoothstep(.57,.82,vein*.52+fleck*.31+roll*.17);
    float foam=clamp(.32*crest+.4*lace+.31*glint+.63*plunge+.24*fresh,0.,1.);
    foam+=.14*(fleck-.5)*smoothstep(.19,.84,t);
    water=mix(water,vec3(.947,.991,.96),foam);
    // Aerated water spreads into a milky turquoise fan downstream. Broad
    // cells give way to thin broken rims where the backwash meets the river.
    vec2 pool=vec2(p.x*.074,(t-1.)*4.65);
    float cell=grain(pool+.54*eddy);
    float ripple=grain(pool*2.2+.9*cell);
    float spray=grain(pool*5.7+ripple);
    float froth=.45*cell+.31*ripple+.24*spray;
    float reach=t-1.+(cell-.5)*.39+(ripple-.5)*.14;
    float white=1.-smoothstep(.09,.66,reach+(froth-.5)*.58);
    vec3 wash=mix(vec3(.235,.617,.68),vec3(.707,.909,.856),froth);
    float bubbles=1.-smoothstep(.014,.1,abs(froth-.57));
    wash=mix(wash,vec3(.942,.993,.961),max(white*.93,bubbles*(.31+.35*white)));
    float downstream=smoothstep(.9,1.19,breakup);
    water=mix(water,wash,downstream);
    float opacity=smoothstep(-.57,.035,breakup+.11*roll)*(1.-smoothstep(.18,1.37,reach));
    opacity*=smoothstep(0.,8.,chart.w)*mix(.68,.98,depth);
    color=vec4(water,opacity);
}`;

    class Cascade {
        private readonly shader: WebGLProgram;
        private readonly vao: WebGLVertexArrayObject;
        private readonly buffer: WebGLBuffer;
        private readonly index: WebGLBuffer;
        private readonly count: number;
        private readonly heading: number;
        private readonly axis: WebGLUniformLocation | null;
        constructor(gl: WebGL2RenderingContext, program: CityProgram, m: Relief, fall: Drop, reverse: boolean) {
            const { verts, ids } = cascadeGeometry(m, fall, reverse);
            this.heading = fall.heading;
            this.shader = program(cascadeVertex, cascadeFragment);
            this.axis = gl.getUniformLocation(this.shader, 'along');
            this.vao = gl.createVertexArray()!;
            gl.bindVertexArray(this.vao);
            this.buffer = gl.createBuffer()!;
            gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
            gl.bufferData(gl.ARRAY_BUFFER, verts, gl.STATIC_DRAW);
            this.index = gl.createBuffer()!;
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.index);
            gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, ids, gl.STATIC_DRAW);
            this.count = ids.length;
            for (let i = 0; i < 2; i++) {
                gl.enableVertexAttribArray(i);
                gl.vertexAttribPointer(i, 4, gl.FLOAT, false, 32, 16 * i);
            }
            gl.bindVertexArray(null);
        }
        draw(frame: CitySceneFrame): void {
            const { gl } = frame;
            frame.bind(this.shader);
            gl.uniform2f(this.axis, cos(this.heading), sin(this.heading));
            gl.bindVertexArray(this.vao);
            gl.enable(gl.BLEND);
            gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ZERO, gl.ONE);
            gl.depthMask(false);
            gl.drawElements(gl.TRIANGLES, this.count, gl.UNSIGNED_SHORT, 0);
            gl.depthMask(true);
            gl.disable(gl.BLEND);
            gl.bindVertexArray(null);
        }
        dispose(gl: WebGL2RenderingContext): void {
            gl.deleteProgram(this.shader);
            gl.deleteBuffer(this.buffer);
            gl.deleteBuffer(this.index);
            gl.deleteVertexArray(this.vao);
        }
    }

    // The same native cross-sections determine island tops, rock heels and
    // stream outlets. Connect their hanging water to the actual receiving pond.
    function floatingIsle(m: Relief, isle: Isle): void {
        const { x, y, r, grain, north, south, toe, fall } = isle,
            n = north.length - 1;
        const anchor: XY = [x, y],
            rand = mulberry32(grain),
            height = 1.39 * r;
        let last: number[] = [];
        const top = (u: number, v: number) => {
            const rolling =
                0.052 * r * (1 + 0.86 * sin((7 * u) / r + grain) * cos((8 * v) / r) + 0.34 * sin(((v + u) * 16) / r));
            if (!fall) return height + rolling;
            const f = fall,
                t = Math.max(0, Math.min(1, (v - f.poolY) / (f.lip - f.poolY)));
            const pool = Math.hypot((u - f.dx) / f.poolRX, (v - f.poolY) / f.poolRY);
            const d = Math.min(
                pool,
                Math.hypot(u - G.TownNaturalGrounds.skyStreamX(f, t), v - mix(f.poolY, f.lip, t)) / (f.channel * 1.55)
            );
            return height + rolling * Math.min(1, Math.max(0, d - 1.4));
        };
        for (let i = 0; i <= n; i++) {
            const u = r * ((i * 2) / n - 1),
                back = north[i],
                front = south[i],
                mid = (back + front) * 0.5;
            const heel = height - (toe[i] - front) * 0.78 - (0.104 + rand() * 0.098) * r;
            const slice: number[] = [];
            const add = (v: number, z: number, tint: number, shift = 0) =>
                slice.push(m.point(x + u + shift, y + v, z, tint, anchor));
            for (let j = 0; j <= 12; j++) {
                const v = mix(back, front, j / 12);
                add(v, top(u, v), j === 0 || j === 12 ? 0x61814c : rand() < 0.43 ? 0x8ca456 : 0x99b468);
                if (i > 1 && i < n - 1 && j > 1 && j < 11 && rand() < 0.075 && top(u, v) > height + 0.013 * r) {
                    const size = (0.024 + 0.042 * rand()) * r;
                    m.crown(x + u, y + v, top(u, v) + size * 0.42, size, anchor, rand() < 0.5 ? 0x527447 : 0x435e40, i);
                }
            }
            const rib = rand() * 0.04 * r;
            add(front + rib, height - 0.062 * r, 0xbbaa6f);
            add(front + rib * 1.1, height - 0.097 * r, 0x7c6950);
            add(mix(front, mid, 0.23), mix(height, heel, 0.43), rand() < 0.57 ? 0x8e7958 : 0x675643);
            add(mix(front, mid, 0.34), mix(height, heel, 0.57), 0x6c5445);
            add(mid + rib, heel, 0x57483f, -0.056 * u);
            add(mix(back, mid, 0.34), mix(height, heel, 0.55), 0x73594c);
            add(back - rib, height - 0.086 * r, 0x987b5d);
            if (i)
                for (let j = 0; j < slice.length; j++) {
                    const k = (j + 1) % slice.length;
                    m.quad(last[j], last[k], slice[k], slice[j]);
                }
            if (i === 0 || i === n) for (let j = 2; j < slice.length; j++) m.ids.push(slice[0], slice[j - 1], slice[j]);
            last = slice;
        }
        if (!fall) return;
        const f = fall,
            level = height + 0.018 * r;
        const pool = m.point(x + f.dx, y + f.poolY, level, -0x3a94ad, anchor);
        for (let i = 0; i <= 32; i++) {
            const a = (tau * i) / 32;
            const rim = m.point(
                x + f.dx + cos(a) * f.poolRX,
                y + f.poolY + sin(a) * f.poolRY,
                level,
                -0x8dcfce,
                anchor
            );
            if (i) m.ids.push(pool, rim - 1, rim);
        }
        let prior: number[] = [];
        for (let i = 0; i <= 48; i++) {
            const t = Math.min(1, i / 24),
                drop = Math.max(0, (i - 24) / 24);
            const sx = G.TownNaturalGrounds.skyStreamX(f, t) + f.drift * drop + f.channel * 0.65 * sin(drop * Math.PI);
            const sy = mix(f.poolY, f.lip, t) + (f.drop - f.lip) * drop;
            const span = G.TownNaturalGrounds.skyStreamRadius(f, t) * (1 + drop * 0.22 + drop ** 8 * 0.96);
            const current: number[] = [];
            for (let j = 0; j <= 8; j++) {
                const tint =
                    i >= 47
                        ? -0xe2f8ed
                        : i > 24
                          ? j === 0 || j === 8 || rand() < 0.32
                              ? -0xe4f7f1
                              : rand() < 0.6
                                ? -0x9ddedf
                                : -0x76b7c8
                          : j === 0 || j === 8
                            ? -0xc6e0be
                            : -0x62b2c0;
                const fade = 1 - drop * drop;
                current.push(
                    m.point(
                        x + sx + span * (j / 4 - 1 + sin(j + i * 0.98) * drop * 0.16),
                        y + sy + drop * cos(j * 7) * f.channel * 0.38,
                        level * fade + 0.7,
                        tint,
                        anchor,
                        fade
                    )
                );
                if (i && j) m.quad(prior[j - 1], prior[j], current[j], current[j - 1]);
            }
            prior = current;
        }
        for (let i = 0; i < 128; i++) {
            const a = rand() * tau,
                d = f.channel * (1 + rand() * 1.6);
            const u = x + f.dx + f.drift + cos(a) * d,
                v = y + f.drop + sin(a) * d * 0.71;
            const z = f.channel * rand() ** 3 * 2,
                r = 0.5 + rand() * f.channel * 0.25;
            m.loft(
                [
                    [u, v, z, r, -0xbcece7],
                    [u, v, z + r * 1.12, r * 0.65, -0xe1f9ed]
                ],
                5
            );
        }
    }

    function minerals(m: Relief, g: Survey, proto: string, rand: () => number): void {
        const p = g.outcrops;
        if (p)
            for (let i = 0; i < p.length; i += 3) {
                const x = p[i],
                    y = p[i + 1],
                    strength = p[i + 2],
                    a = rand() * tau;
                if (proto === 'magic-crystal') {
                    const h = 18 + strength * strength * (19 + rand() * 27);
                    for (let j = 0; j < 5; j++) {
                        const t = a + j * 2.4,
                            d = j ? h * 0.165 : 0,
                            s = j ? 0.28 + rand() * 0.43 : 1;
                        m.shard(
                            x + cos(t) * d,
                            y + sin(t) * d,
                            h * 0.12 * s,
                            h * s,
                            t,
                            0x544678,
                            j % 2 ? 0x7688da : 0x927ed5,
                            0xdfebff
                        );
                    }
                } else if (proto === 'magic-miasma') {
                    for (let j = 0; j < 4; j++) {
                        const u = x + rand() * 13 - 6,
                            v = y + rand() * 13 - 6,
                            h = (5 + rand() * 17) * strength;
                        m.loft(
                            [
                                [u, v, -2, 2.2, 0x424539],
                                [u - 1, v, h * 0.65, 1.1, 0x7a6a4a],
                                [u + 1.6, v, h, 0.6, 0x847454]
                            ],
                            5,
                            [u, v]
                        );
                        m.loft(
                            [
                                [u + 1.6, v, h - 1.6, 1.6, 0x79556d],
                                [u + 1.6, v, h, 3, 0x936c91],
                                [u + 1.6, v, h + 2, 0.33, 0xd6a2c4]
                            ],
                            6,
                            [u, v]
                        );
                    }
                } else if (proto === 'magic-ember') {
                    m.shard(x, y, 3 + rand() * 4, strength * 11, a, 0x553833, 0x713d35, 0xab5635);
                }
            }
        const hot = g.vents;
        if (hot)
            for (let i = 0; i < hot.length; i += 4) {
                const x = hot[i],
                    y = hot[i + 1],
                    r = hot[i + 2],
                    a = hot[i + 3];
                for (let j = -3; j <= 3; j++) {
                    const px = x + j * r * 0.18 * cos(a),
                        py = y + j * r * 0.18 * sin(a),
                        h = r * (0.39 + rand() * 0.61);
                    m.loft(
                        [
                            [px, py, 0, r * 0.083, -0xffc879],
                            [px + 1, py, h * 0.32, r * 0.081, -0x49bbdc],
                            [px - 0.5, py, h, 0.13, -0xc6fbff]
                        ],
                        5,
                        [px, py]
                    );
                }
            }
        const nodes = g.ley?.points;
        if (nodes?.length && proto === 'magic-hub') {
            const radius = g.half*.044;
            for(let i=0;i<17;i++){
                const angle = i*2.4, d = radius*Math.sqrt(i/17);
                const x=d*cos(angle),y=d*sin(angle);
                m.shard(x,y,radius*(.17+.16*rand()),(1.55-d/radius)*radius*(1+rand()*.42),
                    angle,0x7c4626,0xdd8c2d,-0xffec93);
            }
        }
        if (nodes)
            for (let i = 0; i < nodes.length; i += 3) {
                const r = nodes[i + 2];
                m.shard(nodes[i], nodes[i + 1], r * 0.156, r * 0.53, rand() * tau, 0x855b35, 0xdeac48, -0xffeb99);
            }
    }

    function palm(m: Relief, x: number, y: number, h: number, theta: number): void {
        const u = x + 0.16 * h * cos(theta),
            v = y + 0.16 * h * sin(theta),
            root: XY = [x, y];
        m.loft(
            [
                [x, y, -1, 0.61, 0x734d32],
                [u, v, h, 0.38, 0x966837]
            ],
            6,
            root,
            theta
        );
        for (let j = 0; j < 9; j++) {
            const t = theta + j * 2.4,
                dx = cos(t) * h * 0.46,
                dy = sin(t) * h * 0.46,
                tint = j % 2 ? 0x4f7d3c : 0x86a849;
            const tip = m.point(u + dx, v + dy, h * (j % 2 ? 0.84 : 1.03), tint, root);
            const a = m.point(u + dx * 0.56 + dy * 0.14, v + dy * 0.56 - dx * 0.14, h * 1.08, tint, root);
            const b = m.point(u + dx * 0.56 - dy * 0.14, v + dy * 0.56 + dx * 0.14, h * 1.08, tint, root);
            const peak = m.point(u + dx * 0.49, v + dy * 0.49, h * 1.15, tint, root);
            const start = m.point(u, v, h, tint, root);
            m.ids.push(start, a, peak, peak, a, tip, start, peak, b, b, peak, tip);
        }
    }

    // Follow the same traces that cut the DEM, keeping the two rims of each cleft
    // above the floor. Profiles are in metres, measured across the traced line.
    function seams(m: Relief, lines: number[][], proto: string, rand: () => number): void {
        const dry = proto === 'magic-null',
            fire = proto === 'magic-ember',
            gold = proto === 'magic-hub';
        const face = dry ? 0x736c6a : gold ? 0xaa6731 : fire ? 0x532d27 : 0x4586a6;
        const rim = dry ? 0xa49b91 : gold ? -0xf8bb4a : fire ? -0xf05b20 : 0xc0eaf1;
        const core = dry ? 0x48434a : gold ? -0xffeb95 : fire ? -0xffb233 : 0x245a79;
        for (const pts of lines) {
            let previous: number[] | undefined;
            const width = (dry ? 7 : gold ? 5 : fire ? 3.8 : 4.2) * (0.68 + rand() * 0.62);
            for (let i = 0; i < pts.length; i += 2) {
                const x = pts[i],
                    y = pts[i + 1];
                const u = Math.max(0, i - 2),
                    v = Math.min(pts.length - 2, i + 2);
                const a = Math.atan2(pts[v + 1] - pts[u + 1], pts[v] - pts[u]);
                const exposure = dry ? 0.53 + 0.28 * cos(x / 86 + y / 93) + 0.19 * sin(y / 51 - x / 66) : 1;
                // Fissures fracture into smaller, buried tips towards the end of each trace.
                const taper = Math.min(1, Math.min(i, pts.length - 2 - i) / 24);
                const w = width * (0.82 + rand() * 0.38) * (dry ? 0.36 + exposure : 1) * (0.23 + 0.77 * taper);
                const h = dry
                    ? 1 + exposure * (4 + 13 * rand())
                    : gold
                      ? 4 + rand() * 8
                      : fire
                        ? 2 + rand() * 4
                        : 4 + rand() * 9;
                const at = (d: number, z: number, tint: number) =>
                    m.point(x - sin(a) * d * w, y + cos(a) * d * w, z, tint);
                const section = [
                    at(-1.45, -3, face),
                    at(-0.62, h, rim),
                    at(-0.33, 1.7, face),
                    at(0, gold ? 4 : 1.8, core),
                    at(0.36, 1.6, core),
                    at(0.73, h * 0.77, rim),
                    at(1.32, -3, face)
                ];
                if (previous)
                    for (let j = 1; j < section.length; j++)
                        m.quad(previous[j - 1], previous[j], section[j], section[j - 1]);
                previous = section;
                if (dry && rand() < 0.102 * exposure) {
                    // Wind-eroded slates, split into thick staggered beds.
                    const size = 6 + 21 * rand();
                    for (let j = 0; j < 3; j++) {
                        const spread = size * (rand() - 0.5) * (j + 1);
                        const px = x + j * size * 0.81 * cos(a) - spread * sin(a),
                            py = y + j * size * 0.81 * sin(a) + spread * cos(a),
                            z = size * (1.1 + 1.65 * exposure + 0.57 * rand() - 0.65 * j);
                        m.loft(
                            [
                                [px, py, -size, size, 0x383340],
                                [px, py, 0.69 * z, 0.7 * size, 0x625b64],
                                [px - size * 0.23, py, 0.76 * z, 0.85 * size, 0x847e7d],
                                [px - size * 0.36, py, z, (0.23 + rand() * 0.4) * size, 0xb6afa4]
                            ],
                            5,
                            [px, py],
                            a,
                            0.76
                        );
                    }
                } else if (fire && rand() < 0.12) {
                    const height = 7 + rand() ** 2 * 28;
                    m.loft(
                        [
                            [x, y, -1, 4.6, -0xd64614],
                            [x, y, height * 0.3, 3.5, -0xff9d26],
                            [x + 3, y + 1, height * 0.71, 1.6, -0xffdc6a],
                            [x - 1, y, height, 0.09, -0xff7b2d]
                        ],
                        5,
                        [x, y],
                        a
                    );
                } else if (!fire && !dry && !gold && rand() < 0.14)
                    m.shard(x, y, 4 + rand() * 4, 9 + rand() * 26, a, 0x296580, 0x82c6d9, 0xecfcff);
            }
        }
    }

    function shore(m: Relief, g: Survey, desert: boolean, rand: () => number): void {
        // Sections follow the surveyed bank. Extend the sand apron toward the
        // water, leave the middle of the channel open, and root plants in dry silt.
        for (const line of g.edges ?? []) {
            let last: number[] | undefined;
            for (let i = 0; i < line.length; i += 2) {
                const x = line[i],
                    y = line[i + 1];
                const ix = Math.round((x + g.half) / g.cell),
                    iy = Math.round((y + g.half) / g.cell);
                if (ix < 1 || ix >= g.n - 1 || iy < 1 || iy >= g.n - 1) {
                    last = undefined;
                    continue;
                }
                const k = ix + iy * g.n;
                if (g.land[k] < 2 || g.slope[k] > 0.37 || Math.max(Math.abs(x), Math.abs(y)) > g.half - 14) {
                    last = undefined;
                    continue;
                }
                const a = Math.atan2(g.land[k + g.n] - g.land[k - g.n], g.land[k + 1] - g.land[k - 1]);
                const dx = cos(a),
                    dy = sin(a),
                    w = 4 + 4 * rand();
                const p = (d: number, z: number, c: number) => m.point(x + dx * d, y + dy * d, z, c);
                const row = [
                    p(-13, -1.3, 0x958266),
                    p(-6, 0.68, desert ? 0xc3af72 : 0xbcac71),
                    p(0, w * 0.34, desert ? 0xc6bc84 : 0xabaf69),
                    p(w, -1, desert ? 0xa88758 : 0x637945)
                ];
                if (last) for (let j = 1; j < row.length; j++) m.quad(last[j - 1], last[j], row[j], row[j - 1]);
                last = row;
                if (rand() < 0.54) continue;
                if (desert && rand() < 0.22) {
                    palm(m, x + dx * 14, y + dy * 14, 16 + 10 * rand(), a);
                    continue;
                }
                const root: XY = [x, y];
                if (desert) {
                    if (sin(x / 53) + cos(y / 71) < 0.56) continue;
                    const r = 2 + rand() * 6;
                    m.loft(
                        [
                            [x, y, -1, r, 0x93774c],
                            [x, y, 2 + r * 0.48, r * 0.86, 0xc68c4d],
                            [x + 1, y, 2 + r * 0.79, r * 0.48, 0xf5d294]
                        ],
                        6,
                        root,
                        a,
                        0.83
                    );
                } else {
                    for (let j = 0; j < 5; j++) {
                        const b = rand() * tau,
                            u = x + rand() * 5 * cos(b),
                            v = y + rand() * 5 * sin(b);
                        m.loft(
                            [
                                [u, v, 0, 1.2, 0x686132],
                                [u + cos(b), v + sin(b), 4 + rand() * 5, 0.13, 0xb9c76b]
                            ],
                            4,
                            root,
                            b
                        );
                    }
                }
            }
        }
    }

    // The crater floor and the smoke share one anchor inside the broken rim.
    function ventFloor(g: Survey): XY {
        const mid = g.n >> 1;
        const span = Math.max(1, Math.floor((g.half * 0.045) / g.cell));
        let low = Infinity, x = 0, y = 0;
        for (let j = mid - span; j <= mid + span; j++)
            for (let i = mid - span; i <= mid + span; i++) {
                const k = j * g.n + i;
                if (g.land[k] <= 0 || g.elev[k] >= low) continue;
                low = g.elev[k];
                x = i * g.cell - g.half;
                y = j * g.cell - g.half;
            }
        return [x, y];
    }

    const reefLight = (id: string) => (id === 'nat-smokers' || id.startsWith('sea-')) && Object.hasOwn(LandmarkSections, id);
    function scattering(m: Relief, field: WonderTopography, proto: string, rand: () => number) {
        const {unit,heading,form}=field;
        const {phase,sample}=LandmarkPlan.variation(form);
        const a=unit*cos(heading), b=unit*sin(heading);
        const mother=proto==='sea-mother';
        const anchor:XY=[0,0];
        const mote=(x:number,y:number,z:number,r:number,tint:number,alpha:number)=>{
            // Two feathered planes, seen edge-on from different directions.
            for(let j=0;j<2;j++){
                const u=cos(heading+j*tau*.25),v=sin(heading+j*tau*.25);
                const center=m.point(x,y,z,-tint,anchor,2+alpha);
                const points:number[]=[];
                for(let k=0;k<9;k++){
                    const q=k*tau/8;
                    points.push(m.point(x+r*u*cos(q),y+r*v*cos(q),z+r*sin(q),-tint,anchor,2));
                    if(k)m.ids.push(center,points[k-1],points[k]);
                }
            }
        };
        const beam=(x:number,y:number,len:number,r:number,tint:number,opacity:number)=>{
            const start:XY=[x,y];
            m.loft([[x,y,0,r,tint,0],
                    [x-unit*1.32,y-unit*.44,unit*len*.24,r*.86,tint,opacity],
                    [x-unit*3.41,y-unit*1.1,unit*len*.62,r*.58,tint,opacity*.64],
                    [x-unit*5.5,y-unit*1.81,unit*len,r*.14,tint,0]],16,start,phase,.73);
        };
        const tone=mother ? -0x87b5fa : -0x8feee8;
        for(let j=0;j<16;j++){
            const x=(sample(7+j)-.5)*unit*34,y=(sample(23+j)-.5)*unit*36;
            const radius=unit*(.317+1.51*sample(115+j));
            beam(x,y,22,radius,tone,.018);
            if(j%3===1)beam(x+.61*unit,y+.44*unit,22,radius*.32,tone,.031);
        }
        if(mother){
            const x=-1.23*a+1.66*b,y=-1.66*a-1.23*b;
            const z=unit*(8.08+3.66*sample(1));
            const r=unit*(5.29+1.76*sample(2));
            // The diffuse glow belongs to the crown, not the surrounding seabed.
            mote(x,y,z+unit*.69,r*1.37,0x4ed8ef,.124);
            mote(x,y,z+unit*1.68,r*.84,0x8de8ff,.24);
        }
        for(let j=0;j<(mother?830:418);j++){
            const u=(rand()-.5)*29,v=(rand()-.5)*32;
            const z=(.26+rand()**1.91*12.9)*unit;
            const x=a*u-b*v,y=b*u+a*v;
            const t=rand();
            const radius=(.009+.043*t**4)*unit;
            const ink=j%11===0?0xffdfab:j%3===0?0x6de8ff:0xbaf7ff;
            mote(x,y,z,radius,ink,.29+.69*t);
            if(t>.868)mote(x,y,z,radius*3.114,ink,.149);
        }
    }
    function atmosphere(m: Relief, g: Survey, proto: string, rand: () => number): void {
        if (proto.startsWith('cave-') && g.topography) {
            const { unit, form, features } = g.topography;
            const { phase, sample, jitter } = LandmarkPlan.variation(form);
            const hot = proto === 'cave-hourglass' || proto === 'cave-breath' || proto === 'cave-fossils';
            const ink = hot ? 0xffcb87 : proto === 'cave-curtains' ? 0xb9a7ff :
                proto === 'cave-roots' ? 0xb6e6a3 : 0x88e5eb;
            // The pool, luminous tips and falling water light the mist.
            const haze = (x: number, y: number, z: number, r: number, h: number, alpha: number, lean = 0) => {
                const anchor: XY = [x, y];
                for (const angle of [phase, phase + 0.25 * tau]) {
                    const dx = r * cos(angle), dy = r * sin(angle);
                    for (let i = -3; i <= 3; i++) {
                        const t = i / 3;
                        for (let j = -3; j <= 3; j++) {
                            const s = j / 3;
                            const w = s * (lean ? 1.17 - 0.37 * t : 1.2);
                            const fade = (1 - t * t) ** 2 * (1 - s * s) ** 3;
                            const k = m.point(x + w * dx - lean * t, y + w * dy - 0.34 * lean * t,
                                z + h * t, -ink, anchor, 2 + alpha * fade);
                            if (i > -3 && j > -3) m.quad(k - 8, k - 7, k, k - 1);
                        }
                    }
                }
            };
            for (let j = 0; j < 21; j++) {
                const x = unit * 11.78 * jitter(273 + j), y = unit * 12.69 * jitter(359 + j);
                const r = unit * (0.34 + 1.71 * sample(121 + j));
                haze(x, y, 5.81 * unit, r, 12.23 * unit, 0.042, 3.18 * unit);
                if (j % 3 === 1) haze(x + 0.37 * unit, y + 0.48 * unit, 6.13 * unit, r * 0.31, 12.23 * unit, 0.053, 3.18 * unit);
            }
            if (proto === 'cave-pearl') {
                haze(0, 0, 2.47 * unit, 4.34 * unit, 4.57 * unit, 0.15);
                haze(0, 0, 2.48 * unit, 2.81 * unit, 2.61 * unit, 0.26);
            }
            for (const { type, x, y, size, key } of features) {
                if (type === 'lipFall' && key % 5 === 1) haze(x, y, size * 0.61, size * 1.31, size * 1.46, 0.079);
                if (type === 'pendant') haze(x, y, size * 1.49, size * 0.97, 1.77 * size, 0.081);
                if (type === 'fumarole') haze(x, y, size * 0.94, size * 1.03, size * 0.83, 0.099);
                if (type === 'calciteRose') haze(x, y, size * 0.72, size * 1.46, size * 1.46, 0.084);
                if (type === 'rootArch') haze(x, y, size * 0.17, size * 1.15, size * 0.61, 0.065);
            }
            for (let j = 0; j < 486; j++) {
                const x = unit * (rand() - 0.5) * 24, y = unit * (rand() - 0.5) * 24;
                const z = (0.27 + 8.31 * rand() ** 2) * unit;
                const size = unit * (0.023 + 0.064 * rand() ** 5);
                const p = m.point(x, y, z, -ink, [x, y], 2.61);
                for (let k = 0; k < 7; k++) {
                    const a = k * tau / 6;
                    const q = m.point(x + size * cos(a), y + size * sin(a), z, -ink, [x, y], 2);
                    if (k) m.ids.push(p, q - 1, q);
                }
            }
            return;
        }
        if(g.topography && reefLight(proto)){
            scattering(m,g.topography,proto,rand);
            return;
        }
        if(proto==='magic-veil' && g.topography) {
          const{heading,unit,form}=g.topography;
          const{sample}=LandmarkPlan.variation(form);
          const{folds,slice}=LandmarkPlan.curtain(form);
          const u=unit*cos(heading),v=unit*sin(heading);
          const colors=[0xeab7ff,0x7977e7,0x3a93e9,0x4efad4,0xcbfff1,0x65fff1];
          // Vertical colour and opacity profiles on parallel folds. The air pass
          // reads depth but never writes it, so ridges can obscure the low fringes.
          for(let f=0;f<folds;f++){
            const N=193;
            let prev:number[]=[];
            for(let i=0;i<=N;i++){
               const {point,fade}=slice(i/N,f);
               const a=.67+.299*sample(991+f*N+i);
               const edge=[.012,.153,.32,.68,.87,1];
               const row=edge.map((h,k)=>{
                   const [x,y,z]=point(h);
                   const opacity=[.0,.42,.53,.491,.757,0][k]*fade*a;
                   return m.point(x*u-y*v,y*u+x*v,z*unit,-colors[k],[0,0],2+opacity);
               });
               if(i>0)for(let k=1;k<row.length;k++)m.quad(prev[k-1],row[k-1],row[k],prev[k]);
               prev=row;
               if(i>0&&i<N&&sample(19+i*f+i)>.35){
                    const at=(t:number,delta:number,alpha:number)=>{
                       const [x,y,z]=point(t);
                       return m.point(x*u-y*v+u*delta,y*u+x*v+v*delta,z*unit,-0xc1fff8,[0,0],2+alpha*fade);
                    };
                    const tip=1+.53*sample(i+13);
                    const l=at(.711,-.022,.529),r=at(.711,.022,.529);
                    m.ids.push(l,r,at(tip,0,0),r,l,at(-.051-.29*sample(2*i+111),0,0));
               }
            }
          }
          return;
        }
        if (proto === 'magic-miasma' && g.outcrops) {
            for (let i = 0; i < g.outcrops.length; i += 3) {
                if (rand() > 0.31) continue;
                const x = g.outcrops[i],
                    y = g.outcrops[i + 1],
                    r = 32 + rand() * 43;
                for (let j = 0; j < 3; j++) {
                    const u = x + j * r * 0.53,
                        v = y + j * r * 0.13,
                        z = 6 + rand() * 26 + j * 6;
                    m.loft(
                        [
                            [u, v, z - r * 0.21, r * 0.24, 0x594064, 0.06],
                            [u + 5, v, z, r, 0x9476ad, 0],
                            [u + 13, v + 2, z + r * 0.17, r * 0.65, 0xc5a0d1, 0.14],
                            [u + 22, v + 4, z + r * 0.32, r * 0.07, 0xd8b7e5, 0.2]
                        ],
                        10,
                        [u, v],
                        rand(),
                        0.62
                    );
                }
            }
        } else if (proto === 'magic-storm') {
            for (let arm = 0; arm < 4; arm++)
                for (let j = 0; j < 55; j++) {
                    const t = j / 55,
                        a = stormBand(arm, t);
                    const r = g.half * (0.22 + 0.64 * t ** 1.67 + 0.039 * sin(a * 4) + 0.055 * rand());
                    const x = r * cos(a),
                        y = r * sin(a);
                    const ix = Math.round((x + g.half) / g.cell),
                        iy = Math.round((y + g.half) / g.cell);
                    if (ix < 0 || ix >= g.n || iy < 0 || iy >= g.n) continue;
                    const k = ix + g.n * iy;
                    if (g.land[k] > -85) continue;
                    const h = g.half * (1 - 0.49 * t) * (0.14 + 0.065 * rand()),
                        w = g.half * (0.07 + 0.05 * rand());
                    const dx = -sin(a) * w * 0.69,
                        dy = cos(a) * w * 0.69;
                    m.loft(
                        [
                            [x - dx, y - dy, 3, 0.58 * w, 0x568599, 0],
                            [x, y, h * 0.31, w, 0x607d91, 0.18],
                            [x + dx, y + dy, h * 0.86, w * 1.22, 0xabbecc, 0.11],
                            [x + 2 * dx, y + 2 * dy, h, w * 1.51, 0xf2f7ff, 0]
                        ],
                        12,
                        [x, y],
                        a
                    );
                }
        } else if (proto === 'nat-volcano') {
            // 活火山破火山口上方升腾的多层半透明烟柱，随高度顺风偏斜扩散。
            const [vx, vy] = ventFloor(g);
            const windA = rand() * tau;
            const wx = cos(windA),
                wy = sin(windA);
            for (let j = 0; j < 18; j++) {
                const t = j / 17;
                const drift = (8 + 254 * t * t * t) * (0.85 + 0.3 * rand());
                const px = vx + wx * drift + (rand() - 0.5) * (20 + 62 * t);
                const py = vy + wy * drift + (rand() - 0.5) * (20 + 62 * t);
                const z = 54 + t * 530 + rand() * 21;
                const rad = 13 + t * 89 + rand() * 22;
                const alpha = 0.115 * Math.sin((0.12 + t * 0.88) * Math.PI) * (1 - t * 0.3);
                const baseCol = t < 0.25 ? 0x7c6258 : 0x8b929b;
                const topCol = t < 0.3 ? 0xc2a898 : 0xd2d7dd;
                m.loft(
                    [
                        [px, py, z - rad * 0.78, rad * 0.23, baseCol, 0],
                        [px, py, z, rad, baseCol, alpha],
                        [px + wx * rad * 0.22, py + wy * rad * 0.22, z + rad * 0.66, rad * 0.79, topCol, alpha * 0.8],
                        [px + wx * rad * 0.36, py + wy * rad * 0.36, z + rad * 1.04, rad * 0.21, 0xe8ecf2, 0]
                    ],
                    11,
                    [vx, vy],
                    rand() * tau,
                    0.78 + rand() * 0.22
                );
            }
        }
    }

    // The upper anvil and its shadow drift along the same curved rain band.
    function stormBand(arm: number, t: number): number {
        return arm * tau / 4 - 2.85 * Math.log1p(1.74 * t) + 0.12 * sin(5 * t + arm * 2.3);
    }
    function currents(m: Relief, g: Survey, storm: boolean, rand: () => number): void {
        // Broken wave trains with a steep foam face and a longer lee slope.
        const wind = storm ? 4 : 5;
        for (let i = 0; i < wind; i++) {
            let last: number[] | undefined;
            for (let j = 0; j <= 280; j++) {
                const t = j / 280;
                const radius = storm ? 0.24 + 0.72 * t : 0.033 + 0.94 * t ** 1.73;
                // Solve the sea surface phase for the crest. The wave train
                // shares the measured eye, handedness and pitch of the trough.
                const current = g.current;
                if (!storm && !current) return;
                const turn = current
                    ? -current.angle - current.twist * Math.log1p(7 * radius) / wind
                    : -7 * Math.log1p(2.5 * radius);
                const a = (i + 0.25) * tau / wind + turn + 0.032 * sin(19 * t + 2 * i);
                const x = (current?.eyeX ?? 0) + radius * g.half * cos(a);
                const y = (current?.eyeY ?? 0) + radius * g.half * sin(a);
                if (Math.max(Math.abs(x), Math.abs(y)) > g.half) {
                    last = undefined;
                    continue;
                }
                const ix = Math.round((x + g.half) / g.cell),
                    iy = Math.round((y + g.half) / g.cell);
                if (ix < 0 || ix >= g.n || iy < 0 || iy >= g.n) {
                    last = undefined;
                    continue;
                }
                const k = ix + g.n * iy;
                const foam = Math.min(1, (sin(j * 0.19 + i) + cos(j * 0.43) + 1.22) * 0.78);
                if (g.land[k] > -42 || foam <= 0) {
                    last = undefined;
                    continue;
                }
                const spray = Math.min(1, (1 - t) * 4.2) * (0.77 + 0.23 * sin(32 * t + i));
                const w = (storm ? 22 : 13 + 28 * t) * (0.67 + rand() * 0.58) * foam * spray;
                const z = w * (0.38 + 0.54 * rand()) * (storm ? 1.85 : 1);
                const at = (d: number, h: number, c: number) => m.point(x + w * d * cos(a), y + w * d * sin(a), h, c);
                const row = [
                    at(-0.5, -1, -0x38778d),
                    at(-0.19, z * 0.88, -0x9fdfdd),
                    at(0, z, -0xf4fffb),
                    at(0.4, z * 0.54, -0x8bc8cc),
                    at(1.8, -2, -0x337a96)
                ];
                if (last) for (let q = 1; q < row.length; q++) m.quad(last[q - 1], last[q], row[q], row[q - 1]);
                if (rand() < 0.24)
                    m.loft(
                        [
                            [x, y, z, 3, -0xc7efe7],
                            [x + 5, y - 5, z + rand() * 11, 0.7, -0xf0ffff]
                        ],
                        5
                    );
                last = row;
            }
        }
        if (!storm) return;
        // Convective towers coil out from an open eye, with ragged elevated anvil tops.
        for (let arm = 0; arm < 4; arm++)
            for (let j = 0; j < 58; j++) {
                const t = j / 57,
                    a = stormBand(arm, t);
                const r = g.half * (0.228 + 0.64 * t ** 1.67 + 0.039 * sin(a * 4) + 0.048 * rand());
                const x = r * cos(a),
                    y = r * sin(a);
                const ix = Math.round((x + g.half) / g.cell),
                    iy = Math.round((y + g.half) / g.cell);
                if (ix < 0 || ix >= g.n || iy < 0 || iy >= g.n) continue;
                const k = ix + g.n * iy;
                if (g.land[k] > -85 || rand() < t * t * 0.55) continue;
                const scale = (1 - 0.65 * t) * (0.93 + 0.15 * cos(11 * t + arm)) * g.half;
                const h = scale * (0.153 + rand() * 0.108 + 0.047 * sin(4 * a)),
                    size = scale * (0.058 + rand() * 0.038);
                for (let l = 0; l < 4; l++) {
                    const b = rand() * tau,
                        v = size * (l ? 0.34 + rand() * 0.49 : 1);
                    const px = x + cos(b) * size * 0.71,
                        py = y + sin(b) * size * 0.71;
                    const z = h * (l ? 0.47 + rand() * 0.69 : 1),
                        dx = -sin(a) * v,
                        dy = cos(a) * v;
                    m.loft(
                        [
                            [px, py, 0.26 * z, 0.36 * v, 0x3d586e],
                            [px, py, 0.44 * z, 0.85 * v, 0x657e94],
                            [px + dx * 0.5, py + dy * 0.5, 0.73 * z, v, 0x98afc0],
                            [px + dx, py + dy, 0.93 * z, v * 0.82, 0xd1dde1],
                            [px + dx, py + dy, z, v * 0.34, 0xf1f5eb]
                        ],
                        9,
                        [x, y],
                        a,
                        0.94
                    );
                    for (let b = 0; b < 3; b++) {
                        const bx = px + dx + cos(a + b * 2.3) * v * 0.72,
                            by = py + dy + sin(a + b * 2.3) * v * 0.72;
                        const bz = z * (0.8 + rand() * 0.17),
                            rad = v * (0.49 + 0.38 * rand());
                        m.loft(
                            [
                                [bx, by, bz - rad * 0.5, 0.48 * rad, 0x8fa9ba],
                                [bx, by, bz, rad, 0xc5d2dc],
                                [bx, by, bz + rad * 0.36, 0.82 * rad, 0xdae4e8],
                                [bx, by, bz + rad * 0.55, 0.4 * rad, 0xf6f7ed]
                            ],
                            8,
                            [x, y],
                            a
                        );
                    }
                }
            }
    }

    // A separate seed keeps changes to the treeline independent of the old trees.
    function forestEdge(m: Relief, half: number, seed: number): void {
        const rand = mulberry32(seed ^ 0x7a5c12);
        const leaves = [0x395d3e, 0x567540, 0x496d48, 0x61824a];
        const divide = rand() * tau;
        for (let i = 0; i < 154; i++) {
            const a = rand() * tau;
            const reach = 1.4 + 0.4 * cos(2 * (a - divide)) + 0.24 * sin(5 * a + divide);
            const dist = half * (0.55 + reach * rand() ** 1.74);
            const size = 92 + 186 * rand();
            const turn = a + 0.65 * sin(4 * a + divide) + 0.6 * (rand() - 0.5);
            for (let j = 0; j < 43; j++) {
                const u = size * (rand() + rand() - 1) * 1.65;
                const v = size * (rand() + rand() - 1) * 0.68;
                const x = dist * cos(a) + u * cos(turn) - v * sin(turn);
                const y = dist * sin(a) + u * sin(turn) + v * cos(turn);
                const t = Math.hypot(x, y) / half;
                if (t < 0.48 || t + 0.55 * rand() > 0.59 + reach) continue;
                const r = (6 + 12 * rand()) * Math.min(1, 1.32 - 0.22 * t);
                const color = leaves[Math.floor(rand() * leaves.length)];
                m.loft([
                    [x, y, -0.35 * r, 0.43 * r, 0x263f34],
                    [x, y, 0.82 * r, r, color],
                    [x, y, 1.57 * r, 0.35 * r, color + 0x141706]
                ], 5, [x, y], turn + j, 0.89);
            }
        }
    }

    function details(
        m: Relief,
        layout: Plan,
        g: Survey,
        site: { id: string; worldSeed: number; proto: string; siteMode?: string; geoMeta?: { isIce?: boolean; hasHolyShrine?: boolean }; holyRel?: number },
        seed: number
    ): void {
        const { proto } = site,
            rand = mulberry32(seed);
        const x = layout.sitePlan?.cx ?? 0,
            y = layout.sitePlan?.cy ?? 0;
        if (site.siteMode === 'landmark-ground') {
            if (proto === 'magic-veil' || !LandmarkPlan.sculptural.has(proto)) return;
            const k = g.topography!.unit;
            const angle = layout.sitePlan?.heading ?? 0;
            const ux = cos(angle) * k, uy = sin(angle) * k;
            // Use a known water sample as vertical datum even when the middle
            // of the site coincides with a stone pier or with the bank.
            let anchor: XY = [x, y];
            let cell = 0;
            if (proto === 'magic-tortoise') {
                anchor = [x - 12.52 * uy, y + 12.52 * ux];
                const { half, rim, heights } = layout.cityMesh;
                cell = (2 * half) / (Math.sqrt(heights.length) - 1 - 2 * rim);
            }
            if (proto === 'cave-sleeper') anchor = [x+7.8*ux,y+7.8*uy];
            if (proto === 'nat-arches') anchor = [x - 8 * uy, y + 8 * ux];
            if (proto === 'magic-skywater') {
                const pool = LandmarkPlan.aerialRiver(g.topography!.form).basins[0];
                anchor = [x + ux * pool.x - uy * pool.y, y + uy * pool.x + ux * pool.y];
            }
            const faces = LandmarkKits.model(proto, true, g.topography!.form, true)!;
            m.outcrop(faces, x, y, ux, uy, k, anchor, proto === 'cave-fossils', cell);
            return;
        }
        if (g.isles) for (const q of g.isles) floatingIsle(m, q);
        if (proto === 'nat-forest' && !site.geoMeta?.isIce) forestEdge(m, g.half, seed);
        if (g.oldGrowth) for (const [u, v, r, key] of g.oldGrowth) m.elder(u, v, r, key, proto === 'magic-grove');
        if (g.ley || g.outcrops || g.vents) minerals(m, g, proto, rand);
        if (g.spring) {
            const p = g.spring;
            // Locate the vent at the deepest wet sample of the head pool.
            let vent = -1;
            for (let i = -72; i <= 72; i += 4)
                for (let j = -72; j <= 72; j += 4) {
                    const ix = Math.round((x + i + g.half) / g.cell),
                        iy = Math.round((y + j + g.half) / g.cell);
                    if (ix < 0 || ix >= g.n || iy < 0 || iy >= g.n) continue;
                    const k = ix + iy * g.n;
                    if (g.land[k] < -12 && (vent < 0 || g.elev[k] < g.elev[vent])) vent = k;
                }
            if (vent >= 0) {
                const sx = (vent % g.n) * g.cell - g.half,
                    sy = Math.floor(vent / g.n) * g.cell - g.half;
                for (let j = 0; j < 57; j++) {
                    const a = rand() * tau,
                        distance = 5 + 22 * rand(),
                        h = 4 + 19 * rand() ** 2;
                    const dx = distance * cos(a),
                        dy = distance * sin(a);
                    const r = 1 + 2 * rand();
                    m.loft(
                        [
                            [sx, sy, -2, r, -0x158f98],
                            [sx + dx * 0.14, sy + dy * 0.14, 0.72 * h, 0.7 * r, -0x38c6c1],
                            [sx + dx * 0.33, sy + dy * 0.33, h, 0.42 * r, -0xb6f7ea],
                            [sx + dx * 0.48, sy + dy * 0.48, 0.89 * h, 0.19 * r, -0xf8fff2]
                        ],
                        5,
                        [sx, sy]
                    );
                    for (let k = 0; k < 6; k++) {
                        const t = 0.5 + rand() * 0.5,
                            z = 4 * h * t * (1 - t);
                        m.loft(
                            [
                                [sx + dx * t, sy + dy * t, z, 0.5, -0x9ce3dd],
                                [sx + dx * t, sy + dy * t, z + 1, 0.2, -0xfaffee]
                            ],
                            4,
                            [sx, sy]
                        );
                    }
                }
            }
            for (let i = 0; i < p.length; i += 4) {
                const u = p[i] + x,
                    v = p[i + 1] + y,
                    d = p[i + 3];
                if (d < 0) {
                    const a = p[i + 2],
                        dx = cos(a),
                        dy = sin(a);
                    let prev = 0;
                    for (let j = -4; j <= 4; j++) {
                        const z = 2.6 * (1 - (j / 4) ** 2),
                            px = u + dx * j * 1.75,
                            py = v + dy * j * 1.75;
                        const id = m.point(px - 3 * dy, py + 3 * dx, z - 0.6, -0x77cacf);
                        m.point(px, py, z + 0.6 * rand(), -0xf3fff1);
                        m.point(px + 3 * dy, py - 3 * dx, z - 0.6, -0x68c4c3);
                        if (j > -4) {
                            m.quad(prev, prev + 1, id + 1, id);
                            m.quad(prev + 1, prev + 2, id + 2, id + 1);
                        }
                        prev = id;
                    }
                    continue;
                }
                const r = Math.min(d * 0.4, 2 + rand() * 4);
                m.loft(
                    [
                        [u, v, -r, r, 0x997c59],
                        [u, v, r * 0.37, r * 0.85, 0xe7d4a2],
                        [u, v, r * 0.51, r * 0.61, 0xffefca]
                    ],
                    6,
                    undefined,
                    p[i + 2],
                    0.73
                );
            }
        }
        if (proto === 'magic-maelstrom' || proto === 'magic-storm') currents(m, g, proto === 'magic-storm', rand);
        if (proto === 'nat-delta' || proto === 'nat-oasis') shore(m, g, proto === 'nat-oasis', rand);
        else if (g.edges?.length) seams(m, g.edges, proto, rand);
        if (g.ley?.paths) seams(m, g.ley.paths, proto, rand);
        if (proto === 'nat-reef' && layout.reefs) {
            const reef = layout.reefs;
            for (let i = 0; i < reef.length; i += 3) {
                const u = reef[i],
                    v = reef[i + 1],
                    r = reef[i + 2];
                const ix = Math.round((u + g.half) / g.cell),
                    iy = Math.round((v + g.half) / g.cell);
                if (ix < 0 || ix >= g.n || iy < 0 || iy >= g.n) continue;
                const k = ix + g.n * iy;
                // A colony grows on the shelf itself. Its summit may approach low tide
                // even where the seafloor below the living branches is several metres deep.
                if (g.elev[k] < -19 || g.land[k] >= -r || r < 4) continue;
                const reach = 1.18 + Math.max(-0.62, g.elev[k] / 35);
                const turn = rand() * tau;
                for (let j = 0; j < 6; j++) {
                    const a = turn + j * 0.74,
                        d = r * (0.32 + rand() * 0.6);
                    const px = u + d * cos(a),
                        py = v + d * sin(a),
                        root: XY = [px, py];
                    const radius = r * (0.35 + rand() * 0.46) * reach,
                        h = radius * (0.18 + 0.42 * rand());
                    m.loft(
                        [
                            [px, py, g.elev[k], radius * 0.77, 0x3b7276],
                            [px, py, -0.53, radius * 1.5, -0x5bb6af],
                            [px, py, 0.18, radius * 1.07, -0x92d0b9],
                            [px, py, 0.46 * h, radius * 0.85, 0x8da88a],
                            [px + 0.11 * radius, py, h, 0.45 * radius, 0xe7d7ac]
                        ],
                        8,
                        root,
                        a,
                        0.79
                    );
                    if (rand() > 0.32) continue;
                    const tip = rand() < 0.5 ? 0xe9906a : 0xffce8b;
                    for (let b = -1; b <= 1; b++) {
                        const x = px + b * 0.41 * radius,
                            y = py + b * 0.14 * radius;
                        m.loft(
                            [
                                [px, py, h * 0.65, radius * 0.13, 0x997a57],
                                [x, y, h * 1.53, 0.11 * radius, 0xcc805b],
                                [x, y, h * 1.64, 0.31 * radius, tip],
                                [x, y, h * 1.71, 0.23 * radius, 0xffdfa9]
                            ],
                            6,
                            root,
                            a
                        );
                    }
                }
            }
        }
        const peak = proto === 'nat-volcano' || proto === 'nat-summit' || proto === 'nat-mesa';
        if (proto === 'nat-volcano') {
            // 在活火山破火山口底坑铺设炽热自发光熔岩核与裂隙壳层。
            const [vx, vy] = ventFloor(g);
            const lavaR = Math.min(61, g.half * 0.05);
            m.loft(
                [
                    [vx, vy, -4, lavaR * 1.12, 0x2a1d1c],
                    [vx, vy, 4.2, lavaR * 0.92, -0xb83614],
                    [vx, vy, 5.2, lavaR * 0.58, -0xf46d1e],
                    [vx, vy, 6.1, lavaR * 0.24, -0xffcf5c]
                ],
                12,
                [vx, vy],
                rand() * tau,
                0.88
            );
            for (let j = 0; j < 7; j++) {
                const a = (tau * j) / 7 + rand() * 0.5;
                const d = lavaR * (0.28 + rand() * 0.56);
                const r = lavaR * (0.14 + rand() * 0.16);
                m.loft(
                    [
                        [vx + cos(a) * d, vy + sin(a) * d, 0.5, r, 0x2c2222],
                        [vx + cos(a) * d, vy + sin(a) * d, 6.2 + rand() * 2.6, r * 0.52, 0x423533]
                    ],
                    6,
                    [vx, vy],
                    a
                );
            }
        }
        if (peak && (site.geoMeta?.hasHolyShrine || (site.holyRel ?? -1) >= 0)) {
            const shrine = G.TownNaturalGrounds.shrineSite(g, x, y, g.half);
            if (shrine) {
                const u = x + shrine[0],
                    v = y + shrine[1],
                    root: XY = [u, v];
                for (let j = 0; j < 3; j++)
                    m.loft(
                        [
                            [u, v, j ? j * 1.5 : -6, 18 - j * 1.6, 0x958164],
                            [u, v, (j + 1) * 1.5, 18 - j * 1.6, 0xe6cda3]
                        ],
                        4,
                        root,
                        Math.PI / 4
                    );
                m.loft(
                    [
                        [u, v, 4.5, 8, 0x995d39],
                        [u, v, 11, 8, 0xb78253],
                        [u, v, 11.4, 9, 0xedc982],
                        [u, v, 15, 6.5, 0x3d7371],
                        [u, v, 18, 2, 0x729b87],
                        [u, v, 22, 0.29, 0xe4b052]
                    ],
                    12,
                    root
                );
            }
        }
        // Scree follows the surveyed slope and water mask. Do not add another
        // mountain, canyon or artificial feature to the site's actual relief.
        const ice = proto === 'magic-frost' || (proto === 'nat-forest' && site.geoMeta?.isIce);
        const basalt = proto === 'nat-volcano',
            fault = proto === 'magic-rift',
            iron = proto === 'magic-crater';
        const bank = proto === 'nat-delta' || proto === 'nat-oasis';
        if (!ice && !bank && !peak && !fault && !iron && !['nat-rift', 'nat-canyon', 'nat-strait'].includes(proto))
            return;
        // Even a dense delta must not allocate a full old-growth mesh per sapling.
        let shoreBudget = 450;
        for (let i = 0; i < 2400; i++) {
            const ix = 1 + Math.floor(rand() * (g.n - 2)),
                iy = 1 + Math.floor(rand() * (g.n - 2)),
                k = ix + iy * g.n;
            const u = ix * g.cell - g.half,
                v = iy * g.cell - g.half;
            if (g.land[k] < 6 || g.creekDist[k] < 6) continue;
            if (bank) {
                if (g.land[k] > 72 || g.slope[k] > 0.25) continue;
                if (proto === 'nat-oasis') palm(m, u, v, 9 + rand() * 8, i);
                else {
                    // Mangroves have a low spreading crown supported by splayed prop roots.
                    const radius = 4 + rand() * 4,
                        root: XY = [u, v];
                    for (let j = 0; j < 4; j++) {
                        const t = i + (j * tau) / 4;
                        m.loft(
                            [
                                [u + radius * 0.53 * cos(t), v + radius * 0.53 * sin(t), -1.5, 0.33, 0x5b4533],
                                [u, v, radius * 0.68, 0.49, 0x604935]
                            ],
                            4,
                            root,
                            t
                        );
                    }
                    m.crown(u, v, radius * 0.91, radius, root, i % 2 ? 0x53794d : 0x446a42, i);
                }
                if (--shoreBudget === 0) break;
                continue;
            }
            const d = Math.hypot(u, v) / g.half;
            const slope = g.slope[k];
            if (proto === 'nat-strait') {
                // 海峡只在贴近海岸线的低矮礁石带点缀深扎岩基的海蚀礁岩，禁止在光秃陡坡撒黑碎石破片。
                if (g.land[k] > 38 || slope < 0.14 || slope > 0.52 || rand() > 0.22) continue;
                const a = Math.atan2(g.elev[k + 1] - g.elev[k - 1], g.elev[k - g.n] - g.elev[k + g.n]);
                const rockR = 2.2 + rand() * 3.4;
                const rockH = rockR * (0.26 + rand() * 0.24);
                m.loft(
                    [
                        [u, v, -rockR * (1.25 + slope * 1.4), rockR * 1.08, 0x454a4a],
                        [u, v, rockH * 0.55, rockR * 0.78, 0x686b64],
                        [u, v, rockH, rockR * 0.36, 0x8f8e82]
                    ],
                    6,
                    [u, v],
                    a,
                    0.62
                );
                continue;
            }
            if (iron ? Math.abs(d - 0.36) > 0.07 : slope < (ice ? 0.36 : peak ? 0.44 : 0.30)) continue;
            if (basalt && d > 0.26) continue;
            const a = Math.atan2(g.elev[k + 1] - g.elev[k - 1], g.elev[k - g.n] - g.elev[k + g.n]);
            const r = 3 + rand() * 7,
                h = r * (0.54 + rand() * 0.58);
            if (peak) {
                // Anchor weathered rock outcrops to one centre point on moderate flanks
                // and talus slopes instead of draping multi-point ribbons across sheer
                // cliffs or crater walls where coarse DEM sampling tears them into floating shards.
                if (basalt && d < 0.14) continue;
                const minSlope = basalt || proto === 'nat-mesa' ? 0.44 : 0.56;
                const maxSlope = basalt || proto === 'nat-mesa' ? 0.74 : 0.76;
                if (slope < minSlope || slope > maxSlope || rand() > 0.22) continue;
                const base = basalt ? 0x282322 : proto === 'nat-mesa' ? 0x67392a : 0x525d69;
                const mid = basalt ? 0x37302d : proto === 'nat-mesa' ? 0x874c36 : 0x6f7c8a;
                const top = basalt ? 0x463d39 : proto === 'nat-mesa' ? 0xa36347 : 0x9aa6b2;
                const rockR = Math.min(6.2, r * 0.68);
                const rockH = rockR * (0.26 + rand() * 0.2);
                m.loft(
                    [
                        [u, v, -rockR * (1.15 + slope * 1.5), rockR, base],
                        [u, v, rockH * 0.58, rockR * 0.76, mid],
                        [u, v, rockH, rockR * 0.38, top]
                    ],
                    5,
                    [u, v],
                    a,
                    0.56
                );
                continue;
            }
            if (ice) {
                if (slope > 0.86 || rand() > 0.42) continue;
                m.shard(u, v, r * 0.82, h * 1.55, a, 0x7399ad, 0xa3c3d0, 0xe9f5ed);
            } else if (fault) {
                if (slope > 0.86 || rand() > 0.45) continue;
                m.shard(u, v, r * 0.82, h * 1.45, a, 0x2c233b, 0x513d66, 0x946eaa);
            } else if (iron) {
                if (slope > 0.84 || rand() > 0.55) continue;
                m.shard(u, v, r * 0.85, h * 0.9, a, 0x362f47, 0x535266, 0x968c9b);
            } else {
                // 大峡谷/大裂谷禁止在近垂直绝壁（slope > 0.68）插石锥蘑菇；仅在坡脚碎屑带点缀低矮稳固落石。
                if (slope < 0.30 || slope > 0.68 || rand() > 0.16) continue;
                const clay = proto === 'nat-canyon';
                const rockR = Math.min(5.2, r * 0.62);
                const rockH = rockR * (0.24 + rand() * 0.22);
                m.loft(
                    [
                        [u, v, -rockR * (1.2 + slope * 1.5), rockR, clay ? 0x6b4834 : 0x5b5049],
                        [u, v, rockH * 0.58, rockR * 0.78, clay ? 0x9e6a48 : 0x706860],
                        [u, v, rockH, rockR * 0.44, clay ? 0xc28f66 : 0xb0a596]
                    ],
                    5,
                    [u, v],
                    a,
                    0.56
                );
            }
        }
    }

    return class CityNaturals {
        private readonly gl: WebGL2RenderingContext;
        private readonly shader?: WebGLProgram;
        private readonly cascade?: Cascade;
        private readonly shadow: WebGLUniformLocation | null = null;
        private readonly vao: WebGLVertexArrayObject | null = null;
        private readonly vertices: WebGLBuffer | null = null;
        private readonly elements: WebGLBuffer | null = null;
        private readonly count: number = 0;
        private readonly airCount: number = 0;
        constructor(gl: WebGL2RenderingContext, program: CityProgram, r: CityGroundRenderer) {
            this.gl = gl;
            const layout = r.sk as (NonNullable<CityGroundRenderer['sk']> & Plan) | null;
            const site = r.wonderInput?.naturalSite;
            const m = new Relief();
            const stem =
                layout?.terrainImage?.buttress?.stem ??
                (r.region as { buttress?: { stem?: Stem } } | undefined)?.buttress?.stem;
            if (stem)
                motherTree(m,stem,site?LandmarkKits.seed(site.worldSeed,site.id):stem.seed,layout?.treeGates);
            if (r.hollow) hollowTown(m, r.hollow);
            const features=layout?.siteGeo?.topography?.features;
            if (features) for (const part of features) {
                const { x, y, size, angle } = part;
                const ux = cos(angle)*size, uy = sin(angle)*size;
                const seated = part.type==='reefMat' || part.type==='ammonite' || part.type==='rootArch';
                m.outcrop(LandmarkKits.part(part),x,y,ux,uy,size,[x,y],seated);
            }
            if (site && layout?.siteGeo) details(m, layout, layout.siteGeo, site, layout.params.seed);
            const fall = layout?.siteGeo?.waterfall;
            if (fall?.width && fall.profile.length >= 2)
                this.cascade = new Cascade(gl, program, m, fall, site?.proto === 'magic-fall');
            const opaque = m.ids.length;
            for(const index of m.membranes) m.ids.push(index);
            if (site && layout?.siteGeo)
                atmosphere(m,layout.siteGeo,site.proto,mulberry32(layout.params.seed));
            this.airCount = m.ids.length - opaque;
            if (!m.ids.length) return;
            const cavern = r.wonderInput?.deep?.kind === 'cave' && !site;
            const grotto = site?.proto.startsWith('cave-');
            const seaRocks = site?.proto === 'nat-arches' || site?.proto === 'nat-icefjord';
            const stoneField = site?.proto === 'nat-pinnacles' || site?.proto === 'magic-candles' || site?.proto === 'magic-belfry';
            const airborne = site?.proto === 'magic-skysteps' || site?.proto === 'magic-skywater';
            const reef = site && reefLight(site.proto);
            const woodland = site?.proto === 'nat-forest' && !site.geoMeta?.isIce;
            const hasWaterMask = typeof cityWaterGLSL === 'string' && cityWaterGLSL.length > 0;
            try {
                this.shader = program(
                `#version 300 es
precision highp float;
${cityProjectionGLSL}
${woodland && hasWaterMask ? cityWaterGLSL : ''}
layout(location=0) in vec4 point;
layout(location=1) in vec3 root;
uniform bool castShadow;
out vec3 world;
out vec3 albedo;
out float opacity;
out float clearance;
flat out float lit;
void main(){
    vec2 xy=point.xy;
    // Clip the interpolated footprint. Moving just one vertex off screen stretches a
    // triangle from its two neighbours across the whole view.
    clearance=castShadow ? point.z-.2 : 1.;
    ${woodland && hasWaterMask ? 'if(cityWet(root.xy)>.15) clearance=-1.;' : ''}
    float base=cityGround(root.xy);
    if(root.z<1.)base=mix(cityGround(xy),base,root.z);
    ${grotto ? `
    // Sink the lower skirt into its own patch of ground. Higher vertices
    // remain rigid so a long arch is not distorted by the ravine below it.
    if(root.z==1. && point.z<37.) base=mix(cityGround(xy),base,smoothstep(-2.,37.,point.z));
    ` : ""}
    opacity=root.z>=2. ? root.z-2. : 1.;
    float z=base+point.z;
    // 阴影投射按物体自身相对锚点的高度 point.z 计算，杜绝陡崖石块借悬崖高差拉出几十米黑条甩到海面。
    float shadowH=max(0.,point.z);
    if(castShadow){
        xy+=vec2(.72,.52)*min(shadowH,240.);
        z=cityGround(xy)+.045;
    }
    world=vec3(xy,z);
    gl_Position=cityProject(world);
    int p=int(abs(point.w));
    albedo=vec3(p>>16,(p>>8)&255,p&255)/255.;
    lit=point.w<0.?1.:0.;
}`,
                `#version 300 es
precision highp float;
${hasWaterMask ? cityWaterGLSL : ''}
uniform bool castShadow;
in vec3 world;
in vec3 albedo;
in float opacity;
in float clearance;
${stem || reef || airborne || stoneField || seaRocks || cavern || grotto ? cityTurfGLSL : ""}
${grotto ? "uniform float cityHalf;" : ""}
flat in float lit;
out vec4 color;
void main(){
    if(clearance<=0.) discard;
    if(castShadow){
        float waterFade=${hasWaterMask ? '1.-smoothstep(.42,.62,cityWet(world.xy))*.88' : '1.'};
        color=vec4(${grotto ? '.21' : reef || airborne ? '.26' : '.29*(1.-lit)'}*waterFade,0.,0.,1.);
        return;
    }
    vec3 n=normalize(cross(dFdy(world),dFdx(world)));
    float sun=max(0.,dot(n,vec3(-.54,-.39,.74)));
    vec3 light=vec3(.65,.71,.78)+sun*vec3(.61,.53,.41);
    ${stem ? `
    // Large-scale leaf clusters and fissures use world coordinates and fade before aliasing.
    vec2 p=world.xy+world.z*vec2(.74,.42);
    float px=length(fwidth(p));
    float leaves=smoothstep(.008,.058,albedo.g-albedo.r);
    vec2 grain=mix(vec2(world.x+world.y*.8+26.*sin(world.z*.009),world.z*.16),p,leaves);
    float t=wash(grain*.044)+.48*wash(world.yz*.071)+.58*wash(world.xz*.093)*(1.-smoothstep(3.,9.,px));
    float flecks=smoothstep(.13,.36,t);
    light*=.96+.23*t;
    light+=leaves*vec3(.16,.14,.055)*flecks;
    ` : ""}
    vec3 surface=albedo*mix(light,vec3(1.),lit);
    ${reef ? `
    if(opacity>.998){
        float grain=wash((world.xy+.37*world.z)*.058)+.38*wash(world.yz*.033);
        float warm=smoothstep(.13,.39,albedo.r-albedo.b);
        float blue=.279-.152*warm+.040*grain;
        surface=mix(surface,vec3(.055,.269,.346),blue)*(.979+.079*grain+.052*sun);
    }` : ""}
    ${cavern ? `
    vec2 column=world.xy+world.z*vec2(.35,.18);
    float striae=wash(column*.157)+.57*wash(vec2(world.z*.14,column.y*.068));
    float glow=smoothstep(.045,.296,albedo.g-albedo.r);
    vec3 basalt=albedo*vec3(.369,.383,.481)+vec3(.031,.063,.094);
    surface=mix(basalt,albedo,glow)*(.87+.23*striae+.18*sun);
    ` : ""}
    ${grotto ? `
    if (opacity>.998) {
        vec2 p=world.xy+world.z*vec2(.31,.054);
        float vein=wash(p*.062)+.37*wash(world.yz*.076);
        float seam=wash(vec2(.013*(p.x+p.y),world.z*.113+.19*vein));
        float shaft=.64+.39*exp(-9.5*dot(world.xy/cityHalf,world.xy/cityHalf));
        vec3 mineral=albedo*(vec3(.491,.541,.653)+sun*vec3(.637,.587,.491)+.136*vein+.112*seam);
        float bloom=smoothstep(.095,.36,albedo.g-albedo.r)+smoothstep(.41,.73,albedo.r-albedo.b);
        float icy=smoothstep(.71,.92,albedo.g)*smoothstep(.72,.93,albedo.b);
        surface=mix(mineral,albedo*(1.+.097*vein),clamp(.14+bloom+.51*icy,0.,1.));
        surface=mix(surface*shaft,vec3(.071,.134,.193),.036+.31*(1.-shaft));
    }
    ` : ""}
    ${seaRocks ? `
    if(opacity>.998) {
        vec2 plane=world.xy+world.z*vec2(.14,.086);
        float grain=wash(plane*.069)+.45*wash(world.yz*.136)+.31*wash(world.xz*.216);
        float bed=wash(vec2(.008*(plane.x+plane.y),world.z*.079)+.187*grain);
        float line=wash(vec2(.044*(plane.x+plane.y),world.z*.178)+.32*bed);
        float ice=${site?.proto === 'nat-icefjord' ? '1.' : '0.'};
        float cap=smoothstep(.67,.97,abs(n.z));
        float tide=1.-smoothstep(2.,mix(24.,7.,ice),world.z+4.*grain);
        vec3 sky=mix(vec3(.553,.603,.667),vec3(.621,.709,.765),ice);
        vec3 stone=albedo*(sky+sun*vec3(.548,.479,.399));
        float fissure=1.-smoothstep(.014,.167,abs(grain+.31*bed));
        float striae=.214*grain+.219*bed+.132*line-.134*fissure;
        stone*=1.+striae*(1.-.46*cap)*(1.-.34*ice);
        stone=mix(stone,vec3(.095,.307,.379)+.069*grain,tide*(.31+.13*ice));
        surface=mix(stone,albedo,ice*.23)+.028*paperTooth();
    }` : ""}
    ${stoneField ? `
    if(opacity>.998) {
        vec2 plane=world.xy+world.z*vec2(.217,.01);
        float rib=wash(plane*.032)+.38*wash(plane*.133);
        float ledge=wash(vec2(dot(plane,vec2(.007,.005)),world.z*.059+.163*rib));
        float occlusion=smoothstep(.28,.99,abs(n.z));
        vec3 rock=albedo*(vec3(.537,.582,.595)+vec3(.601,.523,.449)*sun+.157*rib+.082*ledge);
        rock+=.024*paperTooth()-.053*occlusion;
        float ember=smoothstep(.291,.61,albedo.r-albedo.b);
        surface=mix(rock,albedo,ember);
    }` : ""}
    ${airborne ? `
    if(opacity>.998){
        vec2 plane=world.xy+world.z*vec2(.91,.38);
        float grain=wash(plane*.058)+.5*wash(world.yz*.132)+.066*paperTooth();
        float shadeAmount=.33+.67*smoothstep(-.07,.148,albedo.r-albedo.b);
        float bands=wash(vec2(world.z*.129,.012*plane.y))+.43*wash(plane*.046);
        vec3 sky=vec3(.446,.499,.562)+vec3(.76,.696,.619)*sun;
        vec3 stone=albedo*(sky+.108*grain+.082*bands);
        surface=mix(surface,stone,shadeAmount);
        surface=mix(surface,vec3(.45,.57,.68),.064);
    }` : ""}
    color=vec4(surface,opacity);
}`
            );
            this.shadow = gl.getUniformLocation(this.shader, 'castShadow');
            this.vao = gl.createVertexArray()!;
            gl.bindVertexArray(this.vao);
            this.vertices = gl.createBuffer()!;
            gl.bindBuffer(gl.ARRAY_BUFFER, this.vertices);
            gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(m.verts), gl.STATIC_DRAW);
            gl.enableVertexAttribArray(0);
            gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 28, 0);
            gl.enableVertexAttribArray(1);
            gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 28, 16);
            this.elements = gl.createBuffer()!;
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.elements);
            gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.ids), gl.STATIC_DRAW);
            this.count = m.ids.length;
            gl.bindVertexArray(null);
            gl.bindBuffer(gl.ARRAY_BUFFER, null);
            } catch (err) {
                this.dispose();
                throw err;
            }
        }
        draw(frame: CitySceneFrame, shadow = false): void {
            const { gl } = this;
            if (this.shader) {
                frame.bind(this.shader);
                gl.uniform1i(this.shadow, Number(shadow));
                gl.bindVertexArray(this.vao);
                const solid = this.count - this.airCount;
                gl.drawElements(gl.TRIANGLES, solid, gl.UNSIGNED_INT, 0);
                if (!shadow && this.airCount) {
                    gl.enable(gl.BLEND);
                    gl.blendFuncSeparate(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA,gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
                    gl.depthMask(false);
                    gl.drawElements(gl.TRIANGLES, this.airCount, gl.UNSIGNED_INT, 4*solid);
                    gl.depthMask(true);
                    gl.disable(gl.BLEND);
                }
                gl.bindVertexArray(null);
            }
            if (!shadow) this.cascade?.draw(frame);
        }
        dispose(): void {
            const { gl } = this;
            this.cascade?.dispose(gl);
            if (this.shader) gl.deleteProgram(this.shader);
            gl.deleteBuffer(this.vertices);
            gl.deleteBuffer(this.elements);
            gl.deleteVertexArray(this.vao);
        }
    };
})(globalThis as typeof globalThis & NoiseCoreScope);
