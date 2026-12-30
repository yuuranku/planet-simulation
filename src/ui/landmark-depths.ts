// Surveyed plots keep machinery, suspended halls and reef houses separate.
// The short edge is four design units; the height is the actual local survey.
const LandmarkDepths = (() => {
    const { sin, cos, PI, min, max, round } = Math,
        tau = PI * 2;
    const { polar, pt } = LandmarkParts;
    const { foam, gold, teal, wood, ember, coral } = LandmarkParts.inks;
    const sides = [-1, 1],
        rock = 0x554953,
        ash = 0x948074,
        bronze = 0xb77e43,
        pearl = 0xf1dcc1,
        kelp = 0x247569;
    const bed = [0x463d45, 0x695760, 0x806b65, 0xab8c75];
    function drums(kit: LandmarkTools, r: number, h: number, ink: number, accent: number, count: number) {
        const { cone, line, orb, fine } = kit;
        const n = fine ? 15 : 9;
        cone(ink, 0, 0, -0.156, r, h + 0.156, r * 0.914, n);
        for (let i = 0; i < count; i++) {
            const t = i / count,
                s = r * (1 - 0.086 * t),
                z = h * t;
            cone(accent, 0, 0, z, s * 1.047, 0.081, s * 1.027, n);
            if (fine)
                for (let j = 0; j < 14; j++) {
                    const a = (tau * (j + 0.5 * i)) / 14;
                    line(accent, polar(0, 0, z, s * 1.012, a), polar(0, 0, z + h / count, s * 0.963, a), 0.043);
                    orb(foam, ...polar(0, 0, z + (h * 0.61) / count, s, a + PI / 14), 0.083, (h * 0.191) / count);
                }
        }
    }
    return {
        gallerySpan({ box, line, orb, fine, quad, cone, fan, sample }, { w, d, h, v }) {
            const reef = v === 1,
                foothold = reef ? 0x448982 : 0x805135;
            const sections = max(3, round((w / d) * (fine ? 2 : 1)));
            const sag = (x: number) => 0.029 * d + h * (0.38 + 0.61 * ((2 * x) / w) ** 2);
            for (let j = 0; j < sections; j++) {
                const x = w * (j / sections - 0.5),
                    u = x + w / sections;
                const top = sag(0.5 * (x + u));
                box(foothold, (x + u) * 0.5, 0, top - 0.046 * d, (1.021 * w) / sections, d * 0.861, d * 0.047);
                for (const s of sides) {
                    const y = 0.34 * d * s;
                    const rail = (a: number): LandmarkPoint => [a, y, sag(a) + 0.203 * d];
                    line(reef ? pearl : bronze, rail(x), rail(u), d * 0.023);
                    if (!j || j === sections - 1 || j % 3 === 0) {
                        const a = j === sections - 1 ? u : x;
                        line(reef ? teal : wood, [a, y, -0.103 * d], rail(a), d * 0.054, d * 0.036);
                        if (fine) orb(reef ? foam : gold, ...rail(a), d * 0.062);
                    }
                    if (reef) {
                        const front = (x: number, z: number): LandmarkPoint => [x, y, z];
                        quad(
                            s === 1 ? 0x458982 : 0x3b777b,
                            front(x, sag(x)),
                            front(u, sag(u)),
                            front(u, sag(u) + d * 0.329),
                            front(x, sag(x) + d * 0.329)
                        );
                    }
                }
                if (reef)
                    box(
                        j % 2 ? 0x72b7a9 : 0x66ab9a,
                        (x + u) / 2,
                        0,
                        top + 0.341 * d,
                        (1.018 * w) / sections,
                        0.871 * d,
                        0.059 * d
                    );
            }
            if (fine)
                for (const s of sides) {
                    cone(bronze, 0.397 * w * s, 0, -0.232, 0.117 * d, sag(0.397 * w) + 0.21, 0.061 * d, 7);
                    if (reef) fan(0.367 * w * s, 0.468 * d * s, 0.091 * d, 0.251 * d, coral);
                    else
                        box(
                            0x996344,
                            0.457 * w * s,
                            0,
                            sag(0.45 * w),
                            0.057 * w,
                            0.676 * d,
                            d * (0.119 + 0.124 * sample(s + 51))
                        );
                }
        },
        pavedDrum({ cone, ring, line, fine, phase, box }, { h, v }) {
            const sea = v === 1;
            const n = fine ? 24 : 12;
            const base = sea ? 0x344e5c : 0x66515a,
                tile = sea ? 0x49968f : 0x987a61;
            cone(base, 0, 0, -0.148, 1.963, h + 0.145, 1.83, n);
            for (let i = 0; i < 3; i++)
                cone(
                    i % 2 ? tile : base,
                    0,
                    0,
                    h * (0.21 + 0.314 * i),
                    1.986 - 0.079 * i,
                    h * 0.164,
                    1.946 - 0.079 * i,
                    n
                );
            ring(sea ? pearl : ash, 0, 0, h + 0.014, 1.724, 0.069);
            if (fine)
                for (let i = 0; i < n; i++) {
                    const a = phase + (tau * i) / n;
                    line(
                        sea ? 0x90c6b7 : 0xb39775,
                        polar(0, 0, h + 0.011, 1.171, a),
                        polar(0, 0, h + 0.016, 1.795, a),
                        0.017
                    );
                    box(tile, 1.821 * cos(a), 1.821 * sin(a), h * 0.67, 0.15, 0.238, 0.37 * h, a);
                }
        },
        chainHouse({ box, line, orb, cone, rail, ring, fine, phase, crag }, { w, d, h, v }) {
            const sea = v === 1;
            const desk = sea ? teal : wood,
                frame = sea ? 0x7fbab8 : bronze;
            crag(0, 0, -0.47, 1.614, 0.719, 33, bed, 0.073, 0.896);
            const n = fine ? 14 : 8;
            cone(desk, 0, 0, 0.21, 1.411, h * 0.533, 1.367, n);
            cone(frame, 0, 0, 0.19 + h * 0.513, 1.811, h * 0.26, 0.811, n);
            for (let i = 0; i < 8; i++) {
                const a = (i * PI) / 4 + phase;
                const x = 1.361 * cos(a),
                    y = 1.361 * sin(a);
                box(i % 2 ? 0x244c59 : 0xf6c685, x, y, 0.23 + h * 0.177, 0.186, 0.577, 0.24 * h, a);
                line(bronze, [x, y, 0.206], [x * 1.202, y * 1.202, 0.243 + h * 0.571], 0.099, 0.067);
            }
            ring(ash, 0, 0, 0.268 + h * 0.496, 1.679, 0.141);
            if (fine) rail([-0.333 * w, 0.303 * d, 0.211], [0.337 * w, 0.303 * d, 0.211], 0.193);
            orb(sea ? foam : gold, 0, 0, 0.207 + h * 0.841, 0.418, 0.138 * h);
        },
        lampLane({ box, line, orb, quad, fine, cone, sample, jitter }, { w, d, h, v }) {
            // Stone walk, timber gutters and an arched crossing ending in
            // two lamp towers; the taller posts carry chains of fruiting lights.
            box(0x44373b, 0, 0, -0.24, w * 0.861, d, 0.288);
            const slab = fine ? 5 : 2,
                bays = fine ? 3 : 1;
            for (let j = 0; j < bays; j++)
                for (let i = 0; i < slab; i++) {
                    const x = w * 0.77 * ((i + 0.5) / slab - 0.5),
                        y = d * ((j + 0.5) / bays - 0.5);
                    box(
                        [0x796053, 0x876956, 0x917459, 0x9b8060][Math.floor(sample(1 + j * 6 + i) * 4)],
                        x,
                        y,
                        0.034,
                        (w * 0.749) / slab,
                        (d * 0.973) / bays,
                        0.044 + 0.013 * sample(114 + i)
                    );
                }
            for (const s of sides) {
                box(0x443340, s * w * 0.421, 0, 0.034, w * 0.063, d, 0.108);
                box(0x98d2a4, s * w * 0.421, 0, 0.147, w * 0.031, d, 0.018);
                if (fine)
                    for (let i = 0; i < 5; i++) {
                        const x = s * w * (0.364 + 0.077 * sample(24 + i)),
                            y = 0.431 * d * jitter(38 + i + s);
                        const z = 0.17 + 0.278 * sample(i + 117);
                        line(0x946046, [x, y, 0.065], [x, y, z], 0.021);
                        orb(i % 2 ? 0xffc662 : 0x97ffd7, x, y, z, 0.054, 0.077);
                    }
            }
            if (!v) return;
            const height = 0.82 * h;
            for (const s of sides) {
                const x = s * 0.401 * w;
                for (const t of sides) {
                    const y = t * 0.261 * d;
                    cone(0x563e34, x, y, 0, 0.18, h * 1.17, 0.121, 7);
                    line(bronze, [x, y, 0.27], [x * 0.688, y, height * 0.974], 0.092, 0.061);
                    cone(0x2e5250, x, y, h * 1.09, 0.314, h * 0.257, 0.018, 9);
                    orb(0xffd581, x, y, h * 1.387, 0.083, 0.138);
                }
            }
            const steps = fine ? 23 : 9;
            const path = (i: number, side: number, rise = 0): LandmarkPoint => {
                const q = (2 * i) / steps - 1;
                return [w * 0.409 * q, d * 0.231 * side, height * (0.786 + 0.214 * q * q) + rise];
            };
            for (let i = 0; i < steps; i++) {
                quad(i % 2 ? 0xa1683c : 0x784331, path(i, -1), path(i, 1), path(i + 1, 1), path(i + 1, -1));
                for (const s of sides) {
                    line(0xc99e61, path(i, s, 0.264), path(i + 1, s, 0.264), 0.042);
                    if (i % 2 === 0) line(wood, path(i, s), path(i, s, 0.264), 0.047);
                    if (fine && i % 3 === 2) {
                        const lift = 0.242 + 0.13 * sample(i + 26);
                        line(0x6b432d, path(i, s), path(i, s, -lift), 0.018);
                        orb(i % 2 ? 0xffd47d : 0xff9f58, ...path(i, s, -lift), 0.092, 0.162);
                    }
                }
            }
        },
        lampBooth({ box, cone, line, sheet, wash, mix, fine, orb, sample }, { v, h }) {
            const cloth = [0x315d64, 0x993d29, 0x39726b, 0x624b73][v % 4];
            const level = h * 0.641;
            box(wood, 0, 0, -0.134, 3.35, 2.773, 0.245);
            box(0x493038, 0, -0.55, 0.083, 2.812, 1.473, level);
            for (const s of sides) {
                line(bronze, [s * 1.448, 1.32, 0.059], [s * 1.448, 1.32, level], 0.088);
                box(0xffc274, s * 0.684, 0.196, level * 0.32, 0.865, 0.075, level * 0.473);
            }
            sheet(cloth, fine ? 14 : 4, fine ? 9 : 3, (t, s) => {
                const y = 3.21 * s - 1.53;
                return wash(
                    [
                        (t - 0.5) * 3.649,
                        y,
                        level + 0.311 + (1 - Math.abs(s - 0.341) * 1.34) * 0.266 * h - 0.155 * sin(PI * t)
                    ],
                    mix(cloth, 0xe1b875, 0.191 + 0.223 * cos(t * 6 * PI))
                );
            });
            box(0x905135, 0, 1.138, 0.12, 2.911, 0.749, 0.46);
            if (!fine) return;
            for (let i = 0; i < 7; i++) {
                const x = (i - 3) * 0.402;
                cone(0x6f492e, x, 1.14, 0.521, 0.161, 0.138, 0.181, 7);
                orb(i % 3 === 2 ? 0xf3bf58 : 0x85d8c3, x, 1.139, 0.661, 0.134, 0.085 + 0.21 * sample(24 + i));
                if (i % 2 === 0) {
                    line(wood, [x, 1.53, level + 0.424], [x, 1.53, level - 0.15], 0.028);
                    orb(0xffca64, x, 1.53, level - 0.15, 0.112, 0.18);
                }
            }
        },
        lanternCap({ cone, box, sheet, wash, mix, line, orb, sample, phase, fine, quad, tri, jitter }, { h, v, role }) {
            const great = role === 'principal',
                trading = great || role === 'arcade';
            const [bud, gills, rind] = [
                [0x293673, 0x84f9fa, 0x599abb],
                [0x28595e, 0xadffe6, 0x5cd1c4],
                [0x542f6a, 0xffc275, 0xbc6a8b],
                [0x374479, 0xbcf0ef, 0x837dba]
            ][v % 4];
            const n = fine ? (great ? 88 : 41) : 15;
            const z = h * 0.39;
            const lobes = 5 + Math.round(sample(18) * 4);
            const skew = 0.147 * jitter(81);
            const throat = 0.761 + 0.057 * jitter(143);
            const ringAt = (a: number, r: number): LandmarkPoint => {
                const ridge = sin(a * lobes + phase) + 0.54 * cos(13 * a + phase) + 0.25 * sin(19 * a);
                const radius = 1.73 * r * (1 + 0.062 * ridge + 0.078 * sin(3 * a));
                const off = (0.189 * radius) / 1.73;
                const lip = (0.043 * ridge + skew * cos(a) * 0.63 + 0.041 * sin(4 * a)) * r * r;
                const top = 1 - (1 - throat) * r ** 1.571 + 0.047 * Math.exp(-r * r * 18) - 0.044 * r ** 8;
                return [radius * cos(a) + skew, radius * 0.964 * sin(a) + off * sin(phase), h * (top + lip * 0.651)];
            };
            // The gill cavity, visible across the street, is lined with lamps.
            const stem = (a: number, t: number): LandmarkPoint => {
                const r =
                    0.286 + 0.454 * (1 - t) ** 6 + 0.303 * t ** 5 + 0.046 * cos(11 * a + t * 3) + 0.047 * sin(4 * a);
                return [cos(a) * r + skew * t, sin(a) * r - 0.154 * sin(PI * t), -0.134 + t * (0.893 * h + 0.134)];
            };
            sheet(0x574b59, fine ? 29 : 10, fine ? 9 : 4, (q, t) =>
                wash(stem(q * tau, t), mix(0x553f47, 0xebccb0, 0.178 + 0.466 * t + 0.112 * cos(q * tau * 9)))
            );
            sheet(bud, n, fine ? (great ? 16 : 10) : 5, (q, r) => {
                const a = q * tau;
                const vein = sin(lobes * a + phase + 0.642 * r) + 0.39 * sin(22 * a + 0.2 * sin(r * 9 + phase));
                const glaze = 0.137 + 0.59 * r + 0.148 * vein + 0.06 * sin(r * 22 + phase + 0.537 * vein);
                const base = mix(bud, rind, glaze);
                return wash(ringAt(a, r), mix(base, gills, 0.12 + 0.352 * r ** 8 + 0.256 * Math.exp(-r * r * 15)));
            });
            const lower = (a: number, r: number): LandmarkPoint => {
                const p = ringAt(a, r);
                p[2] -= h * (0.207 * (1 - r ** 2) + 0.043 * r);
                return p;
            };
            for (let j = 0; j < n; j++) {
                const a = (tau * j) / n,
                    b = (tau * (j + 1)) / n;
                const foot = lower(a, 1),
                    next = lower(b, 1);
                const f = mix(rind, gills, 0.69 + 0.31 * cos(a * 23));
                quad(f, foot, next, ringAt(b, 1), ringAt(a, 1));
                const core = stem(a, 0.763),
                    mid = lower(a, 0.6);
                quad(j % 3 ? gills : rind, core, stem(b, 0.763), next, foot);
                if (!fine) continue;
                tri(j % 2 ? rind : gills, core, foot, [mid[0], mid[1], mid[2] - 0.143]);
                if (j % 3 === 0) {
                    const [x, y, height] = ringAt(a, 0.258 + 0.642 * sample(j + 9));
                    const s = 0.017 + 0.036 * sample(j + 47);
                    cone(gills, x, y, height - 0.041, s * 1.21, 0.064, s * 0.529, 6);
                }
                if (j % 5 === 1) {
                    const [x, y, height] = foot;
                    const base = height - (0.09 + 0.157 * sample(27 + j)) * h;
                    line(0x624930, foot, [x, y, base], 0.011);
                    orb(j % 3 ? gills : 0xffcf66, x, y, base, 0.051, 0.14);
                }
            }
            const deck = (height: number, r: number, level: number) => {
                const plank = great ? 19 : 13;
                cone(wood, 0, 0, height - 0.135, r * 0.912, 0.137, r, plank);
                cone(bronze, 0, 0, height - 0.036, r, 0.043, r, plank);
                const street = (j: number, z: number, f = 1) => polar(0, 0, z, r * f, (tau * j) / plank + 0.17 * level);
                const open = height + (great ? 0.155 : 0.192) * h;
                for (let j = 0; j < plank; j++) {
                    const a = street(j, height, 0.732),
                        b = street(j + 1, height, 0.732);
                    const c = street(j + 1, open, 0.736),
                        d = street(j, open, 0.736);
                    quad((j + v) % 5 ? (j % 3 ? 0xffc661 : 0xffeb9e) : 0x4b3440, a, b, c, d);
                    line(0x633532, a, d, 0.053);
                    if (!fine) continue;
                    const e = street(j, height),
                        f = street(j, height + 0.144);
                    line(wood, e, f, 0.021);
                    line(bronze, f, street(j + 1, height + 0.144), 0.022);
                    if (level > 0 || j % 2 === 0)
                        line(wood, polar(0, 0, height * 0.46, 0.372, (j * tau) / plank), e, 0.051, 0.034);
                    line(
                        wood,
                        street(j, (height + open) * 0.5, 0.734),
                        street(j + 1, (height + open) * 0.5, 0.734),
                        0.021
                    );
                    if (j % 3 === 1) {
                        const rise = street(j, open + 0.039, 0.72),
                            lip = street(j, open - 0.147, 1.071);
                        quad(
                            j % 2 ? rind : 0xa84930,
                            rise,
                            street(j + 1, open + 0.039, 0.72),
                            street(j + 1, open - 0.147, 1.071),
                            lip
                        );
                    }
                }
                cone(0x43424a, 0, 0, open, r * 0.889, 0.098, r * 0.69, plank);
            };
            deck(z, great ? 1.236 : 1.128, 1);
            if (great) deck(0.193 * h, 1.534, 0);
            if (!fine) return;
            if (trading) {
                const shops = great ? 13 : 7;
                for (let j = 0; j < shops; j++) {
                    const a = (j * tau) / shops;
                    const x = 1.14 * cos(a),
                        y = 1.14 * sin(a);
                    const w = great ? 0.489 : 0.683;
                    const rise = z * (0.291 + 0.224 * sample(j + 456));
                    box(0x5c4144, x, y, -0.103, w, 0.436, rise + 0.168, a + PI * 0.5);
                    box(
                        j % 2 ? 0xe98046 : 0xffbf52,
                        x + 0.223 * cos(a),
                        y + 0.223 * sin(a),
                        0.114,
                        w * 0.78,
                        0.055,
                        rise * 0.769,
                        a + PI * 0.5
                    );
                    box(j % 3 ? 0x34535b : 0x9d4539, x, y, rise, w + 0.063, 0.661, 0.13, a + PI * 0.5, 0.75);
                }
            }
            // Clusters of juvenile caps climb the shaded base.
            for (let j = 0; j < (great ? 14 : 6); j++) {
                const a = phase + j * 2.39;
                const r = 1.51 + 0.221 * sample(j + 38);
                const u = r * cos(a),
                    v = r * sin(a);
                const rise = 0.122 + 0.325 * sample(j + 44);
                const cap = 0.091 + 0.146 * sample(j + 47);
                cone(0xbb886a, u, v, -0.061, 0.041, rise, 0.031, 6);
                cone(gills, u, v, rise - 0.088, cap * 0.51, 0.054, cap, 8);
                cone(j % 3 ? rind : 0xd98256, u, v, rise - 0.034, cap, cap * 0.812, 0.029, 8);
            }
        },
        liftFrame(kit, { w, d, h, role }, state: 'whole' | 'ruin' | 'lost' = 'whole') {
            const { crag, box, rail, line, wheel, eaves, cargo, orb, fine, sample, jitter } = kit;
            const active = state === 'whole',
                lost = state === 'lost',
                cliff = role === 'hoist' || role === 'principal';
            const post = 0.382 * w,
                rear = -0.108 * d,
                shaft = 0.177 * d,
                foot = 0.057 * h;
            const timber = 0x58392f,
                blade = 0xb87943;
            // The landing and the paired winches stand against the same basalt ribs
            // in every phase. Only a fallen frame exposes the outer pier sockets.
            if (cliff) {
                const n = max(5, min(10, round(1.48 * w)));
                for (let i = 0; i < n; i++) {
                    const r = min((0.61 * w) / n, 0.119 * d);
                    const z = h * (0.761 + 0.168 * jitter(i + 752)) * (lost ? 0.35 : active ? 1 : 0.77);
                    crag(
                        ((i + 0.5) / n - 0.5) * w * 0.851,
                        -d * (0.313 + 0.017 * jitter(i + 101)),
                        -0.25,
                        r,
                        z + 0.27,
                        i + 68,
                        bed,
                        0.138 * r * jitter(30 + i),
                        1.09
                    );
                }
            }
            const m = lost ? 0.22 : 1;
            const stage = 0.06 * d;
            for (let i = 0; i < 7; i++) {
                if (lost && sample(i + 387) < 0.33) continue;
                box(
                    i % 3 ? 0x695561 : 0x927768,
                    w * (i - 3) * 0.127,
                    stage,
                    -0.27,
                    w * 0.126,
                    0.644 * d,
                    0.27 + foot * m,
                    0,
                    0.986
                );
            }
            const beam = 0.871 * h,
                radius = min(0.094 * w, 0.103 * h, 0.548),
                level = min(0.163 * h, 0.953);
            const drum = shaft - 0.125 * d;
            const travel = 0.453 + 0.216 * sample(412);
            const levels = min(5, max(2, round(h / 1.36)));
            for (const side of sides) {
                const x = post * side,
                    z = active ? beam : h * (lost ? 0.024 : side === 1 ? 0.336 : 0.631);
                for (const y of [rear, 0.245 * d]) {
                    box(rock, x, y, -0.079, 0.13 * w, 0.14 * d, 0.091 + foot * m + 0.035 * h * m, 0, 0.83);
                    box(ash, x, y, foot * m + 0.03 * h * m, 0.121 * w, 0.127 * d, 0.018 * h * m);
                    if (!lost) line(timber, [x, y, foot], [x, y, z + 0.021 * h], 0.095, 0.076);
                }
                if (lost) continue;
                // Side bracing leaves a clear lift well from the stone apron to the sheaves.
                for (let i = 0; i < levels; i++) {
                    const base = foot + ((beam - foot) * i) / levels,
                        top = min(z, base + (beam - foot) / levels);
                    if (base >= z) break;
                    const start = i % 2 ? 0.245 * d : rear,
                        end = i % 2 ? rear : 0.245 * d;
                    line(wood, [x, start, base], [x, end, top], 0.053);
                    line(blade, [x, rear, top], [x, 0.245 * d, top], 0.069);
                    if (fine) box(bronze, x, 0.245 * d, top - 0.043, 0.198, 0.192, 0.085);
                }
                const u = w * 0.167 * side;
                if (!active) {
                    line(wood, [x, 0.245 * d, z], [u, 0.206 * d, z * 0.869], 0.092, 0.065);
                    line(0x392c29, [u, 0.206 * d, z * 0.869], [u * 0.91, 0.211 * d, foot + 0.041], 0.024);
                    if (side === -1) wheel(u, shaft, foot + radius * 1.02, radius, 0x955434);
                    else
                        for (let j = 0; j < 4; j++)
                            box(
                                j % 2 ? wood : timber,
                                u,
                                d * (0.123 + 0.048 * j),
                                foot,
                                0.242 * w,
                                d * 0.044,
                                0.076,
                                0.121 * jitter(j + 83)
                            );
                    continue;
                }
                // A shaft through the crossbeam supports each wheel from behind.
                // Its exposed rim determines both tangent cable positions on the cage.
                line(0x403234, [u, rear, beam], [u, shaft + radius * 0.29, beam], radius * 0.17);
                wheel(u, shaft, beam, radius, bronze);
                const low = foot + h * (side < 0 ? travel * 0.766 : (0.716 - travel) * 0.766);
                const half = radius * 1.293;
                const canopy = low + level,
                    reach = 0.094 * d;
                for (const k of sides) {
                    const a = u + k * radius;
                    line(0xd9b274, [a, shaft, canopy], [a, shaft, beam], 0.021);
                    for (const y of [shaft - reach, shaft + reach]) line(timber, [a, y, low], [a, y, canopy], 0.041);
                    if (fine) line(wood, [a, shaft - reach, low], [a, shaft + reach, canopy], 0.026);
                }
                box(wood, u, shaft, low, half * 2, 0.214 * d, 0.068);
                box(side < 0 ? 0x89583c : 0x326065, u, shaft, canopy - 0.041, half * 2, 0.214 * d, 0.075, 0, 0.86);
                if (fine) {
                    rail(
                        [u - radius, shaft + reach, low + 0.046],
                        [u + radius, shaft + reach, low + 0.046],
                        level * 0.39
                    );
                    if (side > 0) cargo(u, shaft, low + 0.068, min(0.343, 1.29 * radius, 0.551 * level), false);
                    else orb(0xf2c575, u, shaft + reach, canopy - 0.108, 0.061, 0.093);
                }
            }
            if (lost) return;
            const decks = active ? levels : max(1, round(0.44 * levels));
            for (let j = 0; j < decks; j++) {
                const z = foot + 0.696 * h * (j / levels);
                box(wood, 0, rear, z - 0.052, 0.856 * w, 0.27 * d, 0.072);
                const bays = role === 'principal' ? 5 : 3;
                for (let i = 0; i < bays; i++) {
                    if (!active && sample(i + j * 8 + 149) < 0.436) continue;
                    const x = ((i + 0.5) / bays - 0.5) * w * 0.707;
                    const height = (0.514 * h) / levels;
                    box(0x4b3032, x, rear, z, (0.663 * w) / bays, 0.139 * d, height);
                    box(
                        i % 2 ? 0x9e633d : 0x75422c,
                        x,
                        rear + 0.074 * d,
                        z,
                        (0.651 * w) / bays,
                        0.012 * d,
                        0.113 * height
                    );
                    if (fine && active) {
                        box(
                            sample(i + j * 9 + 20) > 0.32 ? 0xf2ba64 : 0x875232,
                            x,
                            rear + 0.074 * d,
                            z + 0.22 * height,
                            (0.381 * w) / bays,
                            0.013 * d,
                            0.418 * height
                        );
                        box(timber, x, rear + 0.081 * d, z, 0.052, 0.066, 0.768 * height);
                    }
                }
                if (fine)
                    rail(
                        [-0.362 * w, 0.018 * d, z + 0.018],
                        [0.362 * w, 0.018 * d, z + 0.018],
                        min(0.221, (0.216 * h) / levels)
                    );
            }
            if (!active) return;
            box(timber, 0, drum, beam - 0.084, 0.871 * w, 0.037 * d, 0.191);
            box(wood, 0, rear, beam - 0.085, 0.861 * w, 0.079 * d, 0.18);
            for (const s of sides) line(wood, [s * post, rear, beam - 0.183 * h], [s * 0.248 * w, drum, beam], 0.066);
            const slope = min(0.107 * h, 0.109 * d);
            eaves(0, rear, beam + 0.061, 0.905 * w, 0.276 * d, slope, role === 'principal' ? teal : 0x7e493e, 0.781);
            for (let j = 0; j < 4; j++)
                box(
                    j % 2 ? ash : 0x78616a,
                    0,
                    d * (0.396 + 0.029 * j),
                    -0.08,
                    0.583 * w,
                    0.031 * d,
                    0.08 + foot * (1 - j / 4)
                );
        },
        // The library's cistern silts up inside its original coping. A breach
        // leaves a shallow pool and broken courses, even after the roof is lost.
        archivePool(kit, { w, d }, state: 'whole' | 'ruin' | 'lost' = 'whole') {
            const { sample, jitter, phase, box, sheet, wash, mix, fine, cone, line, orb, rock: rubble } = kit;
            const intact = state === 'whole', lost = state === 'lost';
            const water = lost ? 0x304953 : intact ? 0x204462 : 0x263f4f;
            if (intact) box(rock, 0, 0, -0.19, 0.976 * w, 0.976 * d, 0.201);
            sheet(water, fine ? 64 : 32, fine ? 11 : 6, (s, t) => {
                const a = tau * s;
                const rim = 0.879 + 0.133 * cos(3 * a + phase) + 0.063 * sin(8 * a + phase);
                const edge = intact ? 0.459 : (lost ? 0.243 : 0.414) * rim;
                const x = cos(a), y = sin(a);
                const r = (edge * t) / (intact ? max(Math.abs(x), Math.abs(y)) : (x ** 4 + y ** 4) ** 0.25);
                const ripple = sin(31 * r * y + phase + 1.85 * sin(19 * r * x));
                const shade = mix(water, intact ? 0x59bac4 : 0x577b6b, 0.39 * t ** 4 + 0.079 * ripple);
                return wash([w * x * r, d * y * r, intact ? 0.029 : 0.012], shade);
            });
            for (let side = 0; side < 4; side++) {
                const lateral = side % 2 === 0;
                const direction = side < 2 ? -1 : 1;
                const count = lateral ? 13 : 11;
                const width = lateral ? w : d;
                const pitch = ((lateral ? d : w * 0.9) / count);
                for (let i = 0; i < count; i++) {
                    const key = 57 * side + i;
                    const a = direction * width * (0.475 + (intact ? 0 : 0.036 * jitter(77 + key)));
                    const b = pitch * (i + 0.5 - count / 2);
                    const x = lateral ? a : b, y = lateral ? b : a;
                    if (!intact && sample(key) < (lost ? 0.74 : 0.352)) {
                        if (fine) rubble(ash, x, y, -0.039, 0.047 + 0.068 * sample(222 + key), 0.085, 0.09);
                        continue;
                    }
                    const z = intact ? 0.077 : 0.011 + (lost ? 0.021 : 0.057) * sample(34 + key);
                    const length = pitch * (intact ? 0.989 : 0.51 + 0.31 * sample(632 + key));
                    const angle = (lateral ? PI / 2 : 0) + (intact ? 0 : 0.42 * jitter(157 + key));
                    const stone = mix(0x655862, intact ? 0xd7bd98 : 0x948475, 0.37 + 0.49 * sample(269 + key));
                    box(stone, x, y, -0.148, length, 0.049 * width, z + 0.148, angle, 0.93);
                }
            }
            if (intact) {
                // Narrow bridges span the cistern without placing the stone
                // stacks in the water. The roof protects the central lectern.
                const r = min(w, d) * 0.125;
                const night = 0x234454;
                for (const s of sides) {
                    box(0x815538, 0, s * d * 0.29, 0.058, 0.138 * w, d * 0.369, 0.049);
                    for (const t of sides) {
                        const x = 0.064 * w * t;
                        line(bronze, [x, s * d * 0.113, 0.215], [x, s * d * 0.461, 0.215], 0.016);
                        for (let j = 0; j < 5; j++) {
                            const y = s * d * (0.113 + 0.087 * j);
                            cone(ash, x, y, -0.044, 0.024, 0.291, 0.019, 6);
                        }
                    }
                    // Tiled steps from the two dry walks meet the waterline.
                    for (let j = 0; j < 4; j++)
                        box(j % 2 ? 0x75716b : 0x878283, s * (0.439 - 0.037 * j) * w, 0,
                            -0.037, 0.038 * w, 0.331 * d, 0.11 - j * 0.014);
                }
                cone(ash, 0, 0, -0.119, r * 1.17, 0.24, 1.13 * r, 8);
                cone(0x77513c, 0, 0, 0.113, 0.374 * r, 0.179, 0.446 * r, 8);
                box(pearl, 0, 0, 0.289, r * 0.527, r * 0.389, 0.032);
                const roof = 0.699;
                for (let j = 0; j < 8; j++) {
                    const a = ((j + 0.5) * tau) / 8;
                    line(bronze, polar(0, 0, 0.105, r, a), polar(0, 0, roof, r, a), 0.026);
                    line(gold, polar(0, 0, roof, 1.329 * r, a), [0, 0, roof + 0.296], 0.017);
                }
                cone(night, 0, 0, roof - 0.039, 1.35 * r, 0.304, 0.232 * r, 8);
                orb(gold, 0, 0, roof + 0.294, 0.068);
            } else {
                // Water remains visible around the broken pier line.
                for (let j = -4; j <= 4; j++) {
                    for (const s of sides) {
                        const key = (j + 4) * 2 + s;
                        if (sample(key + 62) < (lost ? 0.75 : 0.25)) continue;
                        cone(0x695043, s * w * 0.064, j * d * 0.09, -0.072, 0.032, 0.108 + 0.112 * sample(key + 377), 0.022, 5);
                    }
                }
            }
        },
        prismHall({ cone, box, line, sample, fine, ring, orb }, { w, d, h, v }) {
            // A windowed drum and copper shutters admit stray light from the well.
            const r = min(w, d) * 0.372;
            const n = v % 2 ? 8 : 6;
            const cap = h * (0.52 + 0.141 * sample(17));
            const glass = v % 3 === 0 ? 0xffd48d : 0x86dbd5;
            cone(rock, 0, 0, -0.196, r * 1.21, 0.34, r * 1.08, n);
            cone(0x644c41, 0, 0, 0.12, r * 0.91, cap - 0.11, 0.836 * r, n);
            cone(0x1b4e56, 0, 0, cap - 0.03, 1.16 * r, 0.169 * h, 0.617 * r, n);
            cone(bronze, 0, 0, cap + 0.151 * h, 0.64 * r, 0.047 * h, 0.57 * r, n);
            cone(glass, 0, 0, cap + 0.191 * h, r * 0.51, 0.144 * h, 0.081 * r, n);
            for (let j = 0; j < n; j++) {
                const a = (tau * j) / n;
                const b = a + PI / n;
                const x = r * cos(a), y = r * sin(a);
                line(ash, [x, y, 0.104], [x, y, cap], 0.077);
                const f = r * 0.867 * cos(PI / n);
                box(glass, f * cos(b), f * sin(b), 0.32 * cap, (r * PI) / n, 0.162, 0.494 * cap, b + PI / 2);
                if (!fine) continue;
                line(bronze, [1.13 * x, 1.13 * y, cap], [x * 0.578, y * 0.578, cap + 0.183 * h], 0.034);
                line(gold, [x * 0.578, y * 0.578, cap + 0.183 * h], [0, 0, cap + 0.34 * h], 0.026);
            }
            if (fine) ring(bronze, 0, 0, cap * 0.258, r * 0.988, 0.051);
            orb(gold, 0, 0, cap + h * 0.342, 0.103);
        },
        mirrorStair(kit, { w, d, h }, state: 'whole' | 'ruin' | 'lost' = 'whole') {
            const { box, cone, line, orb, tri, quad, fine, ring, mix, count, jitter, sample, rock: rubble } = kit;
            let previous: LandmarkPoint | undefined;
            const n = count(1, 5, 8);
            for (let j = 0; j < n; j++) {
                const s = j % 2 ? 1 : -1;
                const x = w * 0.248 * s,
                    y = d * (0.383 - (0.76 * (j + 0.5)) / n),
                    z = (h * (j + 0.3)) / n;
                if (state !== 'whole') {
                    // Keep the alternating left and right foundations. Only
                    // the prisms and their short hinge posts can survive here.
                    const lost = state === 'lost';
                    const level = (lost ? 0.038 : 0.215) * z;
                    const row = (0.76 * d) / n;
                    for (let i = 0; i < 5; i++) {
                        const k = j * 37 + i;
                        const u = x + (i - 2) * 0.071 * w;
                        const v = y + 0.174 * row * jitter(k);
                        if (sample(k + 271) < (lost ? 0.47 : 0.18)) {
                            rubble(ash, u, v, -0.102, 0.137, 0.167, 0.017);
                            continue;
                        }
                        const rise = 0.017 + level * (0.52 + 0.48 * sample(k + 73));
                        const span = (0.73 + 0.82 * sample(k + 28)) * row;
                        box(i % 2 ? rock : 0x796970, u, v, -0.119, 0.07 * w, span, rise + 0.119, 0.106 * jitter(k + 18), 0.85);
                        if (i % 2 && !lost) {
                            const hinge: LandmarkPoint = [u, v, rise];
                            const corner: LandmarkPoint = [u + 0.095 * s, v + 0.261 * span, rise + 0.071];
                            line(bronze, hinge, corner, 0.029);
                            tri(i === 1 ? 0x94bfc3 : 0xc8ab82, hinge, corner, [u - 0.087, v + 0.42 * span, rise + 0.021]);
                        }
                    }
                    continue;
                }
                const xSpan = 0.387 * w;
                const row = (0.76 * d) / n;
                const r = min(0.124 * w, row * 0.922, 0.59);
                const edge = z + 0.072;
                const patina = mix(0x245361, 0x527c7d, sample(65 + j));
                // Two rising galleries, each with an inspection arch, cornice and
                // bronze bearings. The stair between them reaches the top landing.
                const pier = 1.83 * row;
                box(rock, x, y, -0.18, xSpan * 0.95, pier, z + 0.146, 0, 0.863);
                box(ash, x, y, z - 0.054, xSpan, pier * 1.047, 0.106);
                box(patina, x, y, z + 0.041, xSpan * 0.994, pier * 1.037, 0.041);
                if (fine) {
                    for (const t of sides) {
                        box(bronze, x + t * xSpan * 0.447, y, edge, 0.025, pier * 1.017, 0.033);
                        box(bronze, x, y + t * pier * 0.482, edge, 0.912 * xSpan, 0.021, 0.026);
                    }
                    ring(0xc19458, x, y, edge + 0.018, 0.741 * r, 0.012);
                }
                const frame = (u: number, t: number): LandmarkPoint =>
                    [x + xSpan * 0.422 * s, y + pier * u, z * t];
                if (z > 0.36) {
                    box(0x302e40, x + s * xSpan * 0.432, y, 0, xSpan * 0.076, pier * 0.62, z * 0.71);
                    for (const t of sides) {
                        line(ash, frame(0.32 * t, 0), frame(0.32 * t, 0.68), row * 0.059);
                        line(bronze, frame(0.32 * t, 0.68), frame(0, 0.85), row * 0.061);
                        if (fine) box(0xe6a45b, x + s * xSpan * 0.471, y + pier * 0.119 * t, 0.34 * z,
                            0.021, 0.069 * pier, min(0.42, z * 0.21));
                    }
                    for (const t of sides) {
                        const u = x + t * xSpan * 0.401;
                        box(0x76616a, u, y + 0.434 * pier, -0.083, 0.073 * xSpan, 0.112 * pier, z + 0.096);
                        box(bronze, u, y + 0.434 * pier, z - 0.139, 0.102 * xSpan, 0.157 * pier, 0.09);
                    }
                }
                const height = edge + r * 0.99;
                const center = pt(x, y, height);
                const tilt = 0.74 + 0.087 * jitter(17 + j);
                // The mirror tilts across the central channel. Its pivot runs
                // along the gallery, clear of the light passing between tiers.
                const disk = (a: number, scale: number, recess = 0) =>
                    pt(x + s * r * (sin(a) * scale * cos(tilt) + recess * sin(tilt)), y + r * cos(a) * scale,
                        height + r * (sin(a) * scale * sin(tilt) - recess * cos(tilt)));
                for (const t of sides) {
                    const v = y + t * r * 0.893;
                    cone(bronze, x, v, edge, 0.176 * r, 0.99 * r, r * 0.079, 7);
                    line(gold, pt(x, v, height), pt(x, y + t * r * 1.099, height), 0.085 * r);
                    for (const a of sides)
                        line(bronze, pt(x + a * r * 0.63, v, edge), pt(x, v, height), r * 0.062);
                }
                const cuts = fine ? 28 : 12;
                for (let i = 0; i < cuts; i++) {
                    const a = tau * i / cuts, b = tau * (i + 1) / cuts;
                    const u = disk(a, 0.914), v = disk(b, 0.914);
                    const sky = 0.51 + 0.435 * sin(2 * a + j) + 0.055 * sin(7 * a);
                    tri(mix(0x579fae, 0xfbf9c9, sky), center, u, v);
                    quad(gold, u, v, disk(b, 1), disk(a, 1));
                    quad(bronze, disk(a, 1), disk(b, 1), disk(b, 1, 0.14), disk(a, 1, 0.14));
                    tri(patina, disk(a, 1, 0.14), disk(b, 1, 0.14), disk(0, 0, 0.27));
                    if (fine && i % 4 === 0) line(pearl, disk(a, 0.22), u, 0.006);
                }
                orb(0xfff3b4, x, y, height, 0.155 * r);
                if (previous) {
                    line(0xffda76, previous, center, 0.019);
                }
                previous = center;
            }
            if (state !== 'whole' || !previous) return;
            const summit = (h * (n - 0.7)) / n;
            const steps = fine ? 4 * n : 2 * n;
            const span = 0.823 * d;
            const stair = w * 0.103;
            for (let j = 0; j < steps; j++) {
                const y = 0.471 * d - ((j + 0.5) * span) / steps;
                const level = ((j + 1) * summit) / steps;
                box(j % 4 === 3 ? ash : 0x7e7168, 0, y, -0.108, stair, span / steps, level + 0.104);
            }
            for (const s of sides) {
                const x = s * stair * 0.452;
                line(bronze, pt(x, 0.47 * d, 0.072), pt(x, -0.354 * d, summit + 0.072), 0.023);
            }
            // The last receiver hangs inside a ribbed light well. The two
            // piers stand behind the highest dishes outside their pivots.
            const y = -d * 0.416, high = h + 0.647;
            const radius = min(0.211 * w, 0.191 * d);
            const cy = y + radius * 0.648;
            for (const s of sides) {
                const x = s * w * 0.441;
                box(rock, x, y, -0.146, w * 0.083, d * 0.096, high + 0.146, 0, 0.76);
                for (let j = 1; j <= n; j++)
                    box(j === n ? bronze : ash, x, y, high * j / n - 0.069, 0.087 * w, d * 0.102, 0.071);
                line(bronze, pt(x, y, high - 0.059), pt(s * radius, cy, high), 0.064);
                line(teal, pt(x, y, high - 0.681), pt(s * radius, cy, high), 0.052);
                cone(gold, x, y, high, 0.091, 0.233, 0.022, 6);
            }
            ring(bronze, 0, cy, high, radius, 0.073);
            ring(0xffdf85, 0, cy, high, radius * 0.72, 0.031);
            for (let i = 0; i < 12; i++) {
                const a = tau * i / 12;
                line(gold, polar(0, cy, high, radius, a), polar(0, cy, high, radius * 0.16, a), 0.022);
            }
            orb(0xffeea9, 0, cy, high, radius * 0.227);
            line(0xffea98, previous, pt(0, cy, high), 0.025);
        },
        basaltStacks({ box, line, cone, fine, rail, sample, quad, tri, mix }, { w, d, h, v, role }) {
            const main = role === 'principal';
            const n = (v % 3) + 2;
            const bays = 2 * min(5, max(1, round(w / 1.9))) + 1;
            const pitch = (0.744 * w) / bays;
            const level = h / n;
            const patina = mix(0x173c55, 0x3c7974, sample(49));
            box(rock, 0, -0.034 * d, -0.183, 0.793 * w, 0.713 * d, h + 0.178);
            for (let j = 0; j < n; j++) {
                const z = j * level;
                const lip = min(0.097, level * 0.14);
                box(j === 0 ? ash : bronze, 0, 0, z, 0.879 * w, 0.849 * d, lip);
                for (let i = 0; i < bays; i++) {
                    const x = (i - (bays - 1) / 2) * pitch;
                    const door = j === 0 && x === 0;
                    box(0x242138, x, 0.328 * d, z + lip, pitch * 0.84, 0.06 * d, level * 0.75);
                    if (door) {
                        box(0x73452f, x, 0.368 * d, z + lip, pitch * 0.56, 0.042 * d, level * 0.65);
                        box(gold, x, 0.39 * d, z + lip, 0.025, 0.014, level * 0.65);
                        box(patina, x, 0.39 * d, z + level * 0.8, pitch, 0.19 * d, lip);
                    } else if (fine) {
                        for (let k = 0; k < 3; k++) {
                            const dx = x + (k - 1) * pitch * 0.22;
                            box(
                                [0x985640, 0x478a7b, 0xd2a557][(i + j + k) % 3], dx, 0.361 * d,
                                z + lip, pitch * 0.17, 0.041 * d,
                                level * (0.36 + 0.26 * sample(j * 38 + i * 3 + k))
                            );
                        }
                    }
                }
                if (fine && j > 0)
                    rail([-0.389 * w, 0.41 * d, z + lip], [0.389 * w, 0.41 * d, z + lip], min(0.258, 0.32 * level));
            }
            // Copper ribs rise from the piers between shelving bays, crossing
            // the entire vaulted roof. End walls close the section at both ends.
            const rise = min(d * 0.245, 0.19 * h, w * 0.19);
            const vault = (x: number, a: number): LandmarkPoint => [x, d * 0.439 * cos(a), h + 0.093 + rise * sin(a)];
            box(0x293c49, 0, 0, h - 0.02, 0.898 * w, 0.887 * d, 0.119);
            const cuts = fine ? 12 : 6;
            for (let i = 0; i < cuts; i++) {
                const a = (i * PI) / cuts, b = ((i + 1) * PI) / cuts;
                const x = 0.442 * w;
                const roof = mix(patina, 0x6eaf9e, (0.38 + 0.117 * sample(331 + i)) * sin(a));
                if (fine) {
                    const courses = 2 * bays;
                    for (let j = 0; j < courses; j++) {
                        const left = x * ((2 * j) / courses - 1);
                        const right = left + (2 * x) / courses;
                        quad(mix(roof, 0x994f3d, 0.128 * sample(i * 29 + j)), vault(left, a), vault(right, a), vault(right, b), vault(left, b));
                    }
                } else quad(roof, vault(-x, a), vault(x, a), vault(x, b), vault(-x, b));
                for (const s of sides) tri(rock, [s * x, 0, h + 0.09], vault(s * x, a), vault(s * x, b));
            }
            for (let i = 0; i <= bays; i++) {
                const x = (i - bays / 2) * pitch;
                box(0x765147, x, d * 0.373, 0, pitch * 0.115, d * 0.081, h + 0.1);
                if (fine || i === 0 || i === bays)
                    for (let j = 0; j < cuts; j++)
                        line(bronze, vault(x, (PI * j) / cuts), vault(x, (PI * (j + 1)) / cuts), 0.033);
            }
            const ridge = h + 0.082 + rise;
            for (const s of sides) {
                box(bronze, 0, s * d * 0.443, h, 0.902 * w, 0.059, 0.128);
                box(0x755343, s * 0.402 * w, 0, -0.04, w * 0.048, 0.11 * d, ridge + 0.078);
                cone(gold, s * 0.402 * w, 0, ridge, 0.084, 0.211, 0.028, 7);
            }
            box(bronze, 0, 0, ridge - 0.024, w * 0.866, 0.116, 0.066);
            if (main) {
                // A raised lantern lights the central reading room.
                box(0x223b49, 0, 0, h, w * 0.36, d * 0.329, ridge - h + 0.302);
                for (const s of sides)
                    for (let i = -3; i <= 3; i++)
                        box(0xffce84, i * w * 0.046, s * d * 0.165, ridge + 0.035, 0.033 * w, 0.043, 0.198);
                box(patina, 0, 0, ridge + 0.27, 0.412 * w, 0.397 * d, 0.186, 0, 0.68);
                box(gold, 0, 0, ridge + 0.451, 0.281 * w, 0.074, 0.048);
            }
        },
        potteryKiln(kit, { h, role, v }, state: 'whole' | 'ruin' | 'lost' = 'whole') {
            const { box, line, loft, cone, vault, eaves, sample, fine } = kit;
            const active = state === 'whole',
                lost = state === 'lost',
                main = role === 'principal';
            const soot = 0x432c30,
                clay = [0x873e30, 0x9e4e35, 0xb7653c, 0x904735, 0xb9764b];
            const floor = h * (lost ? 0.022 : 0.071),
                wall = 0.298 * h;
            const sides = main || fine ? 16 : 10,
                levels = fine && main ? 5 : 3;
            const gap = tau / sides;
            const tone = sample(34) > 0.38 ? 0x326462 : 0x7c493a;
            const fired = active ? 0xff9e3c : soot;
            // The grate, arch and flues keep their survey as the kiln fails. Leave
            // two courses open above the hearth, with real inner walls and a mouth.
            cone(0x654848, 0, -0.15, -0.174, 1.492, floor + 0.178, 1.359, sides, 0.839);
            cone(fired, 0, -0.15, floor, 0.877, 0.008, 0.89, sides, 0.839);
            for (let i = 0; i < sides; i++) {
                const a = PI / 2 + gap * i,
                    b = a + gap;
                const front = i === 0 || i === sides - 1;
                const cap = active ? levels : lost ? 1 : 1 + Math.floor((levels - 1) * sample(129 + i));
                if (!active && sample(i + 64) < (lost ? 0.39 : 0.143)) continue;
                for (let j = 0; j < cap; j++) {
                    if (front && j < levels - 1) continue;
                    const edge = (t: number) => {
                        const r = 1.199 - 0.145 * t * t,
                            z = floor + wall * t * (lost ? 0.375 : 1);
                        return [
                            polar(0, -0.15, z, r, a, r * 0.914),
                            polar(0, -0.15, z, r, b, r * 0.914),
                            polar(0, -0.15, z, r - 0.244, b, (r - 0.244) * 0.914),
                            polar(0, -0.15, z, r - 0.244, a, (r - 0.244) * 0.914)
                        ];
                    };
                    loft(clay[Math.floor(4.999 * sample(i + j * 43 + 213))], edge(j / levels), edge((j + 1) / levels));
                }
            }
            const apr = 0.446;
            const door = 0.112 * h,
                shoulder = floor + 0.986 * wall;
            if (!lost) {
                for (const s of [-1, 1])
                    box(0x974d32, s * (apr + 0.096), 1.044, -0.078, 0.232, 0.712, 0.079 + floor + door, 0, 0.967);
                if (active) {
                    // Fire sits behind the voussoirs. Slotted front bars and a dark
                    // upper void keep the mouth legible from the rear and overhead.
                    box(soot, 0, 0.699, floor, 0.93, 0.114, door * 1.467);
                    box(ember, 0, 0.761, floor, 0.847, 0.059, door * 1.124);
                    box(fired, 0, 0.797, floor, 0.728, 0.027, door * 0.684);
                    for (let j = -2; j <= 2; j++)
                        line(soot, [j * 0.145, 1.164, floor], [j * 0.145, 1.164, floor + 0.728 * door], 0.025);
                    vault(0, 1.032, floor + door, apr, 0.089 * h, 0.132, 0.737, 0xc28155, 0xe2a464);
                    cone(bronze, 0, -0.15, shoulder - 0.014, 1.143, 0.041 * h, 1.155, sides, 0.912);
                    cone(0x713c32, 0, -0.15, shoulder + 0.024 * h, 1.157, 0.183 * h, 0.614, sides, 0.912);
                    cone(0xa8603a, 0, -0.15, shoulder + 0.204 * h, 0.687, 0.057 * h, 0.624, sides, 0.932);
                    cone(soot, 0, -0.15, shoulder + 0.26 * h, 0.535, 0.01, 0.496, sides, 0.932);
                    for (let i = 0; i < sides; i += 2) {
                        const a = i * gap;
                        line(
                            0xbf7545,
                            polar(0, -0.15, shoulder + 0.034 * h, 1.143, a, 1.04),
                            polar(0, -0.15, shoulder + 0.198 * h, 0.624, a, 0.568),
                            0.029
                        );
                    }
                }
            }
            for (let j = 0; j < 4; j++)
                box(j % 2 ? ash : 0x786056, 0, 1.368 + j * 0.151, -0.151, 1.319, 0.154, 0.151 + floor * (1 - j / 4));
            const stacks = main ? 3 : 1 + (v % 2);
            const aspect = 0.94;
            for (let j = 0; j < stacks; j++) {
                const x = (j - (stacks - 1) * 0.5) * 0.784,
                    y = -1.219 + 0.162 * x * x;
                const r = 0.277 + 0.053 * sample(j + 63);
                const height = (j === 0 ? 0.964 : 0.674 + 0.247 * sample(j + 89)) * h;
                const z = height * (active ? 1 : lost ? 0.054 : 0.297 + 0.234 * sample(23 + j));
                cone(0x7c4033, x, y, -0.139, r * 1.391, z + 0.139, r * 0.741, 9, aspect);
                cone(0x945840, x, y, 0.857 * z, r * 0.893, 0.108 * z, r * 0.994, 9, aspect);
                cone(soot, x, y, 0.965 * z, r, 0.043 * z, r * 0.972, 9, aspect);
                if (active) {
                    cone(j === 0 ? ember : 0xa85229, x, y, 1.006 * z, r * 0.611, 0.008, r * 0.513, 9);
                    for (const t of [0.384, 0.631, 0.838])
                        cone(0x512f2e, x, y, t * z, r * (1.5 - 0.63 * t), 0.021 * h, r * (1.5 - 0.63 * t), 9);
                    if (fine)
                        for (const side of [-1, 1])
                            line(
                                0xc27a54,
                                [x + 0.293 * side, y + 0.13, 0.378 * z],
                                [x + 0.172 * side, y + 0.121, 0.846 * z],
                                0.025
                            );
                }
            }
            // Covered drying sheds and saggar stacks flank the hot chamber.
            for (const side of [-1, 1]) {
                const x = side * 1.493;
                const roof = active && (main || side > 0 || v % 2 === 0);
                const top = 0.354 * h;
                box(0x705348, x, 0.202, -0.167, 0.743, 2.159, 0.165 + floor);
                if (lost) continue;
                for (const direction of [-1, 1]) {
                    const post = x + direction * 0.269;
                    for (const y of [-0.731, 0.21, 1.146])
                        line(wood, [post, y, floor - 0.021], [post, y, roof ? top : floor + 0.115 * h], 0.047);
                    if (roof) box(wood, post, 0.212, top - 0.047, 0.113, 2.167, 0.089);
                }
                if (roof) {
                    kit.place(x, 0.211, top, PI / 2, () =>
                        eaves(0, 0, 0, 2.263, 0.966, 0.083 * h, side > 0 ? tone : 0x7c4233, 0.872)
                    );
                    box(wood, x, 0.211, floor + 0.124 * h, 0.623, 2.101, 0.072);
                }
                if (!fine && !main) continue;
                for (let j = 0; j < 5; j++) {
                    if (!active && sample(881 + j + side) < 0.351) continue;
                    const y = -0.543 + j * 0.392;
                    const lip = roof ? floor + 0.124 * h + 0.072 : floor;
                    const r = 0.121 + 0.033 * sample(143 + j + side),
                        z = min(0.061 * h, 0.237);
                    cone(j % 2 ? 0xd89f62 : 0xb65c39, x, y, lip, r * 0.691, z, r, 7);
                    cone(j % 2 ? 0xa26343 : 0x45665d, x, y, lip + z, r, z * 0.38, r * 0.627, 7);
                }
            }
        },
        hungRoot(kit, { w, d, h, role }, state: 'whole' | 'ruin' | 'lost' = 'whole') {
            const { quad, line, box, cone, eaves, orb, fine, jitter, sample, phase, rail } = kit;
            const active = state === 'whole',
                lost = state === 'lost',
                main = role === 'principal';
            const bark = [0x4e332e, 0x785039, 0x926348, 0x5b3d2f, 0x6a452e];
            const timber = 0x674332,
                lantern = 0xf2ba73;
            const crown = active ? h : lost ? min(0.637, 0.061 * h) : h * (0.407 + 0.154 * sample(91));
            // The bole stays behind the rooms. Four buttresses turn along the
            // outside of the galleries before branching into the rock at their feet.
            const spine = (t: number) =>
                pt(0.017 * w * sin(7 * t + phase), -0.264 * d + 0.011 * d * cos(8 * t + phase), crown * t);
            const n = fine ? (main ? 14 : 9) : 6;
            const barkAt = (j: number, t: number) => {
                const [x, y, z] = spine(t),
                    a = phase + (tau * j) / n + 0.372 * sin(4 * t + phase);
                const r = (1 + 0.173 * cos(5 * a + phase)) * (0.073 + 0.029 * t * t + 0.039 * (1 - t) ** 6);
                return polar(x, y, z - 0.116 * (1 - t), r * w, a, r * d * 0.82);
            };
            const sections = fine ? 8 : 4;
            for (let j = 0; j < n; j++) {
                for (let i = 0; i < sections; i++) {
                    const t = i / sections,
                        u = (i + 1) / sections;
                    quad(bark[j % 5], barkAt(j, t), barkAt(j + 1, t), barkAt(j + 1, u), barkAt(j, u));
                }
                kit.tri(0xad8058, barkAt(j, 1), barkAt(j + 1, 1), spine(1));
            }
            const root = (s: number, t: number, front: boolean) => {
                const swing = sin((PI / 2) * min(1, t / (front ? 0.287 : 0.393)));
                const reach = (front ? 0.393 : 0.341) * swing + 0.019 * sin(phase + t * 12 + s);
                return pt(
                    w * s * reach,
                    d * (-0.256 + (front ? 0.526 : -0.107) * t ** 1.55 + 0.014 * sin(phase + 16 * t + s)),
                    crown * (1 - t) - 0.116 * t
                );
            };
            for (const s of sides) {
                for (const front of [true, false]) {
                    const segments = fine && main ? 16 : 8;
                    const r = w * (front ? 0.034 : 0.029);
                    const section = (t: number, j: number) => {
                        const [x, y, z] = root(s, t, front);
                        const a = phase + (tau * j) / 7 + 2.34 * t;
                        const radius = r * (1.04 - 0.46 * t + 0.17 * cos(3 * a + phase));
                        return polar(x, y, z, radius, a, radius * 0.96);
                    };
                    for (let j = 0; j < segments; j++) {
                        const t = j / segments,
                            u = (j + 1) / segments;
                        for (let k = 0; k < 7; k++)
                            quad(bark[k % 5], section(t, k), section(u, k), section(u, k + 1), section(t, k + 1));
                        if (active && front && j > segments / 3 && (j + s) % 3 === 0) {
                            const key = j + 15 * s + 210;
                            const [x, y, z] = root(s, t, true);
                            const tip = pt(x + s * 0.019 * w, y + 0.029 * d, z - min(0.091 * h, 0.674));
                            line(0x59714b, [x, y, z], tip, 0.038, 0.017);
                            kit.foliage(x, y, z, 0.063 * w, 0.173, 0x69905c, key, false);
                            if (fine) orb(lantern, ...tip, 0.04, 0.057);
                        }
                    }
                    const [x, y] = root(s, 1, front);
                    line(bark[2], root(s, 0.792, front), [x * 0.631, y - 0.078 * d, -0.068], r * 0.625, 0.039);
                    if (front) {
                        line(bark[3], root(s, 0.843, true), [x * 0.873, y + 0.153 * d, -0.093], r * 0.712, 0.032);
                        cone(
                            0x755542,
                            x,
                            y,
                            -0.105,
                            0.068 * w,
                            0.061 * h * (lost ? 0.201 : 1) + 0.105,
                            0.029 * w,
                            7,
                            0.887
                        );
                    }
                }
            }
            if (lost) return;
            const levels = main ? 4 : min(5, max(Math.ceil(0.2 * h), 2 + Math.floor(2.72 * sample(193))));
            const pitch = (0.734 * h) / levels,
                first = 0.123 * h;
            if (!active) {
                // A broken balcony slumps against the same pair of root forks.
                for (let j = 0; j < 9; j++) {
                    if (sample(144 + j) < 0.219) continue;
                    const x = (j - 4) * 0.071 * w;
                    const z = 0.029 + first * (0.72 - 0.076 * j);
                    box(
                        timber,
                        x,
                        0.071 * d,
                        z,
                        w * 0.069,
                        d * (0.381 + 0.05 * jitter(106 + j)),
                        0.073,
                        0.136 * jitter(j + 120)
                    );
                    line(bark[2], [x, -0.14 * d, z], [x * 0.84, -0.241 * d, -0.042], 0.052);
                }
                return;
            }
            const roof = sample(97) > 0.24 ? 0x266b68 : 0x38645f;
            for (let i = 0; i < levels; i++) {
                const z = first + pitch * i,
                    step = z + 0.041,
                    x = w * 0.026 * jitter(i + 56);
                const width = w * (0.598 - (0.086 * i) / levels + 0.017 * jitter(i + 122));
                const ht = min(0.407 * pitch, 0.266 * d);
                const front = 0.183 * d;
                box(timber, x, 0.053 * d, z - 0.058, width, 0.435 * d, 0.103);
                const lintel = step + ht;
                for (const s of sides) {
                    const a = x + s * width * 0.443;
                    const attach = root(s, 1 - z / h, true);
                    line(wood, attach, [a, 0.098 * d, z - 0.042], 0.051);
                    line(bark[3], spine((z - 0.328 * pitch) / h), [a, 0.07 * d, z - 0.054], 0.073, 0.052);
                    line(0x986139, [a, 0.218 * d, z], [a, 0.218 * d, lintel], 0.038);
                    if (fine) {
                        const end = pt(a, 0.213 * d, z - 0.063);
                        line(bronze, end, [a, 0.213 * d, z - 0.178], 0.021);
                        cone(lantern, a, 0.213 * d, z - 0.285, 0.058, 0.13, 0.063, 6);
                    }
                }
                box(0x8a4d31, x, 0.059 * d, step, width * 0.701, 0.242 * d, ht);
                for (let j = -1; j <= 1; j++) {
                    const u = x + width * 0.217 * j;
                    box(0x452d2a, u, front, step, width * 0.182, 0.017 * d, ht * 0.887);
                    if (j || i > 0)
                        box(
                            sample(i * 3 + j + 152) > 0.22 ? lantern : 0xac7244,
                            u,
                            front + 0.011 * d,
                            step + 0.238 * ht,
                            width * 0.139,
                            0.012 * d,
                            ht * 0.493
                        );
                    if (fine) box(timber, u, front + 0.019 * d, step + 0.227 * ht, 0.035, 0.012 * d, ht * 0.533);
                }
                box(bronze, x, 0.192 * d, lintel - 0.064, width * 0.923, 0.067, 0.066);
                const rise = min(0.292 * pitch, 0.118 * d);
                eaves(x, 0.061 * d, lintel, width * 0.96, 0.342 * d, rise, i % 2 ? roof : teal, 0.634);
                if (fine || main) {
                    for (const s of sides) {
                        const end = x + s * width * 0.459;
                        rail([end, -0.106 * d, step], [end, 0.236 * d, step], min(0.215, 0.127 * pitch));
                        rail(
                            [end, 0.236 * d, step],
                            [x + s * width * (i === 0 ? 0.194 : 0), 0.236 * d, step],
                            min(0.193, 0.128 * pitch)
                        );
                    }
                }
            }
            for (let j = 0; j < 7; j++)
                box(
                    j % 2 ? ash : 0x745447,
                    0,
                    (0.286 + 0.03 * j) * d,
                    -0.116,
                    0.229 * w,
                    0.031 * d,
                    0.116 + first * (1 - j / 7)
                );
            // An inverted fan of living root tips above the highest ridge.
            const [cx, cy] = spine(1);
            for (let j = 0; j < (main ? 15 : 7); j++) {
                const a = j * 2.391 + phase;
                const p = polar(
                    cx,
                    cy,
                    h * (0.923 + 0.061 * sample(j + 61)),
                    w * (0.171 + 0.091 * jitter(211 + j)),
                    a,
                    0.109 * d
                );
                line(0x70492e, spine(0.881), p, 0.094, 0.036);
                const leaf = 0.089 * w * (0.761 + 0.294 * sample(j + 173));
                kit.foliage(...p, leaf, min(0.044 * h, leaf), j % 2 ? 0x547f65 : 0x96a853, j + 96, main && fine);
                if (fine) {
                    const end = pt(p[0], p[1], p[2] - leaf * (1.6 + sample(19 + j)));
                    line(0x8c7740, p, end, 0.021, 0.012);
                    orb(0xe9be78, ...end, 0.036, 0.061);
                }
            }
        },
        tideStair(kit, { w, d, h, v }, state: 'whole' | 'ruin' | 'lost' = 'whole') {
            const { box, line, boat, rail, orb, cone, fine, jitter, sample, place, crane, cargo, eaves } = kit;
            const active = state === 'whole',
                lost = state === 'lost',
                hand = v % 2 ? 1 : -1;
            // The high landing is reached from either side. A camera behind the
            // quay sees the short flight from the street rather than a sheer wall.
            const climb = fine ? 4 : 2,
                descent = fine ? 7 + (v % 3) : 4;
            const low = -0.481 * d,
                head = d * (-0.289 + 0.026 * jitter(36)),
                heel = head + 0.142 * d,
                end = 0.226 * d;
            const rise = min(0.321 * h, 0.153 * d) * (0.813 + 0.178 * sample(35));
            const half = w * (0.274 + 0.021 * jitter(37)),
                shift = 0.023 * w * jitter(96);
            const colors = [0x826c62, 0x927767, 0xaf9173, 0x8a726a, 0xad977e];
            const steps = climb + 1 + descent;
            for (let i = 0; i < steps; i++) {
                const j = i - climb;
                const a = j <= 0 ? low + ((head - low) * i) / climb : heel + ((end - heel) * (j - 1)) / descent;
                const b =
                    j < 0
                        ? low + ((head - low) * (i + 1)) / climb
                        : j === 0
                          ? heel
                          : heel + ((end - heel) * j) / descent;
                const y = (a + b) / 2,
                    run = b - a;
                const z = rise * (j <= 0 ? (i + 1) / (climb + 1) : 1 - j / (descent + 1));
                const blocks = fine ? 4 + (i % 2) : 2;
                for (let k = 0; k < blocks; k++) {
                    const key = 100 + i * 8 + k;
                    if (!active && sample(key + 351) < (lost ? 0.462 : 0.182)) continue;
                    const top = active ? z : z * (lost ? 0.08 + 0.13 * sample(key) : 0.56 + 0.414 * sample(key));
                    const pitch = (2 * half) / blocks;
                    const x = shift + pitch * (k + 0.5 - blocks / 2);
                    box(0x554d51, x, y, -0.327, pitch, run * 1.002, top + 0.298);
                    box(
                        colors[Math.floor(sample(key) * 5)],
                        x,
                        y,
                        top - 0.035,
                        pitch * 0.987,
                        run * 0.971,
                        0.039,
                        active ? 0 : 0.134 * jitter(key + 122)
                    );
                }
                for (const side of sides) {
                    if (lost && sample(i + side + 38) < 0.441) continue;
                    const x = shift + side * (half + 0.047 * w);
                    const curb =
                        (z + (j <= 0 ? 0.243 : 0.201 - (0.103 * j) / descent)) *
                        (active ? 1 : lost ? 0.139 : 0.461 + 0.398 * sample(i + side + 89));
                    box(i % 3 ? 0x64565a : 0x796468, x, y, -0.39, 0.104 * w, run * 1.007, curb + 0.363, 0, 0.899);
                    box(ash, x, y, curb - 0.037, 0.108 * w, run * 0.978, 0.061);
                    if (j > 0 && j < descent && active && j % 2 === 1) {
                        const next = curb - (rise / (descent + 1) + 0.103 / descent);
                        rail([x, y, curb], [x, y + run, next], min(0.214, 0.072 * h), 0x835739);
                    }
                }
            }
            // Bents straddle the landing, leaving the full staircase open below.
            const c = (head + heel) / 2;
            for (const s of sides) {
                const x = shift + s * (half + 0.047 * w);
                const bearing = rise + 0.221;
                const top = bearing + min(0.402 * h, 0.232 * d);
                for (const y of [head + 0.022 * d, heel - 0.022 * d]) {
                    if (lost) continue;
                    const z = active ? top : (rise + 0.63) * (s === hand ? 0.604 : 0.876);
                    line(wood, [x, y, active ? bearing : 0.329 * rise], [x, y, z], 0.072, 0.061);
                    if (active) {
                        line(wood, [x, y, bearing + 0.341 * (top - bearing)], [x - s * 0.102 * w, y, top], 0.048);
                        if (fine) box(bronze, x, y, top - 0.153, 0.169, 0.157, 0.055);
                    }
                }
                if (active && s > 0) {
                    for (const y of [head + 0.022 * d, heel - 0.022 * d])
                        box(wood, shift, y, top - 0.054, 2 * half + 0.152 * w, 0.123, 0.121);
                    if (v % 3 !== 1)
                        eaves(
                            shift,
                            c,
                            top + 0.036,
                            0.827 * w,
                            0.199 * d,
                            min(0.101 * h, 0.292),
                            v % 3 === 0 ? 0x285e62 : 0x9b5536,
                            0.762
                        );
                    else {
                        for (let k = -1; k <= 1; k++)
                            box(0x5c4538, shift + w * k * 0.264, c, top + 0.052, 0.094, 0.189 * d, 0.096);
                    }
                    for (const t of sides) {
                        const u = shift + t * (half - 0.039 * w);
                        line(bronze, [u, heel - 0.022 * d, top], [u, heel - 0.022 * d, top - 0.204], 0.023);
                        orb(0xffcf78, u, heel - 0.022 * d, top - 0.237, 0.064, 0.112);
                    }
                }
                const dockX = w * 0.369 * s,
                    apron = 0.147 * d;
                const z = s === hand ? 0.167 : 0.092;
                if (!lost) {
                    box(rock, dockX, 0.226 * d, -0.442, w * 0.219, 0.172 * d, 0.442 + z, 0, 0.938);
                    const boards = fine ? 9 : 4;
                    for (let j = 0; j < boards; j++) {
                        if (!active && sample(703 + j + s) < 0.442) continue;
                        box(
                            j % 2 ? 0x896348 : 0x996e50,
                            dockX,
                            apron + ((j + 0.5) * 0.161 * d) / boards,
                            z - 0.021,
                            0.208 * w,
                            (0.157 * d) / boards,
                            0.048
                        );
                    }
                    if (active && s === hand)
                        place(
                            dockX,
                            0.219 * d,
                            z + 0.028,
                            PI / 2,
                            () => crane(0, 0, 0, 2.27, 1.65),
                            min(0.416, 0.09 * d)
                        );
                    else if (active && fine)
                        for (let i = 0; i < 4; i++)
                            cargo(
                                dockX + 0.103 * jitter(72 + i),
                                (0.167 + 0.037 * i) * d,
                                z + 0.027,
                                0.152 + 0.051 * sample(90 + i),
                                i % 2 === 1
                            );
                }
                const u = w * 0.314 * s,
                    depth = d * (0.401 + 0.052 * jitter(s + 234));
                for (let i = 0; i < 4; i++) {
                    const y = 0.245 * d + ((depth - 0.245 * d) * i) / 3;
                    if (!active && sample(483 + i + s) < 0.313) continue;
                    const cap = active ? 0.268 : 0.031 + 0.094 * sample(i + 94);
                    cone(wood, u, y, -0.792, 0.069, 0.794 + cap, 0.053, 7);
                    if (active) cone(bronze, u, y, cap, 0.064, 0.063, 0.059, 7);
                }
                if (!active) continue;
                box(wood, u, (0.245 * d + depth) / 2, 0.142, w * 0.067, depth - 0.232 * d, 0.065);
                line(wood, [u, depth, 0.191], [u, depth, 0.364], 0.031);
                orb(0x72f4ed, u, depth, 0.364, 0.067);
            }
            if (active && (v % 3 !== 1 || sample(68) > 0.4))
                boat(jitter(5) * 0.193, d * 0.382, 0.018, min(0.683, w * 0.179), v % 2 === 1 ? teal : undefined);
        },
        bellDome(kit, { h, v, role }, state: 'whole' | 'ruin' | 'lost' = 'whole') {
            const { fine, cone, quad, line, orb, ring, box, place, mix, sample, jitter, phase, crag, boat, fan } = kit;
            const main = role === 'principal',
                intact = state === 'whole',
                lost = state === 'lost';
            const ribs = main ? 12 : v % 2 ? 7 : 8;
            const course = tau / ribs;
            const profile = [
                [1.66, 0.164, 0x4e726e],
                [1.61, 0.203, 0x64aa9f],
                [1.39, 0.264, 0x458781],
                [1.174, 0.394, 0x316367],
                [1.12, 0.552, 0x2f696d],
                [1.027, 0.674, 0x418989],
                [0.814, 0.754, 0x64a497],
                [0.501, 0.805, 0x93cabb],
                [0.329, 0.818, 0x946942]
            ];
            const plinth = 0x354e52,
                patina = 0x528477,
                copper = 0x9c633c;
            // The inhabited pressure bell flares out over an open arcade.
            // Its ribs and glass share a profile, including the fractured bays.
            const edge = (a: number, k: number, delta = 0) => polar(0, 0, h * profile[k][1], profile[k][0] + delta, a);
            const rise = (a: number, j: number) =>
                intact ? profile.length - 1 : lost ? 0 : max(0, round(2.1 + 2.98 * cos(a - phase) + 0.97 * jitter(j)));
            const pitch = fine ? (main ? 5 : 3) : 2;
            if (intact) {
                cone(plinth, 0, 0, -0.134, 1.914, 0.134 + h * 0.038, 1.792, ribs * 2);
                cone(0x32545a, 0, 0, 0.018 * h, 1.072, h * 0.154, 1.186, ribs * 2);
                for (let i = 0; i < 3; i++)
                    box(
                        i % 2 ? patina : 0x629088,
                        0,
                        1.947 - i * 0.066,
                        -0.05,
                        0.66 - 0.051 * i,
                        0.094,
                        0.05 + h * (i + 1) * 0.012
                    );
                ring(bronze, 0, 0, 0.042 * h, 1.775, 0.035, PI / 2 + 0.21, tau - 0.42);
                ring(copper, 0, 0, 0.164 * h, 1.644, 0.093);
                ring(patina, 0, 0, 0.203 * h, 1.609, 0.069);
                ring(gold, 0, 0, 0.207 * h, 1.648, 0.026);
            }
            for (let j = 0; j < ribs; j++) {
                const a = PI / 2 + (j - 0.5) * course,
                    mid = a + course * 0.5;
                const top = rise(mid, j);
                const foot = polar(0, 0, -0.104, 1.523, a);
                if (!intact) {
                    if (sample(j + 131) > (lost ? 0.49 : 0.17)) {
                        const extent = course * (0.36 + 0.47 * sample(52 + j));
                        const drop = (lost ? 0.067 : 0.125) * (0.73 + 0.38 * sample(81 + j));
                        const radius = 1.534 + 0.061 * jitter(11 + j);
                        ring(plinth, 0, 0, drop * 0.17, radius, drop, a, extent);
                        const [x, y] = polar(0, 0, 0, radius - 0.112, a + extent);
                        const r = 0.154 + 0.086 * sample(763 + j);
                        crag(x, y, -0.082, r, drop + 0.11, j, [plinth, patina, 0x667566], 0.041);
                        if (fine && j % 2) fan(x, y, drop, r * 0.66, j % 3 ? 0xd18f72 : 0x53aa91);
                    }
                    if (!top) {
                        if (sample(23 + j) < 0.34) continue;
                        const end = polar(
                            0,
                            0,
                            lost ? 0.033 : 0.072,
                            0.74 + 0.69 * sample(15 + j),
                            mid + 0.437 * jitter(j)
                        );
                        line(0x785940, foot, end, 0.079, 0.031);
                        continue;
                    }
                }
                line(intact ? patina : plinth, foot, edge(a, 0), 0.135, 0.074);
                if (!intact) line(plinth, edge(a + course, 0), polar(0, 0, -0.079, 1.529, a + course), 0.09);
                for (let k = 1; k <= top; k++) {
                    const ink = intact
                        ? mix(profile[k][2], main || v ? patina : bronze, 0.31 * sample(j + 13 * k))
                        : 0x447273;
                    for (let i = 0; i < pitch; i++) {
                        if (!intact && k === top && sample(i + j * 31) < 0.37) continue;
                        const u = a + (course * i) / pitch,
                            b = a + (course * (i + 1)) / pitch;
                        quad(ink, edge(u, k - 1), edge(b, k - 1), edge(b, k), edge(u, k));
                    }
                    line(intact ? bronze : 0x835b3f, edge(a, k - 1, 0.017), edge(a, k, 0.017), 0.037, 0.032);
                    if (!intact && k === top) {
                        line(0x7d6043, edge(a, k), edge(a + course, k), 0.048, 0.027);
                        if (sample(378 + j) < 0.41)
                            line(0x785940, edge(a, k), polar(0, 0, 0.067, 0.67 + 0.46 * sample(j), mid), 0.036, 0.062);
                    }
                }
                if (!intact) continue;
                place(0, 0, 0, mid, () => {
                    // The street faces a double airlock. The other bays have
                    // recessed lamps between their cast knee braces.
                    const portal = !j;
                    const x = portal ? 1.406 : 1.087;
                    box(portal ? 0x193c47 : plinth, x, 0, 0.041 * h, portal ? 0.7 : 0.139, 0.46, 0.106 * h);
                    for (const side of sides) {
                        box(bronze, x + (portal ? 0.355 : 0.07), 0.215 * side, 0.04 * h, 0.064, 0.052, h * 0.117);
                        const leg = polar(0, 0, h * 0.073, 1.593, (side * course) / 2);
                        line(copper, leg, [1.52, 0.17 * side, h * 0.159], 0.049);
                    }
                    box(0x8fcebd, x + (portal ? 0.361 : 0.073), 0, h * 0.107, 0.035, 0.312, h * 0.031);
                    if (!fine) return;
                    const rim = min(0.164, 0.073 * h);
                    place(
                        1.09,
                        0,
                        h * 0.478,
                        PI,
                        () => {
                            cone(copper, 0, 0, -0.019, rim, 0.118, rim * 0.91, 12);
                            cone(plinth, 0, 0, 0.098, rim * 0.76, 0.019, rim * 0.78, 12);
                            cone(j % 3 ? 0x9dd9c5 : 0xffdb8b, 0, 0, 0.116, rim * 0.619, 0.011, rim * 0.59, 12);
                            if (main) line(bronze, [0, -rim * 0.62, 0.13], [0, rim * 0.62, 0.13], 0.012);
                        },
                        1,
                        PI / 2
                    );
                    if (main && (j === 1 || j === ribs - 1)) {
                        place(1.79, 0, 0.041 * h, PI / 2, () => boat(0, 0, 0, 0.31, teal));
                        line(wood, [1.78, -0.269, 0.041 * h + 0.163], [1.538, -0.39, 0.079 * h], 0.016);
                    } else if (!main && j > 1 && j < ribs - 1 && sample(j + 73) > 0.27) {
                        const height = 0.039 * h + 0.057 * sample(91 + j);
                        kit.rock(0x517471, 1.782, 0, -0.153, 0.168, height + 0.153);
                        fan(1.76, 0, height, 0.123, j % 2 ? 0xc97451 : 0xe4a061);
                    }
                });
            }
            if (!intact) {
                // The fallen valve is half buried inside its original chamber.
                const end = lost ? 0.043 : 0.179;
                const [x, y] = polar(0, 0, 0, 0.446, phase + 2.14);
                crag(x, y, -0.118, 0.481, 0.101 + end, 94, [plinth, patina, 0x6f826f], 0.087);
                ring(0x986544, x, y, end, 0.342, 0.054, phase, lost ? 1.729 : 4.781);
                if (!lost)
                    for (let j = 0; j < 4; j++) {
                        const a = phase + j * 1.05;
                        line(patina, polar(x, y, end, 0.337, a), polar(x + 0.343, y, 0.071, 0.244, a), 0.043);
                    }
                return;
            }
            // Copper valve cage on the top of the diving bell.
            for (const k of [3, 4, 6]) ring(bronze, 0, 0, h * profile[k][1], profile[k][0], 0.037);
            cone(copper, 0, 0, 0.795 * h, 0.467, 0.052 * h, 0.393, ribs * 2);
            cone(0x88cec2, 0, 0, 0.846 * h, 0.262, 0.079 * h, 0.257, ribs);
            for (let i = 0; i < 6; i++) {
                const a = (i * tau) / 6;
                line(bronze, polar(0, 0, 0.837 * h, 0.311, a), polar(0, 0, 0.928 * h, 0.291, a), 0.042);
            }
            cone(patina, 0, 0, 0.922 * h, 0.4, 0.051 * h, 0.159, ribs);
            orb(gold, 0, 0, 0.976 * h, 0.089, h * 0.027);
        },
        pearlGallery(kit, { v, h, role }) {
            const { orb, line, ring, cone, place, box, fine, phase } = kit;
            const loom = role === 'principal';
            const n = 6 + (v % 3);
            const bronzeTop = v % 2 ? bronze : pearl;
            drums(kit, 0.913, h * 0.462, teal, pearl, 2);
            for (let j = 0; j < n; j++) {
                const a = phase + (j * tau) / n;
                place(0, 0, 0, a, () => {
                    cone(0x757a69, 1.51, 0, -0.26, 0.146, h * 0.53 + 0.26, 0.072, 7);
                    box(bronzeTop, 1.281, 0, h * 0.448, 0.821, 0.246, 0.091);
                    orb(j % 2 ? foam : pearl, 1.495, 0, h * 0.544, 0.128, 0.132);
                    if (fine)
                        for (const k of sides) {
                            line(gold, [1.607, k * 0.098, 0.488 * h], [1.61, k * 0.172, 0.117 * h], 0.015);
                            for (let m = 0; m < 3; m++)
                                cone(
                                    m % 2 ? 0x8bc8c6 : pearl,
                                    1.61,
                                    k * (0.163 - 0.023 * m),
                                    h * (0.131 + m * 0.113),
                                    0.074,
                                    0.117,
                                    0.042,
                                    5
                                );
                        }
                    if (loom) {
                        const hoop = (t: number) => pt(1.51 * (1 - 0.888 * t * t), 0, h * (0.456 + 0.431 * t));
                        kit.path(0x548a69, 0.112, 9, hoop);
                        kit.sheet(j % 2 ? kelp : 0x82a354, fine ? 10 : 5, 4, (t, u) => {
                            const [x, , z] = hoop(t);
                            const hem = sin(t * PI) * (u - 0.5);
                            return pt(x - 0.131 * hem * hem, 0.814 * hem, z - h * 0.081 * Math.abs(hem));
                        });
                    }
                });
            }
            ring(bronzeTop, 0, 0, h * 0.469, 1.482, 0.086);
            for (let j = 0; j < 3; j++)
                cone(
                    j % 2 ? teal : bronzeTop,
                    0,
                    0,
                    h * (0.445 + 0.062 * j),
                    1.18 - j * 0.247,
                    0.07 * h,
                    0.982 - j * 0.247,
                    14
                );
            if (loom) cone(bronze, 0, 0, h * 0.619, 0.338, h * 0.281, 0.179, 9);
            const radius = loom ? 0.334 : min(0.727, h * 0.19);
            kit.sheet(0xfff7e8, fine ? 18 : 10, fine ? 9 : 5, (t, u) => {
                const a = PI * (u - 0.5);
                const z = (loom ? 0.888 : 0.614) * h + radius * (0.768 + sin(a));
                return kit.wash(polar(0, 0, z, radius * cos(a), tau * t), kit.mix(0x91d4c8, pearl, u));
            });
        },
        shellRack({ line, orb, path, cone, fine, phase, sample }, { w, d, h, v }) {
            const n = min(12, max(4, round(w * 0.942)));
            const color = [0xa6dfc6, 0xf7d5b2, 0xb7ddd9, 0xe9c59a][v % 4];
            const arch = h * (0.112 + 0.127 * sample(51));
            const shoulder = h * 0.693;
            // Only the two feet touch the shoal. Parallel bows carry the
            // oyster strings above it, leaving the current free below.
            for (const s of sides) {
                const x = s * w * 0.414;
                cone(0x406468, x, 0, -0.139, 0.268, h * 0.792 + 0.139, 0.091, 7);
                cone(0x5e8471, x, 0, -0.162, 0.309, 0.396, 0.246, 8);
                orb(pearl, x, 0, h * 0.792, 0.164);
                line(bronze, [x, -0.29 * d, shoulder], [x, 0.29 * d, shoulder], 0.081);
                for (const side of sides) line(teal, [x, 0, 0.094], [x, side * 0.258 * d, shoulder], 0.089);
            }
            for (const s of sides) {
                const y = d * 0.251 * s;
                const bow = (t: number) => pt(w * (t - 0.5) * 0.828, y, shoulder + arch * sin(PI * t));
                path(s < 0 ? bronze : pearl, 0.083, 2 * n, bow);
                for (let i = 0; i < n; i++) {
                    const hook = bow((i + 0.5) / n);
                    if (s > 0 && (i + v) % 2 === 0) {
                        line(0x99855e, [hook[0], -y, hook[2]], hook, 0.066);
                        // Spat collectors are broad enough to read in plan.
                        for (const side of sides) {
                            const u = side * y * 0.507;
                            cone(color, hook[0], u, hook[2] - 0.082, 0.258, 0.159, 0.309, 8, 1.247);
                            cone(0x5b9388, hook[0], u, hook[2] + 0.077, 0.234, 0.031, 0.213, 8, 1.247);
                        }
                    }
                    const z = (0.093 + 0.161 * sample(i + 31 + s)) * h;
                    const end = pt(hook[0], y + 0.135 * sin(i + phase), z);
                    line(0x286f73, hook, end, 0.032);
                    const shells = fine ? 4 : 2;
                    for (let j = 0; j < shells; j++) {
                        const t = (j + 0.21) / shells;
                        const r = 0.131 + 0.043 * sample(61 + i + j + s);
                        const x = hook[0] + 0.048 * sin(phase + j);
                        const u = y + (end[1] - y) * t;
                        const height = hook[2] * (1 - t) + z * t;
                        cone(j % 2 ? color : 0x6fb19c, x, u, height - r, r, 1.14 * r, r * 0.588, 6, 0.564);
                        cone(pearl, x, u, height - r, r, 0.043, 0.939 * r, 6, 0.564);
                    }
                }
            }
        },
        kelpLoom({ path, line, fabric, orb, cone, sheet, phase, sample, fine, wash, mix }, { w, d, h, v }) {
            // Four anchored stipes carry a suspended work floor. The dyed
            // cloth hangs from a braced loom beneath the awning.
            const floor = h * (0.207 + 0.092 * sample(6));
            const top = h * (0.465 + 0.043 * sample(7));
            const dye = [0xc06d43, 0x368988, 0xd69b51, 0x558ba0][v % 4];
            const axis = w * (0.302 + 0.031 * sample(8));
            const rise = min(0.112, 0.052 * h);
            cone(0x326453, 0, 0, floor - rise, axis * 0.88, rise, axis, 12, (0.318 * d) / axis);
            cone(0xb08053, 0, 0, floor, axis, rise * 0.46, axis, 12, (0.318 * d) / axis);
            line(wood, [-0.241 * w, 0.108 * d, top], [0.241 * w, 0.108 * d, top], 0.053);
            for (const s of sides) {
                const x = 0.221 * w * s;
                line(wood, [x, 0.108 * d, floor], [x, 0.108 * d, top], 0.057);
                line(wood, [x, 0.108 * d, top], [x, -0.127 * d, floor], 0.041);
                line(bronze, [-0.347 * w, s * 0.291 * d, 0.558 * h], [0.347 * w, s * 0.291 * d, 0.558 * h], 0.046);
                for (const u of sides) {
                    const key = 24 + 3 * s + u;
                    const base = pt(0.382 * w * s, 0.334 * d * u, 0);
                    const shoulder = pt(0.347 * w * s, 0.291 * d * u, 0.558 * h);
                    const summit = h * (0.768 + 0.18 * sample(key));
                    const stem = (t: number) =>
                        pt(
                            shoulder[0] + 0.073 * t * s,
                            shoulder[1] + 0.082 * sin(t * PI),
                            shoulder[2] * (1 - t) + summit * t
                        );
                    cone(rock, base[0], base[1], -0.193, 0.31, 0.328, 0.128, 7);
                    line(kelp, base, shoulder, 0.103, 0.077);
                    path(kelp, 0.077, 4, stem);
                    line(gold, shoulder, [s * axis * 0.72, u * 0.178 * d, floor], 0.034);
                    const blades = fine ? 6 : 3;
                    for (let j = 0; j < blades; j++) {
                        const a = phase + 2.4 * j + key;
                        const [x, y, z] = stem((0.811 * j) / blades);
                        const tint = j % 2 ? 0x8eb850 : 0x3d9b75;
                        sheet(tint, fine ? 7 : 4, 2, (t, b) => {
                            const bend = t * (0.345 + 0.081 * sin(a + 5 * t));
                            const rib = (b - 0.5) * 0.411 * sin(PI * t);
                            const leaf = pt(
                                x + bend * cos(a) - rib * sin(a + t) - 0.083 * t * s,
                                y + bend * sin(a) + rib * cos(a + t),
                                z + h * (0.184 * t - 0.027 * sin(PI * t) * Math.abs(2 * b - 1))
                            );
                            return wash(leaf, mix(kelp, tint, 0.22 + 0.78 * t));
                        });
                    }
                    orb(0xb7b752, ...stem(0.94), 0.107, 0.134);
                }
            }
            const length = (top - floor) * (0.39 + 0.29 * sample(16));
            fabric(0, 0.108 * d, top, 0.279 * w, length, dye, pearl);
            line(wood, [-0.239 * w, -0.127 * d, floor + rise], [0.239 * w, -0.127 * d, floor + rise], 0.061);
            const threads = fine ? 12 : 5;
            for (let j = 0; j < threads; j++) {
                const x = ((j + 0.5) / threads - 0.5) * 0.379 * w;
                line(j % 3 ? dye : pearl, [x, 0.108 * d, top], [x, -0.127 * d, floor + rise], 0.014 * d);
            }
            // Rolled edges expose the warp, with the two shades drawn back
            // independently along the crossbeams.
            const stripe = [0xd38c4c, 0x6ea169, 0x3d9a88, 0x4e8da4][v % 4];
            for (const s of sides) {
                const draw = 0.072 + 0.191 * sample(94 + s);
                const roof = (t: number, b: number) => {
                    const z = h * (0.558 + sin(b * PI) * (0.103 + 0.016 * cos(6 * PI * t)));
                    const x = w * s * (0.347 - draw * t);
                    return pt(x, d * (b - 0.5) * 0.582, z);
                };
                sheet(stripe, 6, fine ? 8 : 4, (t, b) =>
                    wash(roof(t, b), mix(kelp, stripe, 0.59 + 0.37 * cos(t * 4 * PI)))
                );
                path(pearl, 0.036, 6, (b) => roof(1, b));
            }
        },
        thermalKiln(kit, { w, d, h, role }) {
            const { cone, line, box, orb, ring, path, crag, phase, fine, sheet, mix, wash, count, sample, vault } = kit;
            const main = role === 'principal';
            const iron = main ? 0x43545a : 0x864b3e;
            const hot = main ? 0xffbc6b : ember;
            const radius = main ? 1.233 : 1.036;
            const flue = radius * (0.32 + 0.05 * sample(9));
            const z = h * 0.247;
            const ribs = main ? 12 : 8;
            // A closed pressure vessel, jacketed in segmented bronze ribs.
            // The collar rests directly on the shoulder, below the return pipes.
            const wall = (a: number, t: number) => {
                const r = flue + (radius - flue) * cos((t * PI) / 2);
                return polar(0, 0, z + h * 0.461 * sin((t * PI) / 2), r, a);
            };
            cone(rock, 0, 0, -0.17, radius + 0.181, z + 0.17, radius, ribs * 2);
            sheet(iron, ribs * 2, fine ? 8 : 4, (u, t) =>
                wash(wall(tau * u, t), mix(iron, 0x859287, 0.54 * t + 0.13 * sin(u * tau * ribs) ** 2))
            );
            for (let i = 0; i < ribs; i++) {
                const a = (tau * i) / ribs;
                path(i % 3 ? bronze : 0x694737, 0.038, fine ? 8 : 4, (t) => wall(a, t));
                const foot = polar(0, 0, -0.083, radius + 0.148, a);
                line(0x58443e, foot, wall(a, 0.196), 0.126, 0.061);
                if (fine) orb(0xf5ba72, ...wall(a, 0.412), 0.062);
            }
            const lip = h * 0.843;
            cone(0x79503c, 0, 0, 0.693 * h, flue * 1.135, 0.15 * h, flue * 1.082, 16);
            ring(bronze, 0, 0, lip, flue, 0.063);
            cone(0x382932, 0, 0, lip, flue * 0.913, 0.019, flue * 0.892, 16);
            cone(hot, 0, 0, lip + 0.019, 0.6 * flue, 0.018, 0.573 * flue, 14);
            // The pressure door and sill meet the lane at the front of the kiln.
            const front = radius + 0.187;
            box(0x524241, 0, front, -0.082, 0.917, 0.492, z * 1.004 + 0.082, 0, 0.899);
            vault(0, front, z, 0.318, 0.343 * z, 0.116, 0.531, 0x644e41, bronze);
            const door = front + 0.263;
            kit.stairs(0, door, -0.032, 0.751, 0.493 * d - door, z * 0.248 + 0.032, main ? 5 : 3);
            for (const s of sides) {
                box(bronze, s * 0.324, front + 0.218, 0, 0.101, 0.114, z * 1.168);
                const x = 0.384 * w * s;
                const crown = h * (0.729 + 0.246 * sample(40 + s));
                const pipe = (t: number) =>
                    pt(s * (radius * 0.642 * (1 - t) + Math.abs(x) * t), 0, h * (0.622 + 0.106 * sin(t * PI)));
                crag(x, 0, -0.19, 0.268, 0.392 * h + 0.2, 12 + s, bed);
                cone(0x276668, x, 0, 0, 0.281, crown, 0.182, 9);
                path(bronze, 0.085, 9, pipe);
                ring(bronze, x, 0, crown, 0.185, 0.041);
                cone(0x80eddd, x, 0, crown, 0.147, 0.046, 0.086, 8);
                if (!main) continue;
                // Heat exchangers are anchored in clustered mineral outcrops.
                box(rock, s * 0.382 * w, 0, -0.077, 0.094 * w, 0.874 * d, h * 0.112 + 0.077);
                line(bronze, [x, -0.423 * d, 0.119 * h], [x, 0.423 * d, 0.119 * h], 0.083);
                const n = count(54 + s, 3, 5);
                for (let i = 0; i < n; i++) {
                    const u = x - s * (0.221 + 0.083 * cos(phase + i));
                    const y = ((0.41 * i) / (n - 1) - 0.343) * d;
                    crag(u, y, -0.14, 0.213, h * (0.19 + 0.249 * sample(81 + i + s)), 80 + i, bed);
                }
            }
            box(0x292d37, 0, front + 0.228, 0, 0.608, 0.097, z);
            for (let i = 0; i < 4; i++) box(hot, (i - 1.5) * 0.127, front + 0.287, z * 0.289, 0.057, 0.058, z * 0.553);
            if (fine)
                for (let i = 0; i < 9; i++) {
                    const a = phase + 2.393 * i;
                    orb(foam, 0.341 * cos(a), 0.341 * sin(a), h * (0.873 + 0.152 * sample(i + 16)), 0.041, 0.062);
                }
        },
        // The overturned planking spans an arcade. The plan, individual ribs
        // and points where the two masts enter the reef survive a change of age.
        wreckHall(kit, { w, d, h, v, role }, state: 'whole' | 'ruin' | 'lost' = 'whole') {
            const { quad, line, box, orb, fan, tri, fine, count, jitter, sample, mix, crag } = kit;
            const main = role === 'principal',
                standing = state === 'whole',
                lost = state === 'lost';
            const n = 2 * (main ? count(31, 8, 11) : count(31, 4, 6));
            const lean = 0.054 * jitter(127);
            const moss = [0x35655e, 0x4d7771, 0x24465b, 0x5d6962];
            const salt = 0xc4b28c,
                beam = 0x473330;
            const copper = mix(0xab6138, 0x648978, 0.12 + 0.35 * sample(83));
            const timbers = mix(0x774330, 0x345756, 0.18 + 0.55 * sample(88));
            const rib = (i: number, s: number, q: number): LandmarkPoint => {
                const t = (2 * i) / n - 1;
                const beam = 1 - Math.abs(t) ** (2.32 + 0.31 * jitter(21));
                const bend = Math.cos(q * PI * 0.5);
                return [
                    t * w * (0.459 - 0.038 * q),
                    d * (0.359 * s * beam * bend + lean * q),
                    h *
                        (0.213 +
                            0.114 * t * t +
                            s * lean * beam * bend +
                            (0.143 + 0.202 * beam) * Math.sin(q * PI * 0.5))
                ];
            };
            const base = (i: number, s: number, z: number, flare = 1): LandmarkPoint => {
                const [x, y] = rib(i, s, 0);
                return [x, y * flare, z];
            };
            const edge = (lost ? 0.011 : standing ? 0.079 : 0.044) * h;
            const posts = fine ? 6 : 3;
            const width = main ? 0.021 : 0.031;
            for (let i = 0; i < n; i++) {
                const t = (2 * i + 1) / n - 1;
                const missing = !standing && sample(573 + i) < (lost ? 0.44 : 0.108);
                const plinth = mix(0x203c44, 0x678782, sample(i + 127));
                if (!missing) {
                    quad(plinth, base(i, -1, edge), base(i + 1, -1, edge), base(i + 1, 1, edge), base(i, 1, edge));
                }
                for (const s of sides) {
                    const k = i + 37 * (1 + s);
                    const foot = base(i, s, edge),
                        next = base(i + 1, s, edge);
                    if (!missing) {
                        quad(plinth, foot, next, base(i + 1, s, -0.19, 1.13), base(i, s, -0.19, 1.13));
                        line(standing ? salt : plinth, foot, next, lost ? 0.011 : width);
                    }
                    const post = rib(i, s, 0);
                    if (!standing) {
                        if (i && sample(k + 238) > (lost ? 0.67 : 0.18)) {
                            const height = h * (lost ? 0.037 : 0.116 + 0.18 * sample(184 + k));
                            const neck = base(i, s, height * 0.63, 1.052);
                            line(timbers, base(i, s, -0.118, 1.06), neck, 0.065, 0.046);
                            line(copper, neck, [post[0] + 0.092 * jitter(k), post[1] * 0.841, height], 0.049, 0.028);
                        }
                        if (!lost && !missing && i % 3 === 0) {
                            line(beam, foot, base(i + 1, s, 0.051, 0.48), 0.042);
                        }
                        continue;
                    }
                    const gate = main && s === 1 && Math.abs(t) < 2 / n;
                    if (!gate) {
                        // Sea-worn shutters are recessed behind the open rib cage.
                        const a = base(i, s, edge, 0.717),
                            b = base(i + 1, s, edge, 0.717);
                        quad(0x1e343a, a, b, base(i + 1, s, rib(i + 1, s, 0)[2], 0.717), base(i, s, post[2], 0.717));
                        if (fine && Math.abs(t) < 0.862) {
                            const high = edge + (post[2] - edge) * 0.596;
                            line(k % 4 === 0 ? 0xd2a764 : 0x86cbb6, [a[0], a[1], high], [b[0], b[1], high], 0.022);
                        }
                    }
                    if (i && !(main && s === 1 && i === n / 2)) {
                        line(beam, base(i, s, -0.161, 1.081), post, 0.058, 0.039);
                        if (fine) line(copper, foot, base(i, s, post[2], 0.81), 0.031, 0.021);
                    }
                    line(salt, post, rib(i + 1, s, 0), width * 1.38);
                    for (let j = 0; j < posts; j++) {
                        const a = j / posts,
                            b = (j + 1) / posts;
                        const p = rib(i, s, a),
                            tip = rib(i, s, b);
                        const seam = j === 0 || j === posts - 1;
                        const worn = !main && v % 3 === 1 && k % 4 === 1 && !seam;
                        if (!worn) {
                            const patina = (0.271 + 0.154 * v) * (1 - a) + 0.221 * sample(80 + k + j * 23);
                            const hue = mix(seam ? copper : timbers, moss[(i + v) % 4], Math.min(0.92, patina));
                            quad(hue, p, rib(i + 1, s, a), rib(i + 1, s, b), tip);
                        }
                        if (i === 0 || !worn) line(i % 3 === 0 ? salt : beam, p, tip, width);
                        if (fine && (j === 1 || seam)) line(j === 1 ? copper : beam, p, rib(i + 1, s, a), 0.012);
                    }
                }
                if (standing) line(copper, rib(i, 1, 1), rib(i + 1, 1, 1), width * 2);
            }
            // The end stems meet the same keel point, even on a listing hull.
            if (standing)
                for (const i of [0, n]) {
                    const cap = rib(i, 1, 1);
                    line(beam, base(i, 1, -0.115), rib(i, 1, 0), 0.077, 0.05);
                    line(copper, rib(i, 1, 0), cap, 0.059);
                    line(copper, cap, [cap[0] * 1.11, cap[1], cap[2] + h * 0.105], 0.053, 0.022);
                }
            if (main && !lost) {
                for (let j = 0; j < 5; j++) {
                    const z = (edge * 1.2 * (5 - j)) / 5;
                    box(
                        j % 2 ? salt : 0x6e8583,
                        0,
                        (0.341 + j * 0.027) * d,
                        -0.088,
                        w * (0.141 + 0.014 * j),
                        0.031 * d,
                        z + 0.088
                    );
                }
                for (const s of sides) {
                    const u = s * w * 0.064;
                    line(
                        0x6d8985,
                        [u, 0.366 * d, -0.131],
                        [u, 0.366 * d, standing ? 0.247 * h : 0.111 * h],
                        0.078,
                        0.049
                    );
                    if (standing) orb(0x9ce4cc, u, 0.366 * d, 0.231 * h, 0.069);
                }
            }
            const mastCount = main ? 2 : v % 3 === 0 ? 1 : 0;
            for (let i = 0; i < mastCount; i++) {
                const index = Math.round(n * (i ? 0.776 : 0.335)),
                    root = rib(index, 1, 1);
                if (!standing) {
                    if (!lost || main)
                        line(
                            beam,
                            base(index, 1, edge, 0.11),
                            base(Math.min(index + 4, n), 1, 0.046, 0.832),
                            0.052,
                            0.034
                        );
                    continue;
                }
                const mast = (u: number): LandmarkPoint => [
                    root[0] + w * u * (i ? 0.062 : -0.058),
                    root[1] + u * 0.093 * jitter(38 + i),
                    root[2] + u * (h * (i ? 0.843 : 1) - root[2])
                ];
                line(beam, root, mast(1), 0.061, 0.027);
                const bar = mast(0.588);
                line(copper, [bar[0], bar[1] - 0.122 * d, bar[2]], [bar[0], bar[1] + 0.122 * d, bar[2]], 0.028);
                orb(foam, ...mast(0.982), 0.036);
                const end = rib(i ? n : 0, 1, 1);
                line(bronze, end, mast(0.917), 0.013);
                for (const s of sides) line(timbers, mast(0.796), rib(index, s, 0), 0.014);
                if (fine) {
                    const a = mast(0.922),
                        b = mast(0.68);
                    tri(i ? 0xc89349 : 0xb86545, a, b, [a[0] + w * 0.089, a[1] - 0.021 * d, b[2] + 0.024 * h]);
                }
            }
            // Stone ballast and colonies follow the old gunwale instead of a
            // rectangle. Even fully reclaimed halls retain the same foundation.
            const clusters = main ? 14 : fine ? 7 : 3;
            for (let j = 0; j < clusters; j++) {
                const s = j % 2 ? 1 : -1,
                    i = count(700 + j, 1, n - 1);
                if (main && s === 1 && Math.abs(i - n * 0.5) < n * 0.161) continue;
                const [x, y] = base(i, s, 0, 1.019);
                const r = 0.119 + 0.157 * sample(803 + j);
                const crest = r * (lost ? 0.41 : 0.7 + sample(808 + j));
                crag(x, y, -0.172, r, crest + 0.17, 131 + j, moss, 0.025 * s);
                if (fine && (j % 3 === 1 || (!standing && j % 2 === 0))) {
                    fan(x, y, crest * 0.617, r * (standing ? 1.44 : 1.99), j % 2 ? 0xe2936f : 0xdaae79);
                }
            }
        },
        tidePier(kit, { w, d, h }, state: 'whole' | 'ruin' | 'lost' = 'whole') {
            const { fine, line, quad, box, sample, jitter } = kit;
            const intact = state === 'whole',
                lost = state === 'lost';
            const n = max(3, Math.ceil(w / 2.51));
            const tide = intact ? 0x4b807a : 0x465f60;
            // Reserve the half-width of the end beams inside the berth.
            const run = w - 0.288;
            const section = (i: number, s: number, z = 0): LandmarkPoint => {
                const t = i / n;
                return [
                    (t - 0.5) * run,
                    s * d * (0.327 + 0.093 * cos(t * tau)),
                    h * (lost ? 0.126 : 1 + sin(t * PI) * 0.232) + z
                ];
            };
            for (let i = 0; i <= n; i++) {
                if (lost && sample(i + 77) < 0.44) continue;
                for (const s of sides) {
                    const p = section(i, s);
                    line(tide, [p[0] * 0.961, p[1] * 0.831, -0.417], p, 0.144, 0.087);
                    if (intact) line(bronze, p, section(i, s, 0.459), 0.063, 0.038);
                }
                if (lost || i === n || (!intact && sample(i + 29) < 0.46)) continue;
                const a = section(i, -1),
                    b = section(i, 1);
                const c = section(i + 1, -1),
                    e = section(i + 1, 1);
                quad(intact ? 0x9da581 : 0x637775, a, c, e, b);
                for (const s of sides) {
                    line(tide, section(i, s, -0.081), section(i + 1, s, -0.081), 0.093);
                    if (intact) line(0xd0a363, section(i, s, 0.443), section(i + 1, s, 0.443), 0.051);
                }
                if (fine && intact) line(0xc9bb90, a, b, 0.049);
            }
            if (lost) box(tide, 0, 0, -0.19, 0.28 * w, 0.41 * d, 0.289, 0.07 * jitter(9));
        },
        slackHall(kit, { w, d, h, v }, state: 'whole' | 'ruin' | 'lost' = 'whole') {
            const { cone, line, orb, box, loft, sheet, wash, mix, sample, jitter, count, fine, vault } = kit;
            const intact = state === 'whole',
                lost = state === 'lost';
            const deck = lost ? 0.106 : v === 2 ? 2 / 3 : 0.5;
            const steel = intact ? 0x386262 : 0x405b5d;
            const trim = intact ? 0xc39254 : 0x7a6552;
            const edge = (z: number, r: number) =>
                [
                    [-0.46, -0.218],
                    [-0.328, -0.419],
                    [0.338, -0.419],
                    [0.46, -0.22],
                    [0.46, 0.269],
                    [0.306, 0.403],
                    [-0.306, 0.403],
                    [-0.46, 0.259]
                ].map(([x, y]) => pt(x * w * r, y * d * r, z));
            if (intact) {
                loft(steel, edge(-0.191, 0.868), edge(deck * 0.841, 1));
                loft(0x87a48e, edge(deck * 0.841, 1), edge(deck, 0.974));
                // Only the current-facing wall is solid. Lamps along its
                // waterline and the bronze skirting show the scale of a bay.
                const rim = edge(deck, 0.975);
                for (let i = 0; i < 8; i++) {
                    if (i === 1 || (v === 2 && i === 5)) continue;
                    const a = rim[i],
                        b = rim[(i + 1) % 8];
                    line(trim, [a[0], a[1], 0.8 * deck], [b[0], b[1], 0.8 * deck], 0.042);
                }
            } else {
                const base = edge(0, 0.941);
                for (let i = 0; i < base.length; i++) {
                    const a = base[i],
                        b = base[(i + 1) % 8];
                    const blocks = Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1]) / 0.713);
                    for (let j = 0; j < blocks; j++) {
                        const seed = 16 * i + j;
                        if (sample(416 + seed) < (lost ? 0.426 : 0.169)) continue;
                        const stone = (t: number, z: number): LandmarkPoint => [
                            a[0] + (b[0] - a[0]) * t,
                            a[1] + (b[1] - a[1]) * t,
                            z
                        ];
                        const z = deck * (0.25 + 0.871 * sample(seed + 218));
                        const p = stone(j / blocks, z),
                            q = stone((j + 0.932) / blocks, z);
                        const band = (b: LandmarkPoint) => [
                            pt(b[0], b[1], -0.161),
                            b,
                            pt(b[0] * 0.73, b[1] * 0.73, z * 0.71),
                            pt(b[0] * 0.68, b[1] * 0.68, -0.098)
                        ];
                        loft(j % 3 ? steel : 0x6c7f72, band(p), band(q));
                    }
                }
                if (!lost)
                    for (let i = 0; i < 6; i++) {
                        if (sample(i + 821) < 0.25) continue;
                        box(
                            0x517575,
                            w * 0.103 * (i - 2.5),
                            0.161 * jitter(412 + i),
                            -0.173,
                            w * 0.097,
                            d * (0.423 + 0.14 * sample(713 + i)),
                            0.466 + 0.124 * jitter(i + 16),
                            0.097 * jitter(i + 119)
                        );
                    }
            }
            for (const s of sides) {
                for (const j of sides) {
                    const x = s * w * 0.356,
                        y = j * d * 0.331;
                    const top = lost ? deck + 0.096 : deck + h * (intact ? 0.118 : 0.076 * sample(s + 5 * j + 20));
                    line(trim, [x, y, -0.108], [x, y, top], 0.167, 0.101);
                    if (intact) orb(0x8cf1d6, x, y, top, 0.103);
                }
            }
            if (lost) return;
            const beacon = (x: number, y: number, span: number) => {
                const r = v === 2 ? 0.526 : 0.713;
                const z = deck + span * (intact ? 0.608 : 0.241);
                cone(steel, x, y, -0.112, r, z + 0.112, r * 0.658, 8);
                cone(trim, x, y, z, r * 0.918, 0.139, r * 0.92, 8);
                if (!intact) return;
                const top = deck + span * 0.82;
                cone(0x92ecdc, x, y, z + 0.07, r * 0.519, top - z, r * 0.511, 8);
                for (let i = 0; i < 6; i++) {
                    const a = (i * tau) / 6;
                    line(trim, polar(x, y, z + 0.061, r * 0.78, a), polar(x, y, top, r * 0.672, a), 0.043);
                }
                cone(0x26817d, x, y, top, r * 0.911, span * 0.178, 0.052, 8);
            };
            if (v === 2) {
                // Keep the incoming route open beneath the transfer gate.
                const r = 0.173 * w;
                for (const s of sides) beacon(s * (r + 0.457), 0, (h - deck) * (s === 1 ? 1 : 0.844));
                if (intact) {
                    const z = deck + 0.33 * (h - deck);
                    vault(0, 0, z, r, 0.372 * (h - deck), 0.199, d * 0.391, 0x377d75, trim);
                    for (const s of sides) {
                        const x = s * (r + 0.091);
                        box(steel, x, 0, deck, 0.289, d * 0.407, z - deck);
                        box(trim, x, 0, z - 0.092, 0.372, d * 0.441, 0.1);
                    }
                }
                return;
            }
            if (v === 3) beacon(-0.204 * w, 0.187, h - deck);
            // The lee wall shields an open platform. The canopies shorten
            // beside signal towers and leave the courier slips uncovered.
            const ribs = count(62, 4, 6);
            const roof = (t: number, a: number): LandmarkPoint => {
                const width = 0.879 + 0.147 * sin(t * PI);
                return [
                    w * ((v === 3 ? 0.186 : 0) + (v === 3 ? 0.207 : 0.397) * (2 * t - 1)),
                    0.282 + (v === 1 ? 0.423 : 1.071) * width * cos(a) + (v === 1 ? 0.653 : 0),
                    deck +
                        (h - deck) *
                            ((v === 3 ? 0.259 : 0.362) + (0.315 + 0.23 * sin(t * PI)) * sin(a) + 0.057 * cos(t * tau))
                ];
            };
            for (let i = 0; i <= ribs; i++) {
                if (!intact && sample(i + 111) < 0.43) continue;
                const t = i / ribs;
                for (const a of [0, PI]) {
                    const p = roof(t, a);
                    if (!intact) p[2] = deck + (p[2] - deck) * (0.241 + 0.657 * sample(61 + i));
                    line(steel, [p[0], p[1], intact ? deck : -0.109], p, 0.093, 0.065);
                }
                if (intact && fine) kit.path(trim, 0.047, 7, (q) => roof(t, q * PI));
                if (!intact && sample(i + 313) < 0.48) {
                    const p = roof(t, PI);
                    line(
                        trim,
                        [p[0], p[1], 0.037],
                        [p[0] + 0.261 * jitter(i), p[1] + 0.962, 0.15 + 0.191 * h * sample(i + 99)],
                        0.063,
                        0.037
                    );
                }
            }
            if (!intact) return;
            const enamel = mix(0x26727a, 0x54967c, sample(41));
            sheet(enamel, 2 * ribs, fine ? 10 : 5, (t, s) =>
                wash(
                    roof(t, s * PI),
                    mix(
                        enamel,
                        0xd8eac8,
                        0.381 * sin(PI * s) ** 3 + 0.172 * sin(PI * t) + 0.092 * jitter(199 + round(t * 2 * ribs))
                    )
                )
            );
            if (v === 0) {
                const back = (t: number, z: number) => {
                    const p = roof(t, 0);
                    return pt(p[0], p[1], deck + (p[2] - deck) * z);
                };
                sheet(steel, ribs, 3, (t, q) => wash(back(t, q), mix(steel, 0x6fc9bb, q * 0.761)));
                for (let i = 0; i < ribs; i++) {
                    const p = back((i + 0.5) / ribs, 0.58);
                    line(0xcee6be, [p[0] - 0.242, p[1], p[2]], [p[0] + 0.242, p[1], p[2]], 0.072);
                }
                kit.path(0x986739, 0.118, ribs, (t) => roof(t, PI / 2));
                for (const s of sides) {
                    const y = -0.274 * d;
                    const x = 0.226 * w * s;
                    box(steel, x, y, deck, 0.216 * w, 0.228, 0.277);
                    box(0xc4aa7d, x, y, deck + 0.277, 0.227 * w, 0.276, 0.07);
                }
            }
            if (v === 1) {
                // A small enclosed courier hull at the sheltered landing.
                const hull = (t: number, a: number): LandmarkPoint => {
                    const r = sin(t * PI) ** 0.72;
                    return [
                        w * (t - 0.5) * 0.772,
                        -0.629 + 0.526 * cos(a) * r,
                        deck + 0.5 + 0.383 * r * sin(a) + 0.133 * cos(t * tau)
                    ];
                };
                sheet(trim, 12, 10, (t, s) => wash(hull(t, s * tau), s > 0.5 ? 0x704638 : 0xad6335));
                orb(0x305a65, 0, -0.627, deck + 0.801, 0.623, 0.28, 0.564);
                for (const s of sides)
                    line(
                        trim,
                        [-0.21 * w, -0.629 + 0.44 * s, deck + 0.42],
                        [-0.349 * w, -0.629 + 0.752 * s, deck + 0.624],
                        0.083,
                        0.031
                    );
            } else if (fine) {
                for (let i = 0; i < ribs; i++) {
                    const x = roof((i + 0.5) / ribs, 0)[0];
                    box(0x91704c, x, 0.463, deck, (0.317 * w) / ribs, 0.371, 0.207);
                }
            }
        },
        tideSpiral(kit, { h }, state: 'whole' | 'ruin' | 'lost' = 'whole') {
            const { quad, line, orb, cone, sheet, wash, mix, streak, sample, jitter, count, fine, phase } = kit;
            const intact = state === 'whole',
                lost = state === 'lost';
            const foot = lost ? 0.044 : 0.125;
            const stone = intact ? 0x315660 : 0x406367;
            const copper = intact ? 0xbf854f : 0x856847;
            const nacre = intact ? 0xd6c099 : 0x7d887a;
            const hand = jitter(110) > 0 ? 1 : -1;
            const stages = count(48, 3, 4);
            const turns = 1.072 + 0.218 * sample(92);
            const rise = 0.837 * h - foot;
            const angle = (t: number) => hand * tau * turns * t;
            const radius = (t: number) => 1.54 - t * 0.472 + 0.04 * sin(t * tau + phase) * sin(PI * t);
            // Both ways level out at the same transfer floors. Their outer
            // edges remain below the next flight even on squat surveys.
            const level = (t: number) => foot + rise * (t - (0.91 * sin(t * stages * tau)) / (tau * stages));
            const tread = (t: number, lane: number, dr = 0, dz = 0) =>
                polar(0, 0, level(t) + dz, radius(t) + dr, angle(t) + lane);
            // A fixed series of load-bearing ribs follows the sloping inner
            // wall. Every strut starts on a rib and ends below the deck.
            const columns = 8;
            const rib = (i: number, t: number) => {
                const a = (i * tau) / columns + phase;
                const r = Math.max(0.712, radius(t) - 0.389);
                return polar(0, 0, level(t) - 0.079, r, a + hand * 0.396 * t);
            };
            const deck = (
                n: number,
                at: (t: number, edge: number, z: number) => LandmarkPoint,
                ink: number,
                trim: number,
                ramp: boolean,
                closed = false
            ) => {
                const band = (t: number) => [at(t, -1, 0), at(t, 1, 0), at(t, 1, -0.081), at(t, -1, -0.081)];
                const first = band(0);
                let a = first;
                if (!closed) quad(stone, a[3], a[2], a[1], a[0]);
                for (let i = 1; i <= n; i++) {
                    const t = i / n,
                        u = (i - 1) / n;
                    const b = closed && i === n ? first : band(t);
                    const face = mix(ink, stone, 0.061 + 0.108 * sample(2021 + i));
                    quad(face, a[0], a[1], b[1], b[0]);
                    quad(stone, a[3], b[3], b[2], a[2]);
                    const landing = Math.abs(sin((t + u) * 0.5 * stages * PI)) < 0.323;
                    for (const side of sides) {
                        const e = side > 0 ? 1 : 0;
                        quad(i % 4 ? stone : trim, a[e], a[3 - e], b[3 - e], b[e]);
                        if (!intact) continue;
                        if (fine && (e || !ramp)) line(nacre, a[e], b[e], 0.012);
                        // Keep the landing mouths clear on both sides.
                        if (!ramp || (landing && (!e || i === 1))) continue;
                        const tip = at(t, side, 0.066);
                        line(trim, at(u, side, 0.066), tip, 0.012);
                        if (i % 2 === 0) line(copper, b[e], tip, 0.015);
                    }
                    if (fine && ramp && i % 4 === 1) line(trim, b[0], b[1], 0.006);
                    a = b;
                }
                if (!closed) quad(stone, a[0], a[1], a[2], a[3]);
            };
            // The apron and its padstones have the same bearing throughout
            // the survey, including the last fragments under the sand.
            const apron = (t: number, side: number, z: number) => polar(0, 0, foot + z, 1.535 + 0.243 * side, t * tau);
            if (intact) deck(fine ? 72 : 36, apron, 0x71988d, copper, false, true);
            for (let i = 0; i < 12; i++) {
                const a = (i * tau) / 12;
                if (lost && sample(i + 410) < 0.375) continue;
                const r = 1.49 + 0.018 * jitter(i + 6);
                const p = polar(0, 0, -0.169, r, a);
                cone(stone, ...p, 0.193, 0.169 + foot * 0.87, 0.163, 7);
                if (!intact && sample(440 + i) > (lost ? 0.457 : 0.21)) {
                    const run = 0.558 + 0.439 * sample(i + 13);
                    deck(fine ? 6 : 3, (t, e, z) => apron((i + t * run) / 12, e, z), 0x627778, stone, false);
                    const q = apron((i + run) / 12, 0, -0.06);
                    kit.rock(0x627569, ...q, 0.164, 0.08 + 0.089 * sample(i + 5), 0.047);
                }
                if (intact && i % 3 !== 0) {
                    const at = (da: number, z: number) => polar(0, 0, z, 1.749, a + da);
                    line(0x426e71, at(-0.116, -0.126), at(0, foot + 0.086), 0.056, 0.032);
                    line(copper, at(0, foot + 0.086), at(0.116, -0.126), 0.037, 0.054);
                    if (fine) orb(0xa9e7cc, ...at(0, foot + 0.095), 0.034);
                }
            }
            for (let i = 0; i < columns; i++) {
                const p = rib(i, 0);
                const toe = pt(p[0], p[1], -0.139);
                cone(stone, ...toe, 0.154, 0.161 + (lost ? 0.05 * sample(318 + i) : 0.077), 0.124, 7);
                if (lost) continue;
                const steps = intact ? stages : 1;
                for (let k = 0; k < steps; k++) {
                    const a = rib(i, k / stages),
                        b = rib(i, (k + 1) / stages);
                    cone(stone, ...a, 0.108, b[2] - a[2], 0.074, 7, 1, b[0] - a[0], b[1] - a[1]);
                    cone(copper, b[0], b[1], b[2] - 0.083, 0.095, 0.079, 0.12, 8);
                    if (fine && intact) {
                        const x = 0.091 * cos((i * tau) / columns + phase + (hand * 0.396 * k) / stages);
                        const y = 0.091 * sin((i * tau) / columns + phase + (hand * 0.396 * k) / stages);
                        line(0x71b5a1, [a[0] + x, a[1] + y, a[2]], [b[0] + x, b[1] + y, b[2] - 0.06], 0.013);
                    }
                }
                if (!intact && i % 3 !== 0) {
                    const a = rib(i, 1 / stages),
                        b = rib(i, 1.375 / stages);
                    line(
                        stone,
                        a,
                        [b[0] + 0.118 * jitter(i + 90), b[1], a[2] + 0.191 * h * sample(i + 122)],
                        0.077,
                        0.048
                    );
                }
            }
            if (lost) return;
            // Half-turn refuges stand away from the through routes. A low
            // vaulted canopy and a pair of lamps mark each boarding bay.
            for (let k = 1; k <= (intact ? stages : 1); k++) {
                const t = k / stages;
                const edge = radius(t) - 0.193;
                const inner = 0.576 + 0.182 * (1 - t);
                // Widen each landing at the two mouths. The high end of a
                // narrowing spiral would otherwise meet the ring at one point.
                const land = (q: number, s: number, z: number) => {
                    const mouth = 0.081 * Math.abs(cos(q * tau)) ** 32;
                    return polar(0, 0, level(t) + z, s > 0 ? edge + mouth : inner, angle(t) + q * tau);
                };
                if (intact) deck(fine ? 56 : 24, land, 0x417e79, copper, false, true);
                else
                    for (const lane of [0, 0.5]) {
                        deck(16, (q, s, z) => land(lane + q * 0.364, s, z), 0x517369, copper, false);
                    }
                if (!intact) continue;
                for (const lane of [0, PI]) {
                    const a = angle(t) + lane + hand * 0.926;
                    const r = 0.5 * (inner + edge);
                    const shade = (u: number, s: number) =>
                        polar(
                            0,
                            0,
                            level(t) + 0.134 + 0.099 * sin(PI * s) + 0.028 * cos(PI * u),
                            r + 0.113 * cos(PI * s),
                            a + 0.442 * (u - 0.5)
                        );
                    for (const side of sides) {
                        const p = shade(side === 1 ? 0 : 1, 0);
                        const q = shade(side === 1 ? 0 : 1, 1);
                        for (const b of [p, q]) {
                            line(copper, [b[0], b[1], level(t)], b, 0.017, 0.012);
                        }
                        if (fine) orb(0xffe6aa, ...p, 0.026, 0.039);
                    }
                    sheet(k % 2 ? 0x986243 : 0x36847d, 6, 5, shade);
                    if (fine) kit.path(nacre, 0.012, 6, (q) => shade(q, 0.5));
                    if (k === stages) {
                        const head = polar(0, 0, h * (0.976 + 0.019 * jitter(lane ? 214 : 215)), r + 0.072, a);
                        line(copper, shade(0.5, 0.5), head, 0.028, 0.009);
                        orb(0xf5d78b, ...head, 0.036, 0.058);
                    }
                }
            }
            for (const lane of [0, PI]) {
                const end = intact ? 1 : (0.636 + 0.353 * sample(lane ? 480 : 481)) / stages;
                const n = stages * round(((fine ? 66 : 32) * end * turns) / stages);
                const trim = lane ? 0x7ecabb : copper;
                deck(
                    n,
                    (q, edge, z) => tread(q * end, lane, edge * 0.193, z),
                    intact ? (lane ? 0x559684 : nacre) : 0x637770,
                    trim,
                    true
                );
                if (intact) {
                    // A covered courier follows the same pitch as its track.
                    const stop =
                        (count(lane ? 830 : 831, 0, stages - 1) + 0.47 + 0.083 * jitter(lane ? 177 : 178)) / stages;
                    const car = (t: number, s: number) => {
                        const r = sin(PI * t) ** 0.673;
                        return tread(
                            stop + 0.048 * (t - 0.5),
                            lane,
                            0.104 * r * cos(s * tau),
                            0.069 + 0.067 * r * sin(s * tau)
                        );
                    };
                    sheet(trim, 12, 10, (t, s) =>
                        wash(car(t, s), s >= 0.5 ? stone : t < 0.28 || t > 0.77 ? 0xd6a261 : lane ? 0x9e5c38 : 0x2c7982)
                    );
                    for (const t of [0.285, 0.71]) kit.path(nacre, 0.008, 5, (s) => car(t, 0.5 * s));
                } else {
                    for (const s of sides) {
                        const p = tread(end, lane, s * 0.149, -0.031);
                        line(copper, p, [p[0] + 0.117 * jitter(s + 35), p[1] + 0.073, p[2] - 0.194], 0.021, 0.012);
                    }
                }
                for (let i = 1; i <= n; i += fine ? 5 : 3) {
                    const t = (i / n) * end;
                    const u = max(0, t - 0.073);
                    const j = round(((angle(t) + lane - phase - hand * 0.396 * u) * columns) / tau);
                    const start = rib(j, u);
                    line(stone, start, tread(t, lane, 0.146, -0.059), 0.055, 0.037);
                    if (fine) line(copper, start, tread(t, lane, -0.101, -0.051), 0.025, 0.019);
                }
            }
            if (!intact) return;
            // Fine bands of foam trace the two currents from the keel into
            // a single open vortex, rolling back inside the mouth at the top.
            const funnel = (t: number, a: number, radial = 0): LandmarkPoint => {
                const waist = 0.142 + 0.263 * (1 - t) ** 4 + 0.392 * t ** 8;
                const swirl = a - hand * 10.36 * t + phase;
                const r = waist * (1 + 0.11 * sin(swirl * 2) + 0.065 * cos(3 * a + 16 * t)) + radial;
                const z = t * h * (0.931 + t ** 6 * (0.011 * cos(a * 3 - phase) + 0.016 * sin(2 * swirl)));
                return polar(0.037 * sin(11 * t + phase), 0.048 * cos(t * 7.1), z, r, a);
            };
            const rings = fine ? 48 : 22;
            sheet(0x167a86, rings, fine ? 26 : 13, (t, s) => {
                const a = s * tau;
                const glint = 0.16 + 0.35 * sin(2 * a - hand * 21 * t + phase) ** 6 + 0.323 * t ** 7;
                return wash(funnel(t, a), mix(0x0b586e, 0x69d9cc, glint));
            });
            const mouth = (t: number, a: number): LandmarkPoint => {
                const p = funnel(1, a);
                if (t === 0) return p;
                const twist = hand * 2.497 * t;
                const radius = 1 - 0.923 * t;
                return [
                    (p[0] * cos(twist) + p[1] * sin(twist)) * radius,
                    (p[1] * cos(twist) - p[0] * sin(twist)) * radius,
                    p[2] - h * (0.043 * t + 0.396 * t * t)
                ];
            };
            sheet(0x278a9f, fine ? 15 : 7, fine ? 26 : 13, (t, s) => {
                const glint = (1 - t) ** 2 * (0.66 + 0.241 * cos(3 * tau * s + phase + t * 5));
                return wash(mouth(t, s * tau), mix(0x093e56, 0xb6f5dc, glint));
            });
            for (let i = 0; i < 8; i++) {
                const a = (i * tau) / 8 + phase;
                const end = 0.476 + 0.369 * sample(711 + i);
                streak(i % 2 ? 0x7ce1d8 : 0xc2fff1, 0.024, (t) => {
                    const q = t * end,
                        p = mouth(q, a + hand * t * 0.355);
                    return pt(p[0] * 0.975, p[1] * 0.975, p[2] + 0.016);
                });
                const b = funnel(0.967 + 0.031 * sample(720 + i), a, 0.037);
                if (fine) orb(0xc7f5df, ...b, 0.012 + 0.018 * sample(721 + i));
            }
            for (const lane of [0, PI]) {
                const flow = (q: number, s: number) => {
                    const t = q * (0.979 - 0.022 * s);
                    const a = hand * (10.36 * t + 0.96 * s + 0.246 * sin(8 * t)) + lane - phase;
                    return funnel(t, a, 0.024 + (0.024 + 0.144 * sin(q * PI)) * sin(s * PI));
                };
                sheet(0x228f9b, rings, fine ? 7 : 3, (t, s) => {
                    const glint = 0.19 + 0.58 * s ** 2 + 0.132 * cos(16 * t + s * 3);
                    return wash(flow(t, s), mix(0x107b8d, 0xa4f8eb, glint));
                });
                const curls = fine ? 12 : 6;
                for (let i = 0; i < curls; i++) {
                    const t = (i + 0.097) / curls;
                    streak(i % 3 ? 0x96efd4 : foam, 0.022, (q) => {
                        const b = flow(t + (q * 0.803) / curls, 0.59);
                        return pt(b[0] * 1.049, b[1] * 1.049, b[2] + 0.002);
                    });
                    if (fine) {
                        const p = flow(t, 0.485);
                        orb(0xa3edd7, p[0] * 1.132, p[1] * 1.132, p[2], 0.014 + 0.013 * sample(i + 930));
                    }
                }
            }
        }
    } satisfies Record<string, LandmarkBuilder>;
})();
