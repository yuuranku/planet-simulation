// Each dock, hoist, workshop or suspended room occupies a surveyed parcel.
// The galleries are unroofed routes so a ruin never spawns a second storey.
const LandmarkUnderways = (() => {
    const { sin, cos, PI, min } = Math;
    const sides = [-1, 1],
        tau = 2 * PI;
    type Parcel = ReturnType<typeof LandmarkDistricts.parcel>;
    function lodge(p: Parcel, main: LandmarkKind, side: LandmarkKind, variant: number) {
        const { plot, walk, count, jitter, sample } = p;
        const y = -0.106 + 0.046 * jitter(8);
        plot(main, 0, y, 0.476, 0.484, 1, 0, variant, 'principal');
        for (const s of sides) {
            walk(s * 0.277, 0, 0.054, 0.95);
            const n = count(9 + s, 3, 6);
            for (let i = 0; i < n; i++) {
                const k = i + 23 * (s + 1),
                    u = (i + 0.5) / n - 0.5;
                if (main === 'mirrorStair' && i % 2 === 1) {
                    // Face the stall counter into the aisle. Rotate the footprint
                    // with it to preserve the opening between successive shops.
                    p.put('lampBooth', s * 0.393 * p.w, 0.901 * u * p.d, (0.796 * p.d) / n, 0.165 * p.w,
                        (0.318 + 0.103 * sample(k)) * p.h, s * PI / 2, k % 4);
                } else {
                    plot(side, s * 0.393, 0.901 * u, 0.165, 0.796 / n, 0.243 + 0.236 * sample(k), 0, k % 3);
                }
            }
        }
        // The crosswalk terminates in the side aisles. At the foundry it
        // runs between the two small furnaces and the last cooling pits.
        const foundry = main === 'thermalKiln';
        walk(0, foundry ? 0.287 : 0.247, 0.574, foundry ? 0.022 : 0.052);
        const threshold = y + 0.242;
        walk(0, (0.5 + threshold) / 2, 0.077, 0.5 - threshold);
        for (const s of sides) plot(side, s * 0.157, 0.37, 0.186, 0.136, 0.293 + 0.196 * sample(132 + s), 0, variant);
    }
    function garland(p: Parcel, main: LandmarkKind, wing: LandmarkKind, outer: LandmarkKind, v: number) {
        const { put, plot, walk, count, phase, jitter, sample, m, h, culture } = p;
        const underwater = culture === 'astral',
            color = underwater ? 1 : 0;
        const arms = count(4, 9, 14),
            inlet = 0.449 + 0.181 * sample(81);
        const center = -0.016 * m,
            width = (0.308 + 0.024 * sample(92)) * m;
        const summit = h * (0.091 + 0.056 * sample(112));
        const turn = 0.277 * jitter(238);
        put('pavedDrum', 0, center, 0.505 * m, 0.505 * m, summit * 0.339, 0, color, 'foundation');
        put(main, 0, center, width, width, h, turn, v, 'principal');
        const slope = 0.361 + 0.173 * sample(114);
        const n = arms - 1;
        const r = 0.332 * m;
        const offset = jitter(33) * 0.066;
        for (let i = 0; i < arms; i++) {
            const a = PI / 2 + offset + inlet + ((tau - 2 * inlet) * i) / n;
            const arc = m * (0.322 + 0.009 * sin(phase + 2 * a) + 0.002 * jitter(18 + i));
            const b = min(0.116, 1.155 / arms);
            const x = arc * cos(a),
                y = center + arc * sin(a);
            const type = i % 3 === 1 && sample(i + 412) > 0.382 ? 'chainHouse' : wing;
            const tall = h * (slope + 0.193 * cos(3 * a + phase) + 0.114 * sample(i + 67));
            const facing = a - PI / 2;
            const used = put(type, x, y, m * b, 0.096 * m, tall, facing, type === 'chainHouse' ? color : (i + v) % 4);
            if (used) {
                const extent = arc - 0.202 * m;
                put(
                    'gallerySpan',
                    0.5 * (arc + 0.136 * m) * cos(a),
                    center + 0.5 * (arc + 0.136 * m) * sin(a),
                    extent + m * 0.035,
                    m * 0.031,
                    min(0.296 * tall, h * 0.133),
                    a,
                    color,
                    'foundation'
                );
            }
            if (i === n) continue;
            const t = a + ((tau - 2 * inlet) * 0.5) / n;
            const u = r * cos(t),
                z = center + r * sin(t);
            put(
                'gallerySpan',
                u,
                z,
                ((tau - 2 * inlet) * r) / n,
                0.028 * m,
                h * 0.041,
                t + PI / 2,
                color,
                'foundation'
            );
            const far = m * (0.425 + 0.006 * sample(i + 139));
            put(
                i % 3 === 2 ? 'chainHouse' : outer,
                far * cos(t),
                center + far * sin(t),
                0.065 * m,
                0.062 * m,
                h * (0.186 + 0.182 * sample(i + 793)),
                t - PI * 0.5,
                i % 3 === 2 ? color : i % 3
            );
        }
        walk(0, 0.356, 0.079, 0.288);
        for (const s of sides) {
            plot('chainHouse', s * 0.121, 0.433, 0.068, 0.066, 0.257, 0, color);
            plot(outer, s * 0.211, 0.436, 0.088, 0.093, 0.361, 0, v);
        }
    }
    function arcade(p: Parcel, bay: LandmarkKind, head: LandmarkKind, v: number) {
        const { walk, plot, sample, jitter, count } = p;
        const rows = count(44, 3, 5);
        const length = 0.732 / rows;
        walk(0, 0.118, 0.11, 0.764);
        for (const s of sides) {
            walk(s * 0.271, 0.108, 0.039, 0.723);
            for (let i = 0; i < rows; i++) {
                const y = -0.23 + length * (i + 0.5);
                const k = i + 23 + 17 * s;
                plot(bay, s * 0.159, y, 0.157, length * 0.796, 0.56 + 0.23 * sample(k + 57), 0, (i + v) % 4);
                plot(
                    bay,
                    s * 0.372 + 0.013 * jitter(k),
                    y,
                    0.137,
                    length * 0.691,
                    0.328 + 0.214 * sample(k),
                    0,
                    (i + v + 1) % 4
                );
            }
        }
        plot(head, 0, -0.367, 0.348, 0.206, 1, 0, v, 'principal');
        walk(0, -0.243, 0.548, 0.031);
        for (let i = 1; i < rows; i++) walk(0, -0.23 + length * i, 0.548, length * 0.116);
    }
    return {
        'cave-lamps'({ put, w, d, m, h, jitter, sample, count, phase }) {
            // Leave a clear lane all the way from the city's approach to the
            // tall market hall. The second row follows the cave wall.
            const curve = (t: number) =>
                0.064 * sin(2 * PI * t + phase) * sin(PI * t) + 0.025 * sin(t * 4.69) * jitter(77);
            const axis = (t: number) => [w * curve(t), (0.498 - 0.749 * t) * d];
            const spans = 12;
            for (let i = 0; i < spans; i++) {
                const [a, b] = axis(i / spans),
                    [x, y] = axis((i + 1) / spans);
                put(
                    'lampLane',
                    (x + a) / 2,
                    (y + b) / 2,
                    m * (0.127 + 0.039 * sin((PI * i) / spans)),
                    Math.hypot(a - x, b - y) * 1.046,
                    h * (0.331 + 0.039 * sample(i)),
                    Math.atan2(x - a, b - y),
                    i === 3 || i === 8 ? 1 : 0,
                    'foundation'
                );
            }
            const color = count(17, 0, 3);
            put(
                'lanternCap',
                w * curve(1),
                -d * 0.311,
                m * 0.319,
                m * 0.319,
                h * 1.054,
                0.066 * jitter(183),
                color,
                'principal'
            );
            const rows = count(87, 4, 5);
            const step = (d * 0.574) / rows;
            for (const side of sides) {
                put(
                    'lanternCap',
                    side * w * 0.337,
                    d * (-0.317 + 0.028 * jitter(side)),
                    m * 0.211,
                    m * 0.211,
                    h * (0.58 + 0.186 * sample(51 + side)),
                    side * PI * 0.5 + 0.083 * jitter(side + 2),
                    (color + 1) % 4
                );
                for (let j = 0; j < rows; j++) {
                    const k = j + 78 + side * 32;
                    const y = d * 0.466 - (j + 0.5 + 0.052 * jitter(k)) * step;
                    const x = w * curve((0.498 - y / d) / 0.749);
                    const r = min(m * 0.174, 0.786 * step) * (0.894 + 0.105 * sample(k + 12));
                    const angle = (side * PI) / 2;
                    const center = x + side * (0.078 * m + 0.562 * r);
                    put(
                        'lanternCap',
                        center,
                        y,
                        r,
                        r,
                        h * (0.48 + 0.34 * sample(k + 34)),
                        angle + 0.073 * jitter(k + 279),
                        (j + color + (side > 0 ? 1 : 0)) % 4,
                        'arcade'
                    );
                    const low = sample(k + 194) < 0.66;
                    const size = (low ? 0.736 : 0.951) * r;
                    const next = center + side * 0.565 * (r + size);
                    let edge = side * center + 0.562 * r;
                    if (side * next + size * 0.564 < w * 0.492) {
                        put(
                            low ? 'lampBooth' : 'lanternCap',
                            next,
                            y + 0.032 * step * jitter(k + 218),
                            size,
                            size,
                            h * (low ? 0.224 + 0.045 * sample(37 + k) : 0.361 + 0.156 * sample(94 + k)),
                            angle + 0.083 * jitter(k + 41),
                            j + color
                        );
                        edge = side * next + size * 0.564;
                    }
                    const stall = min(0.638 * r, (0.482 * w - edge) * 0.746);
                    if (stall > m * 0.046 && sample(k + 12) > 0.163)
                        put(
                            'lampBooth',
                            side * (edge + 0.69 * stall),
                            y - 0.132 * step,
                            stall,
                            stall,
                            0.161 * h,
                            angle + 0.126 * jitter(k + 5),
                            j
                        );
                }
            }
        },
        'cave-lifts'(p) {
            const { count, sample, plot, walk } = p;
            const n = count(51, 3, 5),
                dx = 0.924 / n;
            const center = count(17, 1, n - 2);
            for (let i = 0; i < n; i++) {
                const x = (i + 0.5 - n * 0.5) * dx;
                plot(
                    'liftFrame',
                    x,
                    -0.16,
                    0.899 * dx,
                    0.518,
                    i === center ? 1 : 0.671 + 0.281 * sample(47 + i),
                    0,
                    i,
                    i === center ? 'principal' : 'hoist'
                );
                plot(
                    i % 2 ? 'lanternCap' : 'basaltStacks',
                    x,
                    0.269,
                    0.827 * dx,
                    0.212,
                    0.161 + 0.112 * sample(89 + i),
                    0,
                    i % 2
                );
            }
            walk(0, 0.131, 0.953, 0.054);
            walk(0, 0.437, 0.945, 0.069);
            // Take the transfer passages through the gaps between stores.
            for (const s of sides) walk(s * (0.462 - dx), 0.284, 0.124 * dx, 0.306);
            walk(0, 0.4685, 0.074, 0.063);
        },
        'cave-quay'(p) {
            const { count, plot, walk, sample } = p;
            const n = count(44, 3, 5);
            for (let i = 0; i < n; i++) {
                const x = ((i + 0.5 - n / 2) * 0.924) / n;
                plot(
                    'tideStair',
                    x,
                    0.216,
                    (0.791 + 0.099 * sample(i + 36)) / n,
                    0.332,
                    0.531 + 0.349 * sample(116 + i),
                    0,
                    i
                );
                plot(i % 2 ? 'liftFrame' : 'basaltStacks', x, -0.078, 0.777 / n, 0.142, 0.631, 0, i);
            }
            walk(0, 0.022, 0.924, 0.046);
            for (const s of sides) plot('lanternCap', 0.357 * s, -0.341, 0.172, 0.211, 0.679, 0, s + 2);
            walk(0, -0.474, 0.082, 0.052);
            plot('liftFrame', 0, -0.327, 0.443, 0.241, 1, 0, 2, 'principal');
            // The hoist faces the landward entrance. Split the path around
            // its two piers before descending to the river between warehouses.
            walk(0, -0.472, 0.506, 0.031);
            for (const s of sides) walk(0.247 * s, -0.324, 0.029, 0.296);
            walk(0, -0.176, 0.598, 0.031);
            for (let i = 1; i < n; i++) walk(0.924 * (i / n - 0.5), -0.077, 0.111 / n, 0.198);
        },
        'cave-pottery'(p) {
            garland(p, 'potteryKiln', 'potteryKiln', 'lanternCap', 3);
        },
        'cave-sunshaft'(p) {
            lodge(p, 'mirrorStair', 'prismHall', 2);
        },
        'cave-rootpalace'(p) {
            garland(p, 'hungRoot', 'hungRoot', 'lanternCap', 3);
        },
        'cave-archive'(p) {
            const { plot, walk, sample, count } = p;
            plot('archivePool', 0, 0.048, 0.461, 0.507, 0, 0, 1);
            plot('basaltStacks', 0, -0.354, 0.482, 0.224, 1, 0, 2, 'principal');
            for (const s of sides) {
                const n = count(221 + s, 3, 5);
                const spacing = 0.873 / n;
                walk(0.269 * s, 0.053, 0.047, 0.832);
                for (let j = 0; j < n; j++) {
                    p.put(
                        j === 0 ? 'lanternCap' : 'basaltStacks',
                        s * 0.395 * p.w,
                        (j + 0.5 - n / 2) * spacing * p.d,
                        0.843 * spacing * p.d,
                        0.164 * p.w,
                        (0.427 + 0.321 * sample(22 + j + s)) * p.h,
                        s * PI / 2,
                        j
                    );
                }
                plot('lanternCap', s * 0.142, 0.386, 0.136, 0.139, 0.474, 0, s + 1);
            }
            walk(0, 0.476, 0.538, 0.029);
            walk(0, 0.401, 0.072, 0.198);
            walk(0, -0.224, 0.538, 0.023);
        },
        'sea-bell'({ put, walk, sample, jitter, count, m, w, d, h }) {
            // Reserve the open sector for the city's approach and the two
            // moorings. Each diving bell has a dry passage to the main lock.
            const y = -0.034 * m;
            const width = (0.427 + 0.019 * sample(81)) * m;
            put('bellDome', 0, y, width, width, h, 0, 2, 'principal');
            const n = count(4, 7, 9);
            const gap = 0.677 + 0.121 * sample(123);
            for (let i = 0; i < n; i++) {
                const a = PI / 2 + gap + ((tau - 2 * gap) * i) / (n - 1) + 0.036 * jitter(28 + i);
                const tall = i === 0 || i === n - 1 || i === Math.floor(n / 2);
                const size = m * (tall ? 0.132 : 0.094 + 0.013 * sample(i + 44));
                const rise = h * ((tall ? 0.455 : 0.237) + 0.11 * sample(i + 39));
                // The town reserves a square even for a circular bell. Leave
                // room for its corners along the axis of each gallery.
                const reach = (width * (Math.abs(cos(a)) + Math.abs(sin(a)))) / 2;
                const arm = Math.max((0.345 + 0.022 * jitter(19 + i)) * m, reach + 0.5 * size + 0.008 * m);
                const x = arm * cos(a),
                    z = arm * sin(a);
                if (!put('bellDome', x, y + z, size, size, rise, a + PI / 2, i % 2)) continue;
                // Land on the open lip of each bell. A low tower has less
                // headroom for the vaulted roof of its sheltered passage.
                const from = width * 0.431,
                    to = arm - size * 0.446;
                put(
                    'gallerySpan',
                    0.5 * (from + to) * cos(a),
                    y + 0.5 * (from + to) * sin(a),
                    to - from,
                    min(m * (tall ? 0.041 : 0.031), 0.217 * rise),
                    min(h * 0.037, 0.054 * rise),
                    a,
                    1,
                    'foundation'
                );
            }
            const threshold = (y + 0.456 * width) / d;
            walk(0, (0.5 + threshold) / 2, (0.072 * m) / w, 0.5 - threshold);
            for (const s of sides) {
                put('chainHouse', s * 0.103 * m, 0.367 * d, 0.071 * m, 0.068 * m, 0.217 * h, 0, 1);
                put('gallerySpan', s * 0.057 * m, 0.367 * d, 0.049 * m, 0.026 * m, h * 0.026, 0, 1, 'foundation');
            }
        },
        'sea-hatchery'(p) {
            const { put, walk, m, h, phase, count, jitter } = p;
            const yaw = 0.137 * jitter(71);
            put('motherShell', 0, -0.016 * m, 0.302 * m, 0.312 * m, h, yaw, 2, 'principal');
            put('pavedDrum', 0, -0.016 * m, 0.457 * m, 0.457 * m, 0.039 * h, 0, 1, 'foundation');
            for (let ring = 0; ring < 2; ring++) {
                const n = count(88 + ring, ring ? 13 : 8, ring ? 17 : 10);
                const arc = ring ? 0.409 : 0.267;
                const width = ring ? 0.126 : 0.139, depth = ring ? 0.074 : 0.061;
                // The outer ring also crosses the city's wider street mouth.
                // Clear the rotated corner even when the opening shifts sideways.
                const rim = arc - depth / 2;
                const sway = ring ? 0.049 : 0.021;
                const corner = Math.atan2(width / 2, rim);
                const clearance = ring ? 0.064 : 0.044;
                const gap = corner + Math.asin(clearance / Math.hypot(width / 2, rim)) + sway;
                for (let j = 0; j < n; j++) {
                    const a = PI * 0.5 + gap + ((tau - 2 * gap) * j) / (n - 1) + sway * sin(2 * phase + ring * PI);
                    const type = ring && j % 4 === 2 ? 'pearlGallery' : 'shellRack';
                    const z = (0.246 + 0.101 * ring + 0.076 * cos(3 * a + phase)) * h;
                    put(
                        type,
                        arc * m * cos(a),
                        -0.016 * m + arc * m * sin(a),
                        width * m,
                        depth * m,
                        z,
                        a + PI * 0.5,
                        (ring + j) % 4
                    );
                }
            }
            const threshold = (0.182 * m) / p.d;
            walk(0, (0.5 + threshold) / 2, (0.071 * m) / p.w, 0.5 - threshold);
        },
        'sea-weavers'(p) {
            arcade(p, 'kelpLoom', 'pearlGallery', 3);
        },
        'sea-smelter'(p) {
            lodge(p, 'thermalKiln', 'coolingPit', 2);
            // Use the actual admitted pits opposite the kiln's two manifolds.
            // A fixed row count could leave both ends of a gallery in open water.
            const furnace = p.lots.find((q) => q.role === 'principal');
            if (furnace) {
                for (const pit of p.lots.filter((q) => q.kind === 'coolingPit')) {
                    if (Math.abs(pit.y - furnace.y) > 0.417 * furnace.d) continue;
                    const span = min(pit.w, pit.d);
                    const inner = 0.411 * furnace.w;
                    const outer = Math.abs(pit.x) - 0.392 * span;
                    const width = min(0.145 * span, 0.26 * pit.h);
                    p.put(
                        'gallerySpan',
                        Math.sign(pit.x) * (inner + outer) * 0.5,
                        pit.y,
                        outer - inner,
                        width,
                        0.192 * pit.h - 0.406 * width,
                        0,
                        1,
                        'foundation'
                    );
                }
            }
            for (const s of sides) p.plot('thermalKiln', s * 0.141, 0.231, 0.127, 0.082, 0.417, 0, 1);
        },
        'sea-wrecks'(p) {
            // The main keel crosses the route. Smaller hulls are pulled up
            // either side of two raised walks along the old berth.
            const { plot, put, count, jitter, sample, w, d, h, m } = p;
            const court = 0.044 + 0.012 * jitter(42);
            const link = (x: number, y: number, u: number, v: number, b: number) => {
                const dx = (u - x) * w,
                    dy = (v - y) * d;
                put(
                    'gallerySpan',
                    ((x + u) * w) / 2,
                    ((y + v) * d) / 2,
                    Math.hypot(dx, dy) + 0.011 * m,
                    b * m,
                    h * 0.029,
                    Math.atan2(dy, dx),
                    1,
                    'foundation'
                );
            };
            plot('wreckHall', 0, -0.174, 0.521, 0.371, 1, 0.027 * jitter(19), 2, 'principal');
            link(0, -0.013, 0, 0.468, 0.055);
            link(-0.285, court, 0.285, court, 0.033);
            for (const s of sides) {
                const n = count(21 + s, 4, 6);
                const step = 0.871 / n;
                const beacon = count(71 + s, 1, n - 2);
                link(s * 0.282, -0.383, s * 0.282, 0.37, 0.024);
                for (let j = 0; j < n; j++) {
                    const key = 131 + 17 * s + j;
                    const t = (j + 0.5) / n;
                    const x = s * (0.383 + 0.013 * Math.sin(t * PI) + 0.006 * jitter(key));
                    const y = (t - 0.5) * 0.871;
                    const drum = j === beacon || (j === 0 && sample(key + 41) > 0.58);
                    const yaw = 0.15 * jitter(key + 11);
                    const breadth = drum ? 0.092 : 0.131 + 0.022 * sample(key + 53);
                    const rise = drum ? 0.487 : 0.238 + 0.204 * sample(key + 29);
                    if (
                        plot(
                            drum ? 'chainHouse' : 'wreckHall',
                            x,
                            y,
                            breadth,
                            drum ? 0.096 : step * 0.682,
                            rise,
                            yaw,
                            drum ? 1 : count(184 + key, 0, 3)
                        )
                    )
                        link(s * 0.282, y, x - s * breadth * 0.251, y, 0.023);
                }
                plot('wreckHall', s * 0.155, 0.174, 0.188, 0.126, 0.353 + 0.074 * sample(32 + s), s * 0.19, 1);
                plot('pearlGallery', s * 0.179, 0.33, 0.112, 0.113, 0.252, 0, 2);
                link(0, 0.276, s * 0.281, 0.276, 0.027);
                plot('chainHouse', s * 0.076, 0.349, 0.064, 0.076, 0.261, 0, 1);
                plot('wreckHall', s * 0.139, -0.43, 0.19, 0.085, 0.34, s * 0.026, 3);
            }
        },
        'sea-throne'(p) {
            const { plot, walk, m, h, count, put, sample, jitter } = p;
            const axis = 0.043 * jitter(27) * min(1, (2 * p.d) / p.w);
            plot('livingThrone', 0, -0.211, 0.417, 0.453, 1, axis, 2, 'principal');
            put('pavedDrum', 0, -0.191 * p.d, 0.443 * m, 0.43 * m, 0.031 * h, 0, 1, 'foundation');
            const levels = count(91, 3, 5);
            const gap = 0.777 / levels;
            for (const s of sides) {
                for (let j = 0; j < levels; j++) {
                    const t = j / (levels - 1);
                    const x = s * (0.37 + 0.018 * sin(t * PI * 2 + axis)),
                        y = (t - 0.5) * 0.732;
                    plot('reefSeat', x, y, 0.165, gap * 0.717, 0.536 - 0.224 * t + 0.095 * sample(j + 20 + s), 0, j);
                }
                for (let j = 0; j < 3; j++) {
                    plot(
                        j === 2 ? 'pearlGallery' : 'reefSeat',
                        s * (0.163 + 0.016 * j),
                        0.11 + j * 0.15,
                        0.132,
                        0.123,
                        0.276 + 0.117 * sample(140 + j + s),
                        0,
                        2
                    );
                    put(
                        'gallerySpan',
                        s * 0.106 * m,
                        0.136 * p.d + 0.141 * j * p.d,
                        0.116 * m,
                        0.031 * m,
                        h * (0.046 + 0.016 * j),
                        0,
                        1,
                        'foundation'
                    );
                }
            }
            // The foremost corner of the rotated throne sets the gap before
            // the first pair of seats, even in a wide, shallow chamber.
            const throne = -0.211 + 0.2265 * cos(axis) + (0.2085 * p.w * Math.abs(sin(axis))) / p.d;
            const aisle = (throne + 0.0485) / 2;
            walk(0, (0.5 + aisle) / 2, 0.08, 0.5 - aisle);
            walk(0, aisle, 0.519, 0.807 * (0.0485 - throne));
            for (const s of sides) walk(s * 0.257, (0.297 + aisle) / 2, 0.018, 0.297 - aisle);
        },
        'sea-vortex'({ put, m, w, d, h, jitter, sample }) {
            // Four landings feed the paired ramps. The pilot houses lie in
            // the lee of the two long boarding halls, off the through route.
            const depth = m * 0.136;
            const deck = depth / 8;
            const link = (x: number, y: number, u: number, v: number, breadth: number) =>
                put(
                    'tidePier',
                    (x + u) * 0.5,
                    (y + v) * 0.5,
                    Math.hypot(u - x, v - y),
                    m * breadth,
                    deck,
                    Math.atan2(v - y, u - x),
                    0,
                    'foundation'
                );
            put('tideSpiral', 0, 0, 4 * depth, 4 * depth, h, 0, 0, 'principal');
            for (const s of sides) {
                const x = s * w * (0.386 + 0.014 * jitter(21 + s));
                const y = d * 0.046 * jitter(41 + s);
                const bay = d * (0.241 + 0.039 * sample(123 + s));
                const berth = put('slackHall', x, y, bay, depth, h * (0.302 + 0.082 * sample(97 + s)), (-s * PI) / 2);
                const inner = x - s * depth * 0.356;
                if (berth) link(s * 1.63 * depth, 0, inner, y, 0.058);
                for (const j of sides) {
                    const key = 71 + 5 * s + j;
                    const u = s * w * (0.347 + 0.008 * jitter(key));
                    const v = j * d * (0.348 + 0.009 * jitter(key + 12));
                    const angle = Math.atan2(v / d, u / w);
                    const variant = s === j ? 1 : 3;
                    const len = m * (0.148 + 0.034 * sample(key + 34));
                    const rise = h * ((variant === 1 ? 0.21 : 0.325) + 0.09 * sample(key + 21));
                    if (put('slackHall', u, v, len, depth, rise, angle - PI / 2, variant) && berth)
                        link(
                            inner,
                            y + 0.338 * bay * j,
                            u - depth * 0.33 * cos(angle),
                            v - depth * 0.33 * sin(angle),
                            0.032
                        );
                }
                const gate = s === 1;
                // Leave the last tenth of the parcel for the surveyed street.
                const stop = s * d * ((gate ? 0.333 : 0.396) + 0.004 * jitter(92 + s));
                const span = gate ? 0.75 * depth : depth;
                if (
                    put(
                        'slackHall',
                        0,
                        stop,
                        w * (gate ? 0.274 : 0.221),
                        span,
                        h * (gate ? 0.286 : 0.373),
                        gate ? 0 : PI,
                        gate ? 2 : 0
                    )
                ) {
                    link(0, s * 1.63 * depth, 0, stop - s * span * 0.34, gate ? 0.067 : 0.046);
                    if (gate) link(0, stop + span * 0.36, 0, d * 0.497, 0.067);
                }
            }
        }
    } satisfies Record<string, (site: Parcel) => void>;
})();
