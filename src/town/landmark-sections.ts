// The atlas relief and close-up sample the same field. One local unit is
// 5.5% of the survey radius. Reefs and cave deposits are seated after erosion.
interface LandmarkSection {
    id: string;
    form: number;
    survey: (fn: (i: number, u: number, v: number, grain: number, edge: number) => void) => void;
    noise: (u: number, v: number) => number;
    feature: (
        kind: WonderOutcrop['type'],
        u: number,
        v: number,
        size: number,
        key: number,
        angle?: number,
        medium?: 'land' | 'water' | 'either'
    ) => void;
    shape: (i: number, edge: number, height: number, tone: number, intensity: number, level?: number) => void;
}
// Shared bearings for features that span several patches of the surveyed bed.
// The carcass and its feeding grounds, or a shoal and the currents that split
// around it, must meet even when the map and the close-up sample different grids.
const SeafloorPlan = {
    sound(form: number) {
        const { phase, jitter } = LandmarkPlan.variation(form);
        const rake = 1.19 * jitter(2);
        const bend = 1.24 + 0.38 * jitter(1);
        const drift = (side: number, t: number) => side * 0.62 * Math.cos(t * Math.PI + phase);
        const seat = (side: number, t: number): [number, number, number] => [
            side * (5.44 + bend * Math.sin(3.42 * t) + 0.48 * Math.sin(t * 5.62 + phase * side)),
            4.36 - 8.48 * t + drift(side, t),
            2.26 + t * (6.43 + side * rake) + 0.62 * Math.sin(t * 3.91 + side * 0.58)
        ];
        const radius = (t: number) => 0.46 + 0.28 * Math.cos(4.71 * t) + 0.13 * Math.sin(t * 8.42);
        // Each rail bends in plan as well as in elevation. Invert its monotone
        // Y coordinate before placing the rock ledge under a particular pin.
        const station = (side: number, y: number) => {
            let t = (4.36 - y) / 8.48;
            for (let j = 0; j < 3; j++) t = (4.36 + drift(side, t) - y) / 8.48;
            return Math.min(1.16, Math.max(-0.41, t));
        };
        return { seat, radius, station };
    },
    whale(form: number) {
        const { phase, sample, jitter } = LandmarkPlan.variation(form);
        const head = -5.28 + 0.47 * jitter(151);
        const span = 14.36 + 1.24 * sample(16);
        const bend = 1.81 * jitter(244);
        const axis = (t: number) => bend * Math.sin(4.71 * t) + 1.37 * t * t * Math.sin(phase + t * 6.13);
        return { head, span, axis };
    },
    saddle(form: number) {
        const { phase, sample, jitter } = LandmarkPlan.variation(form);
        const channel = LandmarkPlan.channel(phase);
        const axis = (u: number) => 1.24 * (channel(u) - channel(0)) + 0.67 * Math.sin(0.39 * u);
        const rocks = [-1, 1].map((side) => {
            const x = side * (4.26 + 1.38 * jitter(8 + side));
            const r = 1.37 + 0.61 * sample(17 + side);
            return { x, y: axis(x) + side * r * 0.84, r, h: 2.46 + 1.86 * sample(20 + side) };
        });
        return { axis, rocks };
    }
};
const LandmarkSections = (() => {
    const { hypot, sin, cos, max, min, abs, exp, atan2 } = Math;
    const bell = (x: number) => exp(-x * x);
    const ramp = (l: number, h: number, x: number) => {
        const t = min(1, max(0, (x - l) / (h - l)));
        return t * t * (3 - 2 * t);
    };
    function cataract({ id, form, survey, noise, feature, shape }: LandmarkSection) {
        const { meander, phase } = LandmarkPlan.field(id, form);
        const { jitter, sample, count } = LandmarkPlan.variation(form);
        const salt = id === 'sea-brine',
            n = salt ? count(410, 2, 3) : 9;
        const length = salt ? 8.37 : 16.8;
        const steps = Array.from(
            { length: n + 1 },
            (_, k) => (k * length) / n - length * 0.5 + (salt ? 0.67 : 0.263) * jitter(k + 8)
        );
        const drop = steps.map(
            (_, k) => (salt ? (k === n - 1 ? 3.68 : 1.27) : 0.534) * (0.75 + 0.51 * sample(k + 531))
        );
        const level = new Float64Array(n + 1);
        for (let k = n; k > 0; k--) level[k - 1] = level[k] + drop[k];
        const spine = (v: number) => meander(v) * (salt ? 0.83 : 0.93) + 0.37 * sin(0.45 * v + phase);
        const run = salt ? 1.49 : 1.43;
        const width = (v: number) => run * (1 + 0.31 * sin(v * 0.729 + phase) + 0.13 * cos(1.2 * v - phase));
        const notch = (u: number, v: number) => 0.31 * sin(1.09 * u + phase - 0.39 * v) + 0.122 * noise(u, v);
        const mouth = spine(steps[n] + 1.7);
        survey((i, u, v, g, e) => {
            const x = u - spine(v),
                t = v + notch(u, v);
            let j = 0;
            while (j < n && t > steps[j + 1]) j++;
            const s = steps[j],
                next = steps[j + 1] ?? s + 3.4;
            const f = (t - s) / (next - s);
            const bottom = salt
                ? hypot((u - mouth + 0.51 * g) / 4.66, (v - steps[n] - 2.63 + 0.83 * g) / 3.14)
                : hypot((u - mouth - 0.39 * g) / 3.72, (v - steps[n] - 1.83 + 0.55 * g) / 2.39);
            // A pool cuts farther into its weaker bank. Rock and channel bends
            // vary along the stream, so adjacent lips need not be mirror images.
            const hollow = salt ? 0.687 : 0.55 + 0.36 * sin(phase + 0.68 * v + 0.82 * x) + 0.34 * g;
            const rim = width(v) + (salt ? 0.14 : 0.32) * g + hollow * bell(3.6 * (f - 0.484));
            const across = min(abs(x) - rim, 2.65 * (bottom - 1) + 0.186 * g);
            const shelf = j > 0 ? 1 - ramp(0, 0.124, t - s) : 0;
            const sink = salt ? ramp(0.73, 1.42, bottom) : ramp(0.57, 0.938, bottom);
            const head = level[j] + shelf * drop[j] - 0.37 * (1 - sink);
            const wall = ramp(0, 4.52, across);
            const margin =
                0.292 * ramp(-0.251, 0.311, across) + wall * (0.96 + 0.83 * noise(u * 0.45, v * 0.69) + g * 0.711);
            const bed =
                head -
                0.211 +
                margin +
                0.116 * g +
                0.61 * ramp(1, 3, bottom) * ramp(steps[n] + 1.71, steps[n] + 4.62, v);
            const foam = bell((t - s - 0.181) * 3.94) * 0.78 + bell(across * 4.38) * 0.48;
            const tint =
                across > 0.12
                    ? 0.261 + 0.309 * g + 0.579 * bell(across * 0.932)
                    : 0.16 + 0.25 * g + foam + 0.175 * sink;
            if (salt) {
                // A slot in one continuous bank, rather than horizontal steps
                // stretching across the entire shelf. Only the slot holds brine.
                const end = v - steps[n] - 5.21 + 0.47 * g;
                const shore = max(across, steps[0] - t - 4.31 + g, end - 0.47);
                const grain = noise(0.52 * u + phase, 0.21 * v) + 0.43 * g;
                const bank = ramp(0, 2.13, shore + 0.72 * grain);
                const side = level[0] * (1 - ramp(steps[0] - 2.82, steps[n] + 2.51, v + 1.83 * grain));
                const crest = side + 1.04 + 1.29 * grain + 0.36 * noise(1.44 * u, 0.61 * v);
                const z = bed + bank * (crest - bed) + 0.49 * ramp(-0.23, 0.28, shore);
                const crust = bell(shore * 3.26) + 0.41 * bell((shore - 0.41) * 5.81);
                const tone = shore < 0 ? 0.086 + 0.28 * tint + 0.47 * crust : 0.18 + 0.27 * grain + 0.78 * crust;
                shape(i, e, z, tone, 0.993, e > 0.99 && shore < 0.16 ? head : undefined);
                return;
            }
            // A spring and a blind terminal pool bound this perched stream.
            // Its water table must not flood the feathered edge of the survey.
            const source = steps[0] - t + 0.34 * g + 0.31 * min(6.25, x * x) - 0.52;
            const end = v - steps[n] - 1.88;
            const shore = max(across, source, end - 2.45 + 0.37 * g);
            const incision = ramp(-0.31, 0.12, shore);
            const buttress = noise(0.35 * u + phase, 0.17 * v) + 0.28 * g;
            const spur = ramp(-0.4, 2.38, shore + 0.6 * buttress);
            const cliff = 1.54 + 0.64 * buttress + 0.49 * noise(0.68 * u, 0.32 * v);
            const grade = level[0] * (1 - ramp(steps[0] - 2.3, steps[n] + 2.21, v + 0.74 * buttress));
            const z =
                bed +
                0.37 * incision +
                spur * (cliff + grade - head) +
                ramp(0.81, 2.65, end) * (1.4 + 0.49 * g) +
                1.79 * ramp(0.23, 2.15, source) * bell(0.23 * x);
            shape(
                i,
                e,
                z,
                tint * (0.54 + 0.46 * sink) + 0.07 * buttress,
                0.98,
                e > 0.99 && shore < 0.12 ? head : undefined
            );
        });
        // Trace each shelf in the same coordinate field as the riverbed. The
        // turn of the channel and both banks determine the span of every lip.
        for (let j = 1; j <= n; j++) {
            const z = drop[j],
                outlet = salt ? 0.205 : 0.161;
            const lip = (x: number) => {
                let v = steps[j];
                for (let r = 0; r < 3; r++) v = steps[j] + outlet - notch(spine(v) + width(v) * x, v);
                return [spine(v) + width(v) * x, v];
            };
            const spacing = (salt ? 0.132 : 0.287) * z;
            const slots = Math.max(4, Math.ceil((2 * width(steps[j])) / spacing));
            const edge = 1.13;
            const split = 0.6 * jitter(j + 711);
            for (let k = 0; k <= slots; k++) {
                const x = ((k * 2) / slots - 1) * edge;
                const [u, v] = lip(x);
                const key = j * 128 + k;
                // Short stone tongues divide some shelves into separate fans.
                if (!salt && sample(j + 781) < 0.47 && abs(x - split) < 0.127) {
                    feature('tumbled', u, v - 0.07, 0.25 + 0.084 * sample(key), key, phase, 'water');
                    continue;
                }
                if (salt) {
                    feature('brineFall', u, v, z, key, 0, 'water');
                    continue;
                }
                feature('lipFall', u, v, z, key, 0, 'water');
                if (k % 2 === 1 || sample(key + 17) < 0.2) {
                    feature(
                        'froth',
                        u + 0.066 * jitter(key + 88),
                        v + 0.157 + 0.135 * jitter(key + 13),
                        0.198 + 0.32 * sample(key + 51),
                        key + 1900,
                        phase,
                        'water'
                    );
                }
            }
            for (const side of [-1, 1]) {
                const [u, v] = lip(side * 1.11);
                feature(
                    salt ? 'brineCrust' : 'flowstone',
                    u + side * 0.11,
                    v - 0.22,
                    0.087 + 0.43 * sample(877 + side + 13 * j),
                    926 + side + 33 * j,
                    phase,
                    'either'
                );
            }
        }
        if (salt) {
            for (let j = 0; j < 199; j++) {
                const a = phase + 2.39996 * j;
                const side = j % 2 ? 1 : -1;
                const pool = j < 92;
                const v = pool
                    ? steps[n] + 2.63 + 3.11 * sin(a)
                    : steps[n] - (steps[n] - steps[0] + 4.1) * sample(j + 347);
                const x = pool ? mouth + 4.65 * cos(a) : spine(v) + side * (width(v) + 0.43);
                // Where channel and terminal pool meet neither has a salt bank.
                if (pool && v < steps[n] + 0.61 && abs(x - spine(v)) < width(v) + 0.43) continue;
                if (!pool && hypot((x - mouth) / 4.66, (v - steps[n] - 2.63) / 3.14) < 1.03) continue;
                const r = 0.21 + 0.53 * sample(j + 234);
                feature('brineCrust', x + 0.27 * jitter(j + 94), v, r, j, pool ? a + 1.57 : 1.57, 'either');
            }
        }
        for (let a = 0; a < 112; a++) {
            const v = 11.73 * jitter(150 + a);
            const x = (a % 2 ? -1 : 1) * (1.764 + 3.46 * sample(a + 223));
            if (salt)
                feature(
                    a % 5 ? 'reefMat' : 'gorgonian',
                    spine(v) + x * 2.13,
                    v,
                    0.48 + 0.94 * sample(340 + a),
                    a,
                    phase + a
                );
            else {
                const r = 0.21 + 0.61 * sample(a + 340) ** 2;
                feature('flowstone', spine(v) + x, v, r, a + 37, phase + a);
                if (a % 2 === 0) feature('calciteRose', spine(v) + x * 0.81, v, r * 0.68, a + 151, phase + a);
            }
        }
    }

    function platform({ id, form, feature, shape, survey, noise }: LandmarkSection) {
        const { sample, phase, jitter, count } = LandmarkPlan.variation(form);
        const hole = id === 'sea-bluehole',
            roses = id === 'cave-roses',
            funnel = id === 'cave-hourglass';
        const radius = hole ? 6.09 + 1.17 * sample(50) : roses ? 6.281 : funnel ? 4.39 : 7.58;
        const petals = count(24, 4, 7);
        const ring = (a: number) =>
            hole
                ? radius + 0.91 * cos(2 * a + phase) + 0.54 * sin(petals * a - phase) + 0.19 * sin(13 * a + phase)
                : radius +
                  0.578 * cos(a * petals + phase) +
                  0.49 * sin(a * 2 - 0.69 * phase) +
                  0.186 * sin(a * 11 + phase);
        survey((i, u, v, g, e) => {
            const a = atan2(v, u),
                r = hypot(u, v),
                rim = ring(a);
            const d = r - rim + 0.31 * g;
            const bank = bell((d - 0.433) * 0.741),
                t = ramp(-2.23, 0.147, d);
            const groove = noise(0.37 * u, 0.38 * v) * 0.417 + 0.201 * cos(a * petals + g);
            if (hole) {
                // Eroded spurs and narrow ledges around an open shaft. Only
                // the lit upper wall can carry reef-building colonies.
                const seam = sin(11 * a + 1.57 * groove + 0.28 * d + phase);
                const spur = seam ** 2 * bell((d - 1.46) * 0.31);
                const wall = ramp(-2.86, -0.52, d + 0.39 * groove + 0.13 * seam);
                const shelf = ramp(-0.81, 0.41, d + 0.42 * g);
                const ridge = 1.12 * bank + 0.67 * spur + 0.29 * g + 0.63 * groove;
                const z = -5.86 + 4.31 * wall + 1.52 * shelf + ridge * wall;
                const light = 0.34 * wall + 0.12 * shelf + 0.38 * bank + 0.26 * spur;
                const sand = 0.15 * sin(4.27 * d + 3.37 * g + 0.89 * seam) * ramp(0.71, 3.16, d);
                shape(i, e, z, light + sand + wall * (0.19 * g + 0.27 * groove), 0.993);
            } else if (funnel) {
                const dune = noise(0.23 * u + phase, 0.37 * v);
                const drift = sin(3.51 * v - 0.64 * u + 2.28 * dune + 0.61 * g);
                const outer = d - 3.41 + 0.81 * dune;
                const spur = ramp(-1.43, 1.16, outer) + ramp(2.6, 4.21, outer + g);
                const z = 0.11 * g + 0.19 * dune + 0.032 * drift + spur * (1.34 + 0.36 * g + 0.29 * groove);
                shape(i, e, z, 0.69 + 0.19 * dune + 0.11 * drift - 0.27 * spur + 0.21 * g, 0.968);
            } else {
                const teeth = roses ? 0.084 * sin(a * 31 + 3.33 * g) * t : 0;
                const seam = noise(0.16 * u + phase, v * 0.28) + 0.28 * g;
                const terrace = ramp(0.327, 1.91, d + seam) + 0.89 * ramp(3.7, 6.83, d + 2.3 * seam);
                const lip = 0.339 * bank + 0.193 * groove * t + 0.116 * g + teeth + terrace * (1.05 + 0.67 * seam);
                shape(
                    i,
                    e,
                    -0.32 + t * 0.392 + lip,
                    0.19 + 0.58 * bank + 0.31 * g + 0.162 * seam,
                    0.951,
                    d < 0.55 ? 0.023 : undefined
                );
            }
        });
        if (hole) {
            for (let j = 0; j < 396; j++) {
                const a = phase + j * 2.39996;
                const r = ring(a) - 0.64 + 8.32 * sample(81 + j) ** 2;
                const u = r * cos(a),
                    v = r * sin(a);
                const reef = noise(0.47 * u, v * 0.36) + 0.23 * sin(9 * a + phase);
                if (reef < -0.39) continue;
                const fan = j % 4 === 0 && reef > -0.13;
                const size = (0.33 + 0.53 * sample(j + 431)) * (1 + 0.45 * reef);
                feature(
                    fan ? 'gorgonian' : 'reefMat',
                    u,
                    v,
                    size * (fan ? 2.04 : 1),
                    j,
                    a + 1.57 + 0.62 * jitter(j + 93)
                );
            }
            for (let j = 0; j < 5; j++) {
                const a = phase + 2.4 * j,
                    r = ring(a) + 1.17 * jitter(j + 107);
                feature('shoal', r * cos(a), r * sin(a), 0.81 + sample(j + 117), j, a + 1.57);
            }
            return;
        }
        if (roses) {
            // Crystals grow out from fractures crossing the shore. A few
            // older rosettes stand among finer needles in the same vein.
            const seams = count(544, 7, 11);
            for (let i = 0; i < seams; i++) {
                const a = phase + i * 2.4 + 0.23 * jitter(i + 66);
                const span = 2.62 + 4.31 * sample(i + 37);
                const tilt = 0.41 * jitter(391 + i);
                for (let j = 0; j < 21; j++) {
                    const key = i * 32 + j;
                    const t = sample(347 + key) ** 1.72;
                    const angle = a + tilt * t + 0.187 * jitter(key + 72);
                    const r = ring(angle) - 1.04 + span * t;
                    const size = (0.31 + 1.56 * sample(key + 314) ** 2) * (1 - 0.67 * t);
                    feature(
                        'calciteRose',
                        r * cos(angle),
                        r * sin(angle),
                        size,
                        key,
                        angle + jitter(66 + key),
                        'either'
                    );
                }
            }
            return;
        }
        for (let j = 0; j < 71; j++) {
            const a = phase + j * 2.39996;
            const r = ring(a) + (funnel ? 3.51 : 0.26) + (j % 4 === 0 ? 4.612 : 2.13) * sample(111 + j);
            const x = r * cos(a),
                y = r * sin(a);
            if (j % 5 === 1 && noise(x * 0.571, y * 0.327) < 0.035) continue;
            if (noise(x * 0.32, y * 0.41) + 0.183 * jitter(j) < -0.12) continue;
            feature(
                'flowstone',
                x,
                y,
                (0.297 + sample(j + 81) ** 2 * 1.145) * (sin(a) > 0 ? 0.46 : 1),
                j,
                a + 1.471 + 0.644 * jitter(j + 19)
            );
            if (!funnel) {
                const shallows = ring(a) - 1.11 + 0.42 * jitter(j + 511);
                feature('calciteRose', x, y, 0.34 + 0.64 * sample(j + 367), j + 392, a);
                feature(
                    'calciteRose',
                    shallows * cos(a),
                    shallows * sin(a),
                    0.31 + 0.34 * sample(j + 82),
                    j + 291,
                    a,
                    'either'
                );
            }
        }
    }
    function gallery({ id, form, shape, feature, survey, noise }: LandmarkSection) {
        const { phase, count, jitter, sample } = LandmarkPlan.variation(form);
        const hall = id === 'cave-pillars',
            veil = id === 'cave-curtains',
            lungs = id === 'cave-breath',
            roots = id === 'cave-roots';
        const bend = (v: number) => 1.34 * sin(0.318 * v + phase) + 0.47 * cos(v * 0.76 - 0.56 * phase);
        const width = (v: number) => (lungs ? 1.92 : roots ? 4.64 : 2.67) + 0.51 * sin(0.71 * v + phase);
        const wall = (v: number, s: number) => bend(v) + s * width(v);
        // Flowstone thickens on the fault shoulders, leaving alternating
        // alcoves between them. Mud and vapour follow the low seam instead.
        survey((i, u, v, g, e) => {
            const x = u - bend(v);
            const seam = noise(0.217 * u + phase, 0.279 * v) + 0.183 * g;
            const offset = abs(x) - width(v) + 0.76 * seam;
            const outer = max(offset, abs(v) - 10.73 + seam);
            const ledge = ramp(-0.98, 1.16, outer) + 0.86 * ramp(3.11, 6.83, outer + seam);
            const rib = 1 - abs(noise(0.21 * u + 0.16 * v, 0.66 * v + phase) + 0.19 * g);
            const flute = bell((outer - 0.45 + 0.43 * g) * 0.627) * rib;
            const rift = bell((x + 0.67 * seam) * 1.864);
            const floor = roots ? 0.47 * seam + 0.16 * g - 0.09 : 0.27 * seam + 0.071 * g;
            const fold = ledge * (1.157 + 0.32 * seam + 0.241 * g) + (lungs ? 3.16 : 1.18) * flute;
            const z = floor + fold - (lungs ? 0.71 : 0.118) * rift;
            const tint = 0.32 + 0.28 * g + 0.139 * seam + 0.17 * flute + 0.24 * rib + 0.243 * rift;
            shape(i, e, z, tint, 0.956, roots && outer < 0.41 ? 0 : undefined);
        });
        for (const s of [-1, 1]) {
            const groups = count(47 + s, 8, 11);
            for (let j = 0; j < groups; j++) {
                const key = 91 * j + (s + 1) * 620;
                const v = 11.57 * ((2 * (j + 0.51 + 0.41 * jitter(key + 271))) / groups - 1);
                const u = wall(v, s) + s * (roots ? 1.69 * jitter(key) - 2.31 : 4.91 * sample(key + 5) ** 1.63);
                const angle = atan2(1, wall(v + 0.5, s) - wall(v - 0.5, s));
                const size = (hall ? 1.87 : roots ? 1.02 : veil ? 1.46 : 0.89) * (0.71 + 0.86 * sample(key + 37));
                const n = count(key + 343, 3, veil ? 7 : 5);
                for (let i = 0; i < n; i++) {
                    const k = key + 5 * i;
                    const along = i ? 1.86 * jitter(k + 641) : 0;
                    const across = i ? (veil ? 0.32 : 1.18) * jitter(k + 44) : 0;
                    const x = u + along * cos(angle) - across * sin(angle);
                    const y = v + along * sin(angle) + across * cos(angle);
                    const r = i ? size * (0.237 + (veil || roots ? 0.761 : 0.46) * sample(k + 72)) : size;
                    const type = roots ? 'rootArch' : veil && i ? 'pendant' : lungs && !i ? 'fumarole' : 'flowstone';
                    feature(
                        type,
                        x,
                        y,
                        r,
                        k,
                        angle + (roots ? 1.77 : 0.29) * jitter(k + 86),
                        roots ? 'either' : 'land'
                    );
                }
            }
        }
        // Branching deposits mark the wet margins and connect adjacent groups.
        for (let j = 0; j < 151; j++) {
            const side = j % 2 ? 1 : -1;
            const v = 14.51 * jitter(j + 754);
            const u = wall(v, side) + side * (8.39 * sample(j + 76) ** 2 - 0.77);
            const seam = noise(0.31 * u, 0.47 * v + phase);
            if (seam < -0.16) continue;
            const r = 0.191 + 0.319 * sample(j + 318) + 0.31 * seam;
            const type = roots ? 'rootArch' : lungs || j % 3 ? 'flowstone' : 'calciteRose';
            feature(type, u, v, r, j + 653, phase + j * 2.4);
        }
        if (lungs || roots)
            for (let j = 0; j < 26; j++) {
                const v = 9.37 * jitter(j + 59);
                const u = bend(v) + (roots ? 1.49 : 0.54) * jitter(181 + j);
                const r = (roots ? 0.61 : 0.11) + 0.61 * sample(j + 87);
                feature(roots ? 'rootArch' : 'fumarole', u, v, r, 2121 + j, phase + j * 2.4, 'either');
            }
    }
    function sound({ form, survey, shape, noise, feature }: LandmarkSection) {
        const { phase, sample, jitter } = LandmarkPlan.variation(form);
        const { seat, radius, station } = SeafloorPlan.sound(form);
        const bank = (v: number) => 0.67 * sin(v * 0.38 + phase) + 0.39 * cos(v * 0.71 + phase);
        survey((i, u, v, g, e) => {
            const seam = noise(0.47 * u, 0.26 * v) + 0.51 * g;
            const groove = abs(u - bank(v)) - 5.89 + 0.83 * seam;
            const lip = ramp(-2.56, 1.31, groove);
            const step = ramp(0.27, 3.81, groove + 0.83 * g);
            const fissure = sin(u * 2.91 + v * 0.43 + seam * 4.73);
            const pillar = bell((groove - 1.84) * 0.44) * bell((v + 2.86) * 0.169);
            const rock = 1.12 + 0.81 * seam + 0.46 * noise(u * 1.39, v * 0.37) + 0.21 * fissure;
            const bed = lip * rock + step * (1.16 + 1.18 * seam) + 1.62 * pillar + 0.16 * g;
            // Continue the sounding boards down into the surveyed rock,
            // retaining the crumpled flanks and sediment of the ravine.
            const side = u < 0 ? -1 : 1;
            const t = station(side, v);
            const [x, y, peak] = seat(side, t);
            const offset = (u - x) * side;
            const shoulder = ramp(-2.36, -0.19, offset + 0.14 * seam);
            const support = shoulder * (1 - ramp(1.51, 3.57, offset + 0.38 * seam)) * bell((v - y) * 0.62);
            const seatLevel = peak - 0.78 - 0.79 * radius(t);
            const ribs = (0.21 + 0.31 * ramp(0.91, 2.67, offset)) * (seam + 0.51 * fissure);
            const rib = max(0, seatLevel + ribs);
            const z = bed + (rib - bed) * support;
            const light = 0.021 + 0.079 * g + lip * (0.18 + 0.19 * rock) + 0.16 * pillar + 0.18 * support;
            shape(i, e, z, light, 0.991);
        });
        for (let j = 0; j < 97; j++) {
            const side = j % 2 ? 1 : -1;
            const [x, y] = seat(side, sample(j + 763));
            const size = 0.37 + 0.73 * sample(987 + j);
            const u = x + side * (1.21 + size + 0.62 * sample(843 + j));
            feature(j % 6 ? 'reefMat' : 'gorgonian', u, y, size, j, 0.44 * jitter(139 + j));
        }
        for (let j = 0; j < 358; j++) {
            const v = 14.51 * jitter(j + 73);
            const u = (j % 2 ? 1 : -1) * (4.76 + 8.72 * sample(j + 419)) + bank(v);
            if (noise(0.43 * u, 0.53 * v) < -0.39) continue;
            const size = 0.42 + (j % 4 ? 0.68 : 1.78) * sample(j + 262) ** 2;
            const side = u < 0 ? -1 : 1;
            const [x, y] = seat(side, station(side, v));
            if (abs(y - v) < 1.13 * size && side * (u - x) < 0.97 + 1.13 * size) continue;
            feature(j % 4 ? 'reefMat' : 'gorgonian', u, v, size, j, 0.42 * phase + jitter(j));
        }
        for (let j = 0; j < 4; j++) {
            const v = j % 2 ? -7.42 : 7.14;
            feature(
                'shoal',
                bank(v) + 2.64 * jitter(j + 22),
                v + 1.83 * jitter(j + 711),
                1.11 + 0.85 * sample(j),
                j,
                1.57
            );
        }
    }

    // The same current cuts the sound and shapes its two reef crests. A colony
    // takes its height from the actual buttress, including in the plan view.
    function reefGarden({ id, form, survey, feature, shape, noise }: LandmarkSection) {
        const { phase, sample, jitter, count } = LandmarkPlan.variation(form);
        const towers = id === 'sea-fans',
            moons = id === 'sea-moons';
        const curve = LandmarkPlan.channel(phase);
        const channel = (u: number) => 0.74 * curve(u) + 0.083 * u + 0.38 * sin(u * 0.311 + phase);
        const gap = towers ? 3.29 + 0.91 * sample(99) : 7.82 + 1.14 * sample(31);
        const breadth = (u: number, s: number) =>
            gap + 0.71 * sin(u * 0.486 + phase * s) + 0.44 * noise(u * 0.31, s + phase);
        const bank = (u: number, s: number) => channel(u) + s * breadth(u, s);
        const flow = (x: number) => atan2(channel(x + 0.46) - channel(x - 0.46), 0.92);
        const mounds: { x: number; y: number; r: number }[] = [];
        if (towers) {
            const n = count(72, 4, 6),
                shift = 1.31 * jitter(222);
            const side = sample(238) < 0.5 ? -1 : 1;
            for (let j = 0; j < n; j++) {
                const x = shift + (j / (n - 1) - 0.5) * 16.1 + 0.56 * jitter(j + 761);
                const s = j % 2 ? side : -side;
                const r = (j === 1 ? 2.61 : 1.17) + 0.93 * sample(830 + j);
                mounds.push({ x, y: bank(x, s) + s * 0.42 * jitter(j + 12), r });
            }
        }
        survey((i, u, v, g, e) => {
            const distance = v - channel(u);
            const sand = noise(0.199 * u + phase, 0.215 * v);
            const side = distance < 0 ? -1 : 1;
            const outer = abs(distance) - breadth(u, side) + 0.463 * sand + 0.382 * g;
            const shelf = ramp(-0.78, 2.01, outer);
            const rim = bell((outer - 0.09) * 0.626);
            const grit = noise(0.841 * u, 0.472 * v) + 0.427 * g;
            const folds =
                0.043 * sin(7.1 * distance + 2.16 * (0.64 * sin(u * 0.669 + phase) + 0.19 * g) + 1.077 * sand);
            if (!towers) {
                const z =
                    (0.826 * shelf + 0.44 * rim) * (1.13 + 0.24 * grit) +
                    shelf * (0.42 * sand + 0.052 * g) +
                    0.247 * sand +
                    0.084 * g +
                    0.29 * folds -
                    0.27 * bell(distance * 0.412);
                const shade = 0.069 + 0.133 * grit + 0.085 * sand + 0.322 * shelf + 0.151 * rim;
                const pool = bell((u + 1.23) * 0.164) * bell((v + 1.66) * 0.191);
                shape(i, e, z, shade + 0.436 * pool + 0.042 * sin(8 * v + 5 * g), 0.986 - 0.239 * shelf);
                return;
            }
            // Stepped rock spurs face the channel. The sediment has finer
            // transverse ripples, and widens between the eroded headlands.
            const cross = noise(u * 0.53 + 0.128 * outer + phase, 0.18 * outer + side) + 0.361 * g;
            const vein = outer + 0.76 * cross + 0.437 * grit;
            const knuckle = bell((vein - 0.53) * 0.423);
            const crag = knuckle * (1.44 + 0.64 * cross) + 0.811 * bell((vein - 6.45) * 0.381) + 0.76 * shelf;
            const foot = ramp(-2.69, -0.821, vein);
            const crest = ramp(-1.28, 0.075, vein) * ramp(-4.84, -1.82, -vein);
            const ribs = 0.19 * sin(vein * 3.49 + 2.6 * grit) + 0.14 * sin(vein * 5.41 + 2.46 * cross);
            let crown = 0;
            for (const q of mounds) {
                const a = (u - q.x) / q.r,
                    b = (v - q.y) / q.r;
                if (abs(a) + abs(b) > 2.4) continue;
                const r = hypot(a + 0.183 * sand * b, b + 0.142 * grit * a);
                const flutes = 0.11 * sin(atan2(b, a) * 8 + phase) + 0.16 * grit;
                const skirt = ramp(-1.32, -0.209, -r * (1 + flutes));
                const pillar = 0.358 * (1 - ramp(0.26, 0.47, r + flutes * 0.32));
                crown = max(crown, q.r * (0.724 * skirt + pillar));
            }
            const cut = bell((vein + 1.43) * 1.89);
            const rock = (0.508 * cross + 0.183 * g + 0.162 * grit + 0.264 * ribs) * foot;
            const z =
                -0.731 +
                crag +
                rock +
                0.411 * crest +
                crown -
                0.34 * cut +
                0.26 * sand +
                0.064 * g +
                0.41 * folds -
                0.16 * bell(distance * 0.512);
            const detritus = 0.089 * noise(3.24 * u, 2.89 * v) + 0.067 * g;
            const tone =
                0.128 +
                0.28 * foot +
                0.29 * crest +
                0.101 * knuckle +
                0.16 * crown -
                0.231 * cut +
                0.103 * sand +
                0.13 * rock +
                detritus +
                0.293 * bell((distance - 0.26) * 0.691) +
                folds;
            shape(i, e, z, tone, 0.989);
        });
        for (const [j, q] of mounds.entries()) {
            feature('reefTower', q.x, q.y, q.r, j, 0.33 * flow(q.x) + 0.415 * jitter(j + 23));
            for (let k = 0; k < 7; k++) {
                const key = j * 50 + k;
                const a = phase + k * 2.39996;
                const x = q.x + q.r * (0.36 + 0.33 * sample(key + 162)) * cos(a),
                    y = q.y + q.r * 0.52 * sin(a);
                feature(
                    'gorgonian',
                    x,
                    y,
                    q.r * (0.176 + 0.305 * sample(k + j * 101)),
                    key,
                    0.18 * flow(x) + 0.76 * jitter(key * 3)
                );
            }
        }
        // Secondary reefs follow the strata out past the focus of the
        // scene. Leave breaks both along the bank and across its spurs.
        const extent = towers ? 21 : 15;
        const n = towers ? 97 : 31;
        for (let j = 0; j < n; j++) {
            const sign = j % 2 ? 1 : -1;
            const x = extent * jitter(500 + j);
            const y = bank(x, sign) + sign * (1.27 + 2.32 * jitter(j + 192));
            const bias = noise(0.353 * x + phase, 0.74 * y) + 0.42 * noise(x, 2 * y);
            if (bias < -0.42) continue;
            const size = (0.52 + 0.935 * sample(18 + j) ** 2) * (1 + 0.26 * bias);
            feature('gorgonian', x, y, size, j, 0.31 * flow(x) + 0.649 * jitter(j + 883));
        }
        const patches = towers ? 417 : 81;
        for (let j = 0; j < patches; j++) {
            const x = extent * jitter(1763 + j);
            const s = j % 2 ? 1 : -1;
            const v = -2.29 + 8.24 * sample(j + 1174) ** 1.37;
            const y = bank(x, s) + s * v;
            const habitat = noise(0.35 * x + phase, 0.74 * y) + 0.34 * noise(0.47 * x, y);
            if (habitat < -0.6 || abs(y - channel(x)) < 1.22) continue;
            const r = (0.301 + 0.527 * sample(1502 + j)) * (1 + 0.257 * habitat);
            feature('reefMat', x, y, r, j, flow(x) + 0.71 * jitter(j + 1928));
        }
        if (moons)
            for (let i = 0; i < 13; i++) {
                const x = jitter(746 + i) * 10.6;
                feature('hatchling', x, channel(x) + 5.207 * jitter(285 + i), 0.86 + sample(i + 620), i, i * 2.31);
            }
        const schools = count(986, towers ? 4 : 2, towers ? 7 : 4);
        for (let j = 0; j < schools; j++) {
            const x = ((j + 0.5 + 0.37 * jitter(j + 337)) / schools - 0.5) * 23.14;
            feature('shoal', x, channel(x) + 1.12 * jitter(j + 49), 0.904 + 0.712 * sample(j + 15), j, flow(x));
        }
    }
    function ravine({ id, form, survey, feature, shape, noise }: LandmarkSection) {
        const { phase, jitter, sample } = LandmarkPlan.variation(form);
        const fossil = id === 'cave-fossils';
        const bridge = LandmarkPlan.sleeper(form);
        const shoulders = [bridge.deck(0), bridge.deck(1)];
        const rear = (u: number) => -4.31 + 0.67 * sin(u * 0.38 + phase) + 0.42 * cos(u * 0.72);
        const fault = (v: number) => 0.82 * sin(v * 0.45 + phase);
        survey((i, u, v, g, e) => {
            const seam = noise(u * 0.26 + phase, v * 0.17) + 0.37 * g;
            const x = abs(u - fault(v)) - 2.33;
            const y = rear(u) - v + 0.49 * seam + 0.18 * g;
            const margin = max(v - 6.33 + seam, abs(u) - 10.91 + 1.34 * seam);
            const flank = max(0, 1.64 * ramp(-0.81, 2.13, margin) + 1.41 * ramp(3.17, 5.82, margin));
            const chip = noise(0.76 * u + phase, 0.34 * v) + 0.46 * g;
            // Expose tilted beds in the terrain itself. Fossils at their foot
            // can then take their datum from the local sediment at each bone.
            const steps = ramp(-1.48, 0.372, y) + 1.29 * ramp(0.68, 1.77, y) + ramp(2.17, 4.51, y + chip);
            const wall = fossil ? steps * (1.96 + 0.41 * chip + 0.59 * seam) : 1.11 * steps;
            const gorge = fossil ? 0 : (1 - ramp(-1.42, 1.37, x + 0.71 * seam)) * (2.73 + 0.66 * chip);
            const floor = 0.31 * seam + 0.096 * g + 0.072 * chip;
            let z = max(wall, flank * (1.07 + 0.38 * chip)) + floor - gorge;
            let tone = 0.39 + 0.24 * seam + 0.14 * chip + 0.21 * g - 0.14 * gorge;
            if (!fossil) {
                // Keep a level bearing under either shoulder. Each inclined
                // approach meets its own rock shelf at its final pair of posts.
                const [x, y, top] = shoulders[Number(u > 0)];
                const along = abs(u) - abs(x);
                const across = abs(v - y);
                const rock = ramp(-1.58, -0.39, along) * (1 - ramp(bridge.run + 0.91, 6.73, along));
                const span = 1 - ramp(bridge.halfDeck + 0.41, 2.72 + 0.37 * seam, across);
                const seat = 1 - ramp(0.58, 1.54, hypot(along, v));
                const ledge = (top - bridge.drop) * ramp(0.73, bridge.run - 0.45, along);
                z += (ledge - z) * max(seat, rock * span);
                const footway = bell((v - y + 0.23 * seam) * 1.47) * ramp(2.53, bridge.run, along);
                tone += footway * rock * (0.26 + 0.11 * chip);
            }
            shape(i, e, z, tone + 0.21 * bell((steps - 1.34) * 2.63), 0.96);
        });
        for (let j = 0; j < 132; j++) {
            const u = 12.48 * jitter(63 + j);
            const back = j % 4 !== 0;
            const v = back ? rear(u) + 1.46 - 6.21 * sample(j + 141) ** 1.38 : 6.79 + 3.77 * sample(j + 81);
            if (noise(u * 0.337, v * 0.26) < -0.34) continue;
            const r = 0.23 + (fossil ? 0.48 : 1.26) * sample(j + 235) ** 2;
            if (!fossil && abs(u) > bridge.span / 2 - r &&
                abs(v - shoulders[Number(u > 0)][1]) < bridge.halfDeck + r) continue;
            feature(fossil ? 'ammonite' : 'flowstone', u, v, r, j, (back ? 0 : Math.PI) + 0.73 * jitter(j + 319));
        }
    }
    function whaleGarden({ form, survey, feature, shape, noise }: LandmarkSection) {
        const { phase, jitter, sample } = LandmarkPlan.variation(form);
        const { head, span, axis } = SeafloorPlan.whale(form);
        // A nearly level silt bed supports the lower jaw and broken ribs. The
        // richest benthic growth follows the flanks of the buried carcass.
        survey((i, u, v, g, e) => {
            const t = min(1, max(0, (u - head) / span));
            const x = abs(v - axis(t));
            const mud = noise(0.21 * u, 0.36 * v) + 0.62 * g;
            const traces = bell((x - 2.23 + 0.5 * mud) * 0.82) * bell((u + 2) * 0.116);
            const ridge = ramp(5.26, 10.48, x + mud + 0.42 * sin(0.57 * u + phase));
            const shoulder = ridge * (1.16 + 1.58 * mud + 0.65 * noise(u, v));
            const z = 0.122 * mud + 0.106 * traces + 0.14 * bell((u + 7) * 0.71) * bell(v * 0.49) + shoulder;
            const tone = 0.15 + 0.13 * mud + 0.41 * traces + 0.17 * ridge + 0.074 * g;
            shape(i, e, z, tone, 0.984);
        });
        for (let j = 0; j < 153; j++) {
            const s = j % 2 ? 1 : -1;
            const t = sample(122 + j) ** 1.43;
            const x = head + span * t;
            const y = axis(t) + s * ((t > 0.51 ? 0.96 : 2.24) + 0.81 * jitter(381 + j));
            const size = 0.37 + 0.76 * sample(j + 449) ** 2;
            feature('nautilus', x, y, size, j, 0.83 * jitter(161 + j));
            if (j % 4 === 1) feature('reefMat', x, y + s * 0.43, size * 0.78, j, phase);
            if (j < 42) {
                const a = j * 2.39996 + phase;
                feature('nautilus', head - 2.13 + 2.43 * cos(a), 1.69 * sin(a), size * 0.67, j + 500, a);
            }
        }
        for (let j = 0; j < 148; j++) {
            const x = 14.5 * jitter(j + 64);
            const y = (j % 2 ? 1 : -1) * (7.82 + 3.41 * jitter(j + 279));
            if (noise(0.53 * x, 0.34 * y) < -0.26) continue;
            const size = 0.37 + (j % 6 ? 0.56 : 1.4) * sample(j + 951);
            feature(j % 6 ? 'reefMat' : 'gorgonian', x, y, size, j, phase + 0.31 * j);
        }
        feature('shoal', head - 1.88, -2.79, 1.42, 5, phase);
        feature('shoal', head + span * 0.77, 3.11, 1.14, 3, phase);
    }
    function current({ form, survey, feature, shape, noise }: LandmarkSection) {
        const { jitter, sample } = LandmarkPlan.variation(form);
        const { axis, rocks } = SeafloorPlan.saddle(form);
        survey((i, u, v, g, e) => {
            const d = abs(v - axis(u));
            const grit = noise(u * 0.47, v * 0.86) + 0.64 * g;
            const shore = ramp(3.32, 8.29, d + 0.61 * grit);
            const spur = shore * (1.86 + 1.42 * grit + 0.72 * noise(u * 0.26, v * 0.47));
            let crest = 0;
            for (const p of rocks) {
                const r = hypot((u - p.x) * 0.88, v - p.y) / p.r;
                crest += p.h * bell(r * 1.37) * (1 + 0.39 * grit + 0.26 * noise(u * 2.7, v * 1.34));
            }
            const sheet = bell((d - 1.33 - 0.31 * grit) * 0.91);
            shape(
                i,
                e,
                0.087 * g + spur + crest,
                0.096 + 0.14 * grit + 0.17 * sheet + 0.18 * shore + 0.054 * crest,
                0.99
            );
        });
        for (let j = 0; j < 245; j++) {
            const x = 14.83 * jitter(196 + j);
            const y = axis(x) + (j % 2 ? 1 : -1) * (4.38 + sample(512 + j) * 6.83);
            if (noise(0.32 * x, 0.51 * y) < -0.43) continue;
            const angle = atan2(axis(x + 0.41) - axis(x - 0.41), 0.82);
            const r = 0.43 + (j % 5 ? 0.56 : 1.64) * sample(85 + j) ** 2;
            feature(j % 5 ? 'reefMat' : 'gorgonian', x, y, r, j, angle + 0.47 * jitter(j));
        }
        for (const p of rocks) {
            for (let j = 0; j < 22; j++) {
                const a = j * 2.39996,
                    r = p.r * sample(j + 319);
                feature('reefMat', p.x + r * cos(a), p.y + r * sin(a), 0.42 + 0.37 * sample(j + 110), j, a);
            }
        }
    }
    function upwelling({ form, survey, feature, shape, noise }: LandmarkSection) {
        const { phase, count, jitter, sample } = LandmarkPlan.variation(form);
        const rim = (a: number) => 8.07 + 1.24 * cos(3 * a + phase) + 0.66 * sin(7 * a + phase);
        survey((i, u, v, g, e) => {
            const a = atan2(v, u);
            const r = hypot(u, v * 1.17);
            const d = r - rim(a) + 0.54 * g;
            const vent = ramp(-3.41, 0.16, d);
            const crack = noise(0.53 * u, 0.41 * v) + 0.56 * g;
            const lip = bell(d * 0.48) * (1.42 + 0.81 * sin(5 * a + phase) + 1.31 * crack);
            const basin = 0.34 * crack + 0.62 * vent + lip - 0.94 * bell(r * 0.37);
            const tone = 0.09 + 0.18 * vent + 0.19 * crack + 0.17 * lip + 0.41 * bell(r * 0.47);
            shape(i, e, basin, tone, 0.99);
        });
        // The strongest upwelling carries a large, high raft. Smaller blocks
        // and the debris below each trace the same broken volcanic rim.
        for (let j = 0; j < 217; j++) {
            const a = phase + 2.39996 * j,
                r = rim(a) + 4.73 * jitter(j + 732);
            const size = 0.34 + (j % 6 ? 0.58 : 1.19) * sample(j + 251);
            feature(j % 6 ? 'reefMat' : 'gorgonian', r * cos(a), 0.86 * r * sin(a), size, j, a);
        }
        for (let j = 0; j < 3; j++) {
            const a = phase + 2.093 * j;
            feature('shoal', 5.49 * cos(a), 5.49 * sin(a), 1.06 + 0.31 * sample(j + 252), j, a + 1.57);
        }
        const n = count(72, 6, 9);
        for (let j = 0; j < n; j++) {
            const a = phase + ((j + 0.21 * jitter(j + 781)) * 6.28319) / n;
            const r = rim(a) + 1.32 * jitter(8 + j);
            const x = r * cos(a),
                y = r * sin(a) * 0.86;
            const size = 1.61 + 1.24 * sample(21 + j);
            for (let k = 0; k < 2; k++) {
                const key = 7 * j + k;
                const t = a + (k ? 1 : -1) * (0.71 + 0.39 * jitter(916 + key));
                feature('pumice', x + 2.48 * cos(t), y + 2.48 * sin(t), 0.42 + sample(134 + key), key, t);
            }
            feature('pumice', x, y, size, j, a);
        }
        feature('pumice', 0.93 * jitter(736), 0.88 * jitter(84), 4.34 + 0.74 * sample(621), 17, phase);
    }
    function snowfield({ form, survey, feature, shape, noise }: LandmarkSection) {
        const { phase, count, jitter, sample } = LandmarkPlan.variation(form);
        const flow = LandmarkPlan.channel(phase);
        const track = (u: number) => 2.16 * flow(u) + 0.14 * u;
        const groups = count(124, 3, 5);
        const schools = Array.from({ length: groups }, (_, j) => {
            const x = 18.63 * ((j + 0.38 + 0.17 * jitter(2 + j)) / groups - 0.5);
            return { x, size: j === 1 ? 3.02 : 1.74 + 0.97 * sample(50 + j) };
        });
        survey((i, u, v, g, e) => {
            const silt = noise(0.28 * u, 0.31 * v) + 0.26 * g;
            const dune = v + 0.56 * flow(u) + 1.67 * silt;
            const bank = ramp(6.21, 13.58, hypot(u * 0.61, v) + 1.43 * silt);
            const ridge = 0.5 + 0.5 * cos(dune * 1.78 + phase);
            const d = v - track(u);
            let wake = 0;
            // A narrow streak resumes its pale coating behind each shoal.
            for (const p of schools) {
                const along = (u - p.x) / p.size;
                if (along < -3.29 || along > 0.81) continue;
                const spread = (0.38 - 0.113 * along) * p.size;
                const across = d / spread + 0.23 * g;
                const tail = ramp(-3.29, -0.36, along) * (1 - ramp(0.27, 0.81, along));
                wake = max(wake, tail * (bell(0.84 * across) + 0.45 * bell(3.77 * (abs(across) - 1.48))));
            }
            const powder = (1 - bank) * (0.63 + 0.19 * silt + 0.17 * ridge);
            const z = 0.74 * powder + 0.31 * silt + 0.094 * ridge + bank * (0.92 + 0.81 * g) - 0.28 * wake;
            shape(i, e, z, 0.063 + powder + 0.11 * g - 0.86 * wake, 0.994);
        });
        for (const [j, p] of schools.entries()) {
            const dir = atan2(track(p.x + 0.84) - track(p.x - 0.84), 1.68);
            feature('nightShoal', p.x, track(p.x), p.size, j, dir);
        }
        for (let j = 0; j < 139; j++) {
            const x = 15.62 * jitter(j + 72),
                y = 12.83 * jitter(j + 217);
            feature('flakes', x, y, 0.71 + 1.68 * sample(j + 53), j, phase + 0.51 * jitter(323 + j));
            if (abs(y) > 8.17 && noise(x * 0.38, y * 0.46) > -0.27)
                feature('gorgonian', x, y, 0.58 + 1.27 * sample(j + 113), j, phase + 1.31 * j);
        }
    }
    function blackSmokers({ form, survey, shape, feature, noise }: LandmarkSection) {
        const { phase, sample, jitter, count } = LandmarkPlan.variation(form);
        const fissure = (x: number) => 1.21 * sin(x * 0.438 + phase) + 0.54 * sin(x * 0.855) + 0.192 * x;
        const wind = phase + 0.32;
        // A main chimney and its satellites share a mineral apron centred
        // on the fracture. The two banks uplift by unequal amounts.
        const n = count(1, 4, 7),
            core = count(195, 1, n - 2);
        const mouths = Array.from({ length: n }, (_, i) => {
            const x = ((i + 0.086 * jitter(i + 18)) / (n - 1) - 0.5) * 16.54;
            const y = fissure(x) + (sample(i + 38) > 0.4 ? 1 : -1) * (0.217 + 1.529 * sample(i + 91));
            const h = i === core ? 4.23 + 0.65 * sample(111) : 1.52 + 2.104 * sample(i + 66) ** 1.481;
            return { x, y, h };
        });
        survey((i, x, y, g, e) => {
            const v = y - fissure(x);
            const joints = noise(0.284 * x, 0.43 * y);
            const vein = v + 0.32 * g + 0.441 * joints;
            const d = abs(vein);
            const rib = abs(noise(x * 0.34 - y * 0.17, y * 0.47 + x * 0.19) + 0.18 * noise(0.67 * x, 0.98 * y));
            const basalt = bell((d - 2.731 - 0.534 * joints) * 0.43);
            const ash = bell((d - 3.79 + 1.26 * g) * 0.494);
            let apron = 0, crust = 0;
            if (d < 6.12)
                for (const q of mouths) {
                    const a = (x - q.x) / q.h,
                        b = (y - q.y) / q.h;
                    const r2 = a * a + b * b;
                    apron = max(apron, 1 - 1.803 * r2 + 0.091 * g);
                    // Pale mineral crust traces the broken shoulder around the hot vent.
                    const rim = 1 - 5.7 * abs(r2 - 0.32 + 0.081 * joints + 0.048 * g);
                    crust = max(crust, rim * (0.62 + 0.38 * g));
                }
            const block = noise(x * 0.115, y * 0.137);
            const bank = (vein > 0 ? 1.12 : 0.69) + 0.233 * joints;
            const ridge = basalt * bank * (0.813 + 0.572 * rib);
            const bed = 0.491 * block + 0.17 * g + 0.22 * joints + ridge + 0.123 * ash - 0.413 * bell(d * 1.318);
            const z =
                bed + apron * (0.98 + 0.363 * joints) + 0.451 * ramp(6, 11, d) * (0.913 - 1.221 * rib + 0.474 * block);
            const tint =
                0.481 + 0.233 * g + 0.132 * ash - 0.126 * basalt + 0.398 * rib - 0.127 * bell(d * 1.12) - 0.252 * apron + 0.43 * crust;
            shape(i, e, z, tint, 0.982);
        });
        // Reserve the live shafts first, then grow smaller vents along the
        // fracture and tube colonies just outside the sulphide skirts.
        const occupied = mouths.map(({ x, y, h }) => ({ x, y, radius: 0.26 * h }));
        const fits = (x: number, y: number, radius: number) => {
            for (const p of occupied)
                if ((x - p.x) ** 2 + (y - p.y) ** 2 < (radius + p.radius) ** 2) return false;
            occupied.push({ x, y, radius });
            return true;
        };
        mouths.forEach(({ x, y, h }, i) => {
            feature('smoker', x, y, h, i, wind);
            const cluster = count(i + 196, 1, 3);
            for (let q = 0; q < cluster; q++) {
                const k = 71 * i + q;
                const size = h * (0.168 + 0.352 * sample(k + 417));
                for (let step = 0; step < 5; step++) {
                    const angle = q * 2.391 + phase + 0.223 * jitter(i + 104) + step * 1.29;
                    const r = (0.37 + 0.098 * sample(k + 273) + step * 0.023) * h;
                    const u = x + cos(angle) * r, v = y + sin(angle) * r;
                    if (!fits(u, v, 0.26 * size)) continue;
                    feature('smoker', u, v, size, k + 5, wind);
                    break;
                }
            }
        });
        mouths.forEach(({ x, y, h }, i) => {
            for (let q = 0; q < 12; q++) {
                const k = 71 * i + q;
                const angle = q * 2.391 + phase + 0.223 * jitter(i + 104);
                const r = (0.441 + sample(k + 272) * 0.261) * h;
                const u = x + cos(angle) * r, v = y + sin(angle) * r;
                const size = 0.302 + 0.545 * sample(173 + k);
                if (fits(u, v, 0.59 * size)) feature('sulphide', u, v, size, k, angle);
            }
        });
        for (let j = 0; j < 286; j++) {
            const x = jitter(223 + j) * 14.47,
                y = fissure(x) + jitter(41 + j) * 9.37;
            const d = abs(y - fissure(x));
            const size = 0.163 + 0.492 * sample(j + 711);
            if (d < 0.54 || noise(x * 0.43, y * 0.58) < -0.272 || !fits(x, y, size * 0.59)) continue;
            feature(d > 5.71 && j % 4 === 0 ? 'gorgonian' : 'sulphide', x, y, size, j, phase + 2.4 * j);
        }
    }
    const sections: Record<string, (field: LandmarkSection) => void> = {
        'nat-smokers': blackSmokers,
        'cave-cascades': cataract,
        'sea-brine': cataract,
        'sea-bluehole': platform,
        'cave-roses': platform,
        'cave-pearl': platform,
        'cave-hourglass': platform,
        'cave-pillars': gallery,
        'cave-curtains': gallery,
        'cave-breath': gallery,
        'cave-roots': gallery,
        'sea-whalefall': whaleGarden,
        'sea-mother': reefGarden,
        'sea-fans': reefGarden,
        'sea-harp': sound,
        'sea-snow': snowfield,
        'sea-pumice': upwelling,
        'sea-moons': reefGarden,
        'sea-ribbons': current,
        'cave-sleeper': ravine,
        'cave-fossils': ravine
    };
    return sections;
})();
