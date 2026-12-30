// Lay out districts in metres. The entrance is local +Y on land and -Y
// at a berth. In a town each plot must be admitted by its own occupancy test.
interface LandmarkSurvey {
    w: number;
    d: number;
    h: number;
    culture: string;
    quay: boolean;
}
const LandmarkDistricts = (() => {
    const { max, min, round, sin, cos, PI, hypot } = Math;
    const plotSpan = 20.6;
    const tau = 2 * PI;
    const sides = [-1, 1];
    type Admit = (lot: LandmarkLot) => boolean;
    function parcel(form: number, w: number, d: number, h: number, culture: string, admit: Admit) {
        const { sample, jitter, count, phase } = LandmarkPlan.variation(form);
        const lots: LandmarkLot[] = [];
        const m = min(w, d);
        let slot = 0;
        const put = (
            kind: LandmarkKind,
            x: number,
            y: number,
            b: number,
            l: number,
            rise: number,
            angle = 0,
            variant = 0,
            role: string = kind
        ) => {
            const lot = {
                kind,
                x,
                y,
                w: b,
                d: l,
                h: rise,
                angle,
                variant,
                role,
                culture,
                form: LandmarkPlan.seed(form, kind + slot++)
            };
            if (b < 0.54 || l < 0.54 || !admit(lot)) return false;
            lots.push(lot);
            return true;
        };
        const plot = (
            kind: LandmarkKind,
            x: number,
            y: number,
            b: number,
            l: number,
            rise: number,
            angle = 0,
            variant = 0,
            role: string = kind
        ) => put(kind, x * w, y * d, b * w, l * d, rise * h, angle, variant, role);
        const walk = (x: number, y: number, b: number, l: number, v = 0) => plot('avenue', x, y, b, l, 0, 0, v, 'walk');
        return { form, lots, put, plot, walk, sample, jitter, count, phase, w, d, h, m, culture };
    }
    type Parcel = ReturnType<typeof parcel>;
    const designs: Record<string, (site: Parcel) => void> = {
        ...LandmarkUnderways,
        'arena-moot'({ put, plot, walk, m, w, d, h, count, sample, jitter }) {
            const clans = count(18, 3, 5),
                ox = w * 0.009 * jitter(17),
                oy = -d * 0.034;
            const style = count(2, 0, 4);
            const chiefSize = m * (0.207 + sample(91) * 0.051);
            put('tent', ox, oy - m * 0.253, chiefSize, chiefSize, h, 0, 5 + style, 'principal');
            put('standard', ox, oy, m * 0.127, m * 0.126, h, 0, style);
            const rows = m > 126 ? 3 : 2;
            for (let j = 0; j < rows; j++) {
                const gap = j === 0 ? 0.862 : 0.692 + 0.113 * sample(27);
                const radius = j === 0 ? 0.202 : rows === 2 ? 0.391 : j === 1 ? 0.313 : 0.403;
                const num = j === 0 ? count(32, 6, 9) : count(1 + j, 10 + 4 * j, 14 + 4 * j);
                for (let i = 0; i < num; i++) {
                    const key = j * 41 + i;
                    const a = PI * 0.5 + gap + ((tau - 2 * gap) * i) / (num - 1) + jitter(key + 27) * 0.031;
                    const r = radius + 0.007 * jitter(key + 303);
                    const x = ox + w * r * cos(a),
                        y = oy + d * r * sin(a);
                    const b =
                        min(m * (j === 0 ? 0.098 : 0.076), ((m * r * (tau - 2 * gap)) / num) * 0.725) *
                        (0.86 + 0.137 * sample(key + 207));
                    if (hypot(x - ox, y - oy + m * 0.253) < (chiefSize + b) * 0.748) continue;
                    put(
                        'tent',
                        x,
                        y,
                        b,
                        b,
                        min(0.443 * h, b * (0.491 + 0.205 * sample(174 + key))),
                        a + PI * 0.5,
                        Math.floor((i * clans) / num)
                    );
                }
            }
            for (const s of sides) {
                plot('paddock', s * 0.157, 0.407, 0.133, 0.117, 0.21, 0, 1);
                plot('procession', s * 0.062, 0.209, 0.024, 0.241, 0.571, 0, s > 0 ? 1 : 0);
                plot('paddock', s * 0.365, 0.414, 0.181, 0.106, 0.22, s * 0.031, 0);
            }
            walk(0, 0.276, 0.083, 0.427, 1);
        },
        'arena-horses'({ w, d, h, put, plot, count, sample, walk }) {
            const wings = count(41, 2, 4),
                team = count(2, 0, 2);
            const length = 0.631 / wings;
            plot(team === 1 ? 'tribunal' : 'keep', 0, -0.367, 0.267, 0.179, 1, 0, team, 'principal');
            plot('racecourse', 0, -0.012, 0.525 + 0.056 * sample(45), 0.417 + 0.074 * sample(46), 0.387);
            for (const s of sides) {
                plot('gatehouse', 0.243 * s, -0.383, 0.143, 0.112, 0.435, 0, team);
                for (let i = 0; i < wings; i++) {
                    const y = -0.294 + length * (i + 0.5);
                    put(
                        'stable',
                        s * (0.381 + 0.012 * sample(23 + i)) * w,
                        y * d,
                        length * d * 0.932,
                        0.169 * w,
                        0.304 * h,
                        s * PI * 0.5,
                        (team + i) % 3
                    );
                }
                plot('paddock', 0.404 * s, -0.391, 0.129, 0.119, 0.18, 0, s > 0 ? 2 : 0);
                plot('paddock', 0.307 * s, 0.405, 0.301, 0.113, 0.169, 0.056 * s, team);
                walk(s * 0.304, 0.013, 0.037, 0.728);
                walk(s * 0.251, 0.341, 0.411, 0.031, 1);
            }
            plot('gatehouse', 0, 0.331, 0.22, 0.109, 0.565, 0, team, 'foregate');
            walk(0, 0.394, 0.094, 0.213);
        },

        'monument-stepwell'({ m, w, d, h, put, plot, walk, count, sample }) {
            const court = count(14, 2, 4),
                side = m * (0.529 + 0.048 * sample(5));
            const front = side * 1.118;
            put('well', 0, -0.045 * d, side, front, h * 0.898, 0, 0, 'principal');
            const rise = 0.39 + 0.192 * sample(22);
            for (const s of sides) {
                const x = 0.321 * w + side * 0.117;
                for (let i = 0; i < court; i++) {
                    const y = (-0.331 + ((i + 0.5) * 0.571) / court) * d;
                    const b = (0.482 * w - x) * 1.64;
                    put(
                        i === 1 && court > 2 ? 'pool' : 'gallery',
                        x * s,
                        y,
                        (d * 0.533) / court,
                        b,
                        h * (i === 1 && court > 2 ? 0.135 : rise),
                        PI * 0.5 * s,
                        i % 2
                    );
                }
                plot('keep', s * 0.401, -0.406, 0.119, 0.128, 0.691, 0, 2);
                plot('garden', s * 0.299, 0.394, 0.319, 0.123, 0.272, 0, 5);
                walk(s * 0.285, 0.304, 0.389, 0.043);
            }
            plot('tribunal', 0, -0.434, 0.431, 0.096, 0.751, 0, 1);
            plot('gatehouse', 0, 0.337, 0.211, 0.101, 0.573, 0, 2, 'foregate');
            walk(0, 0.363, 0.118, 0.274);
        },
        'arena-crescent'({ plot, walk, count, sample }) {
            const arc = 0.671 + sample(13) * 0.05;
            plot('theatre', 0, -0.121, arc, 0.628, 1, 0, 1, 'principal');
            const n = count(2, 2, 4);
            for (const s of sides) {
                for (let i = 0; i < n; i++) {
                    const u = 0.54 / n;
                    plot('gallery', s * 0.422, -0.349 + (i + 0.5) * u, 0.097, 0.866 * u, 0.385, 0, (i + 1) % 3);
                }
                plot('stele', s * 0.407, -0.419, 0.068, 0.098, 0.511, 0, 1);
                plot('garden', s * 0.331, 0.384, 0.254, 0.135, 0.216, 0, 4);
                plot('gallery', s * 0.287, 0.25, 0.35, 0.086, 0.408, 0, 3);
                plot('procession', s * 0.098, 0.291, 0.021, 0.175, 0.388, 0, 0);
                walk(s * 0.293, 0.307, 0.363, 0.027, 1);
            }
            plot('gatehouse', 0, 0.276, 0.151, 0.109, 0.538, 0, 1, 'foregate');
            walk(0, 0.345, 0.118, 0.308);
        },
        'academy-senate'({ d, h, m, put, plot, walk, count, sample, jitter }) {
            const sidesN = count(12, 10, 15),
                gap = 0.592 + 0.25 * sample(11);
            const step = (tau - 2 * gap) / sidesN;
            const r = 0.352 * m;
            const cy = -d * 0.041;
            put('forum', 0, cy, m * 0.858, m * 0.858, 0.26, 0, sidesN, 'foundation');
            put('tribunal', 0, cy - 0.056 * m, 0.254 * m, 0.239 * m, h, 0, 2, 'principal');
            for (let i = 0; i < sidesN; i++) {
                const a = PI * 0.5 + gap + (i + 0.5) * step;
                const x = r * cos(a),
                    y = r * sin(a);
                const lead = i === Math.floor(sidesN / 2);
                const outer = r + 0.085 * m;
                put(
                    lead ? 'keep' : 'gallery',
                    x,
                    cy + y,
                    (r - m * 0.072) * step * 0.924,
                    m * 0.109,
                    h * (lead ? 0.773 : 0.41 + 0.065 * jitter(12 + i)),
                    a + PI * 0.5,
                    lead ? 1 : 3 + (i % 2)
                );
                if (i % 2 === 0)
                    put(
                        'stele',
                        outer * cos(a),
                        cy + outer * sin(a),
                        m * 0.021,
                        m * 0.023,
                        h * 0.299,
                        a + PI * 0.5,
                        i % 2
                    );
            }
            for (const s of sides) {
                const yards = count(22 + s, 2, 3);
                for (let i = 0; i < yards; i++)
                    plot('garden', 0.248 * s, 0.348 + (0.11 * i) / yards, 0.162, 0.085 / yards, 0.161, 0, (i + 1) % 3);
                plot('keep', 0.401 * s, 0.368, 0.106, 0.143, 0.526, 0, 1);
                put('procession', s * 0.085 * m, 0.153 * d, 0.028 * m, 0.237 * d, 0.33 * h, 0, s === 1 ? 1 : 2);
            }
            plot('gatehouse', 0, 0.346, 0.221, 0.081, 0.47, 0, 1, 'foregate');
            walk(0, 0.233, 0.116, 0.529);
        },
        'tomb-longboat'({ w, d, h, m, put, plot, walk, count, sample, jitter }) {
            const aspect = 0.544 + 0.093 * sample(1);
            plot('tumulus', 0, -0.063, aspect, 0.543, 1, 0, 2, 'principal');
            for (const s of sides) {
                const n = count(3 + s, 6, 9);
                for (let i = 0; i < n; i++) {
                    const a = i / (n - 1);
                    const x = w * s * (0.382 + 0.037 * sin(a * PI) + 0.017 * jitter(92 + i + s));
                    const y = d * (-0.338 + a * 0.563);
                    const u = min(m * 0.079, (0.53 * d) / n);
                    put('stele', x, y, u, u, (0.318 + 0.326 * sample(17 + i + s)) * h, s * PI * 0.5, 3);
                }
                plot('gallery', s * 0.168, -0.441, 0.309, 0.072, 0.342, 0, 1);
                plot('garden', 0.332 * s, 0.377, 0.276, 0.124, 0.249, 0, 5);
                plot('stele', 0.126 * s, 0.298, 0.068, 0.079, 0.649, 0, 1);
            }
            plot('gatehouse', 0, 0.318, 0.161, 0.101, 0.474, 0, 0, 'foregate');
            walk(0, 0.354, 0.121, 0.289);
            walk(0, -0.352, 0.693, 0.031);
        },
        'magic-stardial'({ d, h, m, put, plot, walk, sample, count }) {
            const ring = count(9, 7, 11),
                o = 0.447 + 0.039 * sample(18);
            put('orrery', 0, -d * 0.042, o * m, o * m, h, 0, 2, 'principal');
            for (let i = 0; i < ring; i++) {
                const a = 2.411 + (i * 4.603) / (ring - 1);
                const t = (i + 1) % 3;
                const wide = min(0.128 * m, (0.369 * m * 4.27) / ring);
                put(
                    t === 0 ? 'keep' : 'stele',
                    m * 0.392 * cos(a),
                    m * 0.398 * sin(a) - 0.041 * d,
                    wide * 0.696,
                    wide * 0.631,
                    h * (0.233 + 0.171 * sample(7 + i)),
                    a + PI * 0.5,
                    t
                );
            }
            for (const s of sides) {
                plot('gallery', s * 0.331, 0.411, 0.277, 0.101, 0.234, 0, 3);
                plot('pool', s * 0.137, 0.408, 0.065, 0.105, 0.092, 0, 1);
            }
            plot('gatehouse', 0, 0.327, 0.149, 0.109, 0.252, 0, 1, 'foregate');
            walk(0, 0.372, 0.101, 0.255);
        },

        'market-kilns'({ plot, walk, put, w, d, h, sample, jitter, count }) {
            const rows = count(28, 3, 5);
            const stride = 0.613 / rows,
                fires = count(12, 0, 2);
            const lean = jitter(11) * 0.008;
            plot('kiln', 0, -0.351, 0.188, 0.223, 1, 0, fires, 'principal');
            for (const s of sides) {
                const size = min(w * 0.124, d * stride * 0.701);
                for (let i = 0; i < rows; i++) {
                    const y = -0.207 + (i + 0.5) * stride;
                    const variant = count(i + 73 + s, 0, 3);
                    const tx = (0.191 + lean * (i - rows * 0.5)) * s;
                    put(
                        'kiln',
                        w * tx,
                        y * d,
                        size,
                        size,
                        h * (0.81 - (0.296 * i) / rows + 0.073 * jitter(81 + i + s)),
                        s * (0.3 + 0.329 * sample(i + 33)),
                        variant
                    );
                    plot(
                        i % 2 ? 'rack' : 'depot',
                        s * 0.376,
                        y,
                        0.162,
                        stride * 0.796,
                        i % 2 ? 0.183 : 0.346,
                        0,
                        variant
                    );
                    walk(s * 0.278, y + stride * 0.448, 0.402, 0.021, 1);
                }
                plot('gallery', s * 0.278, -0.388, 0.287, 0.132, 0.479, 0, fires);
                plot('rack', s * 0.283, -0.259, 0.272, 0.096, 0.141, 0, 2);
                plot('procession', s * 0.064, 0.137, 0.018, 0.212, 0.239, 0, 1);
            }
            plot('gatehouse', 0, 0.33, 0.171, 0.093, 0.436, 0, 1, 'foregate');
            walk(0, 0.096, 0.102, 0.801);
        },
        'harbor-salt'({ w, d, put, plot, walk, count, sample }) {
            const bins = count(2, 4, 7),
                rows = count(12, 3, 5);
            const span = 0.918 / bins,
                pitch = 0.562 / rows;
            const n = count(36, 0, Math.floor(bins / 2) - 1);
            // The intake and feed channel face the sea (-Y). Brine travels
            // inland towards the white crystallising pans and storage yards.
            put('saltpan', 0, -0.403 * d, 0.061 * d, 0.918 * w, 0, PI / 2, 6, 'foundation');
            put('saltpan', 0, -0.459 * d, min(5, 0.041 * w), 0.082 * d, 0, 0, 5, 'foundation');
            for (let j = 0; j < rows; j++) {
                const stage = Math.round((j * 4) / (rows - 1));
                for (let i = 0; i < bins; i++) {
                    const k = j * bins + i,
                        gate = j === 0 && (i === n || i === bins - 1 - n);
                    const x = span * (i - (bins - 1) * 0.5);
                    if (gate) plot('saltpan', x, -0.357, 0.044, 0.073, 0, 0, 5, 'foundation');
                    plot(
                        gate ? 'liftwheel' : 'saltpan',
                        x,
                        -0.349 + pitch * (j + 0.5),
                        span * 0.933,
                        pitch * 0.873,
                        gate ? 0.606 : 0.209 + 0.077 * sample(k + 71),
                        0,
                        stage
                    );
                }
                if (j) walk(0, -0.349 + pitch * j, 0.929, pitch * 0.089, 1);
            }
            plot('keep', 0.189, 0.289, 0.172, 0.12, 0.966, 0, 1, 'principal');
            plot('depot', -0.264, 0.288, 0.331, 0.123, 0.524, 0, 0);
            plot('depot', 0.374, 0.288, 0.141, 0.123, 0.448, 0, 1);
            for (const s of sides) {
                plot('stockyard', s * 0.399, 0.42, 0.111, 0.081, 0.131, 0, 0);
                plot('gallery', s * 0.218, 0.421, 0.191, 0.093, 0.406, 0, 2);
                walk(0.473 * s, 0.031, 0.031, 0.847);
            }
            plot('gatehouse', 0, 0.338, 0.154, 0.072, 0.463, 0, 1, 'foregate');
            walk(0, 0.361, 0.94, 0.019, 1);
            walk(0, 0.356, 0.093, 0.288);
        },
        'academy-print'({ w, d, h, plot, put, count, walk, jitter }) {
            const racks = count(4, 2, 4),
                presses = count(5, 2, 3);
            const doubles = count(16, 0, 1);
            plot('keep', 0, -0.349, 0.251, 0.219, 1, 0, 2, 'principal');
            for (const s of sides) {
                plot('gallery', s * 0.302, -0.371, 0.311, 0.162, 0.551, 0, 3);
                for (let i = 0; i < racks; i++) {
                    const y = -0.231 + ((i + 0.5) * 0.509) / racks;
                    put(
                        'depot',
                        s * 0.393 * w,
                        y * d,
                        (d * 0.485) / racks,
                        0.133 * w,
                        h * (0.351 + 0.069 * jitter(i + 31)),
                        PI * 0.5 * s,
                        (i + 1) % 3
                    );
                    put('cloth', s * 0.262 * w, y * d, (d * 0.457) / racks, 0.068 * w, h * 0.227, PI * 0.5 * s, 6);
                }
                for (let i = 0; i < presses; i++) {
                    const y = -0.201 + ((i + 0.5) * 0.451) / presses;
                    plot('press', s * 0.129, y, 0.113, 0.391 / presses, 0.302, 0, i);
                }
                plot(doubles ? 'gallery' : 'garden', s * 0.329, 0.39, 0.27, 0.14, doubles ? 0.386 : 0.191, 0, 1);
                walk(s * 0.205, 0.049, 0.028, 0.631);
                walk(s * 0.241, -0.254, 0.431, 0.04, 1);
                walk(s * 0.296, 0.299, 0.392, 0.026, 1);
            }
            plot('gatehouse', 0, 0.328, 0.293, 0.103, 0.48, 0, 1, 'foregate');
            walk(0, 0.15, 0.101, 0.701);
        },
        'market-dye'({ plot, walk, w, d, put, h, count, sample }) {
            const hues = count(18, 0, 5);
            const n = count(24, 3, 5);
            plot('tribunal', 0, -0.383, 0.352, 0.175, 1, 0, 1, 'principal');
            for (const s of sides) {
                plot('keep', s * 0.337, -0.379, 0.171, 0.163, 0.703, 0, 2);
                const columns = count(28 + s, 2, 3);
                for (let i = 0; i < n; i++) {
                    const y = -0.24 + (0.523 * (i + 0.5)) / n;
                    put(
                        'cloth',
                        w * 0.399 * s,
                        y * d,
                        (d * 0.493) / n,
                        w * 0.117,
                        h * (0.362 + 0.237 * sample(i + 55)),
                        s * PI * 0.5,
                        (hues + i + 1 + s) % 6
                    );
                    const size = min((w * 0.205) / columns, (d * 0.464) / n);
                    for (let j = 0; j < columns; j++) {
                        const x = s * (0.079 + (0.23 * (j + 0.5)) / columns);
                        put('vat', x * w, y * d, size, size, h * 0.164, 0, (i + j + hues) % 6);
                    }
                }
                plot('cloth', s * 0.287, 0.349, 0.331, 0.072, 0.448, 0, (hues + 2 + s) % 6);
                plot('pool', s * 0.299, 0.433, 0.318, 0.062, 0.147, 0, 0);
                walk(s * 0.243, -0.262, 0.431, 0.031);
                walk(s * 0.317, 0.021, 0.019, 0.549);
            }
            plot('gatehouse', 0, 0.333, 0.161, 0.099, 0.425, 0, 1, 'foregate');
            walk(0, 0.109, 0.122, 0.782);
        },
        'monument-mills'({ w, d, h, plot, put, count, sample, walk, jitter }) {
            const n = max(4, min(9, round(w / 39) + count(12, 0, 2)));
            const peak = count(3, 1, n - 2);
            const wind = 0.226 * jitter(1);
            const offset = 0.026 + 0.032 * sample(21);
            const stride = 0.935 / n;
            // The windward edge follows the surveyed shore. Each mill has a
            // short path to the embankment and one back to the grain road.
            plot('quayside', 0, -0.428, 0.982, 0.137, 0.052, 0, 3, 'foundation');
            for (let i = 0; i < n; i++) {
                const x = (i - (n - 1) * 0.5) * stride;
                const y = -0.126 + offset * sin(x * 6.83);
                const b = min(stride * w * 0.816, d * 0.294);
                put(
                    'mill',
                    w * x,
                    y * d,
                    b,
                    b * 0.966,
                    h * (i === peak ? 1 : 0.549 + 0.202 * sample(91 + i)),
                    wind,
                    i % 3,
                    i === peak ? 'principal' : 'mill'
                );
                walk(x, -0.082, stride * 0.172, 0.622, 1);
                if (Math.abs(x) - stride * 0.39 > 0.082)
                    plot(
                        i % 2 ? 'depot' : 'stockyard',
                        x,
                        0.346,
                        stride * 0.773,
                        0.183,
                        i % 2 ? 0.29 : 0.117,
                        0,
                        i % 3
                    );
            }
            for (const s of sides) {
                plot('gallery', s * 0.178, 0.128, 0.213, 0.059, 0.28, 0, 1);
                walk(s * 0.236, 0.233, 0.478, 0.062);
            }
            plot('gatehouse', 0, 0.31, 0.132, 0.111, 0.457, 0, 0, 'foregate');
            walk(0, 0.347, 0.083, 0.303);
        },

        'harbor-tidewheels'({ w, d, h, put, plot, count, sample, jitter }) {
            const n = max(4, min(9, round(w / 33) + count(14, 0, 1)));
            const sweep = 0.178 + 0.081 * sample(9),
                dam = 0.365 - sweep;
            const step = 0.861 / n,
                office = jitter(31) < 0 ? -1 : 1;
            plot('quayside', 0, -0.403, 0.949, 0.184, 0.009, 0, 0, 'foundation');
            plot('keep', office * 0.138, -0.393, 0.192, 0.138, 0.993, 0, 1, 'principal');
            plot('depot', -0.212 * office, -0.397, 0.337, 0.148, 0.49, 0, 0);
            plot('stockyard', office * 0.322, -0.398, 0.141, 0.113, 0.134, 0, 1);
            // Consecutive mill headraces meet on one surveyed curved weir.
            const crest = (i: number) => dam + sweep * sin((PI * (i + 0.5)) / n) - 0.389;
            for (let i = 0; i < n; i++) {
                const x = (i - (n - 1) * 0.5) * step;
                const top = crest(i) + 0.191;
                plot('watermill', x, top, step * 0.972, 0.372, 0.598 + 0.193 * sample(i + 17), 0, i % 3);
                const last = i === n - 1;
                const dx = step * (last ? 0.62 : 1) * w;
                const dy = last ? 0 : (crest(i + 1) - crest(i)) * d;
                put(
                    'quayside',
                    x * w + dx * 0.5,
                    crest(i) * d + dy * 0.5,
                    Math.hypot(dx, dy) + 0.009 * w,
                    0.056 * d,
                    0.041 * h,
                    Math.atan2(dy, dx),
                    2,
                    'foundation'
                );
            }
            plot('quayside', -(0.5 * n - 0.196) * step, crest(0), step * 0.644, 0.056, 0.041, 0, 2, 'foundation');
            for (const s of sides) {
                const y = crest(0);
                plot('quayside', s * 0.452, (y - 0.349) * 0.5, 0.054, 0.376 + y, 0.025, 0, 2, 'foundation');
                plot('jetty', s * 0.455, (y - 0.384) * 0.5, 0.04, 0.412 + y, 0.348, 0, 1);
            }
            const middle = crest(Math.floor(n / 2)) - 0.004;
            plot('jetty', 0, (middle - 0.46) / 2, 0.064, middle + 0.46, 0.263, 0, 1);
        },
        'harbor-haulway'({ plot, count, sample }) {
            const rails = count(1, 2, 3),
                lead = count(23, 0, rails - 1);
            const pitch = 0.607 / rails;
            plot('quayside', 0, -0.389, 0.949, 0.214, 0.012, 0, 0, 'foundation');
            for (let i = 0; i < rails; i++) {
                const x = (i - (rails - 1) * 0.5) * pitch;
                const run = 0.682 + 0.086 * sample(i + 53);
                const lift = i === lead ? 1 : 0.655 + 0.214 * sample(i + 19);
                plot(
                    'haul',
                    x,
                    -0.31 + run * 0.5,
                    pitch * 0.94,
                    run,
                    lift,
                    0,
                    count(11 + i, 0, 2),
                    i === lead ? 'principal' : 'haul'
                );
            }
            for (const s of sides) {
                plot('keep', s * 0.367, -0.4, 0.133, 0.166, 0.74, 0, 2);
                plot('depot', s * 0.183, -0.398, 0.192, 0.137, 0.384, 0, 1);
                plot('jetty', s * 0.456, 0.057, 0.038, 0.732, 0.328, 0, 1);
                // One continuous working platform from the yard to the slip toe.
                plot('landing', s * 0.358, 0.043, 0.097, 0.692, 0.278, 0, 0);
            }
        },
        'harbor-ropes'({ w, d, h, plot, put, walk, count, sample }) {
            const lanes = count(3, 2, 4),
                end = sample(6) > 0.5 ? 1 : -1;
            plot('cranehouse', 0.33 * end, -0.356, 0.251, 0.216, 0.963, 0, 3, 'principal');
            plot('depot', -0.284 * end, -0.341, 0.322, 0.21, 0.609, 0, 2);
            plot('stockyard', 0.036 * end, -0.334, 0.23, 0.198, 0.103, 0, 1);
            // Keep the ropes unbroken. Handcarts turn at the gate and go
            // around the end drums to the loading yard and crane.
            const step = 0.433 / lanes;
            const width = step * 0.72 * d;
            for (let i = 0; i < lanes; i++) {
                const y = -0.195 + step * (i + 0.5);
                const v = count(14 + i, 0, 2);
                const rise = min(0.42 * h, width * (1.23 + 0.18 * sample(133 + i)));
                put('ropewalk', 0, y * d, 0.824 * w, width, rise, 0, v);
                if (i + 1 < lanes) walk(0, y + step * 0.5, 0.882, step * 0.175, 1);
            }
            for (const s of sides) {
                plot('keep', s * 0.389, 0.38, 0.114, 0.151, 0.718, 0, 0);
                plot('gallery', s * 0.236, 0.373, 0.148, 0.142, 0.323, 0, 1);
                walk(s * 0.436, 0.021, 0.034, 0.466);
            }
            plot('gatehouse', 0, 0.335, 0.254, 0.104, 0.527, 0, 2, 'foregate');
            walk(0.33 * end - 0.198 * 0.251, -0.23, 0.078, 0.044);
            walk(0, -0.212, 0.906, 0.036, 1);
            walk(0, 0.253, 0.906, 0.048);
            walk(0, 0.376, 0.102, 0.248);
        },
        'market-barges'({ d, plot, count, sample, jitter }) {
            // A shallow site keeps a row of four shops parallel to the bank.
            // Longer pontoons admit more rows without squeezing the hulls.
            const inshore = d < 22;
            const rows = inshore ? 1 : min(9, Math.floor(d / 10), max(4, round(d / 26) + count(1, 1, 3)));
            plot('quayside', 0, -0.401, 0.674, 0.195, 0.063, 0, 1, 'foundation');
            plot('gatehouse', 0, -0.415, 0.269, 0.137, 0.967, 0, 2, 'principal');
            for (const s of sides) {
                plot('keep', s * 0.217, -0.401, 0.097, 0.127, 0.635, 0, 1);
                plot('landing', s * 0.156, -0.292, 0.226, 0.066, 0.366, 0, 1);
                plot('jetty', s * 0.298, 0.071, 0.048, 0.791, 0.372, 0, 1);
                const step = 0.646 / rows;
                for (let i = 0; i < rows; i++) {
                    const y = -0.213 + step * (i + 0.5);
                    const style = count(144 + i + 2 * s, 0, 2);
                    const reach = 0.129 + 0.043 * sample(17 + i + s);
                    const x = 0.271 - reach * 0.5;
                    // The stern faces the pontoon on both sides of the walkway.
                    plot('barge', s * x, y, reach, 0.788 * step, 0.356 + 0.083 * jitter(5 + i), s > 0 ? PI : 0, style);
                    if (inshore || i % 2 === 1 || sample(13 + i) > 0.47)
                        plot('barge', s * 0.397, y, 0.139, 0.844 * step, 0.283, s > 0 ? 0 : PI, (style + 1) % 3);
                }
            }
        },

        'magic-windsails'({ plot, count, sample }) {
            const order = count(42, 0, 2);
            plot('quayside', 0, -0.383, 0.947, 0.221, 0.034, 0, 0, 'foundation');
            plot('windsail', 0, -0.214, 0.284, 0.292, 1, 0, 2, 'principal');
            const span = 0.212 + 0.052 * sample(8);
            for (let s of sides) {
                const y = 0.018 + 0.147 * sample(43 + s);
                plot('windsail', s * 0.316, y, span, 0.383, 0.612 + 0.206 * sample(6 + s), 0, s === 1 ? 1 : 0);
                plot('jetty', s * 0.316, (y - 0.193 - 0.338) * 0.5, 0.103, y - 0.193 + 0.332, 0.156, 0, 1);
                plot('depot', s * 0.264, -0.414, 0.173, 0.134, 0.197, 0, order);
                plot('keep', s * 0.412, -0.397, 0.066, 0.177, 0.367, 0, 1);
                plot('jetty', s * 0.472, 0.031, 0.031, 0.817, 0.191, 0, 1);
                plot('chime', s * 0.304, 0.408, 0.09, 0.081, 0.274, 0, 1);
                plot('quayside', s * 0.316, y - 0.183, 0.101, 0.084, 0.026, 0, 2, 'foundation');
            }
        },
        'magic-whales'({ w, d, plot, count, sample }) {
            const gates = count(5, 3, 5),
                span = 0.516 / gates;
            plot('quayside', 0, -0.39, 0.958, 0.202, 0.046, 0, 0, 'foundation');
            plot('conch', 0, -0.116, 0.389, 0.374, 1, 0, 0, 'principal');
            for (const s of sides) {
                plot('conch', s * 0.323, -0.199, 0.197, 0.205, 0.425 + 0.182 * sample(17 + s), 0, 1);
                plot('gallery', s * 0.26, -0.397, 0.254, 0.128, 0.216, 0, 1);
                // The piers pass outside the round shell towers and begin on the quay.
                plot('jetty', s * 0.454, -0.009, 0.051, 0.642, 0.189, 0, 1);
                for (let i = 0; i < gates; i++) {
                    const x = 0.269 + 0.021 * sample(15 + i);
                    plot(
                        'chime',
                        s * x,
                        -0.067 + (i + 0.5) * span,
                        0.137,
                        span * 0.817,
                        0.152 + 0.178 * sample(34 + i),
                        0,
                        0
                    );
                }
            }
            // The round foot can be much narrower than its berth on a long shore.
            for (const side of [-1, 0, 1]) {
                const span = side ? min(0.197 * w, 0.205 * d) : min(0.389 * w, 0.374 * d);
                const end = (side ? -0.199 : -0.116) - (0.283 * span) / d;
                plot(
                    'quayside',
                    side * 0.323,
                    (end - 0.31) / 2,
                    (0.28 * span) / w,
                    end + 0.31,
                    0.026,
                    0,
                    2,
                    'foundation'
                );
            }
        },
        'magic-flightlocks'({ form, put, w, d, h, count, sample }) {
            const { bays, pitch, middle } = LandmarkPlan.flight(form, w, d);
            const ship = count(9, 1, bays - 2);
            const cranes = count(144, 0, 1);
            for (let i = 0; i < bays; i++) {
                const top = i === 0,
                    foot = i === bays - 1;
                const y = middle(i);
                const rise = h * (top ? 0.488 : foot ? 0.425 : 0.36 + 0.053 * sample(103 + i));
                put(
                    'lock',
                    0,
                    y,
                    0.561 * w,
                    pitch * 0.982,
                    rise,
                    0,
                    i === ship ? 2 : top ? 0 : foot ? 3 : 1,
                    top ? 'principal' : 'lock'
                );
                for (const side of sides) {
                    const x = side * (0.409 + 0.003 * sample(i + 67 * side)) * w;
                    if (top) put('keep', x, y, w * 0.173, pitch * 0.809, h * (side < 0 ? 0.807 : 0.927), 0, 1);
                    else if (foot) put('chime', x, y, 0.113 * w, pitch * 0.786, h * 0.517, 0, side + 1);
                    else if ((side === 1 ? i : i + 1) % 2 === cranes)
                        put('landing', x, y, 0.158 * w, pitch * 0.69, h * 0.244, 0, 0);
                    else put('depot', x, y, 0.172 * w, pitch * 0.754, h * (0.193 + 0.11 * sample(131 + i)), 0, 1);
                }
            }
        },
        'magic-mirrors'({ m, h, put, plot, walk, count, sample, jitter }) {
            const petals = count(32, 9, 14),
                ox = jitter(47) * m * 0.028,
                oy = -m * 0.032;
            const gap = 0.59 + 0.142 * sample(28);
            const step = (tau - gap * 2) / petals;
            const r = m * 0.375;
            const seats = count(8, 4, 6);
            for (let i = 0; i < petals; i++) {
                const a = PI * 0.5 + gap + (i + 0.5) * step,
                    rx = r + m * 0.012 * jitter(i + 17);
                const radius = step * (r - m * 0.083);
                const peak = i === Math.floor(petals / 2);
                const height = peak ? h : h * (0.497 + 0.197 * sample(53 + i) - 0.188 * sin(a));
                put(
                    'mirror',
                    ox + rx * cos(a),
                    oy + rx * sin(a),
                    radius * 0.881,
                    m * 0.106,
                    height,
                    a + PI * 0.5,
                    0,
                    peak ? 'principal' : 'mirror'
                );
            }
            put('sunhouse', ox, oy, m * 0.219, m * 0.213, h * 0.448);
            for (let i = 0; i < seats; i++) {
                const a = PI * 0.73 + (4.82 * i) / (seats - 1);
                put(
                    'garden',
                    ox + 0.217 * m * cos(a),
                    oy + 0.213 * m * sin(a),
                    0.146 * m,
                    0.103 * m,
                    0.123 * h,
                    a + PI * 0.5,
                    i % 3
                );
            }
            for (const s of sides) {
                plot('gallery', s * 0.328, 0.414, 0.252, 0.076, 0.17, 0, 1);
                plot('pool', s * 0.136, 0.399, 0.073, 0.087, 0.028, 0, 1);
            }
            plot('gatehouse', 0, 0.324, 0.146, 0.111, 0.279, 0, 2, 'foregate');
            walk(0, 0.293, 0.087, 0.409);
        },
        'magic-dream'({ w, d, plot, walk, count, sample }) {
            const groups = count(8, 3, 5);
            plot('sunhouse', 0, -0.19, 0.334, 0.363, 1, 0, 1, 'principal');
            for (const s of sides) {
                const rows = groups + (s > 0 ? count(84, -1, 1) : 0);
                const width = 0.731 / rows;
                for (let i = 0; i < rows; i++) {
                    const x = 0.317 + 0.034 * sample(29 + i + s);
                    const y = -0.434 + width * (i + 0.5);
                    plot(
                        'cocoon',
                        s * x,
                        y,
                        0.207,
                        width * 0.881,
                        0.361 + 0.242 * sample(72 + s + i),
                        0,
                        (i + s + 1) % 4
                    );
                    // A path ends at the round plinth, clear of its neighbours.
                    const door = x - 0.46 * min(0.207, (width * 0.881 * d) / w);
                    walk(s * (0.195 + door) * 0.5, y, door - 0.195, 0.021);
                }
                plot('gallery', s * 0.111, 0.102, 0.144, 0.163, 0.269, 0, 3);
                plot('garden', s * 0.29, 0.398, 0.323, 0.102, 0.149, 0, 4);
                walk(s * 0.195, -0.025, 0.021, 0.744);
            }
            plot('gatehouse', 0, 0.301, 0.203, 0.131, 0.364, 0, 2, 'foregate');
            walk(0, 0.21, 0.411, 0.036);
            walk(0, -0.397, 0.411, 0.029);
            walk(0, 0.238, 0.072, 0.524);
        },
        'magic-seasons'({ plot, walk, count, sample, jitter }) {
            const shift = count(43, 0, 3);
            const line = 0.228 + 0.006 * sample(21);
            const module = 0.239 + 0.017 * sample(47);
            plot('sunhouse', 0, -0.019, 0.168, 0.182, 1, 0, 0, 'principal');
            for (let i = 0; i < 4; i++) {
                const s = i < 2 ? 1 : -1,
                    t = i % 2 ? 1 : -1;
                const season = (i + shift) % 4;
                const offset = line * jitter(28 + i) * 0.027;
                plot(
                    'grove',
                    s * (line + offset),
                    t * line - 0.029,
                    module,
                    module,
                    0.422 + 0.241 * sample(i + 4),
                    0,
                    season
                );
                plot('pool', s * 0.231, t * 0.412 - 0.019, 0.288, 0.037, 0.059, 0, season);
                plot('gallery', s * 0.431, t * 0.223, 0.081, 0.287, 0.224, 0, season);
                plot('chime', s * 0.432, t * 0.397, 0.062, 0.049, 0.338, 0, season);
            }
            walk(0, -0.02, 0.057, 0.922);
            walk(0, -0.018, 0.947, 0.049);
            plot('gatehouse', 0, 0.322, 0.093, 0.129, 0.289, 0, 2, 'foregate');
        },
        'magic-echo'({ m, d, h, put, plot, walk, count, sample, jitter, phase }) {
            const shards = count(16, 9, 15),
                cy = -d * 0.072;
            const arc = PI * (1.162 + 0.175 * sample(2)),
                step = arc / (shards - 1);
            put('haunt', 0, cy, m * 0.352, m * 0.338, h * 0.559, 0, 0, 'principal');
            for (let i = 0; i < shards; i++) {
                const a = 1.5 * PI + i * step - arc * 0.5;
                const height = 0.714 + 0.197 * cos(i * 2.947 + phase) + 0.072 * jitter(i + 90);
                put(
                    'mirror',
                    m * 0.328 * cos(a),
                    cy + m * 0.328 * sin(a),
                    0.246 * m * step,
                    0.11 * m,
                    h * height,
                    a + PI * 0.5,
                    (i % 2) + 1
                );
            }
            for (const s of sides) {
                plot('gallery', s * 0.279, 0.236, 0.31, 0.115, 0.318, 0, 3);
                plot('garden', s * 0.327, 0.389, 0.247, 0.126, 0.136, 0, 5);
                plot('stele', s * 0.121, 0.34, 0.062, 0.071, 0.294, 0, 0);
            }
            plot('gatehouse', 0, 0.248, 0.176, 0.11, 0.376, 0, 0, 'foregate');
            walk(0, 0.281, 0.091, 0.437);
            walk(0, 0.31, 0.866, 0.024);
        },
        'magic-blades'({ w, d, h, put, plot, walk, count, sample, jitter }) {
            const n = count(34, 4, 7),
                stride = 0.611 / n;
            const boss = count(2, 1, n - 2);
            // Both ends leave room to turn between the two banks.
            plot('rivulet', 0, -0.033, 0.243, 0.592, 0.029);
            for (let s of sides) {
                for (let i = 0; i < n; i++) {
                    const hero = s === 1 && i === boss;
                    const x = s * (0.212 + 0.018 * jitter(i + 77 + s));
                    const y = -0.352 + stride * (i + 0.5);
                    const size = min(0.097 * w, stride * 0.693 * d);
                    put(
                        'blade',
                        x * w,
                        y * d,
                        size,
                        size,
                        h * (hero ? 1 : 0.452 + 0.326 * sample(25 + i + 4 * s)),
                        s * 0.197,
                        hero ? 1 : count(18 + i, 0, 2),
                        hero ? 'principal' : 'blade'
                    );
                }
                const rows = count(25 + s, 2, 4);
                for (let i = 0; i < rows; i++)
                    plot(
                        i % 2 ? 'gallery' : 'garden',
                        s * 0.388,
                        -0.311 + (0.584 * (i + 0.5)) / rows,
                        0.139,
                        0.512 / rows,
                        i % 2 ? 0.186 : 0.119,
                        0,
                        i % 3
                    );
                plot('keep', s * 0.389, -0.405, 0.147, 0.116, 0.346, 0, 1);
                plot('garden', s * 0.286, 0.377, 0.337, 0.142, 0.133, 0, 4);
                walk(s * 0.301, -0.0375, 0.022, 0.641);
            }
            plot('tribunal', 0, -0.423, 0.291, 0.094, 0.437, 0, 1);
            plot('gatehouse', 0, 0.349, 0.177, 0.081, 0.298, 0, 2, 'foregate');
            walk(0, -0.358, 0.624, 0.026);
            walk(0, 0.283, 0.624, 0.027);
            walk(0, 0.39, 0.078, 0.22);
        },
        'market-grain'({ w, d, h, plot, put, walk, count, sample, jitter }) {
            const tiers = count(0, 2, 3);
            const stacks = max(2, min(5, round(w / 58) + count(12, -1, 1)));
            const watch = sample(34) > 0.5 ? 1 : -1;
            const towers = sample(4) > 0.39;
            const style = count(9, 0, 2);
            const main = style === 0 ? 0.231 : 0.192;
            // A landmark on the axis terminates the avenue. The loading yards
            // on either side have a service lane of their own and a rear court.
            plot('keep', 0, -0.344, main, 0.217, 1, 0, 2, 'principal');
            for (const s of sides) {
                for (let i = 0; i < stacks; i++) {
                    const x = s * (0.127 + (0.347 * (i + 0.5)) / stacks);
                    const u = min((w * 0.311) / stacks, d * 0.143);
                    if (towers || s === watch)
                        put('silo', x * w, -d * 0.357, u, u, h * (0.5 + 0.19 * sample(73 + i + s)), 0, style);
                    else plot('depot', x, -0.354, 0.312 / stacks, 0.168, 0.41, 0, style);
                }
                plot('procession', s * 0.078, 0.027, 0.027, 0.481, 0.259, 0, style);
                for (let i = 0; i < tiers; i++) {
                    const dy = 0.551 / tiers;
                    const y = -0.212 + (i + 0.5) * dy;
                    const length = 0.248 + 0.036 * jitter(i + 32 + s);
                    const facing = style === 1 && i === 0;
                    if (facing) {
                        for (let j = 0; j < 2; j++)
                            plot('depot', s * (0.187 + j * 0.166), y, 0.157, dy * 0.745, 0.369, 0, j);
                    } else
                        plot(
                            'depot',
                            s * 0.278,
                            y,
                            length,
                            dy * 0.69,
                            0.272 + 0.142 * sample(15 + i + 4 * s),
                            0,
                            i % 2
                        );
                    walk(s * 0.292, y + dy * 0.427, 0.427, 0.094 * dy, i % 2);
                    plot('stockyard', s * 0.462, y, 0.04, dy * 0.549, 0.169, 0, i);
                }
                plot(towers ? 'keep' : 'gatehouse', s * 0.401, 0.407, 0.112, 0.103, 0.43, 0, 1);
                plot('stockyard', s * 0.247, 0.412, 0.149, 0.078, 0.138, 0, 1);
                walk(s * 0.282, -0.232, 0.424, 0.055, 1);
            }
            plot('gatehouse', 0, 0.337, 0.224, 0.094, 0.436, 0, 2, 'foregate');
            walk(0, 0.112, 0.123, 0.777);
        },
        'harbor-slips'({ w, plot, count, sample }) {
            plot('quayside', 0, -0.286, 0.918, 0.417, 0.02, 0, 0, 'foundation');
            const docks = max(4, min(9, round(w / 31) + count(1, 0, 1)));
            const spacing = 0.835 / docks;
            const lead = count(2, 0, docks - 1);
            const office = sample(3) < 0.5 ? -1 : 1;
            const roof = count(12, 0, 2);
            // End-on access from the quayside, transverse launching lane, then
            // open water. Stagger the heads to keep the outer channel clear.
            plot('cranehouse', office * 0.212, -0.374, 0.225, 0.21, 0.91, 0, roof, 'principal');
            plot('keep', office * 0.38, -0.387, 0.089, 0.145, 0.648, 0, roof);
            for (let j = 0; j < 2; j++) plot('depot', -office * (0.149 + 0.184 * j), -0.377, 0.171, 0.193, 0.439, 0, j);
            for (const s of sides) {
                plot('jetty', s * 0.456, 0.053, 0.048, 0.832, 0.399, 0, s === office ? 1 : 0);
                plot('landing', s * 0.265, -0.179, 0.313, 0.137, 0.291, 0, roof);
            }
            plot('jetty', 0, -0.336, 0.078, 0.312, 0.23, 0, 1);
            for (let i = 0; i < docks; i++) {
                const x = (i - (docks - 1) * 0.5) * spacing;
                const v = i === lead ? 2 : i === (lead + 1) % docks ? 0 : count(30 + i, 0, 3);
                const reach = 0.461 + 0.102 * sample(41 + i);
                plot('slip', x, reach * 0.5 - 0.092, spacing * 0.931, reach, 0.49, 0, v, 'building-slip');
            }
            plot('landing', 0, -0.13, 0.193, 0.038, 0.189, 0, 1);
        }
    };
    function plan(id: string, form: number, w: number, d: number, h: number, culture: string, admit: Admit) {
        const p = parcel(form, w, d, h, culture, admit);
        designs[id](p);
        return p.lots;
    }
    function draft(
        id: string,
        form: number,
        actual?: { w: number; d: number; h: number },
        tradition?: string
    ): LandmarkSurvey {
        const { sample, count } = LandmarkPlan.variation(form);
        const { DataWonders } = globalThis as typeof globalThis & {
            DataWonders: {
                PRECINCT_BY_ID: Record<
                    string,
                    { size: { w: number[]; d: number[]; h: number[] }; waterfront?: boolean; tradition?: string }
                >;
            };
        };
        const {
            size: { w, d, h },
            waterfront,
            tradition: origin
        } = DataWonders.PRECINCT_BY_ID[id];
        const dim = ([low, high]: number[], slot: number) => low + (high - low) * sample(slot);
        return {
            ...(actual ?? { w: dim(w, 343), d: dim(d, 344), h: dim(h, 345) }),
            quay: !!waterfront,
            culture: origin ?? tradition ?? ['east', 'west', 'mideast'][count(144, 0, 2)]
        };
    }
    function model(
        id: string,
        form: number,
        fine: boolean,
        age: LandmarkAge = 'whole',
        survey: LandmarkSurvey = draft(id, form)
    ) {
        const { w, d, h, culture, quay } = survey;
        const lots = plan(id, form, w, d, min(h, 0.69 * min(w, d)), culture, (lot) => {
            lot.quay = quay && (id !== 'magic-flightlocks' || lot.kind === 'lock');
            return true;
        });
        const locks = id === 'magic-flightlocks' ? LandmarkPlan.flight(form, w, d) : null;
        const scale = plotSpan / max(w, d),
            mesh: LandmarkFace[] = [];
        for (const lot of lots) {
            const c = cos(lot.angle),
                s = sin(lot.angle);
            const level = locks ? (locks.bays - locks.pound(lot.y) - 1) * locks.pitch * 0.109 : 0;
            if (locks && lot.kind === 'lock') {
                // The isolated rotating cutaway has no river mesh.
                const half = locks.bank * scale;
                const edge = (y: number, s: number): LandmarkPoint => [s * half, y * scale, level * scale];
                const u = lot.y - locks.pitch * 0.5,
                    v = lot.y + locks.pitch * 0.5;
                mesh.push(
                    [0x347f91, edge(u, -1), edge(u, 1), edge(v, 1)],
                    [0x328699, edge(u, -1), edge(v, 1), edge(v, -1)]
                );
            }
            const transform = (p: LandmarkVertex) =>
                LandmarkParts.move(
                    p,
                    (lot.x + p[0] * c - p[1] * s) * scale,
                    (lot.y + p[0] * s + p[1] * c) * scale,
                    (p[2] + level) * scale
                );
            for (const [ink, a, b, e] of LandmarkBuildings.mesh(lot, fine, age))
                mesh.push([ink, transform(a), transform(b), transform(e)]);
        }
        return mesh;
    }
    return { parcel, plan, model, draft, plotSpan, has: (id: string) => Object.hasOwn(designs, id) };
})();
