// Each part is measured and placed independently by the town survey. Only
// joinery within a single structure shares one local origin and foundation.
type LandmarkAge = 'whole' | 'hurt' | 'unfinished' | 'ruin' | 'lost';
interface LandmarkLot {
    quay?: boolean;
    zone?: string;
    kind: LandmarkKind;
    x: number;
    y: number;
    w: number;
    d: number;
    h: number;
    angle: number;
    form: number;
    culture: string;
    role: string;
    variant: number;
}
type LandmarkTools = ReturnType<typeof LandmarkParts.components>;
type LandmarkMeasures = {
    role: string;
    w: number;
    d: number;
    h: number;
    v: number;
    roof: number;
    wall: number;
    east: boolean;
    desert: boolean;
};
type LandmarkBuilder = (kit: LandmarkTools, size: LandmarkMeasures) => void;
type LandmarkKind = keyof typeof LandmarkBuildings.catalogue;
const LandmarkBuildings = (() => {
    const { min, max, sin, cos, PI, floor, round } = Math,
        tau = PI * 2;
    const { polar } = LandmarkParts;
    const {
        stone,
        chalk,
        wood,
        red,
        teal,
        gold,
        dark,

        deep,
        foam,
        ember
    } = LandmarkParts.inks;
    function traditional(culture: string, variant: number) {
        const east = culture === 'east',
            desert = culture === 'mideast';
        const roof = (
            east
                ? [0x2d5962, 0x38445e, 0xb07a36]
                : desert
                  ? [0xb47b4d, 0x487b71, 0x994e31]
                  : [0xa73c24, 0x644440, 0x295360]
        )[variant % 3];
        return { roof, wall: east ? 0xf2d9b1 : desert ? 0xebcb95 : 0xe4c393, east, desert };
    }
    // Concentric limestone courses align the voting galleries and the speaker's dais.
    // In ruins the same paving fails in sectors, leaving the original centre legible.
    function forum({ fine, sample, quad }: LandmarkTools, { v }: LandmarkMeasures, age: LandmarkAge = 'whole') {
        const sectors = v * (fine ? 4 : 2);
        const edges = fine ? [0.012, 0.68, 1.01, 1.075, 1.29, 1.35, 1.81, 1.91, 2] : [0.012, 1.01, 1.23, 1.81, 2];
        const worn = age === 'ruin' || age === 'lost';
        for (let i = 0; i < sectors; i++) {
            const a = (i / sectors - 0.25) * tau,
                b = a + tau / sectors;
            const gap = sample(76 + Math.floor(i / 3));
            for (let j = 1; j < edges.length; j++) {
                const k = 281 + j * 73 + i;
                if (worn && gap + sample(k) < (age === 'lost' ? 1.37 : 0.71)) continue;
                const r = edges[j - 1],
                    s = edges[j];
                const z = 0.004 + 0.0008 * sample(k + 4);
                const pt = (radius: number, angle: number) => polar(0, 0, z, radius, angle);
                const stone = sample(k) < 0.42 ? 0xc6b494 : 0xd6c6a9;
                const ink = s - r < 0.12 ? (i % 2 ? 0x80664a : 0x987857) : j === 2 && i % 4 === 0 ? 0xac7753 : stone;
                quad(worn ? (sample(k + 1) < 0.5 ? 0xac9c78 : 0xa4976d) : ink, pt(r, a), pt(s, a), pt(s, b), pt(r, b));
            }
        }
    }
    const catalogue = {
        forum,
        vestige: LandmarkRuins.vestige,
        ...LandmarkDepths,
        ...LandmarkSeaCourts,
        ...LandmarkHalls,
        ...LandmarkDocks,
        ...LandmarkArcana,
        depot({ box, hall, column, eaves, line, cargo, rail, fine }, { w, d, h, roof, wall, desert, v }) {
            const dock = h * 0.144,
                top = h * 0.86;
            box(stone, 0, 0, -0.13, w * 0.94, d * 0.954, dock + 0.13, 0, 0.95);
            box(chalk, 0, 0, dock - 0.104, w * 0.94, d * 0.965, 0.121);
            const front = d * 0.286;
            const bays = max(2, min(7, round(w / 1.44)));
            if (!desert) hall(0, -d * 0.074, dock, w * 0.793, d * 0.639, (top - dock) * 0.844, roof, wall, bays);
            else {
                box(wall, 0, -d * 0.06, dock, w * 0.878, d * 0.732, top - dock);
                box(roof, 0, -d * 0.06, top, w * 0.92, d * 0.807, h * 0.079);
                for (let i = 0; i < 2 * bays; i++)
                    box(
                        wall,
                        ((i + 0.5) / 2 / bays - 0.5) * w * 0.91,
                        d * 0.31,
                        top + h * 0.078,
                        (w * 0.28) / bays,
                        0.15,
                        h * 0.077
                    );
            }
            if (!fine) return;
            for (let i = 0; i <= bays; i++) {
                const x = w * 0.79 * (i / bays - 0.5);
                column(x, d * 0.426, dock, 0.054, (top - dock) * 0.613, wood);
                if (i < bays) {
                    if (desert) box(wood, x + (w * 0.38) / bays, d * 0.317, dock, (w * 0.392) / bays, 0.08, h * 0.419);
                    if (i % 2 === v % 2)
                        cargo(
                            x + (w * 0.39) / bays,
                            d * 0.39,
                            dock + 0.025,
                            min(d * 0.13, (w * 0.53) / bays, 0.494),
                            i === 1
                        );
                }
            }
            eaves(0, d * 0.367, dock + (top - dock) * 0.612, w * 0.914, d * 0.272, 0.242, roof, 0.94);
            for (const s of [-1, 1]) {
                const x = s * w * 0.416;
                line(wood, [x, front, dock + (top - dock) * 0.27], [x, d * 0.465, dock + (top - dock) * 0.59], 0.043);
                rail([x, -d * 0.33, dock], [x, front, dock], 0.38);
            }
        },
        silo({ box, cone, line, fine }, { w, d, h, roof, wall, v }) {
            const r = min(w, d) * 0.426,
                n = v % 2 === 1 ? 8 : 12,
                cap = h * 0.717;
            cone(stone, 0, 0, -0.19, r * 1.12, h * 0.19 + 0.19, r, n);
            cone(wall, 0, 0, 0.18 * h, r, 0.56 * h, r * 0.94, n);
            cone(wood, 0, 0, cap - 0.092, r, 0.21, r * 1.07, n);
            cone(roof, 0, 0, cap + 0.108, r * 1.16, h * 0.222, r * 0.174, n);
            cone(gold, 0, 0, cap + h * 0.218, 0.16 * r, 0.063 * h, 0.063 * r, 8);
            if (!fine) return;
            for (let i = 0; i < n; i++) {
                const a = (tau * (i + 0.5)) / n;
                line(wood, polar(0, 0, 0.172 * h, 0.99 * r, a), polar(0, 0, cap, 0.94 * r, a), r * 0.034);
                line(v % 2 ? 0xb77a36 : 0xb69161, polar(0, 0, cap + 0.104, r * 1.165, a), [0, 0, h * 0.983], r * 0.018);
                const [x, y] = polar(0, 0, 0, 0.956 * r, a - PI / n);
                box(dark, x, y, cap - 0.15 * h, 0.19 * r, 0.065 * r, h * 0.079, a + PI * 0.5);
            }
            for (const z of [0.19 * h, 0.38 * h, 0.526 * h])
                cone(wood, 0, 0, z, r * (1.03 - (0.096 * z) / h), 0.079, r * (1.03 - (0.096 * z) / h), n);
            box(wood, 0, r * 0.981, 0.178 * h, r * 0.66, 0.191, 0.26 * h);
            box(dark, 0, r * 1.04, 0.176 * h, r * 0.41, 0.067, 0.232 * h);
            for (const s of [-1, 1])
                line(wood, [s * r * 0.24, r * 1.08, 0.04], [s * r * 0.24, r * 0.991, 0.23 * h], 0.058);
            for (let j = 0; j < 5; j++) box(wood, 0, r * (1.08 - 0.015 * j), j * 0.038 * h, 0.52 * r, 0.13, 0.044);
        },
        keep({ box, eaves, rail, column, flag, cone, fine }, { w, d, h, roof, wall, east, desert, v }) {
            const levels = 3 + (v % 2);
            const rise = (0.744 * h) / levels;
            box(0x8a7057, 0, 0, -0.23, w * 0.962, d * 0.964, h * 0.158 + 0.23, 0, 0.875);
            for (let i = 0; i < levels; i++) {
                const z = h * 0.15 + i * rise,
                    r = 1 - i * 0.126;
                const b = w * r,
                    depth = d * r;
                box(i === levels - 1 ? 0xe6ae65 : wall, 0, 0, z, 0.693 * b, 0.671 * depth, rise);
                if (fine) {
                    for (const s of [-1, 1]) {
                        for (let k = -1; k <= 1; k++) {
                            box(dark, k * b * 0.18, s * depth * 0.339, z + rise * 0.31, b * 0.094, 0.084, rise * 0.404);
                            box(
                                wood,
                                s * b * 0.352,
                                k * depth * 0.181,
                                z + rise * 0.321,
                                0.108,
                                depth * 0.092,
                                rise * 0.352
                            );
                        }
                        for (const t of [-1, 1]) column(s * b * 0.34, t * depth * 0.341, z, 0.075, rise * 0.88, wood);
                        rail([s * b * 0.405, -depth * 0.388, z + 0.08], [s * b * 0.405, depth * 0.388, z + 0.08], 0.34);
                        rail([-0.38 * b, s * depth * 0.397, z + 0.08], [0.38 * b, s * depth * 0.397, z + 0.08], 0.34);
                    }
                }
                box(stone, 0, 0, z, b * 0.88, depth * 0.881, 0.141);
                if (desert) box(roof, 0, 0, z + rise * 0.85, 0.91 * b, 0.899 * depth, rise * 0.158);
                else
                    eaves(
                        0,
                        0,
                        z + rise * 0.802,
                        b * 0.986,
                        depth * 0.987,
                        rise * (i === levels - 1 ? 0.66 : 0.27),
                        east && i === levels - 1 ? gold : roof,
                        i === levels - 1 ? 0.24 : 0.712
                    );
            }
            if (desert) cone(teal, 0, 0, 0.882 * h, 0.246 * w, 0.173 * h, 0.066 * w, 10, d / w);
            flag(0, 0, h * 0.924, h * 0.305, v % 2 ? red : gold);
        },
        gatehouse({ box, hall, column, vault, line, flag, fine }, { w, d, h, roof, wall }) {
            const clear = w * 0.191,
                spring = h * 0.315;
            for (const s of [-1, 1]) {
                const x = s * w * 0.32;
                box(0xaa8562, x, 0, -0.119, w * 0.254, d * 0.724, h * 0.58 + 0.119);
                box(wall, x, 0, h * 0.314, w * 0.294, d * 0.81, h * 0.255);
                if (fine) for (const f of [-1, 1]) column(x + f * w * 0.093, d * 0.395, 0, 0.077, h * 0.56, wood);
            }
            vault(0, 0, spring, clear, h * 0.164, h * 0.115, d * 0.71);
            box(wall, 0, 0, h * 0.512, w * 0.895, d * 0.76, h * 0.069);
            hall(0, 0, h * 0.571, w * 0.736, d * 0.694, h * 0.243, roof, wall, 5);
            if (fine) {
                box(0x503e30, 0, d * 0.401, h * 0.547, w * 0.293, 0.069, h * 0.13);
                for (let i = -1; i <= 1; i++)
                    box(gold, i * w * 0.073, d * 0.441, h * 0.572, w * 0.037, 0.041, 0.078 * h);
                for (const s of [-1, 1]) {
                    flag(s * w * 0.397, -d * 0.311, h * 0.589, h * 0.479);
                    line(gold, [s * w * 0.441, d * 0.391, h * 0.419], [s * w * 0.197, d * 0.391, h * 0.419], 0.042);
                }
            }
        },
        avenue({ box, line, fine }, { w, d, v }) {
            box(v % 2 ? 0xc3a17b : 0xd7b88a, 0, 0, -0.03, w, d, 0.076);
            if (fine)
                for (const s of [-1, 1])
                    line(chalk, [s * w * 0.43, -d * 0.496, 0.046], [s * w * 0.43, d * 0.496, 0.046], 0.033);
        },
        tent({ cone, flag, box, line, quad, fine, phase }, { w, d, h, v }) {
            const chief = v >= 5,
                hue = [red, teal, 0x944229, 0x556496, 0x8a4538][v % 5];
            const r = min(w, d) * 0.407,
                spring = h * 0.45;
            const poles = fine ? 16 : 8;
            const roof = chief ? 0xffcf7c : 0xfff2cd;
            cone(0x8d6c51, 0, 0, -0.134, r, 0.152, r, poles);
            cone(chief ? 0x9d3d26 : 0xf1d8a8, 0, 0, 0.017, r * 0.936, spring, r * 0.86, poles);
            cone(hue, 0, 0, spring * 0.79, r * 0.907, h * 0.093, r * 0.869, poles);
            const skin = (i: number, z: number, k: number) => polar(0, 0, z, r * k, (i * tau) / poles);
            for (let i = 0; i < poles; i++) {
                const a = skin(i, spring, 1.048),
                    b = skin(i + 1, spring, 1.048);
                const c = skin(i, h * 0.641, 0.431),
                    e = skin(i + 1, h * 0.641, 0.431);
                quad(i % 2 === 0 ? roof : chief ? 0xdd8a32 : 0xf2dab2, a, b, e, c);
                if (fine) {
                    line(wood, a, skin(i, 0.026, 1.176), 0.017);
                    line(chief ? red : 0xc1a582, a, c, 0.018);
                }
            }
            cone(hue, 0, 0, h * 0.637, 0.442 * r, h * 0.046, 0.41 * r, poles);
            cone(roof, 0, 0, h * 0.68, 0.439 * r, h * 0.214, 0.102 * r, poles);
            cone(gold, 0, 0, h * 0.891, 0.148 * r, h * 0.061, 0.031 * r, 7);
            if (chief) {
                // Festooned ridge and a ring of standards define the main
                // council pavilion even from the outskirts of the host city.
                cone(gold, 0, 0, h * 0.236, r * 0.931, h * 0.037, r * 0.93, poles);
                cone(gold, 0, 0, h * 0.613, r * 0.54, h * 0.042, r * 0.442, poles);
                for (let i = 0; i < poles; i += 2) {
                    const [x, y] = skin(i, 0, 1.16);
                    const tip: LandmarkPoint = [x, y, h * 0.731];
                    line(wood, [x, y, 0.01], tip, 0.033);
                    line(gold, tip, skin(i, h * 0.691, 0.409), 0.014);
                    cone(gold, x, y, h * 0.728, 0.064, h * 0.107, 0.004, 6);
                    if (fine) {
                        const [u, v] = skin(i + 1, 0, 1.164);
                        quad(i % 4 ? red : hue, tip, [u, v, h * 0.69], [u, v, h * 0.596], [x, y, h * 0.546]);
                        line(gold, [x, y, h * 0.548], [u, v, h * 0.596], 0.017);
                    }
                }
            }
            box(wood, 0, r * 0.905, 0, r * 0.72, 0.094, h * 0.352);
            box(dark, 0, r * 0.944, 0, r * 0.532, 0.064, h * 0.301);
            if (!fine) return;
            box(hue, 0, r * 1.055, 0.017, r * 0.693, r * 0.335, 0.048);
            box(gold, 0, r * 1.112, 0.074, r * 0.643, r * 0.044, 0.017);
            if (chief)
                for (const s of [-1, 1]) {
                    flag(s * r * 0.672, r * 0.697, 0, h * (0.736 + s * 0.102), hue);
                    box(gold, s * r * 0.387, r * 0.842, 0.068, 0.061, 0.104, h * 0.322);
                }
            line(0xbd8749, [0, 0, h * 0.911], [0, 0, h * 1.117], 0.042);
            quad(
                hue,
                [0, 0, h * 1.11],
                [r * 0.41, 0.14, h * 1.08 + 0.053 * sin(phase)],
                [r * 0.38, 0.12, h * 0.984],
                [0, 0, h * 1.028]
            );
        },
        standard({ cone, flag, line, box, fine, fabric, place }, { w, d, h, v }) {
            const r = min(w, d) * 0.402,
                ink = v % 2 ? red : teal;
            for (let i = 0; i < 4; i++)
                cone(
                    i % 2 ? stone : 0xc19d66,
                    0,
                    0,
                    i * 0.03 * h - 0.024,
                    r * (1 - i * 0.145),
                    0.031 * h + 0.024,
                    r * (1 - i * 0.151),
                    10
                );
            cone(wood, 0, 0, 0.123 * h, r * 0.174, h * 0.729, r * 0.081, 8);
            flag(0, 0, h * 0.787, h * 0.23, ink);
            for (let j = 0; j < 3; j++) {
                const z = h * (0.457 + j * 0.177),
                    b = r * (1.071 - 0.18 * j);
                box(gold, 0, 0, z, b * 1.84, 0.14, 0.124);
                if (fine)
                    for (const s of [-1, 1]) {
                        fabric(
                            s * b * 0.621,
                            0.047,
                            z - 0.031,
                            b * 0.394,
                            min(h * 0.148, 1.8),
                            j === 0 ? ink : 0xeeb451,
                            gold
                        );
                        line(wood, [0, 0, z + h * 0.061], [s * b * 0.884, 0, z + 0.1], 0.017);
                    }
            }
            if (fine)
                for (let i = 0; i < 5; i++) {
                    const a = PI * 0.817 + i * 1.072;
                    line(wood, [0, 0, h * 0.681], polar(0, 0, 0.029, r * 1.13, a), 0.021);
                    const [x, y] = polar(0, 0, 0.03, r * 0.91, a);
                    place(x, y, 0, a, () => box(ink, 0, 0, 0, 0.23, 0.66, 0.144));
                }
        },
        paddock({ rail, horse, box, cone, sample, jitter, fine }, { w, d, h, v }) {
            const n = fine ? max(2, min(8, round(w / 1.43))) : 2;
            for (const s of [-1, 1]) {
                rail([-w * 0.485, s * d * 0.45, 0.022], [w * 0.485, s * d * 0.45, 0.022], 0.494);
                if (s === 1 || v === 0)
                    rail([w * 0.484 * s, -d * 0.45, 0.022], [w * 0.484 * s, d * 0.45, 0.022], 0.494);
            }
            box(wood, w * 0.123, -d * 0.324, 0, w * 0.604, 0.32, 0.196);
            box(0x96c3c3, w * 0.123, -d * 0.324, 0.194, w * 0.558, 0.237, 0.041);
            for (let i = 0; i < n; i++) {
                const x = w * ((i + 0.5) / n - 0.5) * 0.877;
                if (v !== 2)
                    horse(
                        x,
                        d * 0.128 * jitter(12 + i),
                        0.02,
                        min(h, 1.281),
                        jitter(42 + i) * 0.82,
                        [wood, 0xd5c39a, 0x592e1f, 0xb06e46][floor(sample(i + 97) * 4)],
                        i === 0 && v === 1
                    );
                else {
                    cone(0xca9940, x, 0, 0, 0.456, 0.647, 0.44, 7);
                    cone(0xe6b863, x, 0, 0.643, 0.478, 0.433, 0.128, 7);
                }
            }
        },
        stable({ box, eaves, column, horse, rail, fine, jitter }, { w, d, h, roof, wall, v }) {
            const bays = max(3, min(9, round(w / 1.489))),
                pitch = (w * 0.91) / bays;
            box(wall, 0, -0.22 * d, -0.08, w * 0.91, d * 0.41, h * 0.602 + 0.08);
            box(0x574432, 0, 0, 0, w * 0.906, 0.093, h * 0.576);
            eaves(0, -0.13 * d, h * 0.62, w * 0.994, d * 0.679, h * 0.352, roof, 0.942);
            box(wood, 0, d * 0.19, h * 0.54, w * 0.937, 0.112, h * 0.09);
            for (let i = 0; i <= bays; i++) {
                const x = pitch * (i - bays * 0.5);
                column(x, d * 0.19, 0, 0.07, h * 0.61, wood);
                if (!fine || i === bays) continue;
                box(wood, x, d * 0.231, 0, 0.074, d * 0.397, 0.62);
                rail([x + 0.032, d * 0.427, 0.041], [x + pitch - 0.032, d * 0.427, 0.041], 0.57);
                if ((i + v) % 3 !== 2)
                    horse(
                        x + pitch * 0.5,
                        d * 0.219,
                        0,
                        min(1.154, h * 0.401),
                        0.25 * jitter(82 + i),
                        i % 2 ? 0xdeca9c : 0x794330
                    );
            }
        },
        racecourse({ quad, box, line, horse, flag, fine, phase, count }, { w, d, h }) {
            const steps = fine ? 60 : 22,
                rx = w * 0.43,
                ry = d * 0.45;
            const track = (a: number, z: number, off: number) => polar(0, 0, z, rx + off, a, ry + off);
            for (let i = 0; i < steps; i++) {
                const a = (i * tau) / steps,
                    b = ((i + 1) * tau) / steps;
                quad(
                    i % 7 ? 0xcaa671 : 0xd3b47e,
                    track(a, 0.041, -0.405),
                    track(b, 0.041, -0.405),
                    track(b, 0.041, 0.14),
                    track(a, 0.041, 0.14)
                );
                if (i < steps * 0.22 || i > steps * 0.28) {
                    const p = track(a, 0.167, 0.143);
                    box(wood, p[0], p[1], 0, 0.033, 0.033, 0.181);
                    line(wood, p, track(b, 0.167, 0.143), 0.017);
                    if (fine) line(wood, track(a, 0.09, 0.143), track(b, 0.09, 0.143), 0.009);
                }
            }
            const k = fine ? count(32, 17, 24) : 7;
            for (let j = 0; j < k; j++) {
                const a = phase + (j * tau) / k;
                const [x, y] = track(a, 0, j % 3 === 0 ? -0.273 : -0.112);
                horse(x, y, 0.052, 0.178, a + PI / 2, j % 5 === 1 ? chalk : 0x75412b, j % 3 === 1);
            }
            for (const s of [-1, 1]) {
                flag(s * w * 0.298, 0, 0, h * 0.881, s === 1 ? red : teal);
                if (fine)
                    for (let j = 0; j < 3; j++)
                        box(s > 0 ? red : teal, s * 0.209, (j - 1) * d * 0.182, 0, 0.15, 0.057, 0.124);
            }
        },
        gallery({ box, column, vault, eaves, rail, fine, flag, stairs, fabric }, { w, d, h, roof, wall, v, east }) {
            const z = 0.125 * h,
                rise = h * 0.472,
                stages = v >= 3 ? 2 : 1;
            const bays = max(2, min(8, round(w / 1.91))),
                stride = (w * 0.91) / bays;
            box(0xa38768, 0, -0.052 * d, -0.12, w * 0.956, d * 0.817, z + 0.12, 0, 0.96);
            stairs(0, d * 0.34, 0, w * 0.602, d * 0.152, z, fine ? 5 : 2);
            for (let level = 0; level < stages; level++) {
                const depth = (rise + h * 0.113) / stages,
                    Z = z + level * depth;
                box(chalk, 0, -d * 0.052, Z, w * 0.958, d * 0.816, 0.073);
                box(wall, 0, -d * 0.372, Z, w * 0.913, 0.201, depth);
                for (let i = 0; i <= bays; i++) {
                    const x = (i - 0.5 * bays) * stride;
                    column(x, d * 0.244, Z, min(stride * 0.073, 0.119), depth, east ? red : chalk);
                    if (i === bays) continue;
                    if (!east && fine)
                        vault(
                            x + 0.5 * stride,
                            d * 0.244,
                            Z + 0.65 * depth,
                            stride * 0.409,
                            depth * 0.281,
                            0.072,
                            0.167,
                            wall
                        );
                    if (!fine) continue;
                    box(dark, x + 0.5 * stride, -d * 0.342, Z + 0.07, stride * 0.486, 0.138, depth * 0.738);
                    if (v >= 2 && i % 2 === 0)
                        fabric(
                            x + 0.5 * stride,
                            d * 0.116,
                            Z + depth * 0.919,
                            stride * 0.478,
                            depth * 0.683,
                            i % 3 ? red : teal,
                            gold
                        );
                }
                box(wood, 0, -d * 0.038, Z + 0.964 * depth, w * 0.944, d * 0.788, 0.103);
                if (level && fine)
                    rail([-w * 0.467, d * 0.338, Z + 0.069], [w * 0.467, d * 0.338, Z + 0.069], depth * 0.334);
            }
            eaves(0, -d * 0.04, h * 0.704, w * 0.984, d * 0.893, h * 0.277, roof, east ? 0.722 : 0.96);
            if (v === 4 && fine)
                for (const s of [-1, 1]) flag(w * 0.342 * s, d * 0.264, h * 0.686, h * 0.603, s > 0 ? teal : red);
        },
        tribunal({ box, stairs, column, vault, cone, line, flag, fine, rail, eaves }, { w, d, h, v, roof, wall }) {
            const z = 0.217 * h;
            box(stone, 0, -0.101 * d, -0.214, w * 0.96, d * 0.749, z + 0.214, 0, 0.925);
            box(chalk, 0, -0.104 * d, z - 0.08, w * 0.949, d * 0.742, 0.126);
            stairs(0, d * 0.268, 0, w * 0.77, d * 0.22, z, fine ? 9 : 3);
            box(wall, 0, -0.26 * d, z, 0.799 * w, 0.283 * d, 0.44 * h);
            const bays = v % 2 ? 6 : 4;
            const pitch = (w * 0.78) / bays;
            for (let i = 0; i <= bays; i++) {
                const x = (i - bays * 0.5) * pitch;
                column(x, d * 0.179, z, (0.066 * w) / bays + 0.069, h * 0.48, chalk);
                if (i < bays && fine)
                    vault(x + 0.5 * pitch, d * 0.181, z + h * 0.345, pitch * 0.398, h * 0.113, 0.061, 0.12, wall);
            }
            if (fine) {
                for (const s of [-1, 1]) {
                    rail([s * w * 0.431, -0.368 * d, z], [s * w * 0.431, 0.221 * d, z], 0.336);
                    flag(s * w * 0.414, d * 0.097, z + h * 0.451, h * 0.435, s > 0 ? teal : red);
                    line(gold, [s * w * 0.399, d * 0.227, z + 0.413 * h], [0, d * 0.227, z + 0.507 * h], 0.049);
                }
                box(wood, 0, 0.027 * d, z, 0.32 * w, d * 0.143, 0.153 * h);
                box(red, 0, 0.057 * d, z + 0.14 * h, 0.38 * w, 0.152 * d, 0.052 * h);
            }
            box(stone, 0, -0.101 * d, h * 0.683, w * 0.893, 0.673 * d, 0.078 * h);
            eaves(0, -0.096 * d, h * 0.751, w * 0.978, 0.773 * d, 0.213 * h, roof, 0.824);
            cone(gold, 0, 0, h * 0.934, 0.168, 0.168 * h, 0.074, 6);
        },
        stele({ box, cone, line, fine, orb }, { w, d, h, v }) {
            const r = min(w, d) * 0.299;
            const ink = v === 3 ? 0x66796b : v === 1 ? 0xa86d41 : stone;
            for (let i = 0; i < 3; i++)
                box(
                    i % 2 ? chalk : stone,
                    0,
                    0,
                    0.037 * h * i - 0.066,
                    w * (0.949 - 0.11 * i),
                    d * (0.94 - 0.171 * i),
                    0.042 * h + 0.069
                );
            box(ink, 0, 0, h * 0.108, r * 1.721, r * 1.293, h * 0.736, 0, 0.726);
            cone(ink, 0, 0, h * 0.838, r * 0.901, h * 0.154, 0.04, 4, 0.79);
            box(0x714f36, 0, 0, h * 0.76, r * 1.47, r * 1.16, h * 0.052);
            if (fine) {
                orb(gold, 0, r * 0.555, h * 0.651, 0.307 * r, 0.299 * r, 0.422);
                for (let j = 0; j < 5; j++) {
                    const y = r * (0.627 - j * 0.011);
                    line(
                        0x78583e,
                        [-r * 0.408, y, h * (0.244 + 0.051 * j)],
                        [r * (j % 3 === 1 ? 0.172 : 0.408), y, h * (0.244 + 0.051 * j)],
                        0.023
                    );
                }
            }
        },
        pool({ box, orb, cone, quad, fine }, { w, d, h, v }) {
            const z = min(0.214, h * 0.344);
            box(stone, 0, 0, -0.21, w, d, z + 0.212);
            box(v === 1 ? deep : 0x328480, 0, 0, z + 0.011, w * 0.926, d * 0.893, 0.017);
            for (const s of [-1, 1]) {
                box(0xf2dfb3, s * w * 0.471, 0, z, 0.054 * w, 0.997 * d, 0.093);
                box(0xf2dfb3, 0, s * d * 0.469, z, 0.962 * w, d * 0.057, 0.094);
            }
            if (v === 1) {
                cone(chalk, 0, 0, z, 0.499, h * 0.45, 0.32, 9);
                cone(gold, 0, 0, z + 0.436 * h, 0.243, h * 0.29, 0.053, 7);
                if (fine) orb(foam, 0, 0, h * 0.811, 0.129);
            }
            if (!fine) return;
            for (let i = 0; i < 7; i++) {
                const y = d * (i / 9 - 0.293);
                const x = w * 0.225 * cos(i * 2.44),
                    a = z + 0.042;
                quad(
                    0x9cd5ca,
                    [x, y, a],
                    [x + 0.171 * w, y + 0.005, a],
                    [x + 0.133 * w, y + 0.042, a],
                    [x - 0.029, y + 0.044, a]
                );
            }
        },
        garden({ box, cone, orb, line, fine, sample, jitter }, { w, d, h, v }) {
            const trees = min(8, max(2, round(w / 1.72)));
            const foliage = [0x638348, 0x4b7951, 0xa65032, 0xc1d9d4, 0xe49ca4, 0x629986][v % 6];
            const soil = [0x98a763, 0x77a358, 0xb18b50, 0xd4ded8, 0x8b953e, 0x717956][v % 6];
            box(0x96805e, 0, 0, -0.129, w * 0.98, d * 0.954, 0.206, 0, 0.967);
            for (const s of [-1, 1]) {
                box(soil, 0, s * 0.259 * d, 0.067, w * 0.94, d * 0.402, 0.066);
                for (let j = 0; j < trees; j++) {
                    const x = w * ((j + 0.5) / trees - 0.5) * 0.919,
                        y = d * s * (0.224 + 0.051 * jitter(j + 33 + s));
                    const rise = h * (0.719 + 0.252 * sample(19 + j + 4 * s)),
                        r = min(0.772, (0.35 * w) / trees, 0.177 * d);
                    line(wood, [x, y, 0.13], [x + r * 0.18, y, rise * 0.71], 0.073, 0.049);
                    if (v === 3 || v === 5) {
                        for (let q = 0; q < 3; q++)
                            cone(
                                q % 2 ? 0x739690 : foliage,
                                x,
                                y,
                                rise * (0.281 + q * 0.181),
                                r * (1.09 - 0.17 * q),
                                rise * 0.389,
                                0.029,
                                7
                            );
                    } else {
                        orb(foliage, x, y, rise * 0.717, r, 0.327 * rise);
                        if (fine)
                            for (let t = 0; t < 3; t++) {
                                const a = t * 2.04 + sample(j) * 2;
                                orb(
                                    t === 2 ? 0xf1c069 : foliage,
                                    x + r * 0.685 * cos(a),
                                    y + r * 0.757 * sin(a),
                                    rise * (0.679 + 0.074 * t),
                                    0.51 * r,
                                    0.176 * rise
                                );
                            }
                    }
                }
            }
        },
        kiln({ box, cone, line, vault, vessel, orb, sample, fine }, { w, d, h, v }) {
            const paint = [0xb44e32, 0xac5839, 0x904335, 0xa66b41][v % 4];
            const base = 0.073 * h,
                stoke = h * 0.218,
                throat = 0.49 * h,
                r = min(w, d) * 0.328;
            const open = v % 3 !== 1;
            box(0x8d5a37, 0, 0, -0.126, w * 0.923, d * 0.941, base + 0.136, 0, 0.912);
            cone(paint, 0, -d * 0.031, base, r * 1.18, stoke, r * 1.056, 12);
            cone(paint, 0, -d * 0.031, base + stoke, r * 1.068, throat - base - stoke, r * 0.586, 12);
            cone(0x794037, 0, -d * 0.031, throat, r * 0.61, h * 0.432, r * 0.378, 11);
            for (const z of [0.491, 0.822, 0.924]) {
                const t = r * (0.997 - 0.643 * z);
                cone(0x673f35, 0, -d * 0.031, h * z, t, 0.044 * h, t * 0.969, 11);
            }
            cone(dark, 0, -d * 0.031, h * 0.962, r * 0.304, 0.017 * h, r * 0.308, 11);
            if (open) cone(ember, 0, -d * 0.031, h * 0.978, r * 0.25, 0.005 * h, r * 0.247, 10);
            const front = r * 1.101 - d * 0.031;
            box(0x361f20, 0, front, base, r * 0.838, r * 0.376, stoke * 0.731);
            vault(
                0,
                front + 0.197 * r,
                base + stoke * 0.563,
                r * 0.421,
                stoke * 0.387,
                r * 0.112,
                0.143 * r,
                0xd39267,
                stone
            );
            if (!fine) return;
            if (open) {
                box(ember, 0, front + 0.195 * r, base, r * 0.73, 0.078, stoke * 0.443);
                for (let i = 0; i < 3; i++)
                    cone(
                        gold,
                        (i - 1) * r * 0.191,
                        front + 0.223 * r,
                        base,
                        r * 0.124,
                        stoke * (0.217 + 0.37 * sample(51 + i)),
                        0.018,
                        5
                    );
            }
            for (const s of [-1, 1]) {
                box(stone, s * 0.477 * r, front + r * 0.193, base, 0.157 * r, 0.154 * r, stoke * 0.571);
                for (let j = 0; j < 3; j++)
                    vessel(s * w * 0.389, (j - 1) * d * 0.159, base + 0.02, 0.192, j % 2 ? teal : 0xb4522c);
                line(wood, [r * 0.666 * s, r * 1.13, base], [r * 0.931 * s, 0, stoke + base], 0.066);
            }
            for (let j = 0; j < 3; j++) {
                cone(
                    0xefb565,
                    0,
                    -d * 0.031,
                    h * (0.562 + j * 0.108),
                    r * (0.602 - j * 0.065),
                    h * 0.014,
                    r * (0.598 - j * 0.065),
                    11
                );
                if (open) orb(0x743623, (j - 1) * 0.24, r * 0.451, h * 0.66, 0.048);
            }
        },
        rack({ box, vessel, rail, fine }, { w, d, h, roof, v }) {
            const bays = max(3, min(10, round(w / 0.71)));
            const rows = fine ? 3 : 1;
            for (let j = 0; j < rows; j++) {
                const z = (h * 0.758 * (j + 1)) / rows;
                box(wood, 0, -0.051 * d, z - 0.095, w * 0.965, d * 0.613, 0.11);
                for (let i = 0; i < bays; i++) {
                    const r = min((w * 0.298) / bays, (h * 0.282) / (rows * 1.8), 0.342);
                    vessel(
                        w * 0.918 * ((i + 0.5) / bays - 0.5),
                        d * 0.197,
                        z + 0.019,
                        r,
                        (i + v + j) % 3 ? roof : 0xffeda3
                    );
                }
            }
            for (let s of [-1, 1]) {
                for (let q of [-1, 1]) box(wood, s * w * 0.466, q * d * 0.319, 0, 0.138, 0.132, h * 0.837);
                if (fine) rail([s * w * 0.453, d * 0.352, 0], [s * w * 0.453, -d * 0.355, 0], 0.317);
            }
        },
        saltpan({ box, cone, quad, line, sample, fine }, { w, d, h, v }) {
            if (v === 5 || v === 6) {
                // Open race: no cross wall between the intake, header and lifting wheels.
                box(0x589c9b, 0, 0, -0.135, w, d, 0.196);
                for (const s of [-1, 1]) {
                    const [x, y, span] = v === 5 ? [s * w * 0.464, 0, d] : [-w * 0.464, s * d * 0.263, 0.473 * d];
                    box(0xcdb587, x, y, -0.186, w * 0.073, span, 0.411, 0, 0.783);
                }
                if (fine)
                    for (let i = -1; i <= 1; i++) {
                        const x = w * i * 0.219;
                        line(0xa0d7cf, [x, -0.32 * d, 0.061], [x, 0.31 * d, 0.068], 0.033);
                    }
                return;
            }
            const col = [0x358789, 0x71c4bf, 0xa1d7c3, 0xf2d8b5, 0xebeee4][v % 5],
                z = min(h * 0.162, 0.188);
            box(0xa6794e, 0, 0, -0.215, w, d, z + 0.23);
            box(col, 0, 0, z + 0.021, w * 0.948, d * 0.916, 0.026);
            for (const s of [-1, 1]) {
                box(0xf3dfab, s * w * 0.482, 0, z, w * 0.037, d, 0.112);
                box(0xf3dfab, 0, s * d * 0.473, z, w, d * 0.058, 0.132);
            }
            if (v >= 2) {
                const n = fine ? v : 1;
                for (let i = 0; i < n; i++) {
                    const x = w * ((i + 0.5) / n - 0.5) * 0.789,
                        y = d * (sample(15 + i) * 0.37 - 0.211);
                    const r = min((w * 0.29) / n, 0.251 * d);
                    cone(0xfaf5df, x, y, z + 0.051, r, min(h * 0.868, r * 1.379), r * 0.109, 6, 0.84);
                }
            }
            if (!fine) return;
            for (const s of [-1, 1]) {
                box(wood, s * 0.411, d * 0.438, z, 0.078, 0.088, 0.499);
                line(wood, [s * 0.411, d * 0.44, z + 0.458], [s * 0.15, d * 0.296, z + 0.062], 0.036);
            }
            box(wood, 0, d * 0.436, z + 0.346, 0.906, 0.104, 0.124);
            const a = z + 0.051;
            quad(
                0xf8e7ca,
                [-0.344 * w, 0.29 * d, a],
                [0.121 * w, 0.298 * d, a],
                [0.236 * w, 0.308 * d, a],
                [-0.232 * w, 0.321 * d, a]
            );
        },
        liftwheel({ box, wheel, line, rail, fine, flag }, { w, d, h, v }) {
            const r = min(w * 0.413, d * 0.699, h * 0.479),
                z = 0.913 * r;
            box(0x3c908e, 0, 0, -0.16, w * 0.928, d * 0.955, 0.188);
            for (const s of [-1, 1]) {
                const y = 0.308 * d * s;
                box(stone, 0, y, -0.146, w * 0.962, d * 0.218, 0.287);
                line(wood, [-w * 0.33, y, 0.07], [0, y, z + 0.172], 0.109);
                line(wood, [w * 0.33, y, 0.07], [0, y, z + 0.172], 0.109);
                box(wood, 0, y, 0, 0.211, 0.213, z + 0.192);
                if (fine) rail([-w * 0.471, y, 0.156], [w * 0.444, y, 0.156], 0.386);
            }
            line(0x65422a, [0, -d * 0.421, z], [0, d * 0.421, z], 0.136);
            wheel(0, 0, z, r, v === 2 ? red : wood);
            if (fine) flag(-0.42 * w, d * 0.366, 0.14, z * 0.865, teal);
        },
        mill({ cone, line, box, rail, wheel, fine, flag, place }, { w, d, h, v, roof, wall }) {
            const r = min(w * 0.213, d * 0.262);
            const deck = 0.388 * h,
                top = 0.703 * h;
            cone(stone, 0, 0, -0.14, r * 1.174, h * 0.194 + 0.14, r * 1.021, 10);
            cone(wall, 0, 0, h * 0.194, r * 1.031, top - h * 0.194, r * 0.683, 10);
            cone(wood, 0, 0, top - 0.068, r * 0.833, 0.173, r * 0.901, 10);
            cone(roof, 0, 0, top + 0.089, r * 0.992, h * 0.194, r * 0.271, 10);
            cone(wood, 0, 0, deck - 0.149, r * 1.318, 0.163, r * 1.306, 12);
            const axle = top + 0.075,
                reach = min(h * 0.353, w * 0.474);
            line(wood, [0, 0, axle], [0, r * 1.457, axle], r * 0.121);
            wheel(0, r * 1.387, axle, reach, wood, true);
            if (!fine) return;
            const walk = (a: number) => polar(0, 0, deck, r * 1.249, a);
            for (let j = 0; j < 12; j++) {
                const a = (j * tau) / 12;
                rail(walk(a), walk(a + tau / 12), 0.358);
                line(wood, polar(0, 0, deck - 0.533, r * 0.913, a), walk(a), 0.056);
                if (j % 2 === 0) {
                    const [x, y] = polar(0, 0, 0, r * 0.803, a);
                    place(x, y, deck + h * 0.101, a - PI * 0.5, () => box(dark, 0, 0, 0, r * 0.274, 0.112, h * 0.091));
                }
            }
            box(0x4f352d, 0, r * 0.976, 0, r * 0.499, r * 0.421, h * 0.196);
            if (v === 1) flag(0, 0, h * 0.867, h * 0.157, red);
        },
        press({ box, cone, line, vessel, fine, cargo }, { w, d, h, roof }) {
            box(stone, 0, 0, -0.148, w * 0.94, d * 0.916, h * 0.104 + 0.148, 0, 0.962);
            box(wood, 0, -0.029 * d, h * 0.104, w * 0.742, d * 0.661, h * 0.158);
            for (let j = 0; j < 4; j++)
                box(j % 2 ? 0xffecbd : 0xddb87f, 0, 0.098 * d, h * (0.262 + j * 0.021), w * 0.503, d * 0.41, h * 0.022);
            for (const s of [-1, 1]) {
                box(wood, s * w * 0.361, -d * 0.043, 0.094 * h, w * 0.099, d * 0.133, h * 0.745);
                line(0x8d4c30, [s * w * 0.361, -0.042 * d, 0.612 * h], [s * w * 0.361, 0.342 * d, h * 0.123], 0.079);
                line(0x834527, [s * w * 0.361, -0.042 * d, 0.663 * h], [s * w * 0.361, -0.361 * d, h * 0.124], 0.079);
                box(gold, s * w * 0.361, -d * 0.043, h * 0.603, w * 0.106, d * 0.14, 0.05 * h);
            }
            box(roof, 0, -d * 0.039, h * 0.715, w * 0.934, d * 0.241, 0.124 * h);
            box(0x53322a, 0, -0.04 * d, 0.376 * h, w * 0.621, d * 0.41, 0.119 * h);
            cone(wood, 0, -0.036 * d, h * 0.476, w * 0.048, h * 0.513, w * 0.043, 8);
            if (fine) {
                for (let i = 0; i < 7; i++)
                    cone(stone, 0, -0.036 * d, h * (0.517 + i * 0.031), w * 0.054, h * 0.014, w * 0.051, 9);
                box(wood, 0, -0.036 * d, h * 0.915, w * 0.708, 0.17, 0.147, 0.261);
                cargo(-0.297 * w, 0.353 * d, 0.112 * h, 0.491);
                vessel(w * 0.134, 0.341 * d, h * 0.111, 0.233, 0x3d5666);
                for (let j = 0; j < 4; j++)
                    box(0x45382d, (j - 1.5) * 0.079 * w, 0.137 * d, 0.348 * h, 0.042 * w, 0.127 * d, 0.015 * h);
            }
        },
        cloth({ box, line, cone, fabric, fine, sample, vessel, flag }, { w, d, h, v }) {
            const sheets = v === 6;
            const ink = [0x972b3c, 0x316092, 0xbc702f, 0x593b81, 0x167267, 0xcc414d];
            const n = sheets ? max(3, min(9, round(w / 1.19))) : 2 + (v % 2);
            for (let i = 0; i <= n; i++) {
                const x = w * (i / n - 0.5) * 0.892;
                const beam = 0.911 * h;
                box(wood, x, 0, -0.057, 0.129, 0.172, h + 0.057);
                cone(stone, x, 0, -0.042, 0.218, 0.32, 0.143, 6);
                for (const s of [-1, 1]) line(wood, [x, 0, beam * 0.64], [x, s * d * 0.464, 0.01], 0.034);
                if (i === n) continue;
                const pos = x + (0.446 * w) / n;
                const col = sheets ? (i % 2 ? 0xffefd1 : 0xd9c28f) : ink[(v + i) % ink.length];
                const len = beam * (0.562 + 0.391 * sample(i + 14));
                fabric(pos, 0, beam, (w * 0.791) / n, len, col, sheets ? 0xa88964 : gold);
                if (fine && !sheets) vessel(pos, -d * 0.298, 0.061, 0.279, col);
                if (fine && sheets)
                    for (let q = 0; q < 4; q++)
                        box(
                            0x76573d,
                            pos + (w * (q - 1.5) * 0.116) / n,
                            0.091,
                            beam - len * 0.691,
                            (0.02 * w) / n,
                            0.02,
                            len * 0.487
                        );
            }
            box(wood, 0, 0, h * 0.907, w * 0.984, 0.188, 0.134);
            if (!sheets && v === 1) flag(-w * 0.447, 0, h, 0.196 * h, teal);
        },
        vat({ cone, line, vessel, orb, ring, fine, phase }, { w, d, h, v }) {
            const r = min(w, d) * 0.387,
                rim = min(0.664 * h, r * 0.655);
            const col = [0x9c1f44, 0x2d568b, 0xda8841, 0x6a3c88, 0x19726b, 0xb34434][v % 6];
            cone(0x9b6144, 0, 0, -0.111, r, rim + 0.111, r * 0.914, 14);
            for (let i = 0; i < 2; i++)
                cone(
                    wood,
                    0,
                    0,
                    rim * (0.058 + 0.635 * i),
                    r * (1.03 - 0.064 * i),
                    rim * 0.112,
                    r * (1.026 - 0.062 * i),
                    14
                );
            cone(col, 0, 0, rim, r * 0.862, 0.025, r * 0.862, 14);
            ring(0xd89d5b, 0, 0, rim + 0.031, r * 0.886, 0.091);
            if (!fine) return;
            const a = phase;
            line(wood, [0, 0, rim], polar(0, 0, rim + r * 0.911, 0.932 * r, a), 0.05);
            for (let i = 0; i < 5; i++) {
                const [x, y] = polar(0, 0, rim + 0.04, r * 0.558, a + i * 0.19);
                orb(i < 2 ? 0xf0af8d : chalk, x, y, rim + 0.035, r * 0.068, r * 0.028);
            }
            vessel(-r * 0.854, r * 0.817, 0.064, 0.316, col);
        },
        stockyard({ cargo, rail, fine }, { w, d, v }) {
            const n = max(1, min(6, floor(w * 0.919)));
            for (let i = 0; i < n; i++) {
                const x = w * ((i + 0.5) / n - 0.5);
                const count = fine ? 3 : 1;
                for (let j = 0; j < count; j++)
                    cargo(
                        x,
                        d * ((j + 0.5) / count - 0.5),
                        0.06,
                        min((w * 0.86) / n, (d * 0.85) / count),
                        i % 2 === v % 2
                    );
            }
            if (fine) rail([-w * 0.49, -d * 0.46, 0.042], [w * 0.49, -d * 0.46, 0.042], 0.63);
        },
        procession({ column, flag, cone, fine }, { w, d, h, v }) {
            const n = max(2, min(fine ? 14 : 5, round(d / 1.36)));
            const r = min(w * 0.28, 0.242);
            for (let i = 0; i < n; i++) {
                const y = ((i + 0.5) / n - 0.5) * d;
                column(0, y, 0, r, h * 0.53, 0xb77743);
                if (i % 3 === v % 3) flag(0, y, h * 0.53, h * 0.432, v % 2 ? red : teal);
                else cone(gold, 0, y, h * 0.53, r * 1.52, r * 1.848, 0.07, 6);
            }
        }
    } satisfies Record<string, LandmarkBuilder>;
    function condition(now?: string, lost = false): LandmarkAge {
        if (lost || now === 'lost') return 'lost';
        if (now === 'ruin' || now === 'abandoned') return 'ruin';
        if (now === 'unfinished' || now === 'build') return 'unfinished';
        if (now === 'hurt' || now === 'breach') return 'hurt';
        return 'whole';
    }
    const { regrowth, remains, partial } = LandmarkRuins;
    function mesh(lot: LandmarkLot, fine: boolean, age: LandmarkAge = 'whole'): LandmarkFace[] {
        const { w, d, h, variant: v, culture, form, kind } = lot;
        const unit = min(w, d) / 4;
        const kit = LandmarkParts.components(kind, fine, form);
        const size = { role: lot.role, w: w / unit, d: d / unit, h: h / unit, v, ...traditional(culture, v) };
        if (kind === 'forum') forum(kit, size, age);
        else if (age === 'ruin' || age === 'lost') {
            if (kind === 'vestige') catalogue[kind](kit, size);
            else remains(kit, lot, size, age === 'lost');
            regrowth(kit, lot, size, age === 'lost');
        } else {
            catalogue[kind](kit, size);
            if ((age === 'hurt' || age === 'unfinished') && h > 0 && lot.role !== 'foundation')
                partial(kit, lot, size, age === 'unfinished');
        }
        const point = (p: LandmarkVertex) => LandmarkParts.move(p, p[0] * unit, p[1] * unit, p[2] * unit);
        return kit.mesh.map(([ink, a, b, c]) => [ink, point(a), point(b), point(c)]);
    }
    return { mesh, condition, catalogue };
})();
