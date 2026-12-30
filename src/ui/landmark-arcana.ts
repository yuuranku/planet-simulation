const LandmarkArcana = (() => {
    const { min, sin, cos, PI, abs } = Math;
    const tau = PI * 2;
    const { polar } = LandmarkParts;
    const { stone, chalk, wood, teal, gold, grey, foam, lilac } = LandmarkParts.inks;
    return {
        mirror({ quad, cone, line, orb, ring, fine }, { w, d, h, v }) {
            const size = min(w, d),
                r = 0.395 * size;
            const beam = v === 1 || v === 2;
            const trim = beam ? 0xc5aeed : gold;
            cone(0x675d5c, 0, 0, -0.173, r * 1.191, 0.169 * h + 0.176, r * 0.857, 8);
            for (let i = 0; i < 3; i++)
                cone(
                    i % 2 ? chalk : trim,
                    0,
                    0,
                    h * (i * 0.052 + 0.02),
                    r * (1.172 - i * 0.146),
                    h * 0.034,
                    r * (1.13 - i * 0.146),
                    8
                );
            const point = (t: number, s: number): LandmarkPoint => [
                s * w * (0.088 + 0.362 * sin(Math.pow(t, 1.317) * PI * 0.89)),
                d * (0.334 - 0.649 * t + 0.052 * sin(PI * t) + s * s * 0.098),
                h * (0.136 + 0.794 * t + (1 - abs(s)) * 0.057 * t)
            ];
            const n = fine ? 10 : 4;
            for (let j = 0; j < n; j++) {
                const a = j / n,
                    b = (j + 1) / n;
                for (const s of [-1, 1]) {
                    const ink = beam ? (s > 0 ? 0xa099e9 : 0x80c2db) : s > 0 ? 0xffecba : 0xffcf6a;
                    quad(j === n - 1 ? trim : ink, point(a, 0), point(a, s), point(b, s), point(b, 0));
                    line(trim, point(a, s), point(b, s), size * 0.026);
                    if (fine) {
                        line(beam ? 0xe6ffed : 0xfffbea, point(a, 0.847 * s), point(b, 0.847 * s), size * 0.011);
                        if (j % 3 === 1) line(trim, point(a, 0), point(a, s), 0.029);
                    }
                }
            }
            for (const s of [-1, 1]) {
                line(trim, [s * 0.291 * w, -0.226 * d, 0.089 * h], point(0.719, s), 0.084);
                line(0xfdfcf2, point(1, 0), point(1, s), 0.067);
            }
            line(trim, [0, -0.247 * d, 0.112 * h], point(1, 0), 0.06);
            if (fine) {
                const [x, y, z] = point(0.388, 0);
                orb(foam, x, y + 0.051, z, 0.122 * w, 0.073 * h, 0.661);
                ring(beam ? lilac : gold, x, y, z, 0.161 * w, 0.043);
            }
        },
        cocoon({ quad, cone, line, orb, ring, fine, sample, phase }, { w, d, h, v }) {
            const r = min(w, d) * 0.427;
            const glow = [0x9beded, 0xdda1d5, 0xffcf85, 0x8bccc1][v % 4];
            const center = h * 0.497;
            cone(stone, 0, 0, -0.167, r * 1.097, 0.328, r * 1.072, 12);
            cone(0x459196, 0, 0, 0.161, r, 0.084, r, 12);
            const ribs = fine ? 10 : 6;
            const open = sample(8) * 0.56;
            const petal = (a: number, t: number, s: number) => {
                const width = ((0.051 + 0.196 * sin(t * PI)) * s * 10) / ribs;
                const radius = (0.064 + 0.492 * sin(t * PI) + open * t * t) * r;
                return polar(0, 0, h * (0.203 + 0.59 * t - 0.131 * open * t * t), radius, a + width + t * 0.28);
            };
            orb(foam, 0, 0, center, r * 0.365, h * 0.233);
            for (let j = 0; j < ribs; j++) {
                const a = phase + (j * tau) / ribs;
                const k = fine ? 8 : 4;
                for (let i = 0; i < k; i++) {
                    const l = i / k,
                        u = (i + 1) / k;
                    quad(j % 2 ? glow : lilac, petal(a, l, -1), petal(a, l, 1), petal(a, u, 1), petal(a, u, -1));
                    if (fine) line(gold, petal(a, l, -1), petal(a, u, -1), 0.018);
                }
                if (j % 2 === 0) line(gold, petal(a, 1, 0), [0, 0, 0.934 * h], 0.018);
            }
            for (const s of [-1, 1]) {
                const a: LandmarkPoint = [s * r * 0.893, 0, 0.256],
                    b: LandmarkPoint = [s * r * 0.748, 0, h * 0.752];
                line(0x7f594a, a, b, 0.139, 0.071);
                line(gold, b, [0, 0, 0.966 * h], 0.074);
                if (fine) line(0x936553, [s * r * 0.734, -0.374 * r, 0.153], b, 0.062);
                orb(glow, b[0], 0, b[2], r * 0.125);
            }
            line(wood, [0, 0, h * 0.941], [0, 0, h * 0.783], 0.035);
            ring(foam, 0, 0, 0.27, 0.711 * r, 0.035);
            ring(gold, 0, 0, h * 0.194, 0.327 * r, 0.055);
            cone(gold, 0, 0, 0.89 * h, 0.137 * r, 0.093 * h, 0.01, 7);
        },
        sunhouse({ box, orb, cone, line, path, quad, fine, phase, column }, { w, d, h, v, roof, wall }) {
            const r = 0.39 * min(w, d),
                n = fine ? 16 : 8;
            const rise = 0.138 * h,
                crown = 0.481 * h;
            cone(stone, 0, 0, -0.126, r * 1.179, rise + 0.126, r * 1.101, n);
            cone(chalk, 0, 0, rise, r * 1.127, 0.13, r * 1.151, n);
            cone(wall, 0, 0, rise, r * 0.791, crown - rise, r * 0.746, n);
            cone(roof, 0, 0, crown, r * 1.15, h * 0.064, r * 0.947, n);
            const apex = 0.849 * h,
                glass = v % 2 === 1 ? 0xab95cd : 0x5bbbab;
            const glassAt = (a: number, t: number) =>
                polar(
                    0,
                    0,
                    crown + 0.065 * h + t * (apex - crown - 0.065 * h),
                    r * (0.914 * cos(PI * 0.484 * t) + 0.051),
                    a + 0.171 * t
                );
            for (let i = 0; i < n; i++) {
                const a = (tau * i) / n,
                    b = (tau * (i + 1)) / n;
                const [x, y] = polar(0, 0, 0, r * 0.943, a);
                column(x, y, rise, r * 0.048, crown - rise, chalk);
                const k = fine ? 6 : 3;
                for (let j = 0; j < k; j++) {
                    const t = j / k,
                        u = (j + 1) / k;
                    quad(
                        i % 3 ? glass : i % 2 ? 0x7fcfcc : 0x479098,
                        glassAt(a, t),
                        glassAt(b, t),
                        glassAt(b, u),
                        glassAt(a, u)
                    );
                    if (fine) line(gold, glassAt(a, t), glassAt(a, u), 0.037);
                }
                if (!fine) continue;
                const [u, v] = polar(0, 0, 0, r * 0.768, a);
                box(0x2b475a, u, v, rise, r * 0.186, r * 0.117, 0.194 * h, a + PI * 0.5);
            }
            cone(gold, 0, 0, h * 0.845, 0.18 * r, h * 0.093, r * 0.074, n);
            orb(foam, 0, 0, 0.952 * h, r * 0.157, r * 0.147);
            for (let j = 0; j < (fine ? 3 : 1); j++) {
                const theta = phase + (j * PI) / 3;
                path(j === 2 ? foam : gold, 0.047, 2 * n, (t) => [
                    cos(t * tau) * cos(theta) * r * 0.539,
                    sin(theta) * cos(t * tau) * r * 0.539,
                    h * 0.892 + sin(t * tau) * h * 0.119
                ]);
            }
        },
        grove({ cone, orb, line, ring, fine, phase, sample, rail, count, jitter }, { w, d, h, v }) {
            const foliage = [0xee8fb4, 0x29744c, 0xce5d20, 0xc9f0f3][v];
            const gleam = [0xffeee8, 0x74b955, 0xffbd26, 0xfaffff][v];
            const soil = [0x95b966, 0x70854b, 0xce9242, 0xb2d6e5][v];
            const r = min(w, d) * 0.441;
            cone(stone, 0, 0, -0.193, r * 1.118, 0.351, r * 1.083, 18);
            cone(soil, 0, 0, 0.152, r, 0.092, r, 18);
            ring(gold, 0, 0, 0.217, r * 1.038, 0.047);
            const shoots = fine ? count(9, 6, 10) : 4;
            function tree(x: number, y: number, t: number, radius: number, k: number) {
                const trunk = v === 3 ? 0x506367 : 0x6a3d24;
                const u = x + radius * 0.075 * jitter(k + 12),
                    z = 0.244;
                const root: LandmarkPoint = [x, y, 0.14];
                line(trunk, root, [u, y, z + t * 0.72], radius * 0.132, radius * 0.058);
                if (v === 3) {
                    // Snow collects on the ledges of a conical fir.
                    const levels = fine ? 5 : 3;
                    for (let j = 0; j < levels; j++) {
                        const p = j / levels,
                            span = radius * (1 - p * 0.71),
                            start = z + t * (0.115 + 0.693 * p);
                        cone(j % 2 ? 0x2d7275 : 0x45787c, u, y, start, span, t * 0.246, span * 0.174, 8);
                        cone(j % 2 ? gleam : foliage, u, y, start + t * 0.037, span * 0.944, t * 0.279, 0.006, 8);
                        if (fine && j < 2)
                            for (let b = 0; b < 5; b++) {
                                const a = phase + (b * tau) / 5;
                                const [xx, yy] = polar(u, y, 0, span * 0.943, a);
                                cone(0x9ed3e7, xx, yy, start - 0.061 * t, 0.009, t * 0.106, radius * 0.053, 5);
                            }
                    }
                    return;
                }
                const limbs = fine ? (v === 1 ? 7 : 6) : 3;
                for (let j = 0; j < limbs; j++) {
                    const a = phase + (j * tau) / limbs + sin(y);
                    const reach = radius * (0.551 + 0.233 * sample(j + 71 + k));
                    const [dx, dy] = polar(u, y, 0, reach, a);
                    const top = z + t * (0.484 + sample(j + 86 + k) * 0.236);
                    const fork: LandmarkPoint = [u + (dx - u) * 0.583, y + (dy - y) * 0.57, top - t * 0.226];
                    line(trunk, [x, y, z + t * 0.183], fork, radius * 0.093, radius * 0.063);
                    line(trunk, fork, [dx, dy, top], radius * 0.066, radius * 0.041);
                    const tint = j % 3 ? foliage : gleam;
                    if (v === 0) {
                        // Long flowering racemes off an open, bent crown.
                        orb(tint, dx, dy, top, radius * 0.494, t * 0.143);
                        if (fine)
                            for (let i = 0; i < 3; i++) {
                                const q = a + i * 1.33 - 0.94;
                                const b = top - t * (0.188 + 0.224 * sample(k + i + 13 * j));
                                const [fx, fy] = polar(dx, dy, b, radius * 0.36, q);
                                line(
                                    i % 2 ? 0xffcee1 : 0xe68cae,
                                    [fx, fy, top],
                                    [fx, fy, b],
                                    radius * 0.117,
                                    radius * 0.056
                                );
                                orb(gleam, fx, fy, b, radius * 0.069);
                            }
                    } else if (v === 1) {
                        orb(tint, dx, dy, top, 0.683 * radius, 0.248 * t);
                        if (fine)
                            for (let i = 0; i < 3; i++) {
                                const [fx, fy] = polar(dx, dy, 0, 0.597 * radius, a - 0.682 + 0.638 * i);
                                line(0x438448, [fx, fy, top], [fx, fy, z + 0.179 * t], 0.024, 0.01);
                            }
                    } else {
                        // Low stratified maple boughs, scattered fruit.
                        cone(tint, dx, dy, top - t * 0.076, 0.556 * radius, t * 0.141, 0.482 * radius, 7);
                        cone(
                            j % 2 ? gleam : 0xf48d27,
                            dx,
                            dy,
                            top + t * 0.056,
                            0.503 * radius,
                            t * 0.133,
                            radius * 0.18,
                            6
                        );
                        if (fine) orb(0xab3118, dx + 0.348 * radius, dy, top - t * 0.074, 0.118 * radius);
                    }
                }
                orb(v === 0 ? 0xfcb9d6 : v === 1 ? foliage : gleam, x, y, z + 0.773 * t, radius * 0.781, 0.177 * t);
            }
            tree(0, 0, h - 0.244, 0.419 * r, 3);
            for (let i = 0; i < shoots; i++) {
                const [x, y] = polar(0, 0, 0, r * (0.659 + 0.083 * sample(39 + i)), phase + (i * tau) / shoots);
                tree(x, y, (h - 0.244) * (0.347 + 0.246 * sample(i + 25)), r * 0.193, 77 * i + 101);
            }
            if (!fine) return;
            for (let i = 0; i < 18; i++) {
                const a = phase + (i * tau) / 18;
                const q = polar(0, 0, 0.201, r * 0.947, a);
                rail(q, polar(0, 0, 0.201, r * 0.947, a + tau / 18), 0.144);
                if (i % 3 === 0) orb(gold, q[0], q[1], 0.423, 0.049);
                const [x, y] = polar(0, 0, 0.244, r * (0.233 + 0.636 * sample(151 + i)), a);
                cone(i % 3 ? gleam : foliage, x, y, 0.241, 0.082, 0.031, 0.062, 5);
            }
        },
        haunt({ box, cone, ring, sample, fine, phase, count }, { w, d, h }) {
            const r = min(w, d) * 0.488;
            for (let j = 0; j < 5; j++)
                cone(
                    j % 2 ? stone : 0xc9b5e2,
                    0,
                    0,
                    h * 0.036 * j - 0.067,
                    r * (1 - 0.048 * j),
                    0.036 * h + 0.072,
                    r * (1 - 0.048 * j),
                    18
                );
            cone(0x3c587f, 0, 0, h * 0.18, r * 0.776, 0.062, r * 0.743, 18);
            const n = fine ? count(21, 9, 14) : 5;
            for (let i = 0; i < n; i++) {
                const a = (i * tau) / n;
                const [x, y] = polar(0, 0, 0, r * 0.577, a);
                const z = h * (0.17 + 0.293 * sample(44 + i));
                box(i % 3 ? 0x84bdc3 : lilac, x, y, h * 0.18, r * 0.186, r * 0.161, z, a);
                cone(foam, x, y, z + h * 0.18, r * 0.155, h * 0.128, 0.009, 4);
                if (fine)
                    for (let j = 0; j < 3; j++) {
                        const [u, v] = polar(x, y, 0, 0.087 * r, a);
                        box(0xffefb6, u, v, h * 0.242 + 0.281 * j * z, r * 0.106, r * 0.032, z * 0.053, a + PI * 0.5);
                    }
            }
            cone(0x84aab8, 0, 0, h * 0.178, r * 0.221, h * 0.593, r * 0.197, 8);
            cone(0xf2fdff, 0, 0, h * 0.768, r * 0.246, h * 0.232, 0.011, 8);
            if (fine)
                for (let i = 0; i < 3; i++)
                    ring(
                        i === 1 ? lilac : gold,
                        0,
                        0,
                        h * (0.222 + i * 0.035),
                        r * (0.817 + i * 0.061),
                        0.033,
                        phase + i,
                        PI * 1.781
                    );
        },
        blade({ box, cone, line, quad, orb, fine }, { w, d, h, v }) {
            const r = min(w, d) * 0.398;
            const axis = (t: number, u: number, q: number): LandmarkPoint => [
                (u + t * 0.231) * r,
                r * 0.162 * q,
                t * h
            ];
            for (let j = 0; j < 3; j++)
                cone(
                    j === 2 ? gold : grey,
                    0,
                    0,
                    j * h * 0.054 - 0.062,
                    r * (1.076 - 0.142 * j),
                    h * 0.056 + 0.065,
                    r * (0.979 - 0.121 * j),
                    8
                );
            const high = v === 2 ? 0.583 : 0.746;
            for (const s of [-1, 1]) {
                const a = axis(0.142, s * 0.221, 0),
                    b = axis(high, s * 0.464, 0);
                for (const t of [-1, 1]) {
                    const c = axis(high, 0, t * 1.441),
                        d = axis(0.141, 0, t);
                    quad(s === 1 ? 0x9bc8d7 : 0xe3f5f5, a, b, c, d);
                    line(0x42697a, a, b, 0.033);
                    if (fine) line(gold, d, c, 0.021);
                }
            }
            if (v !== 2) {
                line(gold, axis(high, -0.957, 0), axis(high, 0.957, 0), r * 0.121);
                line(wood, axis(high, 0, 0), axis(1, 0, 0), r * 0.121);
                for (let j = 0; j < 5; j++) {
                    const p = axis(high + 0.043 * j, 0, 0);
                    cone(gold, p[0], p[1], p[2], r * 0.153, h * 0.012, r * 0.152, 7);
                }
                const q = axis(0.981, 0, 0);
                orb(teal, q[0], q[1], q[2], r * 0.237);
            } else {
                const y = r * 0.566;
                line(wood, [-r * 0.791, y, h * 0.241], [r * 0.813, y, h * 0.233], r * 0.11);
                box(gold, 0, y, h * 0.186, r * 1.779, 0.175, 0.176);
            }
        },
        rivulet({ line, path, quad, orb, cone, fine, phase }, { w, d, h }) {
            const flow = (t: number, u: number): LandmarkPoint => [
                w * (u + 0.172 * sin(t * tau * 1.52 + phase)),
                d * (t - 0.5),
                0.012 + h * 0.012
            ];
            // Short faces across the channel follow the same ground triangles
            // as the banks, even when the terrace falls away sideways.
            const n = fine ? 43 : 15;
            const strips = fine ? 6 : 1;
            for (let j = 0; j < n; j++) {
                const a = j / n,
                    b = (j + 1) / n;
                const water = j % 4 === 0 ? 0xc9f6f7 : 0x90d5df;
                for (let k = 0; k < strips; k++) {
                    const left = 0.478 * (k / strips - 0.5),
                        right = left + 0.478 / strips;
                    quad(water, flow(a, left), flow(b, left), flow(b, right), flow(a, right));
                }
                for (const s of [-1, 1]) line(j % 7 ? grey : gold, flow(a, s * 0.257), flow(b, s * 0.257), 0.129);
            }
            for (const t of [0, 1]) line(grey, flow(t, -0.257), flow(t, 0.257), 0.089);
            if (fine) {
                path(foam, 0.04, n, (t) => flow(t, 0.121 * sin(t * 16)));
                for (let i = 0; i < 8; i++) {
                    const [x, y] = flow((i + 0.5) / 8, i % 2 ? 0.318 : -0.318);
                    cone(0x885f44, x, y, 0, 0.118, 0.41, 0.096, 6);
                    orb(foam, x, y, 0.442, 0.142);
                }
            }
        }
    } satisfies Record<string, LandmarkBuilder>;
})();
