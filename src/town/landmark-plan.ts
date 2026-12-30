// Coordinates are in local units, with +Y downstream or seaward. Reserve the
// same catchment, headlands and rock groups before drawing either projection.
interface SiteLobe {
    x: number;
    y: number;
    rx: number;
    ry: number;
    height: number;
    angle: number;
}
interface WonderField {
    lobes: SiteLobe[];
    phase: number;
    meander: (y: number) => number;
}
const LandmarkPlan = (() => {
    const { sin, cos, PI } = Math;
    const tau = PI * 2;
    // Key individual choices so a finer tessellation can't advance an RNG and
    // change the layout. Neither the date nor a translated name enters the seed.
    function seed(worldSeed: number, identity: string | number) {
        let h = worldSeed ^ 2166136261;
        for (const c of String(identity)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
        return h >>> 0;
    }
    function variation(form: number) {
        function sample(slot: number) {
            let k = form ^ Math.imul(slot + 1, 0x9e3779b1);
            k = Math.imul(k ^ (k >>> 16), 0x7feb352d);
            k = Math.imul(k ^ (k >>> 15), 0x846ca68b);
            return ((k ^ (k >>> 16)) >>> 0) / 4294967296;
        }
        const jitter = (slot: number) => sample(slot) * 2 - 1;
        const count = (slot: number, lo: number, hi: number) => lo + Math.floor(sample(slot) * (hi - lo + 1));
        const phase = sample(0) * tau;

        // On exposed cliffs the bed breaks along planes. A continuous triangulated
        // field keeps each face straight, even across a steep change in elevation.
        const facet = (x: number, y: number) => {
            const i = Math.floor(x),
                j = Math.floor(y);
            const a = x - i,
                b = y - j;
            const corner = i + j * 421 + 61519;
            if (a + b <= 1) return jitter(corner) * (1 - a - b) + jitter(corner + 1) * a + jitter(corner + 421) * b;
            return jitter(corner + 422) * (a + b - 1) + jitter(corner + 421) * (1 - a) + jitter(corner + 1) * (1 - b);
        };
        return { sample, jitter, count, phase, facet };
    }
    function field(id: string, form: number): WonderField {
        const { sample, count, phase, jitter } = variation(form);
        const lobes: SiteLobe[] = [];
        const push = (x: number, y: number, rx: number, ry: number, height: number, angle = 0) => {
            lobes.push({ x, y, rx, ry, height, angle });
        };
        const bend = 1.5 + sample(901) * 1.2,
            frequency = 0.22 + sample(902) * 0.145;
        const meander = (v: number) => bend * sin(phase + v * frequency) + 0.46 * cos(1.2 * phase + 0.53 * v);
        switch (id) {
            case 'nat-travertine': {
                // Each lobe spans one sill-to-sill reach. The sweep broadens
                // below the spring; different rims need not have the same fall.
                const n = count(1, 9, 13),
                    pitch = 18 / n,
                    grade = 0.109 + 0.055 * sample(2);
                let top = -9;
                for (let i = 0; i < n; i++) {
                    const toe = i === n - 1 ? 9 : -9 + pitch * (i + 1 + 0.238 * jitter(i + 20));
                    const v = (top + toe) / 2;
                    const fan = sin((PI * (v + 9)) / 18);
                    const width = (1.34 + 3.62 * fan + 0.088 * v) * (1 + 0.27 * jitter(i + 43));
                    push(meander(v) + 0.46 * jitter(i + 71), v, width, (toe - top) / 2, (9 - v) * grade);
                    top = toe;
                }
                break;
            }
            case 'nat-sinkholes': {
                // Collapse along one curved fracture, with an enlarged hall
                // between the higher swallow hole and the downstream resurgence.
                const n = count(1, 3, 5),
                    hall = count(2, 1, n - 2);
                const spans = Array.from({ length: n }, (_, i) => (i === hall ? 2.37 : 0.69 + 0.85 * sample(i + 3)));
                const scale = 20 / spans.reduce((a, b) => a + b);
                let top = -10;
                for (let i = 0; i < n; i++) {
                    const reach = spans[i] * scale,
                        v = top + reach / 2;
                    const width = (i === hall ? 3.38 : 1.18) + 1.29 * sample(i + 20);
                    const skew = Math.atan((meander(v - 1) - meander(v + 1)) * 0.42);
                    push(
                        meander(v) + 0.68 * jitter(63 + i),
                        v,
                        width,
                        reach * 0.445,
                        0.54 + 0.84 * sample(i + 37),
                        skew
                    );
                    top += reach;
                }
                break;
            }
            case 'nat-dunes': {
                // A continuous train of dunes with sweeping horns and an occasional
                // saddle. Outer crests run beyond the survey, not into a flat plinth.
                const pitch = 6.27 + 1.32 * sample(6);
                const drift = 0.26 * jitter(19);
                for (let i = -4; i <= 4; i++) {
                    const j = i + 4;
                    const high = i === 0 ? 2.98 + 0.56 * sample(21) : 1.73 + 0.94 * sample(j + 37);
                    push(
                        jitter(91 + j) * 4.3,
                        pitch * i + 0.59 * jitter(j + 47),
                        6.58 + sample(j + 25) * 4.1,
                        pitch,
                        high,
                        drift + 0.111 * jitter(j + 84)
                    );
                }
                break;
            }
            case 'nat-pinnacles': {
                // Solution follows two intersecting sets of limestone joints.
                // A fork diverts part of a ridge, leaving traversable gullies.
                const rake = jitter(41) * 0.69,
                    forks = count(95, 3, 5),
                    main = count(893, 0, forks - 1);
                const skew = 0.204 + 0.353 * sample(118);
                for (let j = 0; j < forks; j++) {
                    const side = j - (forks - 1) * 0.5;
                    const lane = side * 3.878 + 0.653 * jitter(391 + j);
                    const n = j === main ? 8 : count(368 + j, 4, 7);
                    const offset = jitter(25 + j) * 2.714;
                    const bend = skew * jitter(482 + j);
                    const summit = offset + 3.52 * jitter(764 + j);
                    for (let i = 0; i < n; i++) {
                        const key = j * 61 + i;
                        const along = offset + (i - (n - 1) * 0.5 + 0.293 * jitter(key + 7)) * 2.559;
                        const axis = lane + 0.813 * meander(along) + bend * along + 0.579 * jitter(321 + key);
                        const reach = Math.hypot(axis * 0.084, along * 0.079);
                        if (reach > 1.07 || (Math.abs(along - summit) > 1.7 && sample(key + 908) < 0.121)) continue;
                        const width = 0.917 + 1.187 * sample(key + 256);
                        const high = Math.exp(-(((along - summit) * 0.257) ** 2));
                        const h =
                            (3.3 + 3.76 * sample(key + 648) + high * (j === main ? 4.72 : 2.96)) *
                            (1.086 - 0.574 * reach ** 2);
                        push(
                            axis * cos(rake) - along * sin(rake),
                            along * cos(rake) + axis * sin(rake),
                            width * 0.853,
                            width * 1.27,
                            h,
                            rake - bend + jitter(748 + key) * 0.274
                        );
                    }
                }
                break;
            }
            case 'magic-candles': {
                // Fumaroles follow the local fracture, with the tallest
                // chimneys either side of the principal vent.
                const n = count(7, 9, 15),
                    hub = 0.49 + jitter(693) * 0.183;
                for (let i = 0; i < n; i++) {
                    const u = (i + 0.24 + 0.222 * jitter(13 + i)) / n;
                    const x = 17.87 * (u - 0.5),
                        y = meander(x) + 1.24 * jitter(i + 48);
                    const h = 2.63 + 1.615 * sample(i + 297) + 5.15 * Math.exp(-((u - hub) ** 2) * 19);
                    const r = 1.069 + 0.788 * sample(85 + i);
                    push(x, y, r, r * 1.18, h, 0.37 * jitter(73 + i));
                    if (i % 3 === 1) {
                        const v = y + (sample(i + 93) < 0.5 ? -1 : 1) * (2.2 + 1.63 * sample(i + 918));
                        push(
                            x + 0.93 * jitter(746 + i),
                            v,
                            r * 0.864,
                            r * 0.916,
                            h * (0.442 + 0.21 * sample(i + 538)),
                            0.237 * jitter(i)
                        );
                    }
                }
                break;
            }
            case 'nat-arches': {
                const openings = count(1, 2, 4),
                    main = count(66, 0, openings - 1);
                // Older breaches are wider. The remaining headland narrows
                // and bends out to sea towards the last standing buttress.
                const spans = Array.from(
                    { length: openings },
                    (_, i) => (main === i ? 1.53 : 0.84) + 0.29 * sample(8 + i)
                );
                const scale = 17 / spans.reduce((sum, span) => sum + span);
                let x = -8.5;
                for (let i = 0; i <= openings; i++) {
                    const inland = (8.5 - x) / 17;
                    push(
                        x,
                        1.88 - 3.68 * inland + 0.56 * meander(x) + 0.29 * jitter(3 + i),
                        0.81 + 0.3 * sample(27 + i) + (i === 0 ? 0.76 : 0),
                        1.24 + 0.69 * inland + 0.45 * sample(i + 17),
                        3.42 + 2.02 * inland + 0.66 * sample(20 + i) + 0.58 * cos(0.34 * x + phase)
                    );
                    if (i < openings) x += spans[i] * scale;
                }
                break;
            }
            case 'nat-mangrove': {
                const n = count(1, 5, 8);
                for (let i = 0; i < n; i++) {
                    const s = i % 2 === 0 ? -1 : 1;
                    const y = ((i + 0.5) * 16) / n - 8;
                    const x = meander(y) + s * (3.05 + sample(i + 5) * 2.73);
                    push(
                        x,
                        y,
                        1.83 + sample(i + 12) * 1.15,
                        2.52 + sample(i + 33) * 1.1,
                        0.68 + 0.61 * sample(i + 97),
                        0.33 * jitter(i + 20)
                    );
                }
                break;
            }
            case 'magic-saltglass': {
                // Fractured plates inherit one strike. New brine pans accrete
                // along the main joint and its splays, sometimes merging.
                const strike = jitter(3) * 0.38;
                push(0.74 * jitter(5), jitter(6), 3.4 + sample(7), 3.85 + sample(8), 1.37, strike);
                const n = count(1, 6, 10);
                for (let i = 0; i < n; i++) {
                    const a = phase + i * 2.4 + 0.29 * jitter(11 + i);
                    const r = 4.73 + 3.48 * sample(26 + i);
                    const w = 1.14 + 2.07 * sample(43 + i);
                    push(
                        r * cos(a) * 1.13,
                        r * sin(a) * 0.91,
                        w,
                        w * (0.54 + 0.77 * sample(52 + i)),
                        0.48 + 1.17 * sample(68 + i),
                        strike + 0.19 * jitter(83 + i)
                    );
                }
                break;
            }
        }
        return { lobes, phase, meander };
    }
    // A single centreline controls both banks, the spill lips and the
    // plunge pools cut into the survey below. Surface detail never advances
    // the stream used to position the tributaries.
    function aerialRiver(form: number) {
        const { sample, jitter, phase } = variation(form);
        const amp = 2.13 + 1.14 * sample(1),
            curl = 6.41 + 2.81 * sample(2);
        const level = 7.96 + 1.14 * sample(3);
        const delta = 2.41 * sample(18);
        const reach = 10.61 + 0.773 * sample(17);
        const clamp = (t: number) => Math.max(0, Math.min(1, t));
        function blend(lo: number, hi: number, t: number) {
            const f = clamp((t - lo) / (hi - lo));
            return f * f * (3 - 2 * f);
        }
        const end = (t: number) => Math.min(t, 1 - t);
        const inner = (t: number) => blend(0.058, 0.185, end(t));
        const basinT = 0.052;
        const center = (t: number) => (t < 0.5 ? basinT : 1 - basinT);
        const left = 0.846 + 0.247 * sample(35),
            right = 0.884 + 0.23 * sample(36);
        const springWidth = (t: number) => (t < 0.5 ? left : right);
        // A square-root cap needs closely spaced stations at its tip.
        // Ease into uniform spacing before the first possible spill.
        function station(u: number) {
            const d = end(u);
            if (d >= 0.095) return u;
            const f = d / 0.095;
            const offset = d * f * (2 - f);
            return u < 0.5 ? offset : 1 - offset;
        }
        function course(t: number) {
            const y = (s: number) => amp * sin(s * curl + phase) + 0.659 * sin(14.32 * s + delta);
            return y(t) * inner(t) + y(center(t)) * (1 - inner(t));
        }
        // A single continuous cross-section opens into a spring on either
        // island. At the very ends the pool closes to exactly one point.
        function span(t: number) {
            const d = end(t);
            const mouth = Math.sqrt(Math.max(0, 1 - Math.max(0, 1 - d / basinT) ** 2));
            const throat = blend(basinT, 0.096, d);
            const spring = springWidth(t) * (1 - throat * (0.261 + 0.13 * sin(71 * t + delta) + 0.061 * cos(129 * t)));
            const width =
                (1.627 + 0.363 * sin(t * 10.16 + phase) + 0.216 * sin(t * 19.31 - delta)) *
                Math.max(0, sin(PI * t)) ** 0.328;
            return mouth * (spring + (width - spring) * inner(t));
        }
        const surface = (t: number) =>
            level + 1.26 * cos(t * 7.93 + phase) + 0.73 * sin(t * 13.54 + delta) + 0.34 * sin(t * 21 + phase);
        function flow(t: number, offset: number, above = 0): [number, number, number] {
            const width = span(t),
                free = inner(t);
            const curlBank = 0.09 * sin(34.9 * t + phase) + 0.059 * sin(58 * t + delta);
            const bank = width * offset * (1 + curlBank * free);
            const ripples = 0.034 * sin(96 * t + 7 * offset + phase) + 0.017 * sin(271 * t + 31 * offset);
            const level = surface(center(t));
            const tilt = offset * (0.279 * sin(t * 10.1 + phase) + 0.044 * offset);
            const z = level + free * (surface(t) - level + width * (tilt + ripples));
            return [reach * (2 * t - 1), course(t) + bank, z + above];
        }
        function inlet(x: number, y: number) {
            const t = clamp((x / reach + 1) * 0.5);
            const [, v, level] = flow(t, 0);
            if (end(t) <= basinT) {
                // Use the whole elliptical shore, including the dry land
                // beyond its tip. A vertical slice there has no width.
                const dx = (x - reach * (2 * center(t) - 1)) / (2 * reach * basinT);
                const ry = springWidth(t);
                return { distance: (Math.hypot(dx, (y - v) / ry) - 1) * ry, z: level };
            }
            const width = flow(t, 1)[1] - v;
            const lateral = Math.abs(y - v) - width;
            const offset = Math.max(-1, Math.min(1, (y - v) / width));
            // The river banks on a turn. A centreline elevation can leave
            // the low bank above the water, especially at a steep spring.
            return { distance: lateral, z: flow(t, offset)[2] };
        }
        const lips =
            sample(4) < 0.412
                ? [0.21 + 0.044 * jitter(20), 0.772 + 0.057 * jitter(21)]
                : [0.184 + 0.043 * jitter(6), 0.493 + 0.065 * jitter(8), 0.817 + 0.045 * jitter(7)];
        const basins = lips.map((t, i) => {
            const side = i === 1 && lips.length === 3 && sample(19) > 0.56 ? -1 : 1;
            const [x, y] = flow(t, side);
            const shift = 0.87 + 0.515 * sample(98 + i);
            const turn = 0.451 + 0.519 * sample(81 + i);
            const radius = 1.172 + 0.55 * sample(60 + i);
            return { t, side, x: x + turn, y: y + side * shift, radius, turn, shift };
        });
        return { flow, span, basins, course, reach, inlet, center, station };
    }
    // Sample the same folded front for the ground exposure, map and translucent air pass.
    function curtain(form: number) {
        const { sample, count, phase } = variation(form);
        const folds = count(6, 3, 5),
            swing = 1.5 + 1.18 * sample(4);
        const path = (x: number) => swing * sin(0.43 * x + phase) + 0.58 * cos(0.86 * x + 0.421 * phase);
        const slice = (t: number, fold: number) => {
            const x = (t - 0.5) * (30 - 2.173 * fold);
            const a = t * 11 + phase + fold * 1.81;
            const y = path(x) + 2.21 * (fold - (folds - 1) * 0.5) + 0.521 * sin(a * 1.4);
            const fade = Math.pow(Math.max(0, sin(t * PI)), 0.382);
            const base = 1.442 + fold * 0.68 + 0.743 * (1 + cos(a)) + 0.142 * sin(x * 2.21) + 0.499 * fold;
            const rise = fade * (5.44 + 3.152 * (1 + sin(0.626 * a)) + 0.318 * cos(2.312 * x));
            const point = (h: number): [number, number, number] => [
                x + h * (0.91 + 0.373 * sin(a * 0.7)),
                y + h * (0.461 + 0.377 * cos(a)) + sin(4 * x + phase) * 0.191,
                base + rise * h
            ];
            return { point, fade };
        };
        return { folds, path, slice };
    }
    // Tide height, impact zone and standing curl all use the same crest.
    function breaker(form: number) {
        const { phase, sample, jitter } = variation(form);
        const peak = 0.49 + 0.16 * jitter(441);
        const span = 11.51 + 1.35 * sample(21);
        const rise = 9.02 + 2.73 * sample(46);
        const reach = 2.677 + sample(66);
        const bend = 1.32 + 0.89 * sample(36);
        const track = (t: number) =>
            bend * cos(t * 6.38 + phase) + 1.07 * sin(12.43 * t + phase * 0.38) + 0.681 * (t - 0.5);
        const volume = (t: number) => Math.max(0, sin(PI * t)) ** 0.617;
        const height = (t: number) => {
            const front = 0.6 + 0.398 * Math.exp(-((t - peak) ** 2) * 46.26);
            const heave = 0.089 * sin(26 * t + phase) + 0.051 * cos(48.23 * t) + 0.031 * sin(85 * t + 2.74);
            return rise * volume(t) * (front + heave);
        };
        const face = (t: number, v: number, d = 0): [number, number, number] => {
            const h = height(t),
                surge = volume(t);
            const wrinkle =
                sin(157 * t + 3.4 * v + phase) + 0.41 * cos(377 * t - 9.91 * v) + 0.283 * sin(698 * t + 11 * v);
            const hair = 0.018 * wrinkle + 0.022 * sin(29 * t + 6 * v);
            const curl = reach * (1 - v) ** 4.38 + (1.574 + 0.462 * sin(15 * t + phase)) * v ** 5 + hair;
            const x = (t * 2 - 1) * span + surge * (v ** 2 * 0.817 + 0.159 * sin(4.1 * v + phase));
            const y = track(t) + surge * (curl - 0.922 * sin(v * PI) + 0.136 * sin(18 * t + 5 * v)) + d;
            const z = h * (sin(1.863 * v) ** 1.06 - 0.131 * v ** 18) + surge * hair * 0.918;
            return [x, y, z];
        };
        const gyres = [-1, 1].map((side) => {
            const t = side < 0 ? 0.057 : 0.931;
            return {
                cx: (2 * t - 1) * span + 1.21 * side,
                cy: track(t) + 3.18 + 0.443 * jitter(88 + side),
                side,
                radius: 1.38 + 0.882 * sample(467 + side)
            };
        });
        return { span, track, reach, face, volume, height, peak, gyres };
    }
    // Weathering cuts sharp grooves along the local rock fabric. Using the
    // same physical axes at every scale keeps crags and tributaries connected.
    function bedrock(form: number) {
        const rock = NoiseCore.simplex2(form ^ 0x3920ac67);
        const rift = (x: number, y: number) => 0.34 - Math.abs(rock(x, y));
        return (across: number, along: number) => {
            const shift = 0.39 * rock(across * 0.39, along * 0.23);
            const u = 0.72 * across + 0.31 * along + shift,
                v = along - 0.26 * across;
            const promontory = rift(0.73 * u, 0.924 * v);
            const scarp = rift(1.81 * u - 0.24 * v, 2.72 * v + 0.241 * promontory);
            const cut = rift(6.04 * u, 4.78 * v + scarp * 0.154);
            return 1.12 * promontory + 0.516 * scarp + 0.24 * cut + 0.107 * rift(9.42 * u + v, 12.1 * v);
        };
    }

    function carapace(form: number) {
        const joints = bedrock(form);

        const { phase, jitter, sample } = variation(form);
        const width = 6.824 + 0.691 * sample(3),
            length = 7.513 + 0.491 * sample(16);
        const peak = 3.95 + 1.732 * sample(122),
            axis = 0.311 * jitter(112);
        const tip = -1.61 + 0.515 * jitter(627);
        const roll = 0.647 * jitter(205);
        const noise = NoiseCore.simplex2(form ^ 0x1b873593);
        const course = (t: number) => {
            const x = 0.82 + 3.579 * t + 0.362 * sin(10.9 * t + phase) + 0.128 * cos(18 * t);
            const y = -0.612 + length * 0.908 * t + 0.147 * sin(9.31 * t + phase);
            return { x, y };
        };
        const radius = (u: number, v: number) => {
            const direction = Math.atan2(v, u);
            const chip =
                0.032 * cos(direction * 7 + phase) + 0.026 * sin(direction * 13 + 0.7) + 0.013 * cos(direction * 21);
            return Math.hypot(u / width, v / length) * (1 + chip);
        };
        const bell = (d: number) => Math.exp(-d * d);
        function surface(x: number, y: number) {
            const r = radius(x, y);
            const detail = noise(x * 1.57, y * 1.67);
            const oxide = noise(x * 0.417 - 2.11, y * 0.493);
            const a = Math.atan2(y, x) + 0.029 * oxide;
            const shell = Math.sqrt(Math.max(0, 1 - r ** 2));
            const edge = Math.min(1, Math.max(0, (1.052 - r + 0.022 * detail) / 0.224));
            const shield = 3.152 * shell + 0.53 + edge * 0.297;
            const rib = Math.abs(sin(10 * a + 0.233 * r));
            const cleft = (0.114 + 0.131 * r) * bell(rib * 6.22) + 0.084 * bell((r - 0.858) * 37);
            const side = (y - tip) * axis + roll + 0.43 * sin(y * 1.4 + phase);
            const vein = 0.563 * oxide + 0.21 * detail + 0.128 * noise(x * 2.241, y * 2.67);
            const divide = x - side + 0.36 * oxide;
            const spine = bell((y - tip) * 0.368) * bell(divide * 0.413);
            const knife = 1 - Math.abs(noise(0.322 * divide, 0.422 * y));
            const tooth = peak * spine * (0.31 + 0.49 * knife + 0.361 * vein);
            const flank = 1.32 * bell((x + 2.96) * 0.527) * bell((y + 1.706) * 0.35);
            const channel = course(Math.max(0, Math.min(1, (y + 0.612) / (length * 0.908))));
            const glen = bell((x - channel.x) * 1.67) * bell((y - 2.52) * 0.288);
            const split = joints(divide * 1.62, y * 1.42);
            const spur =
                (0.187 + 0.682 * spine + 0.381 * flank + 0.317 * bell((r - 0.891) * 7.44)) * split * (1 - 0.836 * glen);
            const h = shield + tooth + flank + 0.479 * vein - 0.497 * glen - cleft + spur;
            const shore = 1 - Math.min(1, Math.max(0, (0.947 - r) * 6.34));
            const z = edge * (h + 1.27 + shore * (0.36 * detail + 0.497 * oxide)) - 1.27;
            const tops = Math.min(1, Math.max(0, (z - 4.08) / 2.54));
            const forest = Math.min(1, Math.max(0, (0.984 - r) * 4.21)) * (1 - tops);
            const tone =
                0.187 + 0.368 * forest + 0.122 * vein + 0.239 * tops - 0.352 * cleft + 0.47 * tops - 0.179 * glen;
            return { z, tone, forest };
        }
        return { width, length, course, radius, surface, streamHalfWidth: 0.093 };
    }
    // The same fault line determines the notch and its detached strata.
    function quarry(form: number) {
        const { phase, sample, jitter, count } = variation(form);
        const rx = 9.63 + 0.934 * sample(844);
        const sag = 0.694 + 1.22 * sample(212);
        const swing = 1.6 + 1.452 * sample(84);
        const rise = 3.17 + 1.898 * sample(703);
        const path = (x: number) => swing * sin(x * 0.304 + phase) + 0.661 * cos(x * 0.679 + phase * 0.7);
        const elevation = (t: number) => 3.89 + rise * t + sag * sin(PI * t) + 0.376 * sin(phase + t * 7.48);
        const turn = (y: number) => 1.43 * sin(0.247 * y + phase) + 0.628 * cos(0.584 * y);
        const fault = (x: number, y: number) => {
            const side = x > 0 ? 1 : -1;
            const drift = y - path(side * rx);
            const eroded = turn(y) - turn(path(side * rx));
            const socket = Math.exp(-0.181 * drift * drift);
            return Math.abs(x) - rx - side * eroded - 1.43 * socket;
        };
        const n = count(7, 6, 10);
        const blocks = Array.from({ length: n }, (_, j) => {
            const key = 71 * j;
            const width = 0.635 + sample(key + 56) ** 1.44 * 1.53;
            const length = 1.253 + 1.832 * sample(key + 27) + 0.197 * width;
            const depth = 1.42 + 0.447 * width + 0.96 * sample(56 + key);
            return { key, width, length, depth };
        });
        const dx = (2 * rx) / blocks.reduce((x, q) => x + q.width, 0);
        let start = -rx;
        const stones = blocks.map(({ key, width, length, depth }, j) => {
            const span = width * dx,
                x = start + span * 0.5;
            start += span;
            const y = path(x) + 0.393 * jitter(key + 33);
            const t = (x / rx + 1) * 0.5;
            const z = elevation(t) + 0.539 * jitter(key + 144);
            const half = span * (0.348 + 0.096 * sample(key + 312));
            const angle = 0.257 * jitter(220 + j) + 0.113 * cos(t * 6.28 + phase);
            return { x, y, z, half, length, depth, angle };
        });
        return { rx, stones, path, fault, elevation };
    }
    const sculptural = new Set([
        'cave-hourglass',
        'cave-fossils',
        'cave-pearl',
        'cave-sleeper',
        'sea-mother',
        'sea-whalefall',
        'sea-harp',
        'sea-moons',
        'sea-ribbons',
        'nat-arches',
        'magic-tortoise',
        'magic-tidewall',
        'magic-skywater',
        'magic-veil',
        'magic-belfry',
        'magic-skysteps'
    ]);
    function channel(phase: number) {
        return (u: number) => 0.827 * (1.166 * sin(u * 0.371 + phase) + 0.731 * cos(u * 0.612 + phase));
    }
    function chasm(form: number) {
        const { phase, sample, jitter, facet } = variation(form);
        const arch = 12.56 + 1.57 * sample(18);
        const width = 7.44 + 0.66 * sample(32);
        const throat = (v: number) =>
            0.753 * sin(0.298 * v + phase) + 0.23 * sin(1.29 * v + phase) - 0.983 * sin(phase);
        const span = (v: number) => width + v * 0.127 * jitter(364) + 2.81 * (1 - cos(0.244 * v));
        // The end rings of the bridge and the surrounding bedrock follow
        // the same winding ledge on each side of the gorge.
        const abutment = (bank: number, v: number) => ({
            x: throat(v) + bank * (span(v) + 0.61 + 0.16 * sin(1.42 * v + bank * phase)),
            z: arch - 1.24 - 0.34 * v * v + 0.45 * facet(2.31 * bank + v * 0.56, v * 0.71 + phase)
        });
        return { arch, width, throat, span, abutment };
    }
    // Both approaches land on the same ledges in the relief and the road mesh.
    function sleeper(form: number) {
        const { phase, sample } = variation(form);
        const arch = 4.31 + 1.47 * sample(1);
        const span = 15.7, run = 3.08, drop = 1.19, halfDeck = 0.595;
        const center = (t: number): [number, number, number] => [
            (t - 0.5) * span,
            1.041 * sin(5.451 * t + phase),
            0.97 + arch * sin(PI * t) ** 0.919
        ];
        const width = (t: number) => 1.19 + 0.89 * sin(PI * t) + 0.13 * sin(8 * t + phase);
        const deck = (t: number, side = 0): [number, number, number] => {
            const [x, y, z] = center(t);
            return [x, y + side * halfDeck, z + width(t) + 0.043];
        };
        return { center, width, deck, span, run, drop, halfDeck };
    }
    // A pound lies between two gates, along the same axis as the river.
    function flight(form: number, width: number, length: number) {
        const { count } = variation(form);
        const bays = count(0, 4, 6);
        const half = length * 0.39;
        const pitch = (2 * half) / bays;
        const bank = width * 0.132;
        const sill = (index: number) => index * pitch - half;
        const middle = (index: number) => sill(index) + 0.5 * pitch;
        const pound = (along: number) => Math.min(bays - 1, Math.max(0, Math.floor((along + half) / pitch)));
        return { bays, half, pitch, bank, sill, middle, pound };
    }
    return {
        chasm,
        sleeper,
        flight,
        channel,
        breaker,
        bedrock,
        carapace,
        quarry,
        curtain,
        aerialRiver,
        field,
        seed,
        variation,
        sculptural
    };
})();
