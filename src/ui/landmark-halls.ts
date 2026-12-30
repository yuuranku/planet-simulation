const LandmarkHalls = (() => {
    const { min, max, sin, cos, PI, abs } = Math;
    const tau = PI * 2;
    const { polar, pt } = LandmarkParts;
    const { stone, chalk, wood, red, teal, gold, dark, green, water, deep, foam } = LandmarkParts.inks;
    // A continuous structure (for instance the seating tiers and stage of a
    // single theatre) has one measured footprint. Adjacent halls, annexes and
    // gates have independent footprints, foundations and decay histories.
    function measured(draw: (kit: LandmarkTools) => void): LandmarkBuilder {
        return (kit, { w, d, h }) => {
            draw(kit);
            let l = Infinity,
                t = Infinity,
                b = -Infinity,
                r = -Infinity,
                high = 0;
            for (const [, a, c, e] of kit.mesh)
                for (const [x, y, z] of [a, c, e]) {
                    l = min(x, l);
                    r = max(x, r);
                    t = min(t, y);
                    b = max(b, y);
                    high = max(high, z);
                }
            const transform = ([x, y, z]: LandmarkPoint): LandmarkPoint => [
                w * ((x - l) / (r - l) - 0.5),
                d * ((y - t) / (b - t) - 0.5),
                (z * h) / high
            ];
            for (const face of kit.mesh) {
                face[1] = transform(face[1]);
                face[2] = transform(face[2]);
                face[3] = transform(face[3]);
            }
        };
    }
    return {
        well: measured(
            ({ sample, count, fine, cone, box, pool, place, stairs, column, rail, eaves, vault, line, vessel }) => {
                const tiers = count(1, 4, 6);
                const rim = 5.3 + 1.49 * sample(2),
                    rise = rim / tiers;
                const landing = 2.11 + sample(7) * 0.67,
                    pitch = (8.89 - landing) / tiers;
                const spans = count(3, 3, 5),
                    pavilions = count(4, 1, 3);
                box(deep, 0, 0, 0.015, landing * 2 + 0.05, landing * 2 + 0.05, 0.095);
                cone(water, 0, 0, 0.11, landing * 0.83, 0.023);
                if (fine) pool(0, 0, 0.123, landing * 0.5, teal);
                for (let side = 0; side < 4; side++)
                    place(0, 0, 0, side * PI * 0.5, () => {
                        const roofed = side === 2 || (pavilions > 1 && side !== 0);
                        // Each flight connects adjacent landings. Corbelled side bays are
                        // omitted at the central path, so the stairs are open to the well.
                        for (let j = 0; j < tiers; j++) {
                            const r = landing + j * pitch,
                                h = rise * (j + 1);
                            const flights = j >= 2 && fine ? 3 : 1;
                            const t = (2 * r) / flights;
                            const stepWidth = Math.min(t * 0.43, j ? 1.64 : 1.38);
                            if (j) box(stone, 0, r + pitch * 0.5, 0, 2 * r + pitch, pitch, h - rise);
                            for (let q = 0; q < flights; q++) {
                                const x = (q - 0.5 * (flights - 1)) * t;
                                stairs(x, r + pitch, h - rise, stepWidth, -pitch, rise, fine ? 5 : 2);
                                for (const sign of [-1, 1]) {
                                    const width = (t - stepWidth) * 0.5;
                                    const u = x + sign * (stepWidth + width) * 0.5;
                                    box(j % 2 ? 0xbc8754 : 0xcf9e66, u, r + pitch * 0.5, h - rise, width, pitch, rise);
                                    box(0xffdea0, u, r + pitch * 0.5, h - 0.12, width, pitch + 0.049, 0.126);
                                    if (fine && width > 1.06) {
                                        box(0x6b4635, u, r - 0.006, h - rise, 0.44, 0.024, rise * 0.58);
                                        vault(u, r - 0.01, h - rise * 0.42, 0.22, rise * 0.19, 0.091, 0.066);
                                    }
                                }
                            }
                            box(0xe2bf87, r + pitch * 0.5, r + pitch * 0.5, 0, pitch, pitch, h);
                        }
                        box(stone, 0, 9.352, 0, 18.72, 0.94, rim);
                        if (fine) {
                            box(0x9d744f, 0, 9.786, 0.09, 18.77, 0.14, 0.34);
                            box(0xe7be85, 0, 9.79, rim - 0.21, 18.76, 0.21, 0.18);
                            for (let j = 0; j < spans; j++) {
                                const d = 18.1 / spans,
                                    x = -9.05 + (j + 0.5) * d;
                                box(0xbb915d, x - d * 0.5, 9.75, 0.36, 0.315, 0.38, rim - 0.48);
                                if (side === 0 && Math.abs(x) < 2.36) continue;
                                const r = Math.min(1.46, d * 0.33);
                                box(0x96704d, x, 9.83, 0.44, r * 1.96, 0.12, rim * 0.44);
                                vault(x, 9.86, rim * 0.44 + 0.43, r, rim * 0.23, 0.16, 0.16);
                                for (const s of [-1, 1])
                                    box(0xe1ba84, x + s * (r + 0.07), 9.86, 0.439, 0.16, 0.21, rim * 0.441);
                            }
                        }
                        if (!roofed) {
                            for (const sign of [-1, 1]) {
                                const x = sign * 5.45;
                                if (fine) rail([x - 3.14, 9.16, rim], [x + 3.14, 9.16, rim], 0.62, stone);
                                else box(chalk, x, 9.21, rim, 6.38, 0.34, 0.51);
                            }
                            if (side === 0) stairs(0, 9.76, rim * 0.69, 3.8, 2.06, rim * 0.31, 6);
                        } else {
                            const sp = 14.36 / spans;
                            for (let i = 0; i <= spans; i++) {
                                const x = -7.18 + i * sp;
                                column(x, 9.26, rim, 0.202, 2.52);
                                if (i < spans && fine)
                                    vault(x + sp * 0.5, 9.27, rim + 1.36, sp * 0.438, 0.79, 0.295, 0.47);
                            }
                            box(stone, 0, 9.27, rim + 2.46, 15.15, 0.83, 0.27);
                            eaves(0, 9.27, rim + 2.73, 15.53, 1.88, 0.78, teal);
                        }
                        if (side === 2 || side === 1 || pavilions === 3) {
                            const x = 8.73;
                            box(stone, x, 8.73, 0, 2.06, 2.06, rim);
                            for (const dx of [-0.75, 0.75])
                                for (const dy of [-0.75, 0.75]) column(x + dx, 8.73 + dy, rim, 0.17, 3.08, 0xe5bd84);
                            eaves(x, 8.73, rim + 3.08, 2.75, 2.75, 1.56, 0x165a67, 0.15);
                            cone(gold, x, 8.73, rim + 4.52, 0.205, 0.54, 0.066);
                        }
                        if (fine) {
                            vessel(1.23, landing + 0.48, rise, 0.24);
                            line(chalk, [8.61, 9.76, rim], [8.61, 9.76, 0], 0.214);
                        }
                    });
            }
        ),
        theatre: measured(
            ({ sample, count, fine, cone, box, quad, place, column, vault, eaves, stairs, rail, flag, line }) => {
                const tiers = fine ? count(1, 7, 11) : 5,
                    bays = count(6, 5, 8);
                const rise = 4.25 + sample(2) * 2.73;
                const span = PI * (0.89 + 0.14 * sample(28)),
                    left = -PI * 0.5 - span * 0.5;
                const inner = 3.36,
                    depth = 5.62 / tiers;
                const step = rise / tiers;
                const roof = count(31, 0, 2);
                function seat(a: number, b: number, r: number, r2: number, z: number, h: number, ink: number) {
                    const point = (angle: number, r: number, z: number) => polar(0, 0, z, r, angle);
                    quad(ink, point(a, r, z), point(b, r, z), point(b, r, h), point(a, r, h));
                    quad(ink, point(a, r, h), point(b, r, h), point(b, r2, h), point(a, r2, h));
                    quad(ink, point(a, r2, h), point(b, r2, h), point(b, r2, 0), point(a, r2, 0));
                    for (const t of [a, b])
                        quad(stone, point(t, r, 0), point(t, r2, 0), point(t, r2, h), point(t, r, h));
                }
                for (let i = 0; i < bays; i++) {
                    const a = left + (i * span) / bays,
                        angle = span / bays;
                    for (let j = 0; j < tiers; j++) {
                        const r = inner + j * depth,
                            top = (j + 1) * step;
                        const segments = fine ? 4 : 2;
                        for (let k = 0; k < segments; k++) {
                            const t = a + 0.042 + ((angle - 0.082) * k) / segments;
                            seat(
                                t,
                                t + (angle - 0.082) / segments,
                                r,
                                r + depth,
                                0,
                                top,
                                j % 3 === 0 ? 0xdcbf91 : 0xf1d7ab
                            );
                        }
                        for (const t of [a, a + angle]) {
                            if (t !== a && i + 1 < bays) continue;
                            seat(t - 0.041, t + 0.043, r, r + depth * 0.5, 0, top - 0.48 * step, 0xb48161);
                            seat(t - 0.041, t + 0.043, r + 0.5 * depth, r + depth, 0, top, 0xe0a674);
                        }
                    }
                    const mid = a + angle * 0.5;
                    const [x, y] = polar(0, 0, 0, 9.17, mid);
                    const w = 18.43 * sin(angle * 0.5);
                    place(x, y, rise, mid + PI * 0.5, () => {
                        const covered = roof === 2 || (roof === 1 && i > 0 && i < bays - 1);
                        if (covered) {
                            for (const s of [-1, 1]) column(s * w * 0.442, 0, -0.08, 0.147, 1.91);
                            vault(0, 0, 1, w * 0.384, 0.507, 0.213, 0.32);
                            eaves(0, 0, 1.83, w * 1.01, 1.54, 0.62, teal);
                        } else if (fine) {
                            rail([-w * 0.44, 0, 0], [w * 0.44, 0, 0], 0.61, stone);
                            if (i % 2 === 0) flag(0, 0, 0, 2.35, red);
                        }
                    });
                }
                cone(0xce976c, 0, 0, 0, 3.32, 0.22);
                cone(0xe3bd85, 0, 0, 0.22, 2.92, 0.052);
                box(0xc38862, 0, 2.94, 0, 16, 2.27, 1.07);
                box(chalk, 0, 2.94, 1.04, 16.31, 2.45, 0.21);
                const gates = count(3, 4, 6),
                    h = 2.25 + 0.85 * sample(4);
                const w = 12.9 / gates;
                for (let j = 0; j <= gates; j++) {
                    const x = -6.45 + w * j;
                    column(x, 3.63, 1.25, 0.237, h, 0xffdda4);
                    if (j < gates) {
                        vault(x + w * 0.5, 3.63, 1.25 + h * 0.57, w * 0.406, 0.69, 0.22, 0.43);
                        if (fine) {
                            const p = x + w * 0.5;
                            box(j % 2 ? 0x9d3424 : red, p, 3.41, 1.25, w * 0.57, 0.12, h - 0.19);
                            box(gold, p, 3.51, 1.47, w * 0.59, 0.073, 0.09);
                        }
                    }
                }
                eaves(0, 3.63, 1.23 + h, 14.61, 1.88, 1.07, red);
                for (const s of [-1, 1]) {
                    stairs(5.26 * s, 4.076, 0, 2.67, 1.67, 1.26, 6);
                    if (roof) {
                        const x = 7.99 * s;
                        box(stone, x, 3.2, 0, 2.34, 2.93, h + 1.67);
                        eaves(x, 3.2, h + 1.66, 2.66, 3.14, 1.42, teal, 0.32);
                        if (fine) for (const dx of [-0.51, 0.51]) box(wood, x + dx, 4.678, h, 0.51, 0.07, 0.98);
                    }
                }
                if (fine) line(gold, [-6.8, 4.044, h + 1.18], [6.8, 4.044, h + 1.18], 0.082);
            }
        ),
        tumulus: measured(
            ({ sample, count, fine, path, orb, flag, stairs, boat, rock, line, cone, box, eaves, vessel }) => {
                const peak = 7.1 + sample(1) * 3.7,
                    cairns = count(2, 5, 9);
                const keel = 5.1 + 2.66 * sample(3),
                    rise = 1.94 + sample(4) * 1.53;
                const width = keel + 0.95,
                    aspect = 0.61 + 0.26 * sample(5),
                    approach = sample(6) < 0.53;
                orb(green, 0, 0, rise / 2, width, rise / 2, aspect);
                boat(0, 0, rise - 0.05, keel, red);
                const prow = keel + 1.07;
                for (const side of [-1, 1]) {
                    const high = Math.max(peak, rise + keel * 0.59);
                    const curl = sample(7) > 0.4 ? 1.27 : 0;
                    path(wood, 0.41, 6, (t) =>
                        pt(
                            side * (keel * 0.77 + (prow - keel * 0.77) * t + curl * sin(PI * t)),
                            0,
                            rise + 0.31 * keel + t * (high - rise - 0.31 * keel)
                        )
                    );
                    orb(gold, side * prow, 0, high, 0.42);
                    if (fine) {
                        const head = side * (prow + 0.36);
                        line(wood, [side * prow, 0, high], [head, 0, high + 0.4], 0.33, 0.31);
                        line(wood, [head, 0, high + 0.42], [head + side * 0.72, 0, high + 0.32], 0.32, 0.17);
                        for (const f of [-1, 1]) {
                            orb(gold, head, 0.261 * f, high + 0.48, 0.091);
                            line(
                                stone,
                                [head, 0, high + 0.59],
                                [head - 0.51 * side, 0.13 * f, high + 0.99],
                                0.087,
                                0.025
                            );
                        }
                    }
                    for (let j = 0; j < cairns; j++) {
                        const t = j / (cairns - 1) - 0.5,
                            angle = PI * 0.5 + 2.38 * t;
                        const y = side * (approach ? width * aspect + 0.87 : (width * aspect + 1.23) * sin(angle));
                        const x = approach ? t * keel * 2 : (width + 1.27) * cos(angle);
                        if (!approach || side < 0 || abs(x) > 1.57)
                            rock(stone, x, y, 0, 0.67, 1.13 + 2.27 * sample(10 + j), -0.24 * t);
                    }
                    if (fine) {
                        const n = 2 * count(29, 3, 5) + 1;
                        for (let j = 0; j < n; j++) {
                            const t = 1.34 * (j / (n - 1) - 0.5);
                            const x = keel * t,
                                y = side * (0.042 + 0.357 * (1 - t * t)) * keel;
                            const z = rise + keel * (0.423 + 0.123 * t * t);
                            const r = (keel * 0.632) / n;
                            line(wood, [x - 0.25, y * 0.88, z + 0.35], [x + 0.64, y + side * 1.78, z - 1.54], 0.055);
                            orb(j % 2 ? teal : 0xb24028, x, y, z, r, r, 0.238);
                            orb(gold, x, y + side * r * 0.231, z, r * 0.28, r * 0.28, 0.447);
                        }
                    }
                }
                if (fine) {
                    const tomb = width * aspect * 0.74;
                    box(0x756455, 0, tomb, 0, 3.37, 2.17, rise * 0.57);
                    box(dark, 0, tomb + 1.08, 0.04, 1.86, 0.14, rise * 0.49);
                    eaves(0, tomb, rise * 0.55, 3.74, 2.63, 0.64, 0x95744e, 0.81);
                    for (const s of [-1, 1]) {
                        vessel(1.38 * s, tomb + 1.56, 0.03, 0.302);
                        cone(stone, 1.26 * s, tomb + 1.11, 0, 0.24, rise * 0.57);
                    }
                }
                if (approach) stairs(0, width * aspect - 0.71, 0, 2.3, 2.26, rise * 0.53, 4);
                else for (const side of [-1, 1]) flag(side * (keel + 2), -3.23, 0, 4.89, teal);
            }
        ),
        orrery: measured(({ sample, count, jitter, phase, fine, n, cone, line, path, ring, orb }) => {
            const pillars = count(1, 9, 17),
                arms = count(2, 3, 6) * 2;
            const orbit = 5.92 + sample(3) * 2.38,
                deck = 4.05 + 2.56 * sample(4);
            const constellation = count(5, 2, 4),
                size = 1.88 + 0.85 * sample(6),
                seat = deck + size + 1.02;
            for (let i = 0; i < pillars; i++) {
                const [x, y] = polar(0, 0, 0, orbit - 0.57, (i * tau) / pillars + phase);
                cone(chalk, x, y, 0, 0.47, deck, 0.4, 6);
                if (fine) line(gold, [x * 1.14, y * 1.14, deck + 0.21], [x * 1.14, y * 1.14, 0.57], 0.078);
            }
            cone(gold, 0, 0, deck, orbit + 0.51, 0.55);
            cone(deep, 0, 0, deck + 0.55, orbit, 0.21);
            ring(foam, 0, 0, deck + 0.81, orbit * 0.72, 0.095);
            for (let i = 0; i < arms; i++) {
                const a = (tau * i) / arms + phase;
                line(gold, [0, 0, deck + 0.91], polar(0, 0, deck + 0.91, orbit * (i % 2 ? 0.5 : 0.93), a), 0.32, 0.04);
                if (i % 2) orb(chalk, ...polar(0, 0, deck + 0.91, orbit * 0.86, a), 0.29);
            }
            line(gold, [0, 0, deck], [0, 0, seat], 0.34);
            orb(foam, 0, 0, seat, 0.93 + 0.25 * jitter(7));
            for (let i = 0; i < constellation; i++) {
                const a = (i * PI) / constellation + phase;
                path(i % 2 ? gold : chalk, 0.102, n * 2, (t) =>
                    pt(size * cos(t * tau) * cos(a), size * cos(t * tau) * sin(a), seat + size * sin(t * tau))
                );
                // Radial observation bays alternate with the points of the dial.
                const [x, y] = polar(0, 0, 0, orbit + 1.19, 2 * a + 0.34);
                line(wood, [x * 0.78, y * 0.78, deck + 0.23], [x, y, deck + 0.23], 0.58);
                cone(wood, x, y, 0, 0.36, deck, 0.42, 6);
                cone(gold, x, y, deck, 1.35, 0.55, 1.47, 8);
                cone(teal, x, y, deck + 0.55, 1.26, 0.12, 1.23, 8);
                line(chalk, [x, y, deck + 0.62], [x, y, deck + 2.48], 0.23);
                line(gold, [x * 0.89, y * 0.89, deck + 1.91], [x * 1.15, y * 1.15, deck + 3.28], 0.24, 0.43);
            }
        })
    } satisfies Record<string, LandmarkBuilder>;
})();
