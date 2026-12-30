// Local metres are normalised to a 22-unit plot. XY follows the map, Z is up.
// The plan, relief, site and underwater atlas all consume the same closed solids.
type LandmarkPoint = [number, number, number];
type LandmarkBank = [x: number, y: number, tint: number];
type LandmarkVertex = LandmarkPoint & { onBed?: boolean; tint?: number; alpha?: number; banks?: readonly LandmarkBank[] };
type LandmarkFace = [ink: number, a: LandmarkVertex, b: LandmarkVertex, c: LandmarkVertex];
type LandmarkPeak = { x: number; y: number; w: number; h: number };
declare var LandmarkKits: {
    seed(worldSeed: number, identity: string | number): number;
    basinProfile(
        form: number,
        closed: boolean
    ): { rim: LandmarkPeak[]; crags: LandmarkPeak[]; pool: number; gate: number };
    treeRoots(form: number): {
        ridges: [x: number, y: number, height: number, halfWidth: number][][];
        grove: LandmarkPoint[];
    };
    treeCrown(form: number): 'broad' | 'spire' | 'fork';
    variation(form: number): {
        sample(slot: number): number;
        jitter(slot: number): number;
        count(slot: number, low: number, high: number): number;
        phase: number;
    };
    drawLot(ctx: CanvasRenderingContext2D, lot: LandmarkLot, age: LandmarkAge): void;
    part(a: WonderOutcrop): readonly LandmarkFace[];
    drawOutcrops(ctx: CanvasRenderingContext2D, site: WonderTopography): void;
    model(
        id: string,
        fine: boolean,
        seed?: number,
        inTerrain?: boolean,
        age?: LandmarkAge,
        survey?: LandmarkSurvey
    ): readonly LandmarkFace[] | undefined;
    draw(
        ctx: CanvasRenderingContext2D,
        id: string,
        x: number,
        y: number,
        width: number,
        view: 'plan' | 'atlas',
        age?: LandmarkAge,
        seed?: number,
        inTerrain?: boolean
    ): void;
    height(id: string, seed?: number, age?: LandmarkAge, survey?: LandmarkSurvey): number;
    giant(id: string): boolean;
    width(id: string, radius: number): number;
};
(function (G: typeof globalThis & { DataNaturals?: { BY_ID: Record<string, { kit?: string }> } }) {
    'use strict';
    type Pt = LandmarkPoint;
    const { sin, cos, PI, abs, round, min, max, hypot } = Math;
    const tau = 2 * PI;
    const { components, pt, polar } = LandmarkParts;
    const { chalk, stone, wood, red, teal, gold, azure, water, foam, lilac, coral } = LandmarkParts.inks;
    const shellStream = 0x73b8b4;
    // City, atlas and deep-map renderers share the instance, not the prototype.
    const { seed, variation } = LandmarkPlan;
    // The relief and the illustrated stamp share a broken rim, its opening and
    // the central outcrops. A salt basin is enclosed even when the peaks are low.
    function basinProfile(form: number, closed: boolean) {
        const { count, sample, phase, jitter } = variation(form);
        const gate = PI * 0.5 + 0.52 * jitter(1),
            gap = closed ? 0 : 0.46 + 0.44 * sample(2);
        const pool = closed ? 1.63 + 2.63 * sample(3) : 4.65 + 0.87 * sample(3);
        const size = count(4, 11, 18),
            ridge = 0.58 + 0.68 * sample(5);
        const rim = [];
        for (let j = 0; j < size; j++) {
            const t = (j * tau) / size;
            if (!closed && Math.min(t, tau - t) < gap) continue;
            const a = gate + t,
                r = 6.7 + 0.45 * cos(3 * a + phase) + 0.29 * jitter(10 + j);
            const w = 26.2 / size + 0.28 * sample(29 + j);
            const high = 1.17 + (1 - sin(a)) * (0.83 + 0.81 * cos(a * 2 + phase)) + 0.93 * sample(49 + j);
            rim.push({ x: r * cos(a), y: r * sin(a), w, h: Math.max(1.35, ridge * high) });
        }
        const group = count(6, 1, closed ? 4 : 3);
        const crags = Array.from({ length: group }, (_, j) => {
            const a = phase + (j * tau) / group,
                reach = group === 1 ? 0.61 : 1.26 + 0.63 * sample(73 + j);
            const h = (j ? 1.6 : 3.16) + 2.36 * sample(81 + j);
            return { x: reach * cos(a), y: reach * sin(a), w: group === 1 ? 1.91 : 1.15 + 0.35 * sample(90 + j), h };
        });
        return { pool, rim, crags, gate };
    }

    // Named recipes share a small set of builders. Lookup happens before any
    // geometry is allocated, including when the town uses a different renderer.
    type Components = ReturnType<typeof components>;
    const recipes: Record<string, (parts: Components) => void> = {
        // River markets and states.
        'academy-senate'({ sample, count, fine, cone, box, flag, stairs, column, vault, eaves, place, rail, line }) {
            const bays = count(1, 8, 13),
                height = 4.2 + 1.63 * sample(2);
            const radius = 6.75 + sample(3) * 1.12;
            const arc = 4.08 + 0.91 * sample(5);
            const span = arc / bays;
            const variety = count(6, 0, 2);
            const banners = [0x8d3431, 0x365a7c, 0xd27938, 0x577050, 0x8e3850];
            cone(stone, 0, 0, 0, radius + 1.92, 0.46, radius + 1.84, 24);
            cone(0xe6c595, 0, 0, 0.46, radius + 1.69, 0.23, radius + 1.61, 24);
            cone(0xd5a262, 0, 0, 0.69, 3.62, 0.062);
            for (let i = 0; i < bays; i++) {
                const a = -PI * 0.5 + ((i + 0.5) / bays - 0.5) * arc;
                const [x, y] = polar(0, 0, 0, radius, a);
                const h = height + (variety === 2 ? 2.28 * cos(a + PI * 0.5) : 0);
                const width = 2 * radius * sin(span * 0.5);
                const gate = i === 0 || i === bays - 1;
                const closed = gate || (variety === 1 && i % 3 === 0);
                const ink = banners[count(i + 10, 0, banners.length - 1)];
                place(x, y, 0.69, a + PI * 0.5, () => {
                    box(0xcb9e6a, 0, -0.14, 0, width * 1.031, 2.63, 0.62);
                    box(chalk, 0, -0.14, 0.6, width * 1.053, 2.71, 0.21);
                    if (closed) {
                        box(0xffda96, 0, -0.197, 0.81, width * 0.924, 2.1, h - 0.83);
                        box(wood, 0, 0.88, 0.84, width * 0.49, 0.08, h * 0.412);
                        if (fine) {
                            vault(0, 0.963, 1 + h * 0.399, width * 0.238, 0.73, 0.211, 0.24);
                            for (const s of [-1, 1]) column(s * width * 0.31, 0.946, 0.85, 0.134, h * 0.421);
                        }
                        eaves(0, 0, h, width * 1.168, 3.54, 1.38, 0x165258, 0.31);
                    } else {
                        for (const s of [-1, 1]) {
                            column(s * width * 0.364, 0.86, 0.82, 0.173, h - 1.04);
                            column(s * width * 0.443, -1.09, 0.76, 0.165, h - 0.98);
                        }
                        box(wood, 0, 0, h - 0.27, width * 1.12, 2.74, 0.287);
                        eaves(0, 0, h, width * 1.184, 3.31, 0.73, teal, 0.92);
                        box(ink, 0, -0.95, h - 2.14, width * 0.58, 0.09, 1.86);
                        if (fine) box(gold, 0, -0.89, h - 1.83, width * 0.59, 0.045, 0.096);
                    }
                    if (gate || i % 3 === 1) flag(0, 0, h + (closed ? 1.18 : 0.63), 2.76, ink);
                    const benches = gate ? 1 : 2;
                    for (let j = 0; j < benches; j++) {
                        const w = width * (0.74 - 0.17 * j);
                        box(0x9c6543, 0, 1.49 + 0.72 * j, 0, w, 0.59, 0.717 - j * 0.32);
                        if (fine)
                            for (let k = 0; k < 3; k++)
                                box(ink, (k - 1) * 0.306 * w, 1.5 + 0.72 * j, 0.718 - j * 0.32, 0.28 * w, 0.51, 0.14);
                    }
                });
            }
            const rounds = count(8, 2, 4);
            for (let j = 0; j < rounds; j++) cone(chalk, 0, 0, 0.75 + j * 0.296, 2.47 - j * 0.317, 0.297);
            const z = 0.75 + rounds * 0.296;
            cone(red, 0, 0, z, 1.19, 0.082);
            box(wood, 0, -0.33, z + 0.08, 1.12, 0.61, 1.13);
            box(gold, 0, -0.33, z + 1.21, 1.39, 0.81, 0.151);
            if (fine)
                for (const s of [-1, 1]) {
                    column(s * 2.81, radius - 0.164, 0.69, 0.309, 2.37);
                    cone(gold, s * 2.81, radius - 0.164, 3.06, 0.44, 0.8, 0.11);
                    rail([s * 1.62, radius + 0.78, 0.69], [s * 1.62, radius + 3.03, 0], 0.58, stone);
                    line(red, [s * 0.54, 1.64, 0.77], [s * 0.78, radius + 1.64, 0.71], 0.093);
                }
            stairs(0, radius + 1.38, 0, 3.16, 1.84, 0.69, 5);
        },

        // Geology
        'nat-arches'({ sample, fine, count, phase, form, jitter, quad, tri, mix, wash }) {
            const { lobes } = LandmarkPlan.field('nat-arches', form);
            const stoneGrain = NoiseCore.simplex2(form);
            const high = count(66, 0, lobes.length - 2);
            const stone = (z: number, vein: number) =>
                mix(0x48535a, mix(0x93816b, 0xd5c39e, 0.39 + vein), 0.17 + 0.64 * z);
            // Cut each opening through one continuous sloping caprock. The
            // eroded vault recedes behind the lip on both sides of the arch.
            const rows = fine ? 16 : 6,
                ridges = fine ? 13 : 5;
            for (let i = 0; i < lobes.length - 1; i++) {
                const l = lobes[i],
                    r = lobes[i + 1],
                    width = r.x - l.x;
                const skew = jitter(i + 61) * 0.33;
                const opening = Math.min(0.61 * width + 0.74, (l.height + r.height) * (i === high ? 0.431 : 0.29));
                const segments = fine ? Math.ceil(width * 10) : 14;
                function cross(t: number) {
                    const x = l.x + width * t,
                        bend = sin(PI * t);
                    const y = l.y + (r.y - l.y) * t + bend * (0.25 * sin(x + phase) + 0.084 * sin(x * 3.3));
                    const f = Math.min(1, max(0, (width * t - 0.54 * l.rx) / (width - 0.54 * (l.rx + r.rx))));
                    const toe = f + skew * f * (1 - f);
                    const arch = (4 * toe * (1 - toe)) ** (0.41 + 0.26 * sample(i + 121));
                    const throat = arch * opening - 0.34 - 0.139 * sin(x * 2.7) - 0.047 * cos(7.4 * x);
                    const z = l.height + (r.height - l.height) * t;
                    const fault = 0.31 * stoneGrain(x * 0.88, 6.7) + 0.138 * stoneGrain(x * 2.21, 2.6);
                    const end = i === 0 ? 1.14 * (1 - t) ** 6 : i === lobes.length - 2 ? 1.64 * t ** 5 : 0;
                    const top = max(throat + 0.83, z - (i === high ? 0.42 : 0.76) * bend + fault - end);
                    const span = l.ry + (r.ry - l.ry) * t - 0.43 * bend + 0.097 * sin(x * 4.13);
                    function bank(side: number) {
                        const wall: Pt[] = [];
                        const h = top - 0.16 + side * 0.125 * cos(2.42 * x);
                        const sill = throat + side * 0.114 * sin(2.79 * x + phase);
                        for (let k = 0; k <= rows; k++) {
                            const level = sill + ((h - sill) * k) / rows;
                            const vein = sin(4.33 * x + 0.39 * level + phase * side);
                            const joint = (0.5 + 0.5 * vein) ** 9;
                            const bedding = sin(5.35 * (level + 0.136 * x)) + 0.39 * cos(10.3 * level + x);
                            const lip = 0.23 * (1 - k / rows) ** 6 + 0.29 * (k / rows) ** 5;
                            const notch = 0.14 * Math.exp(-((level - 0.39) ** 2) / 0.143);
                            const scar = stoneGrain(x * 1.48 + 0.14 * level, side * 7 + 0.46 * level);
                            const breadth =
                                span * (0.91 - lip - notch - 0.162 * joint + 0.058 * bedding + 0.103 * scar);
                            wall.push(pt(x + 0.047 * scar, y + side * breadth, level));
                        }
                        return wall;
                    }
                    const front = bank(1),
                        back = bank(-1);
                    const a = front[rows],
                        b = back[rows],
                        crest = [a];
                    for (let k = 1; k < ridges; k++) {
                        const s = k / ridges;
                        const v = a[1] + s * (b[1] - a[1]);
                        const joint = stoneGrain(x * 3.7, v * 4.3);
                        const rise = 0.27 + 0.19 * stoneGrain(1.16 * x, 1.33 * v) + 0.081 * joint;
                        crest.push(pt(x + 0.04 * joint, v, a[2] + s * (b[2] - a[2]) + rise * sin(s * PI)));
                    }
                    crest.push(b);
                    return { front, back, crest, keel: pt(x, y, throat + 0.32 * arch) };
                }
                let a = cross(0);
                for (let j = 0; j < segments; j++) {
                    const b = cross((j + 1) / segments);
                    for (const face of ['front', 'back'] as const) {
                        const left = a[face],
                            right = b[face];
                        for (let k = 0; k < rows; k++) {
                            const [x, , z] = left[k];
                            const vein = 0.156 * sin(z * 5.35 + 0.73 * x) + 0.119 * cos(3.7 * x + phase);
                            quad(k ? stone(z, vein) : 0x675e56, left[k], right[k], right[k + 1], left[k + 1]);
                        }
                        quad(0x45424a, a.keel, b.keel, right[0], left[0]);
                    }
                    for (let k = 0; k < ridges; k++) {
                        const [x, y] = a.crest[k];
                        const cover = 0.39 + 0.79 * stoneGrain(0.78 * x, 1.13 * y) + 0.314 * stoneGrain(x * 4, y * 3.1);
                        const moss = mix(0xb3a571, 0x6e7d45, cover);
                        quad(
                            mix(0xc1aa84, moss, sin((PI * (k + 0.5)) / ridges) * 1.53),
                            a.crest[k],
                            b.crest[k],
                            b.crest[k + 1],
                            a.crest[k + 1]
                        );
                    }
                    if (j === 0 || j === segments - 1) {
                        const end = j === 0 ? a : b;
                        for (let k = 1; k <= rows; k++)
                            quad(
                                stone(end.front[k][2], 0),
                                end.front[k - 1],
                                end.front[k],
                                end.back[k],
                                end.back[k - 1]
                            );
                        for (let k = 1; k < ridges; k++) tri(0x968466, end.crest[0], end.crest[k], end.crest[k + 1]);
                    }
                    a = b;
                }
            }
            // Broken buttresses use the same tidal notch as the main wall.
            function stack(x: number, y: number, w: number, d: number, h: number, key: number) {
                const n = fine ? 12 : 7;
                const drift = 0.24 * jitter(key + 14);
                let prev: Pt[] = [];
                for (const f of fine ? [-0.19, 0.04, 0.18, 0.33, 0.72, 0.95, 1] : [-0.19, 0.22, 0.83, 1]) {
                    const ring: Pt[] = [];
                    for (let j = 0; j < n; j++) {
                        const a = ((j + 0.19 * jitter(key + j)) * tau) / n;
                        const r =
                            (1.09 - 0.32 * f - 0.13 * Number(f === 0.18) - 0.23 * Number(f === 1)) *
                            (0.96 + 0.22 * jitter(key + j * 3) + 0.07 * sin(j * 3 + f * 7));
                        ring.push(
                            pt(
                                x + w * (r * cos(a) + drift * f),
                                y + d * r * sin(a),
                                h * f * (1 + 0.18 * sin(a + key) + 0.065 * jitter(key + 3 * j))
                            )
                        );
                    }
                    if (prev.length)
                        for (let j = 0; j < n; j++) {
                            const l = (j + 1) % n;
                            quad(stone(h * f, 0.163 * jitter(key + j)), prev[j], prev[l], ring[l], ring[j]);
                            if (f === 1) tri(stone(h, 0.06), ring[j], ring[l], pt(x + w * drift, y, h));
                        }
                    prev = ring;
                }
            }
            for (const [i, q] of lobes.entries()) {
                const { x, y, rx, ry, height } = q;
                const k = 157 * i;
                stack(x, y, rx, ry, height * (i === 0 ? 0.68 : i === lobes.length - 1 ? 0.93 : 0.81), k);
                for (let j = 0; j < (fine ? 15 : 5); j++) {
                    const side = j % 2 ? -1 : 1;
                    const t = sample(k + j + 158),
                        key = k + j * 21;
                    const h = height * (0.83 - 0.73 * t) * (0.59 + 0.43 * sample(key + 29));
                    stack(
                        x + jitter(key) * rx * 0.72,
                        y + side * ry * (0.59 + 0.69 * t),
                        rx * (0.3 + 0.21 * sample(41 + key)),
                        ry * 0.39,
                        h,
                        key
                    );
                }
                // Breakers form off the exposed stacks. The first buttress is
                // part of the headland and gets its surf from the shoreline.
                if (!fine || !i) continue;
                for (let j = 3; j < 11; j++) {
                    const begin = 0.24 + 2.72 * sample(k + j + 821);
                    const span = 0.29 + 0.92 * sample(k + j + 613);
                    function surf(t: number, edge: number) {
                        const a = begin + span * t,
                            foam = sin(PI * t);
                        const r =
                            1.286 +
                            0.051 * j +
                            0.083 * sin(6.4 * a + k) +
                            0.064 * sin(15.8 * a + j) +
                            edge * 0.056 * foam;
                        const p = polar(x, y, 0.009 + 0.002 * j, rx * r, a, ry * r);
                        return wash(p, 0xc1e9df, (edge ? 0.63 : 0.18) * foam);
                    }
                    for (let v = 0; v < 14; v++) {
                        const a = surf(v / 14, 1);
                        const b = surf((v + 1) / 14, 1);
                        if (Math.min(a[0], b[0]) < lobes[0].x + 1.54 * lobes[0].rx) continue;
                        quad(0x8ec2bc, surf(v / 14, 0), a, b, surf((v + 1) / 14, 0));
                    }
                }
            }
            const tip = lobes[lobes.length - 1];
            for (let j = 0; j < count(201, 4, 8); j++) {
                const h = (j ? 0.24 : 1.47) + 0.78 * sample(j + 204);
                stack(
                    tip.x + 1.27 + 1.4 * jitter(j + 373),
                    tip.y + 2.33 + 1.81 * sample(j + 236),
                    h * 0.37,
                    h * 0.49,
                    h,
                    j + 123
                );
            }
        },
        // Magical craft

        // Giant vistas
        'magic-skywater'({
            form,
            inTerrain,
            fine,
            sample,
            jitter,
            phase,
            sheet,
            mix,
            wash,
            plateau,
            place,
            copse,
            foliage,
            spume,
            pool,
            mist
        }) {
            const { flow, span, basins, inlet, center, station } = LandmarkPlan.aerialRiver(form);
            const along = fine ? 294 : 72;
            const waterline = flow;
            const spills = basins.map((b, j) => {
                const i = round(b.t * along);
                const extent = Math.max(2, round((0.021 + 0.012 * sample(91 + j)) * along));
                return { ...b, i, extent };
            });
            const spillAt = (t: number, u: number) => {
                let amount = 0;
                for (const { i, extent, side } of spills) {
                    if (u * side <= 0) continue;
                    const e = (t * along - i) / extent;
                    if (abs(e) < 1.67) amount += Math.exp(-1.796 * e * e) * (u * side) ** 4;
                }
                return amount;
            };
            const surface = (t: number, u: number) => {
                const curl = 0.161 * sin(29 * t + phase + u * 6.24) + 0.079 * cos(71 * t - u * 16);
                const d = min(t, 1 - t);
                const cap = max(0, 1 - d / center(0));
                const rim = Math.sqrt(cap * cap + (1 - cap * cap) * u * u);
                const spring = max(0, 1 - 8.67 * d);
                const depth = mix(0x19567f, 0x39b7bf, 0.281 + 0.647 * rim + curl + 0.18 * spring);
                const spill = spillAt(t, u);
                const light = mix(
                    depth,
                    0xd9ffef,
                    rim ** 13 * (0.379 + curl) * (1 - 0.731 * spill) + 0.058 * cos(u * 21 + 35 * t)
                );
                const tint = mix(light, 0x7ae3db, spill * 0.523);
                return wash(flow(t, u), tint);
            };
            sheet(0x24628a, along, fine ? 18 : 6, (row, s) => {
                const t = station(row);
                const u = 2 * s - 1;
                if (s === 0 || s === 1) return surface(t, u);
                const p = flow(t, u, -span(t) * 0.521 * (1 - u * u) ** 0.66);
                return wash(p, mix(0x214467, 0x499798, 0.228 + 0.551 * abs(u) + 0.221 * sin(34 * t + 4 * u)));
            });
            sheet(0x1886aa, along, fine ? 28 : 9, (row, s) => surface(station(row), 2 * s - 1));
            // Narrow eddies preserve the river's winding course at map scale.
            for (let j = 0; j < (fine ? 144 : 17); j++) {
                const u = j % 4 === 0 ? (j % 8 ? -0.963 : 0.975) : 0.947 * jitter(571 + j);
                const x = 0.88 * sample(78 + j);
                const len = Math.min(1 - x, 0.039 + 0.208 * sample(228 + j));
                const w = 0.018 + 0.046 * sample(161 + j);
                sheet(0xd1fff5, fine ? 27 : 7, 1, (t, s) => {
                    const k = x + t * len;
                    const v = u + 0.038 * sin(48 * k + phase) + 0.012 * sin(106 * k + j) + (s - 0.5) * w * sin(t * PI);
                    return wash(
                        waterline(k, max(-0.991, min(0.991, v)), 0.026),
                        j % 7 === 0 ? 0x8bccff : 0xc6fff2,
                        (0.17 + 0.52 * u * u) * sin(t * PI)
                    );
                });
            }
            for (const [j, bowl] of spills.entries()) {
                const { x, y, side, shift, turn, radius, i, extent } = bowl;
                if (!inTerrain) pool(x, y, 0, radius * 1.3, water, 0.79);
                // Rows start on the exact same edges as the river. Negative
                // time is a converging current still on the horizontal sheet.
                const rim = (e: number) => station((i + extent * e) / along);
                const pour = (t: number, e: number, front: number): Pt => {
                    if (t < 0) return flow(rim(e) + 0.012 * t, side * (1 + 1.876 * t), 0.021);
                    const [a, b, z] = flow(rim(e), side);
                    const lip = sin(t * PI * 0.5),
                        fall = t * t;
                    const shake = 0.038 * sin(26 * t + 8 * e + phase) + 0.068 * sin(9 * t + 1.83 * e);
                    const flare = (1.21 + 0.17 * sin(phase + j)) * t * (1 - t);
                    const arc = sin(t * PI);
                    const u = a + (turn + 0.118 * e) * lip + 0.064 * sin(t * 13.1 + e) * arc;
                    const v = b + side * (shift * lip + flare + front + shake * t);
                    const height = z * (1 - fall) - 0.046 * t * t + 0.069 * arc * sin(15 * t + e);
                    return [u, v, height];
                };
                const sections = fine ? 46 : 12;
                sheet(0x96e6e7, extent * 2, sections, (s, t) => {
                    const e = s * 2 - 1;
                    const root = surface(station((i - extent + round(2 * extent * s)) / along), side);
                    if (t === 0) return wash(root, root.tint!, 1);
                    const run = 0.144 * sin(e * 24.881 + t * 3) + 0.152 * cos(e * 37 + phase + t);
                    const aerated = mix(0x38a6b9, 0xe0f8fc, 0.216 + run + 0.741 * t * t + 0.273 * abs(e));
                    const ink = mix(root.tint!, aerated, 1 - Math.exp(-7.8 * t));
                    const alpha = 1 - (1 - Math.exp(-12 * t)) * (0.14 + 0.243 * t + 0.55 * abs(e) ** 6);
                    return wash(pour(t, e, 0), ink, alpha);
                });
                for (let m = 0; m < (fine ? 79 : 13); m++) {
                    const key = m + j * 514;
                    const w = 0.014 + 0.092 * sample(167 + key);
                    const e = 0.963 * jitter(420 + key);
                    const f = 0.014 + (0.096 + 0.179 * sample(key + 614)) * sample(32 + key);
                    const color = m % 3 ? 0xe4fffc : 0x94ebf1;
                    const start = -0.059 - 0.349 * sample(613 + key);
                    sheet(color, fine ? 45 : 10, 1, (h, s) => {
                        const t = start + (1 - start) * h;
                        const strand =
                            e + (s - 0.5) * w * (1 + 0.41 * t) + 0.119 * sin(t * 5.91 + phase + j) * max(0, t);
                        const p = pour(t, strand, f * sin(max(0, t) * PI * 0.771));
                        const alpha = (0.084 + 0.559 * sample(727 + key)) * (0.146 + 0.796 * sin(h * PI) ** 0.74);
                        return wash(p, color, alpha);
                    });
                }
                if (fine)
                    for (let m = 0; m < 51; m++) {
                        const e = 0.987 * jitter(214 + m + j * 78);
                        const h = 0.185 * sample(721 + m + j * 59);
                        const p = pour(h, e, 0.013);
                        p[2] += 0.028 + 0.056 * sample(198 + m);
                        const r = 0.053 + 0.094 * sample(727 + m);
                        mist(p, r, r * 0.57, 0xc8fff2, 0.33);
                    }
                spume(x, y, radius * 0.94, j * 519);
                if (fine)
                    for (let i = 0; i < 96; i++) {
                        const t = 0.12 + 0.873 * sample(336 + i);
                        const p = pour(t, 1.28 * jitter(891 + i), 0.157 + 0.477 * sample(i + 873));
                        mist(p, 0.023 + 0.057 * sample(418 + i), 0.126, 0xddfffa, 0.571);
                    }
            }
            // The sources are wooded hanging valleys. The sloping lips meet
            // the same stream centreline used by the falling water.
            for (const side of [-1, 1]) {
                const key = side < 0 ? 63 : 753;
                const [x, y, z] = flow(center(side < 0 ? 0 : 1), 0);
                const rx = 2.154 + 0.338 * sample(key + 4),
                    ry = 2.31 + 0.618 * sample(key + 11);
                const channel = (u: number, v: number) => inlet(x + u, y + v);
                const margin = (u: number, v: number, h: number) => {
                    const { distance, z: surface } = channel(u, v);
                    const rise = 0.274 * Math.tanh((distance - 0.005) * 3.68);
                    const ridge = Math.min(1, Math.max(0, distance * 1.5));
                    return surface - z + rise + Math.max(-0.221, h) * ridge;
                };
                place(x, y, z, 0, () => {
                    const top = plateau(rx, ry, 3.26 + 0.946 * sample(key + 38), key, true, false, margin);
                    for (let j = 0; j < (fine ? 64 : 7); j++) {
                        const i = key + j,
                            a = phase + 2.399 * j;
                        const r = 0.56 + 0.397 * sample(i + 618);
                        const p = top(a, r);
                        const h = 0.261 + 0.693 * sample(763 + i);
                        if (channel(p[0], p[1]).distance < 0.127 + 0.32 * h) continue;
                        if (j % 7 === 0) {
                            place(...p, a, () => plateau(h * 0.59, h * 0.737, h * 0.81, i, true, true), 1, 0.22);
                        } else if (j % 3 === 1) foliage(...p, 0.27, h * 0.294, 0x668440, i, false);
                        else copse(p, h, j % 2 ? 0x345c41 : 0x2a594d, i);
                    }
                    if (!fine) return;
                    for (let i = 0; i < 82; i++) {
                        const a = i * 2.398 + phase;
                        const [u, v, w] = top(a, 0.945 + 0.127 * sample(i + 156));
                        if (channel(u, v).distance < 0.115) continue;
                        const h = 0.411 + 2.562 * sample(127 + i + key) ** 2;
                        const rad = 0.013 + 0.044 * sample(22 + i);
                        sheet(0x62783c, 9, 1, (t, s) => {
                            const dx = 0.133 * cos(a) + 0.069 * t + 0.073 * sin(6 * t + i);
                            return wash(
                                [u + t * dx + (s - 0.5) * rad * (1 - t), v + 0.167 * t * sin(a), w - h * t],
                                mix(0x97ac54, 0x324843, t)
                            );
                        });
                    }
                });
                for (let j = 0; j < (fine ? 18 : 4); j++) {
                    const a = phase + j * 2.39,
                        r = 2.424 + 1.328 * sample(key + j + 194);
                    const w = j < 5 ? 0.294 + 0.339 * sample(j + key) : 0.051 + 0.142 * sample(j + key + 901);
                    const h = z - 1.07 + 2.13 * jitter(72 + j);
                    if (channel(side * 0.42 + r * cos(a), r * sin(a)).distance < 0.35 + w) continue;
                    place(
                        x + side * 0.42 + r * cos(a),
                        y + r * sin(a),
                        h,
                        a,
                        () => {
                            const cap = plateau(w, w * 0.91, w * 1.61, j + key, true, true);
                            if (w > 0.373) copse(cap(a, 0.31), w * 0.82, 0x476841, j + key);
                        },
                        1,
                        0.328 * jitter(j + key)
                    );
                }
            }
            if (fine)
                for (let j = 0; j < 142; j++) {
                    const t = sample(34 + j),
                        o = (j % 2 ? 1 : -1) * (1.026 + 0.429 * sample(65 + j));
                    const p = waterline(t, o, 0.326 * jitter(118 + j));
                    mist(p, 0.027 + 0.038 * sample(j + 451), 0.042, 0xbafff3, 0.643);
                }
        },
        'magic-tortoise'({
            form,
            sample,
            jitter,
            fine,
            phase,
            place,
            orb,
            boat,
            line,
            sheet,
            mix,
            wash,
            spume,
            mist,
            inTerrain
        }) {
            const { length, width, radius, surface, course, streamHalfWidth } = LandmarkPlan.carapace(form);
            const noise = NoiseCore.simplex2(form ^ 0x27d4eb2d);
            function skin(x: number, y: number, z: number, a: number) {
                // Sink the roots under the same eroded shore as the island.
                // Retain the original crest of the head and paddles at sea.
                const r = radius(x, y);
                if (r < 0.85) z = min(z, -0.34);
                else if (r < 1.05) {
                    // Allow for a triangle crossing a narrow ledge between
                    // samples. Its inboard half still needs to clear rock.
                    const bank = surface(x, y).z;
                    const shore = max(bank, surface(x * 0.981, y * 0.981).z);
                    // Cross sea level at the waterline itself. The first
                    // wet strip stays shallow before the limb rises offshore.
                    const contact = min(0.011, -0.028 * bank);
                    z = min(z, max(-0.34, contact, -1.05 * shore - 0.431));
                }
                const grain = noise(x * 3.26, y * 3.51);
                const scale = Math.abs(cos(x * 5.63 + grain * 1.33) * sin(y * 6.43 + grain));
                const speckle = noise(x * 10.71, z * 7.26);
                const dark = mix(0x142f36, 0x4c665d, 0.336 + 0.42 * z + 0.27 * grain);
                const tone = mix(dark, 0xac925e, 0.147 * speckle + 0.318 * scale ** 3 + 0.061 * a);
                return wash([x, y, z], mix(tone, 0x408792, 0.778 / (1 + Math.exp(6.11 * (z - 0.23)))));
            }
            const curl = 0.41 * jitter(251);
            const head = (t: number, u: number) => {
                const brow = 0.641 + 0.522 * Math.exp(-(((t - 0.661) * 4.447) ** 2)) + 0.041 * sin(22 * t);
                const span = 1.279 * brow * (1 - 0.793 * t ** 8);
                const x = curl * t + 0.171 * sin(4 * t) + u * span;
                const y = length - 1.82 + 5.183 * t - (0.273 + 0.41 * t ** 4) * u * u * t;
                const h = 0.536 + 0.943 * sin(t * PI * 0.861) ** 2 + 0.179 * t + 0.064 * sin(34 * t) * (1 - t);
                const plate = cos(u * 6.1 + sin(8 * t)) * 0.049 + 0.05 * sin(37 * t + 0.3 * u);
                const orbit = Math.exp(-(((t - 0.693) * 15) ** 2 + ((abs(u) - 0.72) * 6) ** 2));
                const z = (h + plate + 0.092 * orbit) * Math.sqrt(max(0, 1 - u * u)) - 0.19 - 0.89 * t ** 12;
                return skin(x, y, z, 1 - t);
            };
            sheet(0x42554d, fine ? 59 : 17, fine ? 37 : 11, (t, s) => head(t, 2 * s - 1));
            const foamLine = (path: (t: number) => Pt, offset: number, key: number, thick: number) => {
                for (let i = 0; i < (fine ? 12 : 2); i++) {
                    const from = 0.776 * sample(key + i);
                    const span = Math.min(1 - from, 0.132 + 0.376 * sample(i + key + 72));
                    const lift = 0.048 + 0.079 * sample(i + key + 8);
                    const shift = 0.09 + 0.691 * sample(i + key + 15) ** 1.57;
                    sheet(0xd9fffc, 18, 2, (u, s) => {
                        const t = from + span * u;
                        const [x, y] = path(t);
                        const r = shift + (s - 0.5) * thick * sin(u * PI) + 0.049 * sin(32 * t + phase + i);
                        return wash(
                            [x + 0.68 * offset * r, y + r, lift],
                            i % 3 === 0 ? 0x7ac5bf : 0xe9fff3,
                            (s === 0.5 ? 0.74 : 0.025) * sin(PI * u)
                        );
                    });
                }
            };
            for (const sign of [-1, 1]) {
                const [x, y, z] = head(0.712, sign * 0.753);
                orb(0x1e302e, x, y, z + 0.04, 0.159, 0.097, 0.95);
                orb(0xbb9247, x + sign * 0.043, y + 0.036, z + 0.109, 0.079, 0.055, 0.76);
                orb(0x142a24, x + sign * 0.047, y + 0.048, z + 0.138, 0.052, 0.041, 0.79);
                sheet(0x47533f, 16, 4, (t, s) => {
                    const a = (t - 0.5) * PI;
                    return skin(
                        x + sign * (0.14 * sin(a) - 0.211 * s),
                        y - 0.161 + 0.216 * sin(a),
                        z + 0.077 + 0.121 * s + 0.085 * cos(a),
                        0.1
                    );
                });
                for (let j = 0; j < 4; j++) {
                    const q = 0.132 + 0.206 * j;
                    sheet(0x58634c, 20, 4, (t, s) => {
                        const v = 0.454 + 0.441 * t + 0.04 * sin(PI * t);
                        const a = q + 0.046 * sin(t * 6) + 0.061 * sin(t * PI) * s;
                        const [px, py, pz] = head(v, sign * a);
                        return wash(
                            [px, py, pz + 0.021 + 0.041 * sin(PI * t) * sin(PI * s)],
                            mix(0x394b42, 0x8c814c, 0.542 * sin(PI * t) * sin(PI * s))
                        );
                    });
                }
                const [u, v, w] = head(0.894, sign * 0.371);
                orb(0x1c2623, u, v, w + 0.028, 0.054, 0.035, 0.8);
                foamLine((t) => head(t, sign * (0.981 - 0.049 * t)), sign, 71 + sign, 0.234);
                for (let i = 0; i < 2; i++) {
                    const aft = i === 1;
                    const base = aft ? -3.538 : 2.42;
                    const reach = (aft ? 4.092 : 7.627) + 0.4 * jitter(73 * sign + i);
                    const arc = (aft ? -3.218 : 2.492) + 0.874 * jitter(i + 287 * sign);
                    const fluke = (t: number, q: number) => {
                        const paddle =
                            (aft ? 1.104 : 1.647) * (0.514 + 0.637 * sin(t * PI) ** 0.78) * (1 - 0.916 * t ** 3);
                        const bend = sin(PI * t);
                        const x = sign * (width * 0.607 + t * reach - q * paddle * 0.28);
                        const y = base + arc * t + (aft ? -0.68 : 1.84) * bend + q * paddle;
                        const rim = 1 - t ** 4;
                        const z =
                            0.782 * rim * (1 - q * q) +
                            (0.12 + 0.154 * sin(t * PI * 2)) * rim -
                            0.284 -
                            0.136 * t * t +
                            0.064 * noise(x * 1.119, y * 1.231);
                        const rib = 0.616 * t + 0.273 * sin(t * PI);
                        const bevel = 0.037 * cos(14 * q + 0.74 * sin(t * 4)) * rib;
                        return skin(x, y, z + bevel, Math.abs(q));
                    };
                    sheet(0x3f6055, fine ? 54 : 15, fine ? 26 : 6, (t, s) => fluke(t, 2 * s - 1));
                    foamLine((t) => fluke(t, 0.744), sign, 911 + sign + i * 101, 0.273);
                    if (fine)
                        for (let j = 0; j < 44; j++) {
                            const [x, y] = fluke(0.184 + 0.74 * sample(j + 81), 0.718 + 0.134 * jitter(j));
                            mist([x, y, 0.066], 0.081 + 0.24 * sample(92 + j), 0.117, 0xafefe3, 0.546);
                        }
                }
            }
            // Narrow runnels leave the saddle on the animal's back, then
            // tumble off the last exposed plate into the ocean.
            const river = (t: number, s: number): Pt => {
                const { x, y } = course(t);
                const u = x + streamHalfWidth * s;
                const z = surface(u, y).z;
                return [u, y, Math.max(0.069, z + 0.1)];
            };
            // Closely sample the broken summit before the river reaches
            // the smoother plates. Leave the mouth exactly on its endpoint.
            const banks: LandmarkBank[] = [];
            sheet(shellStream, fine ? 312 : 59, fine ? 7 : 4, (row, s) => {
                const t = row * (1 - 0.46 * (1 - row) ** 2);
                const tint = mix(0x397c81, 0xb4e3d7, s * 0.47 + 0.351 * t ** 3);
                const p = wash(river(t, s * 2 - 1), tint);
                // The plan needs the full surface. The scene fits the same
                // pair of banks at each station to its own terrain triangles.
                if (inTerrain) {
                    if (s === 0 || s === 1) banks.push([p[0], p[1], tint]);
                    p.banks = banks;
                }
                return p;
            });
            const [u, v] = river(1, 0);
            spume(u, v, 0.631, 170);
            if (fine) {
                // Water curls around the exposed ledges and separates behind
                // the trailing limbs. Each patch follows the actual shoreline.
                for (let j = 0; j < 198; j++) {
                    const a = phase + j * 2.39996;
                    const len = 0.066 + 0.237 * sample(198 + j);
                    const distance = 0.133 + 1.38 * sample(j + 737) ** 2;
                    const w = 0.097 + 0.218 * sample(j + 1249);
                    sheet(0xd6ffef, 15, 2, (t, s) => {
                        const b = a + t * len;
                        const cp = cos(b),
                            sp = sin(b);
                        const edge = 0.974 / radius(cp, sp);
                        const r = edge + distance + w * (s - 0.5) * sin(PI * t) + 0.061 * sin(57 * b + phase);
                        const flicker = 0.641 + 0.287 * sin(4 * t + 0.48 * j);
                        return wash(
                            [r * cp, r * sp, 0.077],
                            j % 2 === 0 ? 0x89d6d1 : 0xe6fff2,
                            (s === 0.5 ? 0.78 : 0.04) * flicker * sin(PI * t) * Math.exp(-distance)
                        );
                    });
                }
            }
            if (fine) {
                const side = sample(1230) > 0.5 ? 1 : -1;
                place(side * 5.31, 9.1, 0.035, 0.416 * side, () => {
                    boat(0, 0, 0, 0.539);
                    line(0x714935, [0.03, 0, 0.17], [0.03, 0, 0.975], 0.019, 0.011);
                    sheet(0xf1dcac, 9, 5, (t, s) => [
                        0.02 + s * (0.53 - 0.41 * t),
                        0.134 * sin(PI * s),
                        0.373 + 0.551 * t
                    ]);
                });
            }
        },
        'magic-tidewall'({ form, jitter, sample, fine, phase, sheet, mix, wash, mist, boat, line, place, spume }) {
            const { face, height, volume, gyres, peak } = LandmarkPlan.breaker(form);
            const n = fine ? 211 : 43;
            const air = 0xe5fff7;
            const current = NoiseCore.simplex2(form ^ 0x4a53bd41);
            const lip = (t: number, s: number) => {
                const v = 0.71 + s * 0.29;
                const [x, y, z] = face(t, v);
                const d = volume(t) * (0.173 * sin(187 * t + phase) + 0.095 * sin(417 * t + 17 * s));
                return pt(x, y + d * 0.51, z + d);
            };
            // The back eases into the ocean over a long fetch. The front
            // curls over itself and a translucent lip trails off the crest.
            sheet(0x155671, n, fine ? 26 : 9, (t, s) => {
                const [x, y, z] = face(t, 0.817);
                const f = volume(t);
                const glare = 0.23 * current(t * 47, s * 6) + 0.172 * sin(t * 31 + s * 9 + phase);
                const tint = mix(0x174268, 0x49c2c7, 0.163 + 0.52 * s + glare);
                const depth = (1 - s) * f * (4.832 + 0.566 * sin(24 * t + phase));
                return wash([x, y - depth, z * s ** 1.52 - 0.023], mix(tint, 0xf3ffff, s ** 13 * 0.89));
            });
            sheet(0x1e829a, n, fine ? 42 : 13, (t, s) => {
                const [x, y, z] = face(t, s);
                const turn = 0.27 * sin(6.281 * t + phase) + 0.051 * cos(t * 17 + 3.54 * s);
                const light = 0.136 * current(t * 64 + s * turn * 7, s * 3.71) + 0.053 * current(248 * t, s * 12.41);
                const eddy = 0.13 * sin(11.3 * t - 6.4 * s + phase);
                const blue = mix(0x102c50, 0x177796, 0.21 + light + 0.48 * s + eddy);
                const turquoise = mix(blue, 0x42bfbd, 0.074 + light + 0.978 * s ** 2);
                const lace = 0.863 * s ** 8 + 0.72 * Math.exp(-s * 13.61) + light;
                return wash([x, y, z], mix(turquoise, air, lace));
            });
            // A pod is visible through the sunlit layers under the break.
            for (let j = 0; j < (fine ? 15 : 4); j++) {
                const t = j === 0 ? peak : 0.19 + 0.601 * sample(j + 141);
                const h = j === 0 ? 0.257 : 0.112 + 0.239 * sample(j + 182);
                const r = j === 0 ? 0.083 : 0.006 + 0.024 * sample(j + 704);
                const ink = j === 0 ? 0x061d38 : 0x092f51;
                const local = (u: number, v: number) => {
                    const a = t + (u - 0.5) * 2 * r;
                    const rise = 0.591 * r * sin(3.14 * u + phase) + 1.58 * r * v;
                    return wash(face(a, h + rise, 0.089), ink, j === 0 ? 0.87 : 0.697);
                };
                sheet(ink, j === 0 ? 28 : 8, 4, (u, v) => {
                    const start = 0.743 + Math.cos(PI * u) * 0.438;
                    const half = Math.sin(PI * u) ** 0.583 * start * 0.706;
                    return local(u, half * (v - 0.5));
                });
                for (const side of [-1, 1]) {
                    sheet(ink, 5, 1, (u, s) => local(0.926 + 0.142 * u + 0.12 * s * (1 - u), side * 0.521 * u));
                    if (j === 0)
                        sheet(ink, 6, 1, (u, s) =>
                            local(0.35 + 0.317 * u - 0.182 * s * (1 - u), side * (0.148 + 0.431 * u))
                        );
                }
            }
            // Wind shreds the lip into foam and suspended spray.
            sheet(air, n, fine ? 13 : 5, (t, s) => {
                const p = lip(t, s);
                const froth = 0.71 + current(t * 126, s * 9) * 0.36;
                return wash(p, mix(0x7cdddd, air, froth), Math.min(1, s * 7.21) * (1 - s ** 5) * 0.91);
            });
            if (fine) {
                for (let i = 0; i < 262; i++) {
                    const t = 0.012 + 0.976 * sample(i + 81);
                    const v = 0.11 + 0.814 * sample(i + 519);
                    const w = 0.00061 + 0.001794 * sample(i + 30);
                    const len = Math.min(v, 0.062 + 0.288 * sample(123 + i));
                    const alpha = 0.093 + 0.36 * v * v;
                    const shear = (0.014 + 0.061 * sample(i + 481)) * jitter(i + 76);
                    sheet(0xc3f4f1, 16, 1, (u, s) => {
                        const a = t + shear * u * len + 0.001 * sin(7 * u + i) + w * s * sin(PI * u);
                        return wash(face(a, v - len * u, 0.039), 0xcaefee, alpha * sin(PI * u));
                    });
                }
                for (let i = 0; i < 724; i++) {
                    const t = 0.007 + 0.985 * sample(i + 787);
                    const b = 0.211 + 0.722 * sample(i + 119);
                    const [x, y, z] = lip(t, b);
                    const w = 0.057 + 0.441 * sample(i + 349) ** 2;
                    const f = volume(t);
                    const gust = sample(i + 169) ** 3 * f;
                    mist(
                        [x + gust * 0.571, y - 0.47 * gust, z + 0.41 * w + 1.061 * gust],
                        w,
                        w * 0.867,
                        air,
                        0.41 + 0.31 * f
                    );
                    if (i % 2 === 0)
                        mist([x + gust, y + 0.22 * gust, z + 0.338 + gust * 1.93], 0.029, 0.071, air, 0.891);
                }
                for (let i = 0; i < 143; i++) {
                    const t = 0.012 + 0.976 * sample(314 + i);
                    const [x, y, z] = lip(t, 0.998);
                    const l = Math.min(0.36 + height(t) * sample(i + 284) ** 2 * 0.796, z);
                    const w = 0.011 + 0.127 * sample(i + 523) ** 2;
                    sheet(0xccfff4, 12, 1, (u, s) => {
                        const spread = w * (s - 0.5) * (1 - 0.78 * u);
                        const p: Pt = [
                            x + spread + 0.102 * sin(3 * u + i) + 0.186 * u,
                            y + 0.43 * u,
                            z - l * u ** 1.37
                        ];
                        return wash(p, air, 0.03 + 0.73 * (1 - u) ** 2);
                    });
                }
            }
            for (let j = 0; j < (fine ? 14 : 3); j++) {
                const t = (j + 0.5 + 0.27 * jitter(713 + j)) / (fine ? 14 : 3);
                const [x, y] = face(t, 0);
                spume(x, y, 0.638 + 0.89 * sample(j + 131), 271 * j);
            }
            for (let i = 0; i < (fine ? 108 : 12); i++) {
                const start = 0.782 * sample(641 + i);
                const length = 0.041 + 0.159 * sample(i + 843);
                const d = 0.182 + 4.25 * sample(i + 372) ** 2;
                sheet(air, 25, 2, (u, s) => {
                    const a = start + length * u;
                    const [x, y] = face(a, 0);
                    const z = 0.022 + 0.035 * sample(416 + i);
                    const fold = 0.078 * cos(134 * a + phase) + 0.06 * sin(252 * a + i);
                    const r = d + fold + 0.214 * sin(PI * u) * (s - 0.5);
                    return wash([x, y + r, z], 0xbcf8ef, ((s === 0.5 ? 0.571 : 0.036) * sin(PI * u)) / (1 + 0.61 * d));
                });
            }
            // As the crest dies away, two unequal gyres draw white streaks
            // around a dark eye. All bands taper at the ends and break up
            // with distance, leaving a low-water passage beyond the wall.
            for (const { cx, cy, radius, side } of gyres) {
                const swirl = (a: number, r: number): Pt => {
                    const flow = r * (1 + 0.078 * sin(3 * a + phase) + 0.069 * sin(7 * a + phase * r));
                    const x = flow * cos(a),
                        y = flow * 0.85 * sin(a);
                    return [cx + x * radius, cy + (y + side * 0.27 * x) * radius, 0.062 + 0.026 * sin(17 * a + phase)];
                };
                for (let i = 0; i < (fine ? 39 : 8); i++) {
                    const a = phase + i * 2.399;
                    const size = 0.178 + 1.312 * sample(i + 1);
                    const span = (0.56 + 2.828 * sample(87 + i)) * (1.5 - 0.46 * size);
                    const width = 0.016 + 0.101 * sample(i + 242) ** 3;
                    sheet(0x9fe3df, fine ? 31 : 13, 2, (t, s) => {
                        const angle = a + side * t * span;
                        const r = size * (1 - 0.31 * t) + 0.018 * sin(19 * t + i) + (s - 0.5) * width * sin(PI * t);
                        return wash(
                            swirl(angle, r),
                            i % 3 ? 0xbcefeb : 0xffffff,
                            (s === 0.5 ? 0.392 + 0.467 * sample(i + 809) : 0) * sin(PI * t)
                        );
                    });
                }
                for (let j = 0; j < (fine ? 7 : 2); j++) {
                    const a = phase + j * 2.399,
                        r = 0.54 + 0.296 * sample(j + 137);
                    const depth = 0.31 + 0.526 * sample(j + 238);
                    sheet(air, fine ? 33 : 11, 6, (s, t) => {
                        const reach = sin(PI * s);
                        const theta = a + side * s * (1.31 + 0.59 * sample(j + 68));
                        const p = swirl(theta, r * (1 - 0.45 * s) + t * 0.133 + 0.019 * sin(theta * 13));
                        p[2] = -0.019 + depth * reach * (0.41 + 0.054 * sin(s * 42 + phase)) * sin(PI * t) ** 1.7;
                        return wash(p, mix(0x386988, air, sin(PI * t) ** 3), reach * sin(PI * t) ** 0.49);
                    });
                }
            }
            for (const side of [-1, 1]) {
                if (!fine) continue;
                const [u, v] = face(0.5 + 0.192 * side, 0);
                place(u, v + 5.67, 0.041, 0.39 * side, () => {
                    const r = 0.421 + 0.168 * sample(812 + side);
                    boat(0, 0, 0, r);
                    line(0x503633, [0.03, 0, 0.19], [0.03, 0, 1.62 * r], 0.019, 0.012);
                    sheet(0xf9cd98, 8, 5, (t, s) => [
                        0.02 + s * r * (1.32 - 1.12 * t),
                        r * 0.28 * sin(PI * s),
                        r * (0.561 + 0.97 * t)
                    ]);
                });
            }
        },
        'magic-veil'({ form, fine, quad, tri, orb, sample }) {
            const { folds, slice } = LandmarkPlan.curtain(form);
            const n = fine ? 139 : 57;
            for (let k = 0; k < folds; k++) {
                const ink = [0xb293e4, 0x7461b5, 0x43adcc, 0x57f1d5, 0xadefe4];
                for (let j = 0; j < n; j++) {
                    const low = slice(j / n, k),
                        hi = slice((j + 0.864) / n, k);
                    const a = low.point,
                        b = hi.point;
                    const edge = [
                        0.031 + 0.211 * sample(182 + k * n + j),
                        0.317,
                        0.489,
                        0.633,
                        0.784,
                        0.829 + 0.16 * sample(j + 33)
                    ];
                    for (let v = 0; v < 5; v++) {
                        if ((j + k) % 3 === 0 && v < 2) continue;
                        quad(ink[v], a(edge[v]), b(edge[v]), b(edge[v + 1]), a(edge[v + 1]));
                    }
                    if (j % 3 === 0) {
                        const mid = slice((j + 0.47) / n, k).point;
                        tri(0xd6fff9, a(0.81), b(0.81), mid(1.073 + sample(112 + j + k) * 0.242));
                        tri(0x96cec7, a(0.59), b(0.59), mid(-0.039));
                    }
                    if (fine && j % 4 === 1) {
                        const [x, y, z] = a(1.12);
                        orb(0xd0fdf8, x + 0.14, y + 0.81 * sample(j + 7), z, 0.069, 0.095);
                    }
                }
            }
        },
        'cave-hourglass'({ fine, sample, phase, count, jitter, sheet, mix, wash, tri, line, crag }) {
            const n = fine ? 107 : 37;
            const throat = 11.41 + 1.24 * sample(7);
            const pile = 2.89 + 0.51 * sample(162);
            const lip = 5.73 + 0.84 * sample(13);
            const width = (a: number) =>
                lip * (1 - 0.391 * max(0, sin(a)) + 0.09 * cos(3 * a + phase) + 0.042 * sin(9 * a - phase));
            const crack = (a: number) => 0.51 * cos(5 * a + phase) + 0.22 * sin(13 * a) + 0.19 * sin(19 * a - phase);
            const skirt = (a: number) => 1.89 - 0.37 * sin(a) + 0.67 * crack(a);
            const crown = (a: number) => 4.21 - 0.92 * sin(a) + 0.47 * crack(a);
            const rim = (a: number, s: number) => {
                const cut = 0.17 * sin(14 * s + 2.31 * crack(a)) + 0.24 * sin(7 * a + phase + s);
                return width(a) + s * (1.21 + cut - 0.68 * s + 0.31 * crack(a));
            };
            // An eroded vault, with the dry sand recessed inside the broken rim.
            sheet(0x996849, n, fine ? 22 : 10, (t, s) => {
                const a = t * tau;
                const ridge = crack(a) + 0.18 * sin(11 * a - 4 * s + phase);
                const r = 0.172 + (width(a) - 0.172) * s;
                const level = 0.44 * s ** 0.53 + 0.56 * s ** 2;
                const z = throat + 4.01 * level + s ** 2 * (crown(a) - 4.01 + 0.31 * (1 - s) * ridge);
                const grain = sin(29 * s + 2.91 * ridge + 0.34 * sin(16 * a));
                const sand = mix(0x654137, 0xecca83, 0.19 + 1.17 * level + 0.117 * ridge + 0.047 * grain);
                const crust = mix(0x684038, 0xc38e63, 0.46 + 0.43 * ridge + 0.17 * grain);
                return wash(polar(0, 0, z, r, a), mix(sand, crust, (s - 0.78) * 6.01 + 0.43 * ridge));
            });
            sheet(0x77493e, n, fine ? 13 : 6, (t, s) => {
                const a = t * tau;
                const r = rim(a, s);
                const z = throat + crown(a) * (1 - s) + skirt(a) * s;
                const shade = 0.53 + 0.27 * crack(a) - 0.27 * s + 0.15 * sin(21 * s + 2.1 * (r - width(a)));
                return wash(polar(0, 0, z, r, a), mix(0x412e37, 0xba855e, shade));
            });
            sheet(0x4e3234, n, 7, (t, s) => {
                const a = t * tau;
                const r = 0.172 + s * (rim(a, 1) - 0.172);
                return wash(
                    polar(0, 0, throat + s * skirt(a) - 0.59 * sin(s * PI), r, a),
                    mix(0x332731, 0x855445, 0.63 * s + 0.29 * crack(a))
                );
            });
            // The overhead beds return to ground in a horseshoe of buttresses.
            const supports = count(64, 7, 10);
            for (let j = 0; j < supports; j++) {
                const a = PI * (0.963 + (1.084 * (j + 0.19 * jitter(j + 10))) / (supports - 1));
                const w = width(a),
                    h = throat + crown(a) + 0.69 * jitter(31 + j);
                const r = 1.3 + 0.63 * sample(62 + j);
                sheet(0x7d5347, fine ? 25 : 13, fine ? 17 : 8, (t, s) => {
                    const b = t * tau;
                    const ribs = 0.23 * cos(3 * b + a) + 0.14 * sin(7 * b - s * 3) + 0.061 * sin(13 * b + phase);
                    const flare = 0.59 + 1.17 * (1 - s) ** 5 + 0.66 * s ** 5;
                    const radius = r * (flare + ribs) * Math.min(1, 5.7 * (1 - s));
                    const u = w + 0.83 + 1.97 * sin(PI * s) + 0.46 * (1 - s);
                    const z = -1.68 + (h + 1.68) * s + s * 0.31 * ribs * radius;
                    const band = sin(2.86 * z + 0.43 * cos(a) + 0.73 * ribs);
                    const shade = 0.29 + ribs + 0.12 * band + 0.13 * cos(2 * a) + 0.16 * sin(PI * s);
                    return wash(polar(u * cos(a), u * sin(a), z, radius, b), mix(0x432e37, 0xb98760, shade));
                });
            }
            // The lower cone spreads to an uneven apron and sinks under the
            // surrounding floor. Dust softens the impact of the falling grains.
            sheet(0xd39f61, n, fine ? 21 : 8, (t, s) => {
                const a = t * tau;
                const drift = 0.13 * sin(3 * a + phase) + 0.083 * sin(7 * a + 0.73 * s);
                const r = 8.37 * s * (1 + drift) + 0.09 * s * crack(a);
                const z = pile * (1 - s) ** 1.36 + 0.317 * s * sin(5 * a + 3.26 * s) - 0.82 * s ** 5;
                const spill = 0.023 * sin(47 * s + 13 * drift + 0.38 * crack(a));
                const shade = 0.94 - 0.86 * s + s * (0.19 * crack(a) + 0.49 * drift) + spill;
                return wash(polar(0, 0, z + spill * s, r, a), mix(0x965c43, 0xf9d791, shade));
            });
            if (fine) {
                const rock = [0x6d443a, 0x9c6850, 0x96654a, 0xc58e5f];
                for (let j = 0; j < 59; j++) {
                    const a = j * 2.4 + phase;
                    const p = polar(0, 0, throat + skirt(a), rim(a, 1) - 0.29, a);
                    const reach = 0.12 + 0.77 * sample(j + 73) ** 2;
                    line(0x805342, [p[0], p[1], p[2] + 0.36], [p[0], p[1], p[2] - reach], 0.071 + reach * 0.17, 0.019);
                    if (j % 3 === 0) continue;
                    const r = 0.21 + 0.46 * sample(j + 13);
                    const [x, y] = polar(0, 0, 0, 7.31 + 0.94 * jitter(61 + j), a);
                    crag(x, y, -r, r * 1.3, r * 1.49, j, rock, 0.27, 0.77);
                }
            }
            const head = throat - pile + 0.33;
            for (let j = 0; j < (fine ? 19 : 7); j++) {
                const a = phase + j * 2.4;
                const spread = 0.12 + 0.46 * sample(97 + j);
                sheet(0xf2c17a, 12, 4, (t, s) => {
                    const w = (s - 0.5) * (0.229 + 0.214 * t + t ** 6);
                    const r = spread * (0.21 + 0.21 * t + t * t) + 0.044 * sin(a + t * 13);
                    const z = throat + 0.13 - head * t;
                    const p: Pt = [r * cos(a) - w * sin(a), r * sin(a) + w * cos(a), z];
                    return wash(p, mix(0xce9756, 0xffdf9c, t + 0.31), (0.79 - 0.43 * t) * sin(PI * s));
                });
            }
            if (fine)
                for (let j = 0; j < 324; j++) {
                    const f = sample(j + 39),
                        a = j * 2.4;
                    const [x, y, z] = polar(0, 0, throat - f * head, (0.15 + f ** 2) * sample(881 + j), a);
                    const r = 0.014 + 0.021 * sample(972 + j);
                    tri(0xffdc96, [x - r, y, z], [x + r, y, z], [x, y, z - r * 3.13]);
                }
        },
        'sea-mother'({ sample, count, jitter, phase, rock, medusa, fan, inTerrain }) {
            // 伞缘花瓣和发光子体顺流排列，礁群沿弧线而生，正投影仍能读到触须。
            const height = 8.08 + 3.66 * sample(1),
                radius = 5.29 + 1.76 * sample(2);
            const crown = 0.48 + 0.376 * sample(4);
            medusa(-1.23, -1.66, height, radius, crown);
            if (sample(8) > 0.42)
                for (let j = 0; j < count(9, 1, 3); j++) {
                    const a = phase + j * 1.98;
                    const [x, y] = polar(0, 0, 0, 7.68, a);
                    medusa(x, y, 3.83 + 2.48 * sample(19 + j), 0.97 + 0.59 * sample(23 + j));
                }
            if (inTerrain) return;
            for (let i = 0; i < 8; i++) {
                const [x, y] = polar(-1.2, -0.6, 0, 8.72, 1.43 + 0.57 * jitter(5) + 0.284 * (i - 2));
                rock(azure, x, y, 0, 1.44, 1.04);
                fan(x, y, 0.9, 0.86 + 1.24 * sample(10 + i), i % 2 ? lilac : coral);
            }
        },
        'magic-belfry'({
            form,
            sample,
            fine,
            phase,
            sheet,
            tri,
            wash,
            mix,
            path,
            mist,
            copse,
            line,
            orb,
            jitter,
            crag
        }) {
            const { arch, width, abutment } = LandmarkPlan.chasm(form);
            const { facet } = variation(form);
            const span = 3.558 + 0.539 * sample(45),
                lip = 3.32 + 0.814 * sample(12);
            const throat = arch - 1.03,
                rise = throat - lip;
            const basalt = 0x373739,
                sienna = 0xb59467,
                sulphur = 0xf0ce87;
            // A hollow joint in the bridge projects down as the bell. Its
            // shoulders enter the gorge walls well below their eroded crest.
            // The wall has inclined joints as well as beds. Carry the same
            // cross-section along the arch and inset the softer seams.
            const breaks = 15 + Math.floor(6 * sample(722));
            const side = (a: number) => Math.sign(a) * abs(a) ** 0.46;
            const bridge = (t: number, b: number): Pt => {
                const x = 2 * t - 1;
                const along = t * breaks + 0.31 * cos(2 * b + phase) + 0.39 * facet(4.7 * x, cos(b) + phase);
                const block = Math.floor(along);
                const f = along - block;
                const joint = 0.587 * (jitter(731 + block) * (1 - f) + jitter(732 + block) * f);
                const crack = (1 - 2 * min(f, 1 - f)) ** 3;
                const haunch = max(0, abs(x) - 0.476);
                const widthZ = 1.66 + 0.342 * joint + 0.625 * x * x - 0.29 * crack;
                const crown = arch - 1.42 * x * x - 5.26 * haunch + 0.24 * sin(5.63 * x + phase);
                const bed = x * x * (2.72 + 1.36 * sample(724));
                const height = side(sin(b));
                const z = crown + height * (widthZ * 0.716 + bed) + joint * 0.744;
                const exposed = abs(sin(3.29 * z + phase + 2 * x + 0.17 * joint));
                const cap = widthZ + 0.15 * exposed - 0.14 * (1 - exposed) ** 3 + 0.078 * cos(13 * b + phase);
                // Narrow the shoulders into the rock before closing the cut.
                // Leave the unsupported central arch and bell throat clear.
                const taper = max(0, (abs(x) - 0.59) / 0.41);
                const root = taper * taper * (3 - 2 * taper);
                const y = (cap * side(cos(b)) + 0.318 * sin(x * 8.63 + phase)) * (1 - 0.51 * root);
                const length = width + 1.636;
                const u = x * length + (1 - root) * 0.174 * sin(b * 2 + phase + x * 3);
                if (!root) {
                    // Even where a seam cuts high into the soffit, the bell's
                    // narrow crown must still meet the arch.
                    const neck = throat - 0.31 + 0.43 * (u * u + y * y) + 4 * (1 + height);
                    return [u, y, min(z, neck)];
                }
                const bank = Math.sign(x);
                const seat = abutment(bank, y);
                const depth = 1.37 + (1 - height) * 3.69;
                return [u + root * (seat.x - bank * length), y, z + root * (seat.z - depth - z)];
            };
            const ends: LandmarkVertex[][] = [[], []];
            const bedrock = 0x514c43;
            sheet(bedrock, fine ? 159 : 43, fine ? 57 : 17, (t, s) => {
                // The flattened cross-section grows fastest near each axis.
                // Give those arcs more samples without increasing face count.
                const q = s === 1 ? 0 : tau * s;
                const a = q - 0.211 * sin(4 * q);
                const p = bridge(t, a);
                const [x, y, z] = p;
                const stratum = facet(x * 0.69 + 0.5 * y, y * 0.89 - 0.27 * z);
                const seam = sin(3.29 * z + phase + x * 0.23 + stratum);
                const face = facet(1.71 * x - 0.4 * z + 0.51 * y, 1.41 * y + 0.7 * stratum);
                const grain = facet(2.73 * x + 0.34 * face, 3.497 * y - 0.28 * x);
                const crack = max(0, 1 - 6.66 * abs(face)) * (0.33 + 0.65 * abs(grain));
                const toe = max(0, (abs(x) / width - 0.69) * 2.8);
                const crest = 0.46 + 0.25 * sin(a) + 0.084 * seam + 0.12 * face + 0.18 * stratum + 0.128 * grain;
                let ink = mix(basalt, 0xb5a489, crest - 0.514 * crack);
                const moss = 1.35 * (sin(a) - 0.55) + 0.87 * stratum + 0.39 * grain - 0.39 * abs(face) - 0.61 * toe;
                ink = mix(ink, mix(0x7a7a49, 0x4e572d, 0.42 + 0.44 * face), moss - 1.25 * crack);
                const point = wash(p, ink);
                if (t === 0 || t === 1) ends[t].push(point);
                return point;
            });
            for (const end of [0, 1]) {
                const ring = ends[end];
                const seat = abutment(end ? 1 : -1, 0);
                const hub = wash([seat.x, 0, seat.z - 5.06], bedrock);
                for (let j = 1; j < ring.length; j++) tri(bedrock, hub, ring[j - 1 + end], ring[j - end]);
            }
            const ledge = [0x393636, 0x464343, 0x56524e, 0x68645d, 0x817864];
            for (let j = 0; j < (fine ? 116 : 23); j++) {
                const t = 0.048 + 0.904 * sample(1380 + j);
                const angle = (j % 2 ? PI : 0) + 0.493 * jitter(j + 289);
                const p = bridge(t, angle);
                const inset = 0.261 + 0.38 * sample(j + 1443);
                crag(
                    p[0],
                    p[1] * (1 - 0.199 * inset),
                    p[2] - 0.587 * inset,
                    inset,
                    1.026 * inset,
                    j + 921,
                    ledge,
                    0.163 * jitter(216 + j)
                );
            }
            for (let j = 0; j < (fine ? 85 : 17); j++) {
                const t = 0.061 + sample(114 + j) * 0.883;
                const a = PI * (0.19 + 0.613 * sample(314 + j));
                const p = bridge(t, a);
                if (j % 4 !== 0) copse(p, 0.21 + 0.516 * sample(171 + j), 0x434d2d, j + 44);
                else
                    crag(p[0], p[1], p[2] - 0.53, 0.421, 0.884, j + 14, [
                        basalt,
                        0x494342,
                        0x605b4f,
                        0x777261,
                        0x6e703d
                    ]);
            }
            for (let j = 0; j < (fine ? 104 : 21); j++) {
                const t = 0.047 + 0.907 * sample(j + 681);
                const a = PI * (1.13 + 0.73 * sample(309 + j));
                const p = bridge(t, a);
                const length = 0.36 + 1.72 * sample(j + 817);
                if (abs(p[0]) < 2.53) continue;
                line(
                    0x5a5148,
                    [p[0], p[1], p[2] + 0.25],
                    [p[0] + 0.18 * jitter(j + 722), p[1], p[2] - length * 0.64],
                    0.153,
                    0.012
                );
                if (j % 3 === 0)
                    path(0x435d34, 0.021, 11, (s) => [
                        p[0] + 0.13 * sin(s * 4.1),
                        p[1] - 0.057 * s,
                        p[2] + 0.048 - length * s
                    ]);
            }
            const bell = (u: number, t: number, inner = false): LandmarkVertex => {
                const a = u * tau;
                const ridge =
                    0.047 * cos(7 * a + phase + t * 0.51) +
                    0.03 * cos(17 * a + t * 0.23) +
                    0.021 * sin(29 * a + 1.7 * t);
                const veining = 0.572 * sin(44 * t + 2 * sin(a * 3) + phase) + 0.414 * sin(103 * t + a * 7);
                const crown = 1 - 0.512 * t ** 4.215 - 0.426 * t ** 13;
                const body = 0.697 + 0.322 * (1 - t) ** 6;
                const shell = span * body * crown * (1 + ridge) + 0.024 * veining;
                const r = inner ? max(0.033, shell - 0.484 - 0.075 * veining) : shell;
                const edge = 0.122 * cos(7 * a + phase) + 0.157 * sin(a * 2) + 0.14 * ridge;
                const z = lip + rise * t + edge * (1 - t) ** 2;
                const hollow = mix(0x352e2e, 0xb06832, 0.836 * (1 - t) ** 6 + 0.22 * veining);
                const stain = 0.36 + 0.21 * veining + ridge + 0.076 * sin(32 * a + t * 8);
                const stone = mix(0x3c403f, 0xa68e69, stain);
                const moss = sin(5 * a + phase + 3 * t) + 0.437 * sin(a * 17 - 0.12 * t);
                const ink = inner ? hollow : mix(stone, 0x42625a, 0.463 + 0.294 * moss);
                return wash([r * cos(a), 0.949 * r * sin(a), z], ink);
            };
            const n = fine ? 147 : 53;
            for (const inner of [true, false]) sheet(basalt, n, fine ? 54 : 19, (u, t) => bell(u, t, inner));
            sheet(sienna, n, 3, (u, s) => {
                const outer = bell(u, 0),
                    inner = bell(u, 0, true);
                const x = outer[0] + (inner[0] - outer[0]) * s,
                    y = outer[1] + (inner[1] - outer[1]) * s;
                return wash([x, y, outer[2] - 0.053 * sin(PI * s)], mix(0xba8a4c, 0xffdf9c, s));
            });
            // Iron-rich bands and vertical calcite runnels, following the lip
            // and cracks rather than a set of circular decorative bands.
            for (let i = 0; i < (fine ? 36 : 12); i++) {
                const a = sample(826 + i),
                    run = 0.121 + 0.417 * sample(932 + i);
                const mid = sample(i + 28) * 0.68;
                sheet(sienna, fine ? 30 : 10, 2, (q, s) => {
                    const u = a + q * run;
                    const t = max(
                        0,
                        min(1, mid + 0.037 * sin(11 * u + phase) + 0.013 * sin(u * 33) + s * 0.011 * sin(q * PI))
                    );
                    const p = bell(u, t);
                    return wash([p[0] * 1.015, p[1] * 1.015, p[2]], i % 4 === 0 ? sulphur : sienna);
                });
            }
            for (let i = 0; i < (fine ? 54 : 13); i++) {
                const u = sample(616 + i),
                    height = 0.15 + 0.526 * sample(i + 911);
                path(i % 3 === 0 ? 0xc89d64 : 0x44504a, 0.023, 17, (s) => {
                    const p = bell(u + 0.006 * sin(s * 6 + phase), s * height);
                    return [p[0] * 1.018, p[1] * 1.018, p[2]];
                });
            }
            sheet(basalt, fine ? 25 : 8, fine ? 31 : 9, (u, t) => {
                const a = tau * u;
                const r = 0.198 + 0.542 * t ** 5 + 0.052 * sin(5 * a + 4 * t);
                return wash(
                    [r * cos(a) + 0.256 * (1 - t), r * sin(a), lip - 1.388 + rise * 1.09 * t],
                    mix(0xd9974f, basalt, 0.32 + t)
                );
            });
            orb(0x966033, 0.257, 0, lip - 1.37, 0.543, 0.721);
            mist([0.257, 0, lip - 1.52], 0.969, 1.32, 0xffbb68, 0.413);
            if (fine)
                for (let i = 0; i < 95; i++) {
                    const a = i * 2.392 + phase,
                        r = 0.34 + 2.891 * sample(640 + i);
                    const p = polar(0, 0, 0.393 + lip * sample(79 + i), r, a);
                    mist(p, 0.04 + 0.061 * sample(i + 125), 0.122, 0xffbb67, 0.725);
                }
        },
        'cave-fossils'({ fine, sample, phase, jitter, sheet, mix, wash, line, orb }) {
            const curve = 1.06 + 0.51 * sample(1);
            const spine = (t: number): Pt => [
                16.21 * t - 9.07,
                0.71 + curve * sin(5.32 * t + phase) + (1 - t) ** 3 * sin(14 * t),
                0.13 + 0.091 * cos(14 * t - phase) + 0.36 * t ** 4
            ];
            const length = fine ? 39 : 25;
            const ivory = (k: number) => mix(0xb69877, 0xe2cfa8, sample(153 + k));
            // The underside of the backbone and ends of the ribs continue
            // into sediment. Fractures leave gaps in the exposed rib cage.
            for (let i = 0; i < length; i++) {
                const t = (i + 0.5) / length;
                const [x, y, z] = spine(t);
                const r = 0.089 + 0.28 * sin(PI * t * 0.79) + 0.04 * jitter(i + 518);
                line(0x91775f, spine(i / length), spine((i + 1) / length), r * 0.68);
                sheet(ivory(i), fine ? 10 : 6, 5, (f, s) => {
                    const a = tau * f;
                    const w = r * (0.84 + 0.31 * cos(s * tau) + 0.067 * sin(a * 3 + phase));
                    const p: Pt = [x + ((s - 0.5) * 15.69) / length, y + w * cos(a), z + w * sin(a)];
                    return wash(p, mix(0x725240, ivory(i), 0.53 + 0.39 * sin(a) + 0.16 * sin(s * PI)));
                });
                if (t < 0.29 || t > 0.86 || i % 2) continue;
                for (const side of [-1, 1]) {
                    const k = i * 8 + side;
                    if (sample(k + 71) < 0.16) continue;
                    const breadth = sin((PI * (t - 0.24)) / 0.68);
                    const reach = 0.99 + 1.73 * breadth + 0.57 * jitter(k + 73);
                    const fracture = sample(k + 33) < 0.37 ? 0.26 + 0.36 * sample(k + 91) : 1;
                    const rise = (0.57 + 0.72 * breadth) * (0.76 + 0.44 * jitter(k + 21));
                    const sweep = 0.86 + 0.83 * jitter(k + 46);
                    sheet(ivory(k), fine ? 13 : 6, fine ? 7 : 5, (f, s) => {
                        const a = tau * s,
                            q = f * fracture;
                        const angle = q * (1.92 + 0.56 * sample(k + 7));
                        const bone = (0.173 + 0.056 * breadth) * (1 - 0.66 * q);
                        const bow = reach * sin(angle) + 0.29 * q;
                        const b = bone * sin(a);
                        const p: Pt = [
                            x - sweep * q ** 1.31 + bone * cos(a),
                            y + side * (bow + b * sin(angle)),
                            z + rise * sin(PI * q) - 0.78 * q * q + b * cos(angle)
                        ];
                        return wash(p, mix(0x775b48, ivory(k), 0.84 - 0.39 * q * q + 0.13 * cos(a)));
                    });
                }
            }
            for (const side of [-1, 1]) {
                const [hip, center] = spine(side < 0 ? 0.28 : 0.79);
                const shoulder: Pt = [hip, center + side * 0.37, 0.18];
                const knee: Pt = [hip + 0.94, center + side * 1.46, 0.09];
                const ankle: Pt = [hip + 0.33, center + side * 2.94, 0.052];
                line(0xb19776, shoulder, knee, 0.31, 0.14);
                orb(0xd5b892, ...knee, 0.227, 0.198);
                line(0xc0a486, knee, ankle, 0.132, 0.091);
                line(0xbaa383, [knee[0] + 0.16, knee[1], 0.021], [ankle[0] + 0.26, ankle[1], 0.081], 0.083, 0.064);
                for (let j = -1; j <= 1; j++)
                    line(0xc7ae88, ankle, [ankle[0] + 0.27 + 0.39 * j, ankle[1] + side * 0.82, -0.08], 0.084, 0.031);
            }
            const [x, y, z] = spine(1);
            // A low broad skull, cheek ridges and a partly detached lower jaw.
            sheet(0xbca27b, fine ? 28 : 16, fine ? 16 : 9, (t, s) => {
                const a = tau * t;
                const skull = sin(PI * s) ** 0.34 * (1.27 - 0.56 * s + 0.24 * cos(4.7 * s));
                const r = skull * (1.02 + 0.082 * cos(3 * a + phase));
                const h = (0.84 - 0.54 * s) * (1 - 0.28 * cos(a * 2));
                const p: Pt = [x - 0.83 + 3.47 * s, y + r * cos(a), z + 0.11 + r * h * sin(a)];
                return wash(p, mix(0x6a5040, 0xe7cea0, 0.61 + 0.34 * sin(a) - 0.12 * cos(3 * a + phase)));
            });
            for (const s of [-1, 1]) {
                const eye: Pt = [x + 0.53, y + 0.861 * s, z + 0.47];
                orb(0x483639, ...eye, 0.39, 0.284, 0.64);
                const horn: Pt = [x - 0.81, y + s * 1.31, z + 0.711];
                line(0xc5a779, [x + 0.84, y + s * 0.72, z + 0.61], horn, 0.17, 0.237);
                line(0xc0a57f, horn, [x - 1.97, y + s * 1.48, z + 0.98], 0.26, 0.042);
                line(0xb29269, [x + 0.14, y + s, 0.03], [x + 2.56, y + s * 0.43, 0.092], 0.19, 0.08);
                line(0xcdb490, [x + 2.56, y + s * 0.43, 0.092], [x + 2.72, y, 0.091], 0.092, 0.137);
                if (fine)
                    for (let i = 0; i < 6; i++) {
                        if (sample(i + 73 + s) < 0.24) continue;
                        const a = x + 1.29 + i * 0.213;
                        const b = y + s * (0.69 - i * 0.061);
                        line(0xebd6af, [a, b, z], [a - 0.062, b, z - 0.36 + 0.119 * jitter(i + 51)], 0.077, 0.014);
                    }
            }
        },
        'cave-pearl'({ sample, fine, phase, sheet, wash, mix, crag }) {
            const r = 4.83 + 0.73 * sample(1);
            const n = fine ? 129 : 55;
            const span = 1.72 * r;
            const dark = [0x152131, 0x203043, 0x324752, 0x4b6769];
            for (let j = 0; j < 23; j++) {
                const a = j * 2.4 + phase;
                const [x, y] = polar(0, 0, 0, r * (0.47 + 0.37 * sample(331 + j)), a);
                crag(x, y, -1.87, 1.41, 1.74 + 0.41 * sample(518 + j), j, dark, 0.26, 0.71);
            }
            // Two fluted valves meet at one hinge. Nacre turns to dark rock
            // at the rolled lip, following the same folds as the outer shell.
            for (const upper of [false, true]) {
                sheet(0x516975, n, fine ? 32 : 16, (t, s) => {
                    const angle = tau * t;
                    const q = 1 - abs(2 * s - 1);
                    const fold =
                        0.089 * cos(16 * angle + 0.39 * sin(9 * angle + phase)) + 0.046 * sin(7 * angle + phase);
                    const ridge = 0.82 + 0.18 * sin(3 * angle + phase);
                    const w = q * (1 + fold * 0.39);
                    const x = r * w * cos(angle) * (1 + 0.22 * sin(angle));
                    const v = (1 + w * sin(angle)) * 0.5;
                    const trough = 1.28 * (1 - q ** 2) - 0.64 * fold * q;
                    const thickness = s <= 0.5 ? 0 : 0.57 * (1 - q ** 4);
                    const rim = 0.26 * sin(angle * 5 + phase) + 0.94 * fold;
                    const y = upper ? -r * 0.86 + v * 2.86 - trough - thickness : span * (v - 0.5);
                    const z = upper ? 1.19 + v * span * 0.77 + rim * q : 1.27 - trough + rim * q - thickness;
                    const band = 0.46 + q * (0.21 * sin(7 * q + 1.91 * sin(angle)) + 0.37 * fold);
                    const shell = mix(0x152133, 0x4e626e, 0.28 + 3 * fold * q + 0.11 * sin(43 * q));
                    const nacre = mix(0x575985, 0x95ebe9, band + 0.31 * (1 - q) + fold * q);
                    const bevel = mix(nacre, 0xd2b5cd, 0.62 * q ** 4 * ridge);
                    return wash([x, y, z], mix(bevel, shell, (s - 0.425 + 0.034 * fold) * 14.7));
                });
            }
            const pearl = 0.399 * r;
            sheet(0x3b415c, fine ? 37 : 13, 11, (t, s) => {
                const u = 2 * t - 1,
                    a = tau * s;
                const w = (1 - u * u) * (0.61 + 0.16 * sin(29 * t + phase));
                return wash(
                    [r * u * 0.73, -0.81 * r + w * cos(a) + 0.73 * u * u, 1.19 + w * sin(a)],
                    mix(0x20314a, 0x887795, 0.83 * w + 0.114 * sin(19 * t))
                );
            });
            sheet(0x6281a6, fine ? 71 : 27, 7, (t, s) => {
                const a = tau * t;
                const w = pearl * (0.59 + 1.24 * s + 0.19 * sin(11 * a + phase) * s);
                const h = 0.73 + 0.29 * sin(s * PI) + s * 0.17 * sin(a * 14) - 0.69 * s ** 4;
                return wash(polar(0, 0, h, w, a), mix(0x766899, 0xacebdc, 1 - s + 0.148 * cos(a * 17)));
            });
            sheet(0xafefff, fine ? 49 : 23, fine ? 26 : 12, (t, s) => {
                const a = t * tau,
                    b = PI * s;
                const u = sin(b) * cos(a),
                    v = sin(b) * sin(a),
                    w = cos(b);
                const tint = 0.36 + 0.46 * w + 0.071 * sin(6 * u - 4 * w);
                const base = mix(0x6374b0, 0x8cfff4, tint);
                const bloom = Math.exp(-3.51 * ((u + 0.29) ** 2 + (w - 0.78) ** 2 + (v - 0.62) ** 2));
                return wash([u * pearl, v * pearl, pearl * (1.13 + w)], mix(base, 0xfffee4, bloom * 1.43));
            });
        },
        'cave-sleeper'({ form, count, jitter, phase, fine, sample, quad, orb, line, path, sheet, mix, wash, rock, box }) {
            const n = count(3, 19, 25);
            const { center, width, deck, span, run, drop, halfDeck } = LandmarkPlan.sleeper(form);
            const pitch = span / n;
            const old = 0xb6925f;
            sheet(0x34343c, fine ? 53 : 25, 13, (t, s) => {
                const [x, y, z] = center(t);
                const a = tau * s,
                    r = width(t);
                return wash(
                    [x, y + 0.79 * r * cos(a), z + r * 0.62 * sin(a)],
                    mix(0x293342, 0x80715b, 0.38 + 0.27 * sin(a) + 0.16 * cos(n * t * tau))
                );
            });
            for (let i = 0; i < n; i++) {
                const t = (i + 0.5) / n;
                const [x, y, z] = center(t);
                const r = width(t);
                const plate = mix(0x3d655e, 0x567d71, sample(i + 23));
                // Overlapping scales follow the spinal tangent, including the
                // steep shoulders where a flat plate would cut through the path.
                sheet(plate, fine ? 19 : 11, 5, (f, s) => {
                    const a = PI * (1.17 * f - 0.086);
                    const v = Math.min(1, max(0, t + ((s - 0.5) * 1.51) / n));
                    const [u, p, q] = center(v);
                    const radius = width(v) * (0.92 + 0.19 * s + 0.097 * sin(s * PI));
                    const tone = 0.42 + 0.36 * sin(a) + 0.19 * sin(a * 7 + phase);
                    const scale = mix(0x243344, plate, tone);
                    return wash(
                        [u - pitch * 0.27 * cos(a) ** 2, p + radius * cos(a), q + radius * 0.846 * sin(a)],
                        mix(scale, 0x84a18c, 0.62 * s ** 8)
                    );
                });
                for (const side of [-1, 1]) {
                    const k = 7 * i + side;
                    const tucked = t > 0.23 && t < 0.76;
                    const sway = cos(PI * t) * 1.71 + 0.46 * jitter(k + 119);
                    const knee = r + 0.72 + 0.43 * sample(k + 79);
                    const a: Pt = [x, y + side * r * 0.72, z + 0.14];
                    const b: Pt = [x - sway * 0.29, y + side * knee, z - 0.28 + 0.23 * jitter(k + 62)];
                    const c: Pt = [
                        x - sway * 0.53,
                        y + side * (knee + (tucked ? -0.18 : 0.94)),
                        z * (tucked ? 0.78 : 0.61) - 0.59
                    ];
                    const foot: Pt = tucked
                        ? [x - 0.87 - 0.44 * sway, y + side * (knee - 1.23), z - 1.81 - 0.22 * sample(41 + k)]
                        : [x - 1.73 * sway, y + side * (knee + 1.84 + 0.61 * jitter(k + 103)), -1.87];
                    const joint = (f: number, d: number) => {
                        const u = 1 - f;
                        return u ** 3 * a[d] + 3 * u * f * (u * b[d] + f * c[d]) + f ** 3 * foot[d];
                    };
                    sheet(plate, fine ? 13 : 7, fine ? 7 : 5, (f, s) => {
                        const q = tau * s;
                        const radius = (0.063 + 0.23 * (1 - f)) * (1 + 0.18 * cos(13 * f + phase));
                        const x = joint(f, 0),
                            y = joint(f, 1),
                            z = joint(f, 2);
                        const dy = joint(f + 0.004, 1) - y,
                            dz = joint(f + 0.004, 2) - z;
                        const scale = (radius * sin(q)) / max(0.00001, hypot(dy, dz));
                        const ink = mix(plate, 0xac8554, f * f + 0.29 * sin(q + 3 * f));
                        return wash([x + radius * cos(q), y + scale * dz, z - scale * dy], ink);
                    });
                    const jointTip: Pt = [joint(0.44, 0), joint(0.44, 1), joint(0.44, 2)];
                    orb(0x947d5c, ...jointTip, 0.214, 0.189);
                    if (fine) {
                        const claw: Pt = [foot[0] - 0.39, foot[1] - side * 0.23, foot[2] + 0.26];
                        line(0xceb27d, foot, claw, 0.064, 0.008);
                        if (i % 3 === 1) orb(0x4dc094, x, y + side * r * 1.019, z + 0.26, 0.064, 0.091);
                    }
                }
                const a = deck(i / n, -1),
                    b = deck((i + 1) / n, -1),
                    c = deck((i + 1) / n, 1),
                    d = deck(i / n, 1);
                const ink = i % 3 ? 0x9b805b : 0xb09872;
                const mid = (i + 0.5) / n;
                quad(ink, a, deck(mid, -1), deck(mid, 1), d);
                quad(ink, deck(mid, -1), b, c, deck(mid, 1));
                for (const s of [-1, 1]) {
                    const l = deck(i / n, s),
                        r = deck((i + 1) / n, s);
                    const end: Pt = [l[0], l[1], l[2] + 0.484];
                    // The sill bears on the scales below the curved roadbed.
                    quad(0x594236, l, r, [r[0], r[1], r[2] - 0.36], [l[0], l[1], l[2] - 0.36]);
                    line(wood, l, r, 0.059);
                    line(0x815e38, l, end, 0.054);
                    line(old, end, [r[0], r[1], r[2] + 0.484], 0.041);
                    if (i % 4 === 1) orb(0xffdda4, ...end, 0.107, 0.13);
                }
            }
            for (const s of [-1, 1]) {
                const [x, y, start] = deck(s < 0 ? 0 : 1);
                for (let i = 0; i < 7; i++) {
                    const begin = x + s * ((run * i) / 7), end = x + s * ((run * (i + 1)) / 7);
                    const top = start - (drop * i) / 7, next = start - (drop * (i + 1)) / 7;
                    quad(
                        mix(0xa08969, 0x87705a, i / 6),
                        [begin, y - s * halfDeck, top],
                        [end, y - s * halfDeck, next],
                        [end, y + s * halfDeck, next],
                        [begin, y + s * halfDeck, top]
                    );
                    for (const side of [-1, 1]) {
                        const v = y + side * halfDeck;
                        line(wood, [begin, v, top - 0.048], [end, v, next - 0.048], 0.083);
                        line(wood, [begin, v, top + 0.484], [end, v, next + 0.484], 0.047);
                        line(wood, [end, v, next - 0.04], [end, v, next + 0.484], 0.049);
                        if (i === 3) line(wood, [end, v, -0.41], [end, v, next - 0.04], 0.168, 0.103);
                    }
                }
                // Let the worn paving run out onto the rock. The last rail
                // posts share a socket with the retaining stones of the ramp.
                const lip = x + s * run, level = start - drop;
                for (const side of [-1, 1]) {
                    const v = y + side * halfDeck;
                    box(0x6d6159, lip, v, level - 0.614, 0.335, 0.261, 0.851, 0, 0.79);
                    orb(old, lip, v, level + 0.484, 0.083, 0.096);
                    for (let i = 0; i < 12; i++) {
                        const key = 600 + i + 40 * s + 17 * side;
                        const along = i * 0.159 - 0.96;
                        const r = 0.147 + 0.29 * sample(key);
                        const z = level + 0.163 * jitter(key + 12) - 0.13 * along;
                        const bank = y + side * (halfDeck + 1.21 * r + 0.23 * sample(key + 26));
                        rock(mix(0x514d50, 0x988469, sample(key + 42)), lip + s * along, bank, z - 1.13, r, 1.13, 0.048 * s);
                    }
                }
                for (let j = 0; j < 4; j++) {
                    for (let i = -2; i <= 2; i++) {
                        const key = 837 + 6 * j + i + 30 * s;
                        const wear = sample(key);
                        if (j > 1 && wear < (j - 1) * 0.23) continue;
                        const u = lip + s * (0.083 + 0.157 * j + 0.017 * jitter(key + 75));
                        const v = y + i * (0.219 + 0.011 * j);
                        const stone = mix(0x6d6056, 0xb59b75, wear);
                        box(stone, u, v, level - 0.283, 0.157, 0.218, 0.296 + 0.013 * wear, 0.138 * jitter(key + 106), 0.91);
                    }
                }
            }
            // The head sits below the sloping approach across all body widths.
            const [x, y, neck] = center(1);
            const z = neck + 0.972 * width(1) - 1.21;
            orb(0x39574f, x + 0.267, y, z, 1.473, 0.91, 1.134);
            for (const s of [-1, 1]) {
                const face: Pt = [x + 0.694, y + s * 1.21, z + 0.289];
                orb(0xbca165, ...face, 0.351, 0.399);
                line(
                    0x293844,
                    [face[0] - 0.117, face[1] + 0.361 * s, face[2]],
                    [face[0] + 0.259, face[1] + 0.204 * s, face[2] - 0.118],
                    0.08
                );
                path(old, 0.101, fine ? 14 : 7, (t) => [
                    x + 0.84 + 2.288 * t,
                    y + s * (0.839 + 1.784 * t),
                    z + 0.41 + 1.284 * sin(t * 3.9)
                ]);
                for (let j = 0; j < 3; j++) {
                    const a = j * 0.595;
                    line(
                        old,
                        [x + 0.167, y + s * (1 + a * 0.694), z + 0.056],
                        [x + 1.612 - a * 0.492, y + s * (0.424 + a * 1.23), 0.193],
                        0.196,
                        0.058
                    );
                }
            }
            const tail = center(0);
            for (const s of [-1, 0, 1])
                line(0x4c867d, tail, [tail[0] - 2.235, tail[1] + s * 1.266, 0.078], 0.611, 0.027);
        },

        // Reefs, abyssal plains and trenches
        'sea-whalefall'({ form, sample, count, jitter, phase, fine, line, sheet, wash, mix, fan }) {
            const { head, span, axis } = SeafloorPlan.whale(form);
            const ivory = 0xe7d9ba,
                ochre = 0xad8d71,
                patina = 0x365262;
            const tilt = 0.19 * jitter(286);
            const scale = 0.94 + 0.11 * sample(50);
            const spine = (t: number): Pt => [
                head + span * t,
                axis(t),
                0.17 + 0.26 * (1 - t) + 2.28 * scale * Math.exp(-(((t - 0.19) / 0.232) ** 2))
            ];
            // Sweep an oval section normal to each curved bone. Silt darkens
            // the undersides and the porous ends of the vertebral bodies.
            function bone(curve: (t: number) => Pt, width: (t: number) => number, steps: number, rib = false) {
                sheet(ivory, fine ? steps : Math.ceil(steps * 0.59), fine ? 8 : 5, (t, s) => {
                    const [x, y, z] = curve(t);
                    const a = curve(max(0, t - 0.002)),
                        b = curve(min(1, t + 0.002));
                    const dx = b[0] - a[0],
                        dy = b[1] - a[1],
                        dz = b[2] - a[2];
                    const length = Math.max(0.00001, hypot(dx, dy, dz));
                    const n = rib ? hypot(dy, dz) : hypot(dx, dy);
                    const u = rib ? 0 : -dy / n,
                        v = (rib ? dz : dx) / n,
                        w = rib ? -dy / n : 0;
                    const f = cos(s * tau),
                        g = (sin(s * tau) * 0.84) / length;
                    const r = width(t) * (1 + 0.067 * cos(3 * s * tau + 5 * t + phase));
                    const p: Pt = [
                        x + r * (f * u + g * (dy * w - dz * v)),
                        y + r * (f * v + g * (dz * u - dx * w)),
                        z + r * (f * w + g * (dx * v - dy * u))
                    ];
                    const grain = 0.14 * sin(9 * x + 4.1 * y + z * 6) + 0.074 * cos(19 * x - 3.47 * z);
                    const tint = mix(ochre, ivory, 0.65 + (0.34 * (p[2] - z)) / r + grain);
                    return wash(p, mix(patina, tint, 0.49 + 0.79 * p[2] + grain));
                });
            }
            const joints = count(5, 40, 47);
            for (let j = 0; j < joints; j++) {
                const t = (j + 0.5) / joints;
                const [x, y, z] = spine(t);
                const r = (0.096 + 0.187 * (1 - t ** 1.86)) * scale;
                const cap = (s: number) => r * (s === 0 || s === 1 ? 0.39 : 1 + 0.17 * cos(tau * s));
                bone((s) => spine(t + (0.946 * (s - 0.5)) / joints), cap, 6);
                if (j > joints - 4) continue;
                const drift = r * (0.83 + 0.34 * jitter(j + 73));
                line(0xb5af96, [x, y, z], [x + drift, y + tilt, z + r * 2.76], r * 0.54, r * 0.21);
                for (const side of [-1, 1]) {
                    const reach = r * (t < 0.44 ? 1.68 : 3.61 - t);
                    line(0xb7b499, [x, y, z], [x + 0.079, y + side * reach, z - r * 0.43], r * 0.34, r * 0.18);
                }
            }
            const pairs = count(17, 12, 15);
            for (let j = 0; j < pairs; j++) {
                const f = j / (pairs - 1);
                const [x, y, z] = spine(0.031 + f * 0.421);
                const arc = scale * (1.42 + 1.05 * sin(PI * f) - 0.33 * f);
                for (const side of [-1, 1]) {
                    const key = 2 * j + side * 21;
                    const extent = sample(key + 234) < 0.14 ? 0.44 + 0.29 * sample(key + 731) : 1;
                    const lean = 0.51 + 0.76 * f + 0.23 * jitter(key + 516);
                    const spread = side * arc * (1 + 0.064 * jitter(key + 195));
                    bone(
                        (s) => {
                            const t = s * extent;
                            const flare = sin(t * 2.16);
                            return [
                                x + lean * (1 - cos(t * 1.51)) - 0.12 * flare,
                                y + (spread + tilt) * flare,
                                z * cos(t * 1.63) + 0.37 * flare * (1 - t) - 0.081 * t
                            ];
                        },
                        (s) => 0.121 - 0.062 * s + 0.024 * sin(PI * s),
                        16,
                        true
                    );
                }
            }
            // The cranium flares out at the orbits, then narrows into the
            // paired upper rostrum. The detached mandibles rest in the mud.
            const skull = 4.93 + 0.46 * jitter(69);
            const nose = (t: number) => head + 0.24 - skull * t;
            const half = (t: number) =>
                scale * (0.094 + (1 - t) * (0.71 + 0.96 * Math.exp(-(((t - 0.24) / 0.15) ** 2))));
            const high = (t: number) => 0.23 + 0.96 * (1 - t) + 0.64 * Math.exp(-(((t - 0.19) / 0.21) ** 2));
            for (const side of [-1, 1]) {
                sheet(ivory, fine ? 29 : 15, fine ? 12 : 6, (t, s) => {
                    const w = half(t);
                    const a = 2.01 * s;
                    const slit = 0.097 * sin(PI * t) ** 2;
                    const y = side * (slit + w * sin(a));
                    const orbit = Math.exp(-(((t - 0.19) / 0.089) ** 2 + ((s - 0.78) / 0.16) ** 2));
                    const z = high(t) + w * (0.48 * cos(a) - 0.47 * s + 0.034 * sin(19 * t + phase) - 0.36 * orbit);
                    const stain = 0.71 + 0.21 * cos(a) - 0.31 * s + 0.12 * sin(31 * t) - 0.52 * orbit;
                    return wash([nose(t), y, z], mix(patina, ivory, stain));
                });
                bone(
                    (t) => [
                        nose(t),
                        side * (0.91 + 1.17 * sin(2.71 * t) - 1.23 * t + 0.16 * t * side),
                        0.14 + 0.47 * (1 - t) ** 4
                    ],
                    (t) => 0.19 * (1 - t * 0.59) + 0.12 * (1 - t) ** 6,
                    24
                );
                bone(
                    (t) => [head - 1.7 * t, side * (0.24 + 1.27 * sin(t * 2.13)), 1.38 - 0.59 * t + 0.49 * sin(PI * t)],
                    (t) => 0.21 - 0.092 * t,
                    13
                );
                const [sx, sy] = spine(0.121);
                const wrist = sy + side * (3.06 + 0.19 * jitter(side + 64));
                sheet(ochre, fine ? 12 : 7, fine ? 8 : 4, (t, s) => {
                    const x = sx - 0.16 + (s - 0.27) * (0.36 + t * 1.31);
                    const y = sy + side * (2.14 - 0.64 * t + 0.12 * sin(s * PI));
                    const z = 0.39 + t * (1.08 + 0.36 * sin(s * PI));
                    return wash([x, y, z], mix(ochre, ivory, 0.29 + 0.43 * sin(s * PI) + 0.15 * sin(4.61 * s + 3 * t)));
                });
                bone(
                    (t) => [sx + 0.42 * t, sy + side * 2.14 + (wrist - sy - side * 2.14) * t, 0.58 - 0.39 * t],
                    (t) => 0.27 - 0.107 * sin(PI * t),
                    7
                );
                for (let d = 0; d < 4; d++) {
                    const reach = [0.61, 1, 0.89, 0.49][d] * (0.92 + 0.12 * jitter(75 + d + side * 7));
                    const ray = (t: number): Pt => [
                        sx + 0.41 + (1.52 + d * 0.39) * t * reach,
                        wrist + side * ((1.83 - 0.32 * d) * t * reach + 0.18 * sin(t * PI)),
                        0.18 - 0.15 * t + 0.054 * sin(t * PI)
                    ];
                    for (let k = 0; k < 5; k++) {
                        const r = 0.083 - k * 0.011;
                        line(0xb0aa94, ray(k / 5), ray((k + 0.91) / 5), r, r * 0.76);
                    }
                }
                if (fine)
                    for (let i = 0; i < 6; i++) {
                        const [x, y, z] = spine(0.044 + sample(47 + 18 * side + i) * 0.64);
                        fan(x, y + 0.15 * side, z + 0.11, 0.13 + 0.28 * sample(13 + i), i % 2 ? 0xb56e57 : 0xe1aa7f);
                    }
            }
        },
        'sea-moons'({ sample, count, jitter, phase, orb, path, medusa, fine }) {
            const swarm = count(1, 5, 10);
            for (let j = 0; j < swarm; j++) {
                const [x, y] = polar(0, 0, 0, 6.95 + 0.79 * jitter(j + 2), phase + (j * tau) / swarm);
                medusa(x, y, 3.72 + 3.17 * (1 + sin(j * 1.48 + phase)), 1.29 + sample(14 + j) * 0.89);
            }
            for (let i = 0; i < (fine ? 105 : 29); i++) {
                const a = phase + i * 2.4;
                const r = 2.773 + 3.27 * sample(203 + i);
                const [x, y] = polar(0, 0, 0, r, a);
                const z = 2.976 + 1.146 * sin(3 * a + phase) + 0.79 * jitter(50 + i);
                orb(i % 3 ? foam : 0xeccfff, x, y, z, 0.052 + 0.073 * sample(160 + i));
                if (i % 8 === 2) path(0x79e8e8, 0.023, 5, (t) => polar(0, 0, z + 0.154 * t, r, a + 0.193 * t));
            }
        },
        'sea-harp'({ form, count, jitter, sample, fine, phase, sheet, wash, mix, fan, place, mist, inTerrain }) {
            const strings = count(3, 23, 32);
            const bronze = 0xae8b58,
                silver = 0xcce2db,
                teal = 0x23566a;
            // Two curved sounding boards grow out of the opposing walls. Both
            // the inlays and the ends of each string use their inner profiles.
            const { seat, radius } = SeafloorPlan.sound(form);
            for (const side of [-1, 1]) {
                // Broken spurs cradle the tuning rails, with smaller outcrops
                // and corals following the same tilted beds down each flank.
                if (!inTerrain)
                    for (let j = 0; j < (fine ? 25 : 11); j++) {
                        const key = 31 * j + 341 * side;
                        const t = (j * 0.38197 + 0.041 * jitter(key)) % 1;
                        const [x, y, z] = seat(side, t);
                        const offset = j < 8 ? 0.78 : 1.52 + 1.78 * sample(key + 3);
                        const radius = 0.78 + 1.16 * sample(key + 7);
                        const high = z * (j < 8 ? 0.99 : 0.37 + 0.55 * sample(key + 12));
                        const u = x + offset * side,
                            v = y + 0.93 * jitter(key + 22);
                        const aspect = 0.53 + 0.43 * sample(key + 23);
                        sheet(teal, fine ? 13 : 7, fine ? 11 : 6, (s, k) => {
                            const a = tau * s;
                            const chip = 0.19 * cos(5 * a + 2 * k + j) + 0.11 * sin(3 * a + phase);
                            const r = radius * (1.17 - 0.67 * k + chip + 0.067 * cos(22 * k + j)) * (k === 1 ? 0 : 1);
                            const p = polar(
                                u + side * (1 - k) * 0.52,
                                v,
                                high * k - 0.57 * (1 - k) + r * chip,
                                r,
                                a,
                                r * aspect
                            );
                            const tone = mix(0x14334a, 0x5c8c8b, 0.12 + 0.68 * k + chip + 0.078 * cos(13 * k + j));
                            return wash(p, mix(tone, 0xadc19d, k ** 12 * 0.47));
                        });
                        if (fine && j % 2 === 1)
                            place(u, v, high - 0.12, 0.77 * jitter(key + 87), () =>
                                fan(0, 0, 0, 0.41 + 0.68 * sample(key + 76), j % 3 ? 0xc86357 : 0xe99b78)
                            );
                    }
                // Fluted webs start inside the rail and descend through the
                // surveyed ledge. The inner face stays behind the string pins.
                if (inTerrain)
                    for (const flank of [-1, 1]) {
                        sheet(0x234857, fine ? 96 : 48, 6, (s, f) => {
                            const t = 1.29 * s - 0.21;
                            const [x, y, peak] = seat(side, t);
                            const rib = (0.5 + 0.5 * cos(32 * PI * t + phase + 0.53 * f)) ** 3;
                            const wall = flank * min(1, 19 * s, 19 * (1 - s));
                            const rail = radius(t) * (1 + 0.47 * wall);
                            const foot = 0.75 + wall * (0.34 + 0.16 * rib + 0.083 * sin(51 * t + phase));
                            const dx = rail + (foot - rail) * f;
                            const z = peak - 2.13 * f;
                            const rock = mix(0x1b384a, 0x56888b, 0.3 + 0.54 * rib + 0.11 * cos(43 * t));
                            return wash([x + side * dx, y, z], mix(rock, 0x214359, 0.77 * f));
                        });
                    }
                const curl = (t: number, a: number, scale: number) => {
                    const [x, y, z] = seat(side, t);
                    const r = radius(t) * scale;
                    const flute = 1 + 0.069 * cos(7 * a + 2.3 * t);
                    return pt(x + side * r * (1 + flute * cos(a)), y + r * 0.71 * sin(a), z + r * 0.89 * sin(a));
                };
                sheet(teal, fine ? 66 : 28, fine ? 24 : 12, (s, u) => {
                    const t = s * 1.57 - 0.41,
                        a = u * tau;
                    const r = min(1, s * 10, (1 - s) * 12.5);
                    const inlay = cos(4 * a + 5.14 * t) ** 12;
                    const stone = mix(0x133c53, 0x6b9e91, 0.49 + 0.24 * cos(a) + 0.24 * sin(9 * t));
                    return wash(curl(t, a, r), mix(stone, bronze, 0.89 * inlay));
                });
                for (let k = 0; k < (fine ? 6 : 3); k++) {
                    sheet(bronze, fine ? 54 : 25, 2, (s, u) => {
                        const t = s * 1.28 - 0.23;
                        const a = (k * tau) / 6 + 0.24 * sin(7 * t + phase) + 0.14 * u;
                        return wash(curl(t, a, 1.04), mix(0x826344, 0xd1b886, 0.23 + 0.59 * u));
                    });
                }
                if (fine)
                    for (let k = 0; k < 17; k++) {
                        const start = k < 8 ? -0.189 + k * 0.036 : 0.78 + (k - 8) * 0.029;
                        const ink = k % 4 === 0 ? 0x8edfd7 : 0xe8ba7c;
                        sheet(ink, 28, 3, (s, u) => {
                            const a = tau * s;
                            const t = start + 0.017 * u + 0.019 * cos(a * 3 + 0.35 * k);
                            const point = curl(t, a, 1.018 + 0.082 * sin(PI * u));
                            return wash(point, mix(0x38464b, ink, 0.17 + 0.71 * sin(PI * u)));
                        });
                    }
            }
            for (let j = 0; j < strings; j++) {
                const t = (j + 0.83) / (strings + 0.66);
                const left = seat(-1, t),
                    right = seat(1, t);
                const picked = sin(4.77 * t + phase) ** 6;
                const color = mix(0x5c9ba3, silver, 0.42 + 0.32 * picked + 0.26 * sample(j + 46));
                const width = 0.024 + 0.014 * sample(j + 104);
                const string = (s: number): Pt => {
                    const bow = sin(PI * s);
                    const wave = 0.079 * sin(5 * PI * s + t * 8.16 + phase) * bow;
                    return [
                        left[0] + (right[0] - left[0]) * s,
                        left[1] + (right[1] - left[1]) * s + (0.37 + 0.52 * sin(t * 5.73)) * bow + wave,
                        left[2] + (right[2] - left[2]) * s - (0.43 + 1.26 * t) * bow + wave * 1.67 * picked
                    ];
                };
                sheet(color, fine ? 47 : 23, 2, (s, u) => {
                    const p = string(s);
                    p[1] += (u - 0.5) * width * 1.97;
                    p[2] -= (u - 0.5) * width * 1.68;
                    const glint = cos(t * 4.16 + s * 7.51 + phase) ** 14;
                    return wash(p, mix(color, 0xf2fff4, 0.63 * glint + 0.22 * sin(u * PI)));
                });
                if (!fine) continue;
                for (const end of [left, right]) {
                    const [x, y, z] = end;
                    sheet(bronze, 8, 4, (s, u) => {
                        const a = s * tau,
                            r = 0.097 * sin(u * PI);
                        return wash(polar(x, y, z + (u - 0.5) * 0.22, r, a), mix(0x7e5439, 0xe5cb93, u));
                    });
                }
                const p = string(0.5 + 0.31 * sin(phase + 5.47 * t));
                mist(p, 0.13, 0.081, 0xd8fff6, 0.87);
                mist(p, 0.91, 0.28, 0x7bdcff, 0.139 + 0.18 * picked);
            }
        },
        'magic-skysteps'({ form, fine, phase, sample, jitter, plateau, copse, place, foliage, mist, wash, sheet }) {
            const { stones } = LandmarkPlan.quarry(form);
            for (const [j, q] of stones.entries()) {
                const { x, y, z, half, length, depth, angle } = q;
                place(
                    x,
                    y,
                    z,
                    angle,
                    () => {
                        const top = plateau(half, length, depth, 131 * j, false);
                        if (!fine) return;
                        const count = 5 + Math.round(sample(75 + j) * 10);
                        for (let i = 0; i < count; i++) {
                            const k = 193 * j + i;
                            const a = phase + i * 2.399 + 0.31 * jitter(110 + k);
                            const r = 0.44 + 0.527 * sample(181 + k);
                            const p = top(a, r);
                            const size = 0.123 + 0.246 * sample(341 + k);
                            if (i % 4 === 0 && j % 3 !== 0) {
                                copse(p, size * 1.94, 0x515e3f, k);
                            } else if (i % 3 === 1) {
                                foliage(...p, size, 0.144, 0x88783b, k, false);
                            } else {
                                place(
                                    ...p,
                                    a,
                                    () => plateau(size, size * 0.588, size * 0.834, k, false, true),
                                    1,
                                    0.14
                                );
                            }
                        }
                        for (let i = 0; i < 12; i++) {
                            const k = 1149 + j * 41 + i;
                            const a = phase + i * 2.39 + 0.217 * jitter(k);
                            const [u, v, h] = top(a, 1.14 + 0.36 * sample(k + 141));
                            const w = 0.038 + 0.178 * sample(k + 358) ** 2;
                            place(
                                u,
                                v,
                                h - depth * (0.27 + 0.889 * sample(k)),
                                a,
                                () => plateau(w, w * 0.782, w * 1.68, k, false, true),
                                1,
                                0.812 * jitter(k + 71)
                            );
                        }
                        if (j % 3 !== 1) {
                            const a = (j % 2 ? 1.57 : -1.57) + jitter(j + 615) * 0.478;
                            for (let i = 0; i < 7; i++) {
                                const [u, v, w] = top(a + 0.063 * i, 0.987);
                                const l = (0.429 + 0.864 * sample(j * 117 + i)) * depth;
                                sheet(0x605839, 7, 1, (t, s) =>
                                    wash(
                                        [
                                            u + 0.18 * t + 0.076 * sin(7 * t + phase) + (s - 0.5) * 0.048 * (1 - t),
                                            v + 0.176 * cos(a) + 0.071 * sin(t * 4 + i),
                                            w - l * t
                                        ],
                                        t < 0.5 ? 0x687044 : 0x59462c
                                    )
                                );
                            }
                        }
                    },
                    1,
                    0.123 * jitter(j + 292)
                );
            }
            if (!fine) return;
            // Fine dust escapes below a downwind lip, dispersing as it falls.
            for (const [j, q] of stones.entries()) {
                if (sample(822 + j) < 0.36) continue;
                const reach = (0.46 + 1.38 * sample(688 + j)) * q.half;
                const y = q.y + jitter(j + 159) * q.length * 0.79;
                const z = q.z - q.depth * (0.28 + 0.45 * sample(j + 295));
                for (let i = 0; i < 9; i++) {
                    const t = i / 9;
                    const s = j * 62 + i;
                    const r = 0.12 + 0.31 * t;
                    const plume = pt(
                        q.x + q.half * 0.81 + reach * t,
                        y + r * jitter(s + 195),
                        z - t * t * 0.46 + r * jitter(s + 269)
                    );
                    mist(plume, r * 1.7, r * 0.7, 0xe6c291, 0.31 * (1 - t));
                }
            }
        },
        'sea-ribbons'({ form, sample, jitter, phase, fine, inTerrain, sheet, wash, mix, mist, fan }) {
            const { axis, rocks } = SeafloorPlan.saddle(form);
            if (!inTerrain)
                for (const p of rocks) {
                    sheet(0x284f68, fine ? 23 : 10, fine ? 10 : 6, (t, s) => {
                        const a = t * tau,
                            r = 1.48 * s * p.r;
                        const z = p.h * Math.exp(-((s * 2.01) ** 2)) * (1 + 0.14 * sin(6 * a + phase) * s);
                        return wash(polar(p.x, p.y, z, r, a, r * 0.87), mix(0x609c9c, 0x183351, s));
                    });
                    fan(p.x, p.y, p.h - 0.28, 0.74, 0xd18c6c);
                }
            const reaches = fine ? 126 : 43;
            const hues = [0x457ed1, 0x4ac4f9, 0x81e7df, 0xbaeee9, 0x4cebc1, 0x498fea, 0x8e9bed];
            for (const [j, hue] of hues.entries()) {
                const offset = (j - 3) * 0.83 + 0.17 * jitter(j + 61);
                const lead = phase + 0.97 * j;
                const start = -13.3 + 1.36 * jitter(j + 158);
                const reach = 26.37 + 2.14 * jitter(j + 85);
                const width = 0.47 + 0.46 * sample(46 + j);
                // Streamlines part before hitting either surveyed seamount.
                // Turbulent lee water opens gaps in the trailing filaments.
                const course = (t: number, s: number, fringe = false) => {
                    const x = start + t * reach;
                    const wave = sin(0.72 * x + lead);
                    let y = axis(x) + offset + 0.24 * wave;
                    let z = 1.38 + 0.55 * sin(0.57 * x + lead) + 0.29 * cos(0.92 * x + phase);
                    let strength = sin(PI * t) ** 0.76;
                    for (const b of rocks) {
                        const d = offset + axis(b.x) - b.y;
                        const delta = (x - b.x) / b.r;
                        const sweep = Math.exp(-0.53 * delta * delta);
                        const obstacle = max(0, 1.46 * b.r - abs(d));
                        y += Math.sign(d) * obstacle * sweep;
                        z += sweep * (0.49 + 0.24 * wave);
                        if (abs(d) < 0.54 * b.r) strength *= 1 - 0.99 * Math.exp(-(((delta - 1.61) * 1.21) ** 2));
                    }
                    const twist = 0.79 * cos(lead + x * 0.62) + 0.37 * sin(phase + x * 1.14);
                    const ribbon = width * (0.47 + 0.39 * strength + 0.22 * wave) * s;
                    const p: Pt = [x, y + ribbon * cos(twist), z + ribbon * sin(twist)];
                    const core = Math.exp(-6.71 * s * s);
                    const ink = mix(hue, 0xddffff, 0.63 * core + 0.26 * wave);
                    const alpha = fringe ? 0.72 : (1 - abs(s)) * (0.54 + 0.27 * core);
                    return Object.assign(p, { tint: ink, alpha: alpha * strength });
                };
                sheet(hue, reaches, fine ? 8 : 4, (t, s) => course(t, s * 2 - 1));
                if (!fine) continue;
                for (const side of [-1, 1]) {
                    sheet(hue, reaches, 1, (t, s) =>
                        course(t, side * (0.31 + 0.29 * sin(lead + 13.38 * t) + 0.047 * s), true)
                    );
                }
                for (let i = 0; i < 57; i++) {
                    const key = j * 113 + i * 3;
                    const p = course(0.047 + 0.906 * sample(key), jitter(key + 1), true);
                    const r = 0.025 + 0.059 * sample(key + 2);
                    mist(p, r, r, 0xc0ffff, p.alpha);
                    if (i % 3 === 0) mist(p, 0.67, 0.42, hue, 0.13 * p.alpha);
                }
            }
        }
    };

    // One anchored piece at a time. Only the rock or plant's foot samples the
    // height field, so a leaning spire remains rigid even on a steep wall.
    // Exposed faces share one bedding direction. The thin fins at either side
    // taper independently, and the darker flutes follow cracks to the foot.
    function talus(kit: Components, snowy: boolean) {
        const { crag, phase, jitter, sample, fine } = kit;
        const colors = snowy
            ? [0x282d3b, 0x434a56, 0x586577, 0x757f91, 0xd8e4ea]
            : [0x393637, 0x525151, 0x636363, 0x787669, 0xa8a28e];
        for (let j = 0; j < (fine ? 4 : 2); j++) {
            const angle = phase + j * 2.399;
            const radius = j ? 0.091 + 0.126 * sample(j + 172) : 0.391;
            const h = radius * (0.771 + 0.595 * sample(j + 421));
            const x = j ? 0.413 * cos(angle) : 0,
                y = j ? 0.271 * sin(angle) : 0;
            crag(
                x,
                y,
                -0.94 * h,
                radius,
                1.52 * h,
                j,
                colors,
                0.298 * radius * jitter(392 + j),
                0.517 + 0.299 * sample(74 + j)
            );
        }
    }

    function fluted(kit: Components, vent: boolean, satellite: boolean) {
        const { fine, sheet, wash, mix, phase, jitter, sample, copse, mist, tri } = kit;
        const detail = fine && !satellite;
        const count = detail ? (vent ? 3 : 5) : fine ? 2 : 1;
        const dark = vent ? 0x271f2b : 0x444847;
        const pale = vent ? 0x957059 : 0xd7ceb3;
        const tilt = 0.112 * jitter(432);
        for (let j = 0; j < count; j++) {
            const a = j * 2.39 + phase;
            const x = j ? 0.178 * cos(a) : 0,
                y = j ? 0.124 * sin(a) : 0;
            const radius = j ? 0.047 + 0.087 * sample(j + 28) : vent ? 0.223 : 0.184;
            const height = j ? 0.312 + 0.598 * sample(j + 76) : 1;
            const slant = tilt * height + 0.041 * jitter(394 + j);
            const split = 0.153 + 0.183 * sample(73 + j);
            const open = vent && !j;
            const n = detail ? (j ? 12 : 30) : fine ? 10 : 6;
            const stacks = detail ? (j ? 9 : 23) : fine ? 7 : 4;
            const capWidth = 0.223 + 0.552 * sample(j + 372);
            const inclination = sample(j + 153) > 0.5 ? 1 : -1;
            const spine = (u: number, p: number, cap = 1) => {
                const b = u * tau;
                const joint = 3 * b + phase + 0.22 * p;
                const eroded = abs(sin(joint) + 0.57 * sin(11 * b - 1.7 * p));
                const cut = 1 - min(1, eroded * 1.471);
                const z = (-0.431 + 1.431 * p) * height;
                const bed = z * 31 + phase + cos(b + 0.41) * 1.21;
                const layer = sin(bed) + 0.264 * sin(3 * bed);
                const ledge = max(0, layer - 0.27);
                const rib = 0.151 * sin(9 * b + phase) + 0.093 * cos(6 * b + 3 * p) + 0.081 * sin(17 * b - 4.5 * p);
                const flake = 1 - 0.101 * cos(6.17 * p + phase + 0.24 * sin(2 * b)) - 0.07 * sin(13 * p + 0.8 * cos(b));
                // Solution cuts deep vertical flutes in columns of bedded
                // limestone. A broken cap is wider than a volcanic throat.
                const profile = 1 + 0.432 * (1 - p) ** 3 - 0.133 * p - (0.867 - capWidth) * p ** 6;
                const reach = vent
                    ? 1 + 0.316 * (1 - p) ** 4 - (open ? 0.315 : 0.619) * p ** 2 - 0.146 * p ** 13
                    : profile;
                const r =
                    radius * cap * flake * reach * (1 + rib + (vent ? 0.127 * eroded : 0.094 * ledge - 0.184 * cut));
                const crest = 0.214 * cos(4 * b + phase) + 0.284 * rib;
                const slope = (inclination * 0.443 * cos(b - 0.7) + crest) * split;
                const px = x + slant * p + r * cos(b),
                    py = y + r * sin(b) * (0.641 + 0.267 * sample(91 + j));
                const h = z + height * slope * p ** 4 * cap;
                let color = mix(
                    dark,
                    pale,
                    0.169 + 0.484 * p + 0.081 * eroded + 0.167 * rib + 0.098 * layer - 0.167 * cut
                );
                if (open) color = mix(color, 0xe45725, p ** 10 * (0.594 + rib));
                else if (!vent) {
                    const lichen = 0.36 * max(0, ledge + 0.19 * sin(5 * b + phase) - 0.11) + 0.637 * (1 - cap);
                    color = mix(color, 0x596239, lichen);
                }
                return wash([px, py, h], color);
            };
            sheet(dark, n, stacks, (u, p) => spine(u, p));
            if (open) {
                sheet(0x9b442d, n, 3, (u, p) => {
                    const q = spine(u, 1, 1 - 0.433 * p);
                    q[2] -= p * 0.053;
                    return wash(q, mix(q.tint!, 0xffb53c, p));
                });
                sheet(0xffca63, n, 2, (u, p) => {
                    const q = spine(u, 1, 0.567 * (1 - p));
                    q[2] -= 0.053;
                    return wash(q, mix(0xffb13f, 0xffeba4, p));
                });
                continue;
            }
            sheet(pale, n, 2, (u, p) => spine(u, 1, 1 - p));
            if (detail && !vent && j % 2 === 0) {
                // Lichen and stunted trees take root in a recessed shelf.
                const ledge = spine(0.42 + 0.147 * j, 1, 0.46);
                copse(ledge, 0.05 + 0.061 * sample(93 + j), 0x505f38, j + 41);
            }
        }
        if (!vent) return;
        const flame = (t: number, w: number, key: number): LandmarkPoint => {
            const wind = t * t * 0.159 + 0.04 * sin(11 * t + phase);
            const a = phase + key * 2.399 + t * 3.6;
            return [
                tilt + 0.023 * jitter(key) + wind + w * cos(a),
                0.043 * jitter(31 + key) + w * sin(a),
                0.922 + t * (0.223 + 0.291 * sample(432 + key))
            ];
        };
        const sparks = fine ? 13 : 4;
        for (let j = 0; j < sparks; j++) {
            const span = sample(224 + j) * 0.048 + 0.016;
            sheet(0xff984b, fine ? 8 : 4, 2, (t, s) => {
                const w = span * (s - 0.5) * 2 * (1 - t);
                return wash(flame(t, w, j), mix(0xffea95, 0xee552c, t), s === 0.5 ? 1 - t : 0);
            });
            if (fine) {
                const q = flame(0.726 + 0.883 * sample(83 + j), 0.081 * jitter(281 + j), j);
                tri(0xffb454, q, [q[0] + 0.011, q[1], q[2] + 0.008], [q[0], q[1] + 0.004, q[2] + 0.024]);
            }
        }
        mist([tilt, 0, 1.048], 0.229, 0.232, 0xff6c23, 0.498);
        if (fine)
            for (let i = 0; i < 11; i++) {
                const t = i / 10;
                mist(
                    [tilt + 0.37 * t + 0.095 * jitter(74 + i), -0.21 * t, 1.208 + 0.588 * t],
                    0.141 + 0.258 * t,
                    0.196 + 0.13 * t,
                    0x39343e,
                    (1 - t) * 0.348
                );
            }
    }
    // A remnant of the same limestone roof, either spanning the thalweg
    // or projecting from a wall. The arch is seated on the river elevation.
    function karstRoof({ fine, phase, sample, jitter, mix, sheet, wash, foliage }: Components, arch: boolean) {
        const n = fine ? (arch ? 37 : 14) : 8;
        const width = (arch ? 0.31 : 0.47) + 0.12 * sample(35);
        const surface = (u: number, side: number, t: number): Pt => {
            const x = 2 * u - 1;
            const fissure = 0.059 * sin(13 * x + phase) + 0.044 * cos(26 * x + 3.1 * side);
            const roll = 0.083 * sin(6 * x + phase) + 0.069 * side;
            const top = (arch ? 0.848 : 0.185) + roll + 0.72 * fissure - 0.29 * x ** 4;
            const vault = arch ? 0.459 - min(0.67, 1.86 * (x + 0.061 * side) ** 2) : -0.66 + side * 0.235;
            const z = vault + fissure + (top - vault - fissure) * t;
            const rib = 0.039 * cos(26 * z + 2.28 * roll + 0.75 * sin(17 * x)) * sin(PI * t);
            const y = side * (width + roll + fissure + rib) * (1 - x ** 6) + 0.079 * sin(6 * x + phase);
            return [x * (arch ? 1.089 : 0.997), y, z];
        };
        const stone = 0x7d7868;
        for (const side of [-1, 1]) {
            sheet(stone, n, fine ? (arch ? 13 : 6) : 3, (u, t) => {
                const p = surface(u, side, t);
                const band = 0.18 * cos(29 * p[2] + 1.86 * u + phase) + 0.23 * sin(37 * u + side);
                return wash(p, mix(0x182631, 0xb3aa8d, 0.17 + 0.59 * t + band));
            });
        }
        sheet(stone, n, 2, (u, v) => wash(surface(u, 2 * v - 1, 0), 0x27393b));
        const across = fine ? (arch ? 12 : 6) : 2;
        sheet(stone, n, across, (u, v) => {
            const p = surface(u, 2 * v - 1, 1);
            const grit = 0.47 * jitter(356 + round(u * n) * 17 + round(v * across));
            const scrub = 0.72 + 0.21 * sin(21 * u + phase + 1.91 * v) - 0.54 * abs(2 * v - 1) + grit;
            p[2] += 0.086 * grit * sin(v * PI);
            return wash(p, mix(0xb3ad97, 0x50603e, scrub));
        });
        for (let i = 0; i < (fine ? (arch ? 14 : 5) : 2); i++) {
            const u = 0.12 + 0.76 * sample(57 + i),
                side = i % 2 ? -1 : 1;
            const [x, y, z] = surface(u, side * 0.88, 1);
            const r = 0.033 + 0.065 * sample(i + 30);
            foliage(x, y, z + 0.022, r, r * 0.68, i % 3 ? 0x385b41 : 0x759449, i + 3, false);
            const drop = 0.13 + 0.32 * sample(131 + i);
            sheet(0x465d35, fine ? 5 : 2, 1, (t, s) => {
                const dx = r * (s - 0.5) * (1 - t) + 0.021 * sin(9 * t + phase);
                const lip = 0.137 * min(5.5 * t, 1) + 0.019 * jitter(721 + i);
                return wash([x + dx, y + lip * side, z + 0.047 - drop * t], mix(0x72943d, 0x273e32, t));
            });
        }
    }
    const crops: Record<WonderOutcrop['type'], (kit: Components, variant: number) => void> = {
        ...LandmarkReefs,
        karstArch: (kit) => karstRoof(kit, true),
        karstRim: (kit) => karstRoof(kit, false),
        halite({ fine, sample, jitter, mix, wash, quad, tri, phase }) {
            // Cleavage leaves thin planar flakes with chipped tops and
            // alternating blue and rose faces, rather than pointed needles.
            for (let i = 0; i < (fine ? 18 : 7); i++) {
                const a = i * 2.4 + phase,
                    r = 0.059 + (0.61 * i) / (fine ? 18 : 7);
                const x = r * cos(a),
                    y = r * 0.72 * sin(a);
                const h = (1.12 - r) ** 2 * (0.41 + 0.92 * sample(i + 28));
                const w = (0.96 - r) * (0.124 + 0.171 * sample(i + 47));
                const thick = w * (0.073 + 0.133 * sample(67 + i));
                const lean = 0.21 + 1.05 * r + 0.156 * jitter(i + 34);
                const angle = a + PI / 2 + 0.42 * jitter(i + 71),
                    c = cos(angle),
                    s = sin(angle);
                const lut = i % 2 ? 0xb2b1d8 : 0x8dc9da;
                const slab = (u: number, side: number, z: number): Pt => {
                    const frac = max(0, z / h);
                    const dx = u * w * (1 - 0.47 * frac) + z * 0.067,
                        dy = side * thick - z * lean;
                    const shade = mix(0x695876, lut, 0.08 + 0.92 * frac + 0.126 * side);
                    return wash([x + dx * c - dy * s, y + dx * s + dy * c, z], mix(shade, 0xe9f4f3, frac ** 5 * 0.78));
                };
                const left = h * (0.46 + 0.44 * sample(179 + i));
                const right = h * (0.63 + 0.29 * sample(189 + i));
                const face = (side: number) => {
                    const v = [
                        slab(-1, side, -0.23),
                        slab(1, side, -0.23),
                        slab(1, side, right),
                        slab(0.32, side, h),
                        slab(-1, side, left)
                    ];
                    for (let j = 1; j < 4; j++) tri(lut, v[0], v[j], v[j + 1]);
                    return v;
                };
                const near = face(1),
                    far = face(-1);
                for (let j = 1; j < 5; j++) {
                    const k = (j + 1) % 5;
                    const glint = j === 1 ? 0x53698a : j === 4 ? 0x9cacc6 : j === 3 ? 0xeeeff3 : 0xc3c3d3;
                    quad(glint, [...near[j]], [...near[k]], [...far[k]], [...far[j]]);
                }
            }
        },
        smoker({ fine, sample, jitter, phase, count, quad, tri, wash, mix, mist }) {
            const span = fine ? 27 : 11;
            const levels = fine ? 32 : 12;
            const sway = 0.085 * jitter(381);
            const neck = 0.058 + 0.035 * sample(231);
            const height = 1.42 + 0.48 * sample(62);
            const soot = 0x151827;
            const stone = 0x564a47;
            const throat = 0xe1b588;
            // Mineral shelves swell from the shaft itself. Their deposits taper
            // below each ledge and end abruptly at the pale, exposed upper lip.
            const shelves = Array.from({ length: count(927, 4, 7) }, (_, i) => ({
                angle: phase + 2.4 * i + 0.41 * jitter(927 + i),
                level: 0.19 + 0.62 * sample(481 + i),
                reach: 0.51 + 0.46 * sample(347 + i)
            }));
            let ring: LandmarkVertex[] = [];
            const join = (next: LandmarkVertex[]) => {
                for (let j = 0; j < ring.length; j++) {
                    const k = (j + 1) % span;
                    quad(stone, ring[j], ring[k], next[k], next[j]);
                }
                ring = next;
            };
            let cx = 0, cy = 0;
            for (let i = 0; i <= levels; i++) {
                const v = i / levels;
                cx = sway * v + 0.015 * sin(8 * v);
                cy = 0.03 * cos(4 * v + phase);
                const z = v * height - 0.34 * (1 - v) ** 8;
                // Keep the entire skirt inside the area reserved by blackSmokers.
                const clearance = 0.26 - hypot(cx, cy);
                join(Array.from({ length: span }, (_, j) => {
                    const a = tau * j / span;
                    const grooves = 0.81 + 0.17 * cos(7 * a + phase + v) + 0.084 * sin(11 * a - 3 * v);
                    let shelf = 0, crust = 0;
                    for (const deposit of shelves) {
                        const t = v - deposit.level;
                        const side = max(0, cos(a - deposit.angle)) ** 5;
                        const growth = side * max(0, 1 + (t < 0 ? 5 : -22) * t);
                        shelf = max(shelf, deposit.reach * growth);
                        crust = max(crust, growth ** 3);
                    }
                    const taper = 1 + 1.18 * (1 - v) ** 1.4 + 1.64 * (1 - v) ** 7 + 0.21 * sin(15 * v + phase) ** 2;
                    const r = min(clearance, neck * (grooves * taper + shelf));
                    const sheen = 0.16 * cos(a * 11 + phase) + 0.23 * cos(24 * v + phase + 2.41 * sin(5 * a));
                    const rock = mix(soot, stone, 0.394 + sheen + 0.38 * v);
                    const vein = 0.5 + 0.5 * sin(v * 47 + 1.54 * sin(4 * a) + phase);
                    const ochre = mix(rock, 0xb28a62, 0.46 * vein ** 3 + 0.69 * v ** 7 + 0.69 * crust);
                    return wash([cx + r * cos(a), cy + r * sin(a), z], ochre);
                }));
                if (!i) {
                    const foot = wash([cx, cy, z], soot);
                    for (let j = 0; j < span; j++) tri(soot, foot, ring[(j + 1) % span], ring[j]);
                }
            }
            // Fold the last ring back into itself. The dark floor follows the
            // actual fluted throat, even on the narrowest chimneys.
            const rim = ring;
            const lip = (scale: number, rise: number, relief: number, ink: number) =>
                join(rim.map(([x, y], j) => {
                    const a = tau * j / span;
                    const z = height + rise + relief * sin(4 * a + phase);
                    return wash([cx + scale * (x - cx), cy + scale * (y - cy), z], ink);
                }));
            lip(1, 0.029, 0.014, throat);
            lip(0.55, 0.025, 0.014, 0x936c4c);
            lip(0.47, 0, 0, soot);
            const floor = wash([cx, cy, height], soot);
            for (let j = 0; j < span; j++) tri(soot, floor, ring[j], ring[(j + 1) % span]);
            // All stacks lean with the local current. The only individual
            // variation is entrainment within the plume.
            const n = fine ? 43 : 14;
            for (let i = 0; i < n; i++) {
                const t = i / n;
                const r = 0.38 * neck + t * (0.24 + 0.188 * sample(44 + i));
                const a = 2.399 * i + phase;
                const x = cx + 1.451 * t * t + 0.47 * r * cos(a) + 0.088 * t * sin(12 * t + phase),
                    y = cy + 0.497 * r * sin(a) + 0.131 * t * sin(13 * t + phase);
                const ink = mix(0x0c0e15, 0x28404c, t * 0.75);
                mist(
                    [x, y, height + 0.025 + 1.914 * t],
                    r * 1.09,
                    r * 1.51,
                    ink,
                    (fine ? 0.684 : 0.83) * (1 - t) ** 0.91
                );
            }
        },
        sulphide({ fine, phase, rock, line, sample, jitter, cone }) {
            for (let i = 0; i < (fine ? 10 : 4); i++) {
                const a = i * 2.399 + phase;
                const r = 0.921 * sample(217 + i),
                    x = r * cos(a),
                    y = 0.684 * r * sin(a);
                const w = 0.15 + 0.22 * sample(28 + i);
                const h = (1.157 - 0.86 * r) * (0.32 + 0.37 * sample(211 + i));
                rock(i % 2 ? 0x665854 : 0x4d4b52, x, y, -0.25, w, h + 0.25, 0.061 * jitter(i + 41));
                if (!fine || i % 3 === 0) continue;
                // Chalk-white tubes with short red crowns.
                for (let j = 0; j < 3; j++) {
                    const k = i * 4 + j;
                    const q = x + 0.107 * jitter(k + 12),
                        v = y + 0.082 * jitter(k + 92);
                    const top: Pt = [q + 0.11 * jitter(k + 71), v + 0.05, h + 0.153 + 0.26 * sample(k + 437)];
                    line(0xfff4b4, [q, v, h * 0.52 - 0.08], top, 0.064, 0.041);
                    cone(0xdf6144, top[0], top[1], top[2] - 0.018, 0.063, 0.101, 0.036, 5);
                }
            }
        },
        isletGrove({ jitter, copse, foliage, phase, fine }) {
            for (let i = 0; i < (fine ? 4 : 2); i++) {
                const a = phase + i * 2.391;
                const x = 0.268 * cos(a),
                    y = 0.271 * sin(a);
                const size = 0.429 + 0.267 * jitter(i + 16);
                if (i === 0 || i === 3) copse([x, y, -0.079], size, i ? 0x325540 : 0x194640, i + 62);
                else foliage(x, y, 0.12, size * 0.459, size * 0.414, i === 1 ? 0x64863d : 0x395937, i, false);
            }
        },
        scrub({ copse, sample, foliage }) {
            const r = 0.31 + 0.24 * sample(8);
            copse([0, 0, -0.076], r, 0x606637, 21);
            foliage(0.21, 0.13, 0.03, r * 0.43, r * 0.392, 0x9c8a49, 6, false);
        },
        tumbled({ crag, sample, phase, jitter, fine }) {
            // A detached boulder and its downslope chips are partly buried.
            const colors = [0x5c4338, 0x785648, 0x9b7357, 0xba9068, 0xd0af80];
            for (let j = 0; j < (fine ? 4 : 2); j++) {
                const angle = phase + 2.39 * j;
                const size = j ? 0.083 + 0.146 * sample(j + 1) : 0.323 + 0.127 * sample(23);
                const radius = j ? 0.336 + 0.279 * sample(311 + j) : 0;
                const h = size * (0.628 + 0.683 * sample(351 + j));
                crag(
                    radius * cos(angle),
                    0.711 * radius * sin(angle),
                    -0.69 * h,
                    size,
                    1.42 * h,
                    j,
                    colors,
                    0.162 * size * jitter(21 + j)
                );
            }
        },
        spire: (kit) => fluted(kit, false, false),
        splinter: (kit) => fluted(kit, false, true),
        chimney: (kit) => fluted(kit, true, false),
        amber({ amberTree }) {
            amberTree(true);
        },
        sapling({ amberTree }) {
            amberTree(false);
        },
        serac({ quad, tri, mix, wash, jitter, phase, fine }) {
            // A torn section of the glacier face, with a recessed blue foot,
            // longitudinal tension cracks and a snow apron extending upstream.
            const n = fine ? 11 : 6;
            const levels = fine ? [-0.17, 0.043, 0.22, 0.49, 0.81, 0.98, 1] : [-0.17, 0.19, 0.89, 1];
            const lean = 0.118 * jitter(44);
            function profile(j: number) {
                const t = j / n,
                    x = 0.51 * (t - 0.5);
                const fissure = (0.5 + 0.5 * sin(t * 8.1 + phase)) ** 9;
                const h = 0.93 + lean * (2 * t - 1) + 0.058 * jitter(j + 16) - 0.11 * fissure;
                const face = levels.map((z, k) => {
                    const depth =
                        0.075 +
                        0.043 * sin(4 * t + phase) +
                        0.021 * jitter(j + 8 * k) -
                        0.088 * fissure -
                        0.044 * cos(z * 7.1) -
                        0.09 * z ** 6;
                    const tone = 0.17 + 0.74 * z + 0.073 * jitter(38 + j) - 0.27 * fissure;
                    return wash(pt(x + lean * z, depth, z * h), mix(0x267699, 0xb7e1ed, tone));
                });
                face.push(
                    wash(
                        pt(
                            x + lean,
                            -0.29 - 0.19 * sin(PI * t) + 0.046 * jitter(j + 47),
                            0.87 + 0.14 * sin(5 * t + phase) - 0.12 * fissure
                        ),
                        0xa8d4e3
                    )
                );
                return face;
            }
            let a = profile(0);
            for (let j = 1; j <= n; j++) {
                const b = profile(j);
                for (let k = 1; k < a.length; k++) {
                    quad(0x95c8d8, a[k - 1], b[k - 1], b[k], a[k]);
                    if (j === 1 || j === n) {
                        const face = j === 1 ? a : b;
                        tri(0x5799b3, face[k - 1], face[k], wash(pt(face[0][0], -0.39, -0.17), 0x457f9e));
                    }
                }
                a = b;
            }
        },
        floe({ mix, quad, tri, sample, jitter, fine, phase }, variant) {
            // Broken rafts retain a dipping upper plane and a dark blue
            // waterline. Freshly calved wedges sit higher at the thick end.
            const n = fine ? 9 : 6;
            const aspect = 0.34 + 0.42 * sample(37);
            const h = variant % 3 === 0 ? 0.48 : 0.13 + 0.18 * sample(4);
            const rim: Pt[] = [],
                base: Pt[] = [];
            for (let j = 0; j < n; j++) {
                const a = phase + ((j + 0.23 * jitter(j + 9)) * tau) / n;
                const r = 0.81 + 0.19 * jitter(j);
                const x = r * cos(a),
                    y = r * sin(a) * aspect;
                base.push(pt(x * 1.21, y * 1.23, -0.074));
                rim.push(pt(x, y, h * (0.79 + 0.63 * x + 0.149 * jitter(j + 37))));
            }
            const crown = pt(0.19, 0, h * 1.34);
            for (let j = 0; j < n; j++) {
                const next = (j + 1) % n;
                quad(0x589fb5, base[j], base[next], rim[next], rim[j]);
                tri(mix(0xa4d5e3, 0xe3f4f6, 0.58 + 0.28 * jitter(j + 13)), rim[j], rim[next], crown);
            }
        },
        mangrove({ phase, line, foliage, mix, jitter, fine, count, sample }) {
            // Aerial roots and crown lobes spread across the neighbouring bar.
            const trunk = 0x60483a;
            const lobes = count(7, 4, 6);
            const leaned = 0.23 * jitter(21);
            const crown = 0.82 + 0.34 * sample(46);
            if (fine)
                for (let i = 0; i < 6; i++) {
                    const a = phase + (tau * (i + 0.19 * jitter(i + 8))) / 6;
                    const joint = polar(0, 0, 0.203 + 0.11 * jitter(i + 21), 0.367, a);
                    const reach = 0.46 + 0.28 * sample(31 + i);
                    line(trunk, polar(0, 0, -0.39, reach, a + 0.19), joint, 0.012, 0.032);
                    if (i % 2) line(0x4e483a, polar(0, 0, -0.17, reach * 0.93, a - 0.24), joint, 0.009, 0.023);
                    line(trunk, joint, [leaned * 0.5, 0, 0.51 * crown], 0.03, 0.05);
                }
            line(trunk, [0, 0, -0.21], [leaned, 0, crown], 0.073, 0.036);
            for (let i = 0; i < (fine ? lobes : 2); i++) {
                const [x, y] = polar(leaned, 0, 0, i ? 0.47 + 0.15 * jitter(i + 54) : 0, phase + 2.399 * i);
                const h = crown * (i ? 0.79 + 0.18 * jitter(i + 4) : 1.024);
                const r = (i ? 0.414 : 0.59) * (0.783 + 0.36 * sample(14 + i));
                if (fine && i) line(trunk, [leaned * 0.43, 0, crown * 0.47], [x, y, h], 0.042, 0.018);
                const leaf = mix(0x104f45, 0x487b3c, sample(i + 31) * 0.57 + 0.41 * (h - 0.45));
                foliage(x, y, h, r, r * 0.596, leaf, i * 61, fine && i < 2);
            }
        },
        blooms({ fine, tri, quad, wash, mix, phase, sample, jitter }, species) {
            const colors = [0xfff0d4, 0xffac98, 0xdc6682, 0xffd47e, 0xffd6c6, 0xbe6188];
            const bloom = colors[species];
            const n = fine ? 8 : 4;
            for (let j = 0; j < n; j++) {
                const a = phase + j * 2.4;
                const [x, y] = polar(0, 0, 0, 0.714 * Math.sqrt(j / n), a, 0.53 * Math.sqrt(j / n));
                const lean = 0.101 + 0.093 * jitter(j + 3),
                    h = 0.18 + 0.42 * sample(j + 15);
                const grass = mix(0x3a603d, 0x97ac5b, sample(81 + j));
                const p = pt(x + lean, y, h);
                tri(grass, [x - 0.034, y - 0.033, -0.19], [x + 0.034, y + 0.042, -0.19], p);
                if (fine)
                    for (const s of [-1, 1]) {
                        const tip = pt(
                            x + 0.178 + lean,
                            y + s * (0.12 + 0.097 * sample(61 + j)),
                            h * (s < 0 ? 0.72 : 0.51)
                        );
                        tri(grass, [x, y, -0.056], [x + lean * 0.36, y + s * 0.078, h * 0.49], tip);
                    }
                const r = 0.079 + 0.114 * sample(j + 68);
                const inner = mix(0x9c2b56, bloom, 0.439);
                const col = j === 6 ? 0xffdf91 : bloom;
                const count = fine ? 5 : 3;
                const center = wash(p, 0xffbd50);
                for (let i = 0; i < count; i++) {
                    const a = phase + j + (i * tau) / count;
                    const petal = (theta: number, span: number, up: number, color: number) =>
                        wash(polar(p[0], y, h + up * r, r * span, theta), color);
                    const l = petal(a - 0.582, 0.497, 0.084, inner),
                        w = petal(a + 0.58, 0.501, 0.172, inner);
                    tri(col, center, l, w);
                    quad(col, l, petal(a - 0.253, 1, 0.441, col), petal(a + 0.336, 0.926, 0.469, col), w);
                }
            }
        },
        sedge({ tri, quad, jitter, sample, phase, fine, wash, mix }, variant) {
            const n = fine ? 22 : 8;
            const bent = variant / 5;
            for (let j = 0; j < n; j++) {
                const a = phase + j * 2.39;
                const [x, y] = polar(0, 0, 0, 0.61 * Math.sqrt(sample(j + 17)), a);
                const h = (0.31 + 0.32 * sample(24 + j)) * (1 - 0.63 * bent);
                const dx = 0.18 + 0.41 * bent + 0.16 * jitter(43 + j),
                    dy = 0.135 * sin(a);
                const w = 0.026 + 0.038 * sample(j + 50);
                const grass = mix(0x397858, 0xa8b272, sample(81 + j));
                const leaf = mix(grass, 0xd8e4c8, 0.16 + 0.58 * bent);
                const left = wash(pt(x + dx * 0.32, y + dy * 0.64 - w, h * 0.76), grass);
                const right = wash(pt(left[0], left[1] + 1.82 * w, left[2]), leaf);
                const tip = wash(pt(x + dx, y + dy, h), leaf);
                quad(grass, wash(pt(x, y - w, -0.128), 0x375d49), wash(pt(x, y + w, -0.128), 0x476847), right, left);
                tri(leaf, left, right, tip);
                if (j % 2 === 0) {
                    const silver = mix(0xb9c8a8, 0xe8f3ee, 0.72 * bent + 0.29 * sample(j + 45));
                    const ear = wash(pt(x + dx + 0.24 + 0.093 * bent, y + dy, h + 0.112 - 0.084 * bent), silver);
                    const flank = (s: number) =>
                        wash(pt(x + dx + 0.119, y + dy + 0.054 * s, h + 0.091 - 0.044 * bent), silver);
                    quad(silver, tip, flank(-1), ear, flank(1));
                }
            }
        },
        talus: (kit) => talus(kit, false),
        shale: (kit) => talus(kit, true),
        snow({ sheet, mist, wash, jitter, fine, sample, phase, tri }) {
            // Scuds of windborne powder lift away from the slope. Only a few
            // grains directly catch the light at the top of each plume.
            const reach = 0.509 + 0.825 * sample(49),
                sweep = 0.337 * jitter(1);
            const dust = (t: number, offset: number): LandmarkPoint => [
                t * reach + 0.053 * sin(3.867 * t + phase),
                offset + sweep * t * t + 0.091 * sin(5.67 * t + phase),
                0.081 + t * (1.113 + reach * 0.697)
            ];
            for (let i = 0; i < (fine ? 4 : 2); i++) {
                const origin = 0.224 * jitter(i + 187),
                    w = i === 0 ? 0.526 : 0.136 + 0.172 * sample(i + 19);
                sheet(0xbde7fb, fine ? 11 : 4, 2, (t, s) => {
                    const size = (0.21 + 0.814 * t) * w;
                    const p = dust(t, origin + (2 * s - 1) * size);
                    p[2] += i * 0.053;
                    return wash(p, i === 0 ? 0xbdd1e0 : 0xd3e9f8, s === 0.5 ? 0.159 * sin(PI * t) : 0);
                });
            }
            for (let i = 0; i < (fine ? 27 : 7); i++) {
                const t = sample(i + 265),
                    q = dust(t, (0.16 + 0.561 * t) * jitter(i + 183));
                const r = 0.011 + 0.041 * sample(i + 393);
                tri(0xedfcfe, q, [q[0] + r, q[1] - 0.44 * r, q[2] + r], [q[0] + r * 0.169, q[1] + r, q[2] + 1.44 * r]);
            }
            for (let i = 0; i < (fine ? 6 : 2); i++) {
                const t = 0.21 + 0.74 * sample(342 + i);
                mist(dust(t, 0.32 * jitter(518 + i)), 0.22 + 0.291 * t, 0.37 + 0.287 * t, 0xd2ecff, 0.127 - 0.054 * t);
            }
        },
        froth({ cone, jitter, sample }) {
            for (let j = 0; j < 9; j++)
                cone(
                    j % 3 === 0 ? 0xa5ebde : 0xedfff9,
                    0.17 * (j - 4),
                    0.32 * jitter(j),
                    -0.032,
                    0.047 + 0.046 * sample(j + 37),
                    0.056 + 0.039 * sample(j + 48),
                    0.034,
                    5,
                    2.7 + 1.26 * jitter(j + 14)
                );
        }
    };
    const miniature = new Map<string, { shape: LandmarkFace[]; plan?: ReturnType<typeof raster> }>();
    function piece(a: WonderOutcrop, fine = true) {
        const variant = a.key % 6,
            key = a.type + variant + (fine ? '/detail' : '');
        let result = miniature.get(key);
        if (!result) {
            const parts = components(a.type, fine, seed(variant, a.type));
            crops[a.type](parts, variant);
            // Colony stones grow directly on the seabed. Only the buried skirt
            // of a vent follows the slope, keeping its throat and plume together.
            if (a.type === 'sulphide' || a.type === 'smoker') {
                for (const [, u, v, w] of parts.mesh)
                    for (const p of [u, v, w])
                        if (a.type === 'sulphide' || (p[2] < 0 && p.alpha === undefined)) p.onBed = true;
            }
            result = { shape: parts.mesh };
            miniature.set(key, result);
        }
        return result;
    }

    function build(
        id: string,
        fine: boolean,
        form: number,
        inTerrain: boolean,
        age: LandmarkAge,
        survey?: LandmarkSurvey
    ) {
        if (LandmarkDistricts.has(id)) return LandmarkDistricts.model(id, form, fine, age, survey);
        if (LandmarkTerrain.has(id) && !LandmarkPlan.sculptural.has(id)) {
            const mesh: LandmarkFace[] = [];
            LandmarkRelief.draw(id, form, fine, mesh, (part) => piece(part, fine).shape);
            return mesh;
        }
        if (!Object.hasOwn(recipes, id)) return;
        const parts = components(id, fine, form, inTerrain);
        if ((id === 'magic-tortoise' || id === 'magic-belfry') && !inTerrain) {
            LandmarkRelief.draw(id, form, fine, parts.mesh, (part) => piece(part, fine).shape);
        }
        recipes[id](parts);
        return parts.mesh;
    }

    // Keep CPU geometry bounded across world changes. Heights stay inexpensive
    // to look up even after the more detailed geometry is released.
    const cache = new Map<string, LandmarkFace[]>();
    const heights = new Map<string, number>();
    let faceCount = 0;
    function surveyKey(survey?: LandmarkSurvey) {
        return survey ? '/' + [survey.w, survey.d, survey.h, survey.culture, +survey.quay].join('/') : '';
    }
    function model(
        id: string,
        fine: boolean,
        form = 0,
        inTerrain = false,
        age: LandmarkAge = 'whole',
        survey?: LandmarkSurvey
    ) {
        const key =
            (inTerrain ? 'terrain/' : '') +
            (fine ? 'detail/' : 'world/') +
            id +
            '/' +
            form +
            '/' +
            age +
            surveyKey(survey);
        const saved = cache.get(key);
        if (saved) return saved;
        const faces = build(id, fine, form, inTerrain, age, survey);
        if (!faces) return;
        // Limit retained triangles: a forest with many roots costs more than a pier.
        while (cache.size && (cache.size >= 112 || faceCount + faces.length > 250000)) {
            const oldest = cache.keys().next().value!;
            faceCount -= cache.get(oldest)!.length;
            cache.delete(oldest);
        }
        faceCount += faces.length;
        cache.set(key, faces);
        return faces;
    }
    function height(id: string, form = 0, age: LandmarkAge = 'whole', survey?: LandmarkSurvey) {
        const key = id + '/' + form + '/' + age + surveyKey(survey);
        const saved = heights.get(key);
        if (saved !== undefined) return saved;
        const geometry = model(id, true, form, false, age, survey);
        let h = 0;
        if (geometry) for (const [, a, b, c] of geometry) h = max(h, a[2], b[2], c[2]);
        if (heights.size >= 384) heights.delete(heights.keys().next().value!);
        heights.set(key, h);
        return h;
    }
    function giant(id: string) {
        return G.DataNaturals?.BY_ID[id]?.kit === 'giant';
    }

    // Orthographic projections are cached per view and instance. Split triangles share
    // their edge colour so the tiny atlas silhouettes remain legible on paper.
    type SpriteView = 'plan' | 'atlas';
    const groundSpan = 16;
    const stamps = new Map<string, ReturnType<typeof raster>>();
    // High-resolution surveys are much larger than map glyphs. Bound retained
    // pixels independently of how often a player moves between the two views.
    const stampBudget = 16 * 1024 * 1024;
    let stampPixels = 0;
    function stamp(id: string, view: SpriteView, age: LandmarkAge, form: number, inTerrain: boolean) {
        const key = (inTerrain ? 'terrain/' : '') + view + id + '/' + form + '/' + age;
        const saved = stamps.get(key);
        if (saved) {
            stamps.delete(key);
            stamps.set(key, saved);
            return saved;
        }
        const geometry = model(id, true, form, inTerrain, age);
        if (!geometry) return;
        const plan = view === 'plan';
        const water = ['nat-mangrove', 'magic-tidewall', 'magic-tortoise'].includes(id);
        const resolution = inTerrain ? (geometry.some(([, a]) => a.alpha !== undefined) ? 1792 : 1280) : 768;
        const result = raster(
            geometry,
            plan,
            plan ? resolution : 400,
            inTerrain ? groundSpan : 12,
            water ? 34 : 58,
            inTerrain ? 'ground' : 'model',
            inTerrain && id === 'magic-tortoise' ? LandmarkPlan.carapace(form) : undefined
        );
        stampPixels += result.canvas.width * result.canvas.height;
        while (stampPixels > stampBudget && stamps.size) {
            const first = stamps.keys().next().value!;
            const old = stamps.get(first)!.canvas;
            stampPixels -= old.width * old.height;
            stamps.delete(first);
        }
        stamps.set(key, result);
        return result;
    }
    function raster(
        geometry: readonly LandmarkFace[],
        plan: boolean,
        w: number,
        extent: number,
        shadowAlpha: number,
        placement: 'ground' | 'lot' | 'model',
        island?: ReturnType<typeof LandmarkPlan.carapace>
    ) {
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = w * 1.5;
        const ctx = canvas.getContext('2d')!;
        const r = placement !== 'model' ? 1 : plan ? 0.962 : 0.57,
            t = Math.sqrt(1 - r * r);
        // Keep the plot centre registered on the map. An outlying pier, an
        // arch or a tall fin may exceed the usual 24-unit frame after rotation.
        const turnX = plan ? 1 : 0.95,
            turnY = plan ? 0 : 0.312;
        let span = extent;
        function include(point: LandmarkVertex) {
            const [x, y, z] = point;
            const u = x * turnX - y * turnY,
                v = (x * turnY + y * turnX) * r;
            span = max(span, abs(u), v - t * z, (t * z - v) * 0.5);
            // Plumes and spray are translucent and cast no shadow.
            if (point.alpha === undefined) span = max(span, abs(u + 0.32 * z), v + 0.25 * r * z);
        }
        if (placement !== 'lot')
            for (const [, a, b, c] of geometry) {
                include(a);
                include(b);
                include(c);
            }
        const k = (w * 0.486) / span;
        // The three tiers of a terrace can intersect a single long wall. Sorting
        // whole faces by height would let the back tier cover part of the front.
        const image = ctx.createImageData(canvas.width, canvas.height);
        const depth = new Float32Array(canvas.width * canvas.height).fill(-Infinity);
        const project = ([x, y, h]: Pt, shadow: boolean): Pt => {
            // A small turn exposes colonnades and stairs aligned with the plot.
            const u = x * turnX - y * turnY,
                v = x * turnY + y * turnX;
            return [
                w * 0.5 + k * (u + (shadow ? 0.32 * h : 0)),
                w + k * (v * r + (shadow ? 0.25 * r : -t) * h),
                shadow ? -1e5 : t * v + r * h
            ];
        };
        const passes = geometry.some(([, a]) => a.alpha !== undefined) ? [false, true] : [false];
        for (const clear of passes)
            for (const [col, a, b, c] of geometry) {
                if (clear !== (a.alpha !== undefined)) continue;
                const ux = b[0] - a[0],
                    uy = b[1] - a[1],
                    uz = b[2] - a[2],
                    vx = c[0] - a[0],
                    vy = c[1] - a[1],
                    vz = c[2] - a[2];
                const nx = uy * vz - uz * vy,
                    ny = uz * vx - ux * vz,
                    nz = ux * vy - uy * vx;
                const lum = 0.84 + (0.31 * (-0.42 * nx - 0.41 * ny + 0.81 * nz)) / (hypot(nx, ny, nz) || 1);
                for (const shadow of [true, false]) {
                    if (shadow && clear) continue;
                    const [ax, ay, az] = project(a, shadow),
                        [bx, by, bz] = project(b, shadow),
                        [cx, cy, cz] = project(c, shadow);
                    const det = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
                    if (abs(det) < 1e-6) continue;
                    const ink = shadow ? 0x374047 : col;
                    const red = ((ink >> 16) & 255) * lum,
                        green = ((ink >> 8) & 255) * lum,
                        blue = (ink & 255) * lum;
                    const x0 = max(0, Math.floor(Math.min(ax, bx, cx))),
                        x1 = Math.min(w, Math.ceil(max(ax, bx, cx)));
                    const y0 = max(0, Math.floor(Math.min(ay, by, cy))),
                        y1 = Math.min(canvas.height, Math.ceil(max(ay, by, cy)));
                    for (let y = y0; y < y1; y++)
                        for (let x = x0; x < x1; x++) {
                            const u = ((by - cy) * (x + 0.5 - cx) + (cx - bx) * (y + 0.5 - cy)) / det;
                            const v = ((cy - ay) * (x + 0.5 - cx) + (ax - cx) * (y + 0.5 - cy)) / det;
                            if (u < 0 || v < 0 || u + v > 1) continue;
                            const z = cz + (az - cz) * u + (bz - cz) * v,
                                q = y * w + x;
                            if (z < depth[q]) continue;
                            // Only the stream crosses the exposed carapace.
                            // Its lower reaches descend all the way to sea level.
                            if (island && z < 0) continue;
                            if (island && col !== shellStream) {
                                const px = (x + 0.5 - 0.5 * w) / k,
                                    py = (y + 0.5 - w) / k;
                                const radius = island.radius(px, py);
                                if (radius < 0.86 || (radius < 1.05 && island.surface(px, py).z > 0)) continue;
                            }
                            const dst = image.data,
                                offset = 4 * q;
                            if (!clear) depth[q] = z;
                            if (shadow || a.tint === undefined) {
                                dst[offset] = red;
                                dst[offset + 1] = green;
                                dst[offset + 2] = blue;
                                dst[offset + 3] = shadow ? shadowAlpha : 255;
                                continue;
                            }
                            const third = 1 - u - v;
                            const alpha = clear ? u * a.alpha! + v * (b.alpha ?? a.alpha!) + third * (c.alpha ?? a.alpha!) : 1;
                            const behind = ((1 - alpha) * dst[offset + 3]) / 255;
                            const blend = alpha + behind;
                            if (blend <= 0) continue;
                            for (let j = 0; j < 3; j++) {
                                const k = 16 - 8 * j;
                                const rgb =
                                    u * ((a.tint >> k) & 255) +
                                    v * (((b.tint ?? col) >> k) & 255) +
                                    third * (((c.tint ?? col) >> k) & 255);
                                dst[offset + j] = (rgb * alpha + dst[offset + j] * behind) / blend;
                            }
                            dst[offset + 3] = 255 * blend;
                        }
                }
            }
        ctx.putImageData(image, 0, 0);
        return { canvas, span };
    }
    const plans = new WeakMap<LandmarkLot, { canvas: HTMLCanvasElement; age: LandmarkAge }>();
    G.LandmarkKits = {
        drawLot(ctx, lot, age) {
            const span = max(lot.w, lot.d) * 0.56 + lot.h * 0.386;
            let plan = plans.get(lot);
            if (plan?.age !== age) {
                const resolution = Math.min(512, Math.max(144, round(span * 9)));
                plan = {
                    canvas: raster(LandmarkBuildings.mesh(lot, true, age), true, resolution, span, 61, 'lot').canvas,
                    age
                };
                plans.set(lot, plan);
            }
            const size = span / 0.486;
            ctx.drawImage(plan.canvas, -size * 0.5, -size, size, 1.5 * size);
        },
        part(a) {
            return piece(a).shape;
        },
        drawOutcrops(ctx, site) {
            for (const a of site.features) {
                const block = piece(a);
                // At the default site zoom a main raft covers nearly 400 px.
                // A fixed size per kind keeps the plan cache shared by all six variants.
                const pixels =
                    a.type === 'pumice' || a.type === 'smoker'
                        ? 384
                        : a.type === 'nightShoal' || a.type === 'reefTower'
                          ? 288
                          : 96;
                // Padding belongs to the projection, not to the footprint. Preserve
                // the same metres per vertex as the rotated 3D instance.
                block.plan ??= raster(block.shape, true, pixels, 1.35, 46, 'ground');
                const size = (a.size * block.plan.span) / 0.486;
                ctx.save();
                ctx.translate(a.x, a.y);
                ctx.rotate(a.angle);
                ctx.drawImage(block.plan.canvas, -size * 0.5, -size, size, 1.5 * size);
                ctx.restore();
            }
        },
        seed,
        variation,
        basinProfile,
        // Both atlas views use the same buttress lines and broken fringe of young trees.
        treeRoots(form) {
            const { count, jitter, phase, sample } = variation(form);
            const ridges: [number, number, number, number][][] = [];
            const grove: LandmarkPoint[] = [];
            const n = count(3, 7, 11);
            for (let i = 0; i < n; i++) {
                const slot = 500 + i * 32;
                const a = phase + (i * 2 * Math.PI) / n + 0.09 * jitter(slot);
                const u = Math.cos(a), v = Math.sin(a);
                const at = (r: number, l: number, z: number, w: number): [number, number, number, number] =>
                    [r * u - l * v, r * v + l * u, z, w];
                const reach = 7.8 + 1.35 * jitter(slot + 1);
                const curl = 1.2 * jitter(slot + 2);
                const knee = at(3.4, 0.5 * curl, 1.52, 0.83);
                ridges.push([
                    at(1.16, 0, 5.1, 0.68), knee,
                    at(reach * 0.71, curl, 0.64, 0.56),
                    at(reach * 0.88, curl * 0.65, 0.27, 0.31),
                    at(reach, 0.16 * curl, 0, 0.04)
                ]);
                const side = curl < 0 ? 1 : -1;
                ridges.push([at(3.4, 0.5 * curl, 0.91, 0.44), at(4.8, side, 0.39, 0.36),
                    at(reach * 0.89, side * 1.79, 0, 0.03)]);
                const trees = count(slot + 3, 1, 5);
                for (let j = 0; j < trees; j++) {
                    const t = slot + 4 + j * 3;
                    const r = Math.min(9.1, reach * 0.86 + 1.39 * jitter(t));
                    const l = side * (1.15 + j * 0.53 + 0.35 * jitter(t + 1));
                    grove.push([r * u - l * v, r * v + l * u, 0.34 + 0.6 * sample(t + 2)]);
                }
            }
            return { ridges, grove };
        },
        treeCrown(form) {
            return (['broad', 'spire', 'fork'] as const)[variation(form).count(1, 0, 2)];
        },
        model,
        height,
        giant,
        width(id, radius) {
            return giant(id) ? Math.min(208, Math.max(48, radius * 2.5)) : Math.min(94, Math.max(30, radius * 2.8));
        },
        draw(ctx, id, x, y, width, view, age = 'whole', form = 0, inTerrain = false) {
            const tile = stamp(id, view, age, form, inTerrain);
            if (!tile) return;
            // Leave space for the ends of long veils and their shadows.
            // Compensate for that margin in world units to keep both banks
            // and all anchored outcrops aligned with the measured ground.
            const size = inTerrain ? width * (tile.span / groundSpan) : width;
            ctx.drawImage(tile.canvas, x - size * 0.5, y - size, size, size * 1.5);
        }
    };
})(globalThis);
