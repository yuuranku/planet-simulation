// Small formations grow from the surveyed bed. Each is in its own local
// frame so coral fans can follow currents and ribs follow the rock face.
const LandmarkReefs = (() => {
    const { sin, cos, PI } = Math,
        tau = 2 * PI;
    const { polar } = LandmarkParts;
    const chalk = 0xe7dabf;
    function stalk(kit: LandmarkTools, h: number, r: number, ink: number, vein: number) {
        const { cone, sample, phase, fine, line } = kit;
        const n = fine ? 9 : 6;
        const profile = [
            [1, 0],
            [0.58, 0.18],
            [0.393, 0.47],
            [0.477, 0.76],
            [0.39 + 0.436 * sample(39), 0.982 + 0.088 * sample(106)]
        ];
        const p = (j: number, k: number): LandmarkPoint => {
            const [width, z] = profile[k],
                a = phase + (j * tau) / n;
            return polar(
                0.093 * z,
                0.091 * sin(4 * z),
                h * z - 0.197,
                r * width * (0.83 + 0.339 * sample(721 + (j % n))),
                a
            );
        };
        for (let j = 0; j < n; j++) {
            for (let k = 0; k < profile.length - 1; k++) {
                const c = j % 3 ? ink : vein;
                kit.quad(c, p(j, k), p(j + 1, k), p(j + 1, k + 1), p(j, k + 1));
                if (fine && j % 2 === 1) line(vein, p(j, k), p(j, k + 1), 0.027, 0.017);
            }
            if (fine) kit.tri(vein, p(j, 4), p(j + 1, 4), [0.093, 0, h]);
        }
        cone(ink, 0.086, -0.034, h * 0.89 - 0.157, r * 0.37, h * 0.169, r * 0.168, 7);
    }
    return {
        lipFall({ fine, sample, phase, sheet, wash, mix }) {
            const span = 0.364 + 0.103 * sample(23);
            const spray = 0.18 + 0.091 * sample(17);
            sheet(0x55959c, fine ? 5 : 3, 6, (s, t) => {
                const lace = 0.57 + 0.36 * sin(16 * s + phase + t * 0.67);
                const fall = 0.89 * t * t + 0.11 * t;
                const x = (s - 0.5) * span * (1 + 0.19 * t);
                const y = -0.486 + 0.68 * t + spray * sin(t * PI) + 0.06 * lace;
                const z = 1.038 - 1.097 * fall + 0.02 * lace;
                return wash([x, y, z], mix(0x247286, 0xb8e9e6, 0.61 * lace + 0.36 * fall + 0.09 * sin(phase)));
            });
            if (fine)
                sheet(0xcff7f1, 6, 3, (t, s) => {
                    const x = span * (s - 0.5) * (0.79 + 1.36 * t);
                    const y = 0.09 + 0.71 * t + x * 0.31 * sin(phase);
                    const z = 0.124 - 0.077 * t + 0.079 * sin(PI * t);
                    return wash([x, y, z], 0xcff7f1, 0.41 * sin(PI * s) * (1 - t));
                });
        },
        brineFall({ mist, phase, jitter, sheet, wash, mix, sample, fine }) {
            // A dense, translucent tongue curls over the lip, broadens and
            // mixes into the receiving pool. Its core stays darker than the rim.
            const drift = 0.043 * jitter(91);
            const at = (t: number, s: number): LandmarkPoint => {
                const fall = Math.sin(t * PI * 0.5);
                const skirt = t ** 6;
                const x = (s - 0.5) * (0.22 + 0.24 * skirt) + drift * fall + 0.013 * sin(9 * t + phase);
                const y = -0.24 + 0.36 * fall + 0.38 * skirt + 0.023 * sin(11 * s + 5 * t + phase);
                return [x, y, 1.042 - 1.034 * fall ** 2 + 0.012 * cos(s * 12 + phase + t * 4)];
            };
            sheet(0x64bdc9, fine ? 15 : 7, fine ? 7 : 3, (t, s) => {
                const strand = sin(s * 12 + phase + 1.7 * t) ** 4;
                const foam = 0.51 * strand + 0.27 * t ** 5 + 0.18 * cos(t * 5 + phase);
                return wash(at(t, s), mix(0x2b82a0, 0xd3faf5, 0.23 + foam), (0.41 + 0.29 * strand) * (1 - t ** 5));
            });
            if (!fine) return;
            for (let j = 0; j < 5; j++) {
                const u = sample(17 + j);
                sheet(0xb1ede7, 10, 1, (t, s) => {
                    const p = at(t, u + s * 0.016 + 0.021 * sin(t * 6 + j));
                    p[1] += 0.017;
                    return wash(p, 0xb1ede7, 0.61 * sin(PI * t) ** 2);
                });
                mist(at(0.83 + 0.151 * sample(31 + j), u), 0.12, 0.08, 0x88ced7, 0.17);
            }
        },
        brineCrust({ phase, sample, jitter, sheet, wash, mix, fine }) {
            // Salt grows in overlapping mineral terraces around the brine line.
            for (let j = 0; j < (fine ? 4 : 3); j++) {
                const x = 0.54 * jitter(2 + j),
                    y = 0.34 * jitter(88 + j);
                const r = 0.24 + 0.39 * sample(51 + j),
                    high = 0.06 + 0.19 * sample(28 + j);
                sheet(0x9ac9c3, fine ? 12 : 7, 4, (t, s) => {
                    const a = tau * t,
                        ledge = sin(a * 4 + phase + j);
                    const rim = r * (1 + 0.154 * ledge + 0.12 * cos(a * 6 + j)) * (s === 1 ? 0 : 1 - 0.32 * s);
                    const z = high * (1 + 0.17 * ledge) - (s < 0.5 ? 0.39 * (1 - s * 2) : 0.036 * s);
                    const tint = mix(0x2a4c61, 0xe2eadf, s === 1 ? 0.67 : s * 1.32);
                    return wash([x + rim * cos(a), y + 0.66 * rim * sin(a), z], tint);
                });
            }
        },
        sporeBed({ sample, jitter, phase, cone, line, rock, sheet, mix, wash }, variant: number) {
            const cold = variant % 3;
            const cap = cold ? 0x337884 : 0x7c414f;
            const light = cold ? 0x8fead7 : 0xffb668;
            const dark = cold ? 0x243f48 : 0x423042;
            rock(0x453943, 0, 0, -0.175, 0.519, 0.271, 0.336);
            for (let j = 0; j < 6; j++) {
                const a = phase + j * 2.392;
                const r = 0.157 + 0.661 * sample(97 + j);
                const x = j === 0 ? 0 : r * cos(a),
                    y = j === 0 ? 0 : r * sin(a);
                const h = (j ? 0.096 : 0.453) + 0.473 * sample(16 + j);
                const w = 0.367 * h;
                const u = x + 0.14 * jitter(87 + j),
                    v = y + 0.13 * jitter(105 + j);
                line(j < 3 ? 0x907b6b : dark, [x, y, -0.133], [u, v, h], 0.109 * h, 0.062 * h);
                cone(light, u, v, h - 0.018, w * 0.391, 0.048, w * 0.942, 8);
                sheet(cap, 8, 3, (t, s) => {
                    const b = t * 2 * PI,
                        f = w * s * (1 + 0.071 * sin(3 * b + phase));
                    return wash(
                        [u + cos(b) * f, v + sin(b) * f, h + 0.031 + w * 0.735 * (1 - s * s)],
                        mix(dark, j === 3 ? light : cap, 0.28 + s * s * 0.901)
                    );
                });
            }
        },
        karst(kit) {
            const { sample, fine, phase, cone, crag } = kit;
            const h = 1.58 + 1.543 * sample(11),
                r = 0.391 + 0.25 * sample(39);
            crag(0, 0, -0.37, r * 1.37, h * 0.329, 73, [0x6c5d59, 0x87756f, 0xae987d, 0xc7ae8d], 0.058, 0.838);
            stalk(kit, h, r, 0x8d7c6b, 0xbda580);
            crag(
                0.035,
                -0.051,
                h - 0.377,
                r * 0.72,
                0.529 + 0.31 * sample(119),
                92,
                [0x857069, 0xb8a283, 0x847366, 0xa1876b],
                0.095,
                0.963
            );
            for (let j = 0; j < (fine ? 6 : 2); j++) {
                const [x, y] = polar(0, 0, 0, r * 0.871, j * 2.4 + phase);
                cone(j % 2 ? 0x93816b : 0xb29f80, x, y, -0.111, 0.148, 0.48 + 0.813 * sample(13 + j), 0.02, 5);
            }
        },
        flowstone({ fine, phase, sample, jitter, sheet, mix, wash, line }, variant: number) {
            const column = variant === 3 || variant === 5;
            const stone = variant < 2;
            const h = column ? 2.84 + 0.93 * sample(11) : stone ? 0.42 : 1.27 + sample(11);
            const radius = column ? 0.68 + 0.22 * sample(39) : stone ? 0.58 : 0.37;
            const lean = 0.28 * jitter(15);
            // The main pillars are groups of fused pipes. A few end in a
            // projecting shelf of roof rock, others break into smaller spires.
            const clusters = fine ? (column ? 6 : 4) : 2;
            for (let j = 0; j < clusters; j++) {
                const a = phase + j * 2.4;
                const r = j ? radius * (0.21 + 0.49 * sample(j + 17)) : radius;
                const offset = j ? radius * (0.51 + 0.67 * sample(72 + j)) : 0;
                const height = j ? h * (0.23 + 0.79 * sample(19 + j)) : h;
                const pier = column && j === 0;
                const dx = offset * cos(a),
                    dy = offset * sin(a);
                const n = j || !fine ? 9 : pier ? 29 : 16;
                const stoneAt = (t: number, s: number, cap = 1) => {
                    const b = tau * t;
                    const cut = 0.24 * cos(b * 3 + a + 0.69 * s) + 0.108 * sin(7 * b - a) + 0.05 * cos(11 * b - a);
                    const rib = 1 - Math.abs(cos(4 * b + a + s) + 0.34 * sin(3 * b + a));
                    const foot = (1 - s) ** 4;
                    const head = pier ? (variant === 3 ? 0.62 : 0.34) * s ** 5 : 0;
                    const bowl = pier ? 0.58 + 0.67 * head : stone ? 0.98 - 0.16 * s : 0.76 - 0.59 * s;
                    const layers = 0.093 * sin(18 * s + a + cut) + 0.057 * cos(28 * s + a);
                    const axis = r * (bowl + 0.87 * foot) * (pier ? cap : 1 - s ** 8);
                    const size = axis * (1 + cut + layers + 0.23 * rib);
                    const u = size * cos(b) * (1 + 0.73 * head);
                    const v = 0.79 * size * sin(b);
                    const x = dx + lean * s + u;
                    const y = dy + 0.093 * sin(4 * s + a) + v;
                    const tilt = 0.28 * u - 0.13 * v + 0.046 * cos(9 * v + phase) + 0.039 * sin(13 * u + v);
                    const z = s * height + tilt * s - 0.66 * (1 - s) ** 2;
                    const shade = 0.46 + 0.19 * rib + 0.64 * cut + 0.73 * layers - 0.31 * foot - 0.27 * head;
                    const tint = mix(0x253043, stone ? 0x8e7d71 : 0xe3cba3, shade);
                    const mineral = mix(tint, 0xc5d9c4, 0.11 * rib + (pier ? 0 : 0.36 * s ** 4));
                    return wash([x, y, z], mix(mineral, 0x6c7382, 1 - cap ** 2));
                };
                sheet(0x77685f, n, pier && fine ? 16 : stone ? 4 : 7, stoneAt);
                if (!pier) continue;
                sheet(0x676472, n, fine ? 6 : 2, (t, s) => stoneAt(t, 1, 1 - s));
                // Attach each pendant to a vertex under the tilted shelf.
                if (fine)
                    for (let i = 0; i < n; i++) {
                        if (sample(i + 141) < 0.23) continue;
                        const [x, y, z] = stoneAt(i / n, 15 / 16);
                        const drop = 0.23 + 0.48 * sample(i + 72);
                        line(0x8e8373, [x, y, z], [x, y, z - drop], 0.081, 0.009);
                    }
            }
        },
        pendant({ sample, phase, fine, sheet, wash, mix, line }) {
            const h = 2.39 + 1.28 * sample(1);
            const span = 0.93 + 0.46 * sample(17);
            const n = fine ? 32 : 14;
            const point = (t: number, s: number): LandmarkPoint => {
                const u = 2 * t - 1;
                const fold = sin(35 * t + phase + 0.67 * s) + 0.48 * sin(61 * t - phase);
                const top = h - 0.37 * u * u + 0.13 * cos(phase + 9 * t);
                const reach = 0.56 + 0.19 * sin(8 * t + phase) + 0.13 * cos(17 * t) + 0.081 * fold;
                return [
                    u * span - 0.06 * s * fold,
                    0.22 * sin(phase + 5.83 * t) + 0.133 * fold * (1 - 0.4 * s),
                    top * (1 - s * reach)
                ];
            };
            sheet(0x745c82, n, 7, (t, s) => {
                const tint = mix(0x483558, 0xc994f1, s + 0.29 * sin(35 * t + phase + s));
                return wash(point(t, s), mix(tint, 0xc1fff1, s ** 3));
            });
            sheet(0x423850, n, 7, (t, s) => {
                const [x, y, z] = point(t, 0);
                const r = 0.31 + 0.086 * sin(17 * t + phase);
                return wash(
                    [x, y + r * cos(s * tau), z + r * sin(s * tau)],
                    mix(0x322d49, 0x826c88, 0.49 + 0.37 * sin(t * 21 + s))
                );
            });
            for (let i = 0; i < n; i += 3) {
                const t = i / n;
                line(0xa69ad7, point(t, 0.57), point(t, 1.083), 0.037, 0.004);
            }
            const [x, y] = point(0.5, 0);
            line(0x564763, [0, 0, -0.36], [x, y, h], 0.33, 0.17);
        },
        fumarole({ phase, fine, sample, sheet, wash, mix }) {
            const h = 0.43 + 0.49 * sample(22);
            const color = [0x413445, 0x675054, 0x83554b, 0xc76737, 0xffc074];
            const radii = [1.74, 1.16, 0.91, 0.65, 0];
            const height = [-0.73, 0.61, 1, 0.89, 0.59];
            sheet(0x593e45, fine ? 24 : 12, 4, (t, s) => {
                const a = t * tau;
                const crest = sin(a * 4 + phase) + 0.54 * cos(7 * a);
                const r = radii[s * 4] * (1 + 0.19 * crest);
                const z = h * height[s * 4] * (0.927 + 0.13 * crest);
                const x = r * cos(a);
                return wash([x, r * sin(a) * 0.32 + 0.093 * sin(4 * x + phase), z], color[s * 4]);
            });
            if (fine)
                for (let j = 0; j < 3; j++) {
                    const a = phase + 2.09 * j;
                    sheet(0xc19b86, 8, 4, (t, s) => {
                        const w = (s - 0.5) * (0.43 + 1.16 * t);
                        const x = w * cos(a) + 0.24 * t + 0.173 * t * cos(a + 7 * t);
                        const y = w * sin(a) - 0.23 * t * sin(7 * t + a);
                        return wash(
                            [x, y, h * 0.84 + 2.31 * t],
                            mix(0xffc988, 0x9ebacf, t),
                            0.34 * (1 - t) ** 2 * sin(PI * s)
                        );
                    });
                }
        },
        rootArch({ line, phase, fine, sample, jitter, sheet, wash, mix, tri }) {
            const h = 0.43 + 0.65 * sample(21);
            const span = 1.96 + 0.72 * sample(71);
            const limb = (t: number): LandmarkPoint => [
                span * (t - 0.5) + 0.12 * sin(9 * t + phase),
                0.41 * cos(7 * t + phase) + 0.11 * cos(16 * t),
                h * sin(PI * t) ** 0.68 - 0.27 + 0.11 * sin(8 * t + phase)
            ];
            sheet(0x5f4837, fine ? 15 : 8, 8, (t, s) => {
                const [x, y, z] = limb(t);
                const b = s * tau,
                    radius = 0.133 + 0.053 * sin(2 * t + phase) + 0.028 * sin(3 * b + 6 * t);
                return wash(
                    [x, y + radius * cos(b), z + radius * sin(b)],
                    mix(0x382e31, 0x769457, 0.24 + 0.54 * sin(b) + 0.22 * sin(3 * b + 6 * t))
                );
            });
            for (let j = 0; j < (fine ? 6 : 3); j++) {
                const t = 0.12 + 0.72 * sample(19 + j);
                const [x, y, z] = limb(t);
                const a = phase + j * 2.4;
                const d = 0.39 + 0.55 * sample(55 + j);
                const knee: LandmarkPoint = [x + d * 0.55 * cos(a), y + d * 0.55 * sin(a), z + 0.18 * jitter(31 + j)];
                const foot: LandmarkPoint = [x + d * cos(a), y + d * sin(a), -0.26];
                line(0x795d3f, [x, y, z], knee, 0.061, 0.034);
                line(0x493a31, knee, foot, 0.039, 0.009);
                if (!fine) continue;
                line(0x638867, knee, [knee[0], knee[1] + 0.09, -0.13], 0.021, 0.003);
                for (let i = 0; i < 9; i++) {
                    const b = j * 0.8 + i * 2.4;
                    const l = 0.11 + 0.17 * sample(91 + j * 11 + i);
                    const tip = polar(x, y, z + 0.12 + l * 0.51, l, b);
                    const mid: LandmarkPoint = [x, y, z + 0.021];
                    for (const s of [-1, 1])
                        tri(s < 0 ? 0x7baa66 : 0x426e55, mid, tip, polar(x, y, z + 0.13, l * 0.48, b + 0.51 * s));
                }
            }
        },
        ammonite({ phase, fine, sheet, wash, mix, line }, variant: number) {
            // Low shell impressions follow the bedding plane. Broken sections
            // reveal the whorls as separate arcs of weathered nacre.
            const turn = 9.4 + 0.72 * variant;
            sheet(chalk, fine ? 51 : 27, 6, (t, s) => {
                const a = phase + t * turn;
                const radius = 0.047 + 0.527 * t ** 1.46;
                const shell = 0.047 + 0.111 * t;
                const r = radius + shell * cos(tau * s);
                const ridge = 0.024 * sin(t * 149) + 0.018 * sin(t * 37 + phase);
                const z = 0.054 + shell * sin(tau * s) + ridge - 0.109 * r * cos(a + phase);
                const shade = 0.46 + 0.26 * sin(149 * t) + 0.24 * sin(tau * s);
                return wash([r * cos(a), r * sin(a), z], mix(0x846454, 0xd8be98, shade));
            });
            if (!fine) return;
            for (let j = 0; j < 11; j++) {
                const a = j * 0.261 + phase + turn - 2.73;
                const r = 0.46 + 0.012 * j;
                line(0xd6be9d, polar(0, 0, 0.148, r - 0.04, a), polar(0, 0, 0.094, r + 0.13, a), 0.017, 0.007);
            }
        },
        calciteRose({ sheet, mix, wash, sample, phase, fine }) {
            const n = fine ? 16 : 9;
            for (let j = 0; j < n; j++) {
                const a = phase + j * 2.39996;
                const t = j / n,
                    w = 0.107 + 0.22 * sample(19 + j);
                const h = (0.96 + 0.59 * sample(71 + j)) * (1 - 0.78 * t);
                const reach = 0.17 + 0.81 * t + 0.17 * sample(j + 5);
                sheet(0xc2cbe7, 4, fine ? 4 : 2, (f, s) => {
                    const b = tau * f;
                    const width = w * (0.026 + 1.11 * sin(s * PI) ** 0.57);
                    const d = reach * s ** 1.23 + width * 0.42 * sin(b);
                    const side = width * cos(b);
                    const z = h * s - 0.172 + 0.17 * width * sin(b);
                    const vein = mix(0x596282, 0xf5f2dc, 0.067 + 0.99 * s + 0.168 * cos(b));
                    return wash(
                        [d * cos(a) - side * sin(a), d * sin(a) + side * cos(a), z],
                        mix(vein, 0x91e6ff, 0.42 * sin(b) * s)
                    );
                });
            }
        },
        reefTower({ fine, fan, phase, jitter, sample, place, sheet, wash, mix }) {
            const h = 0.946 + 0.432 * sample(337);
            const palette = [0x513852, 0xf6d7b5];
            const tiers = fine ? 15 : 7;
            sheet(0x474752, fine ? 37 : 12, fine ? 13 : 5, (t, s) => {
                const a = t * tau;
                const z = h * (s * 1.17 - 0.226);
                const ridges =
                    0.085 * sin(5 * a + s * 3 + phase) + 0.04 * cos(11 * a - 4 * s) + 0.026 * sin(17 * a + 2 * s);
                const r = (0.268 + 0.134 * (1 - s) + 0.368 * (1 - s) ** 6 + ridges) * (1 - 0.62 * s ** 5);
                const patina = 0.37 + 0.24 * sin(a * 4 + s * 9) + 0.29 * cos(7 * a - 16 * s) + 0.51 * s;
                return wash([r * cos(a), r * sin(a), z], mix(0x163648, 0x9c7065, patina));
            });
            // Shelves grow away from a central spine. Fold the lip up and
            // lighten the new material, leaving the old core in shadow.
            for (let j = 0; j < tiers; j++) {
                const a = phase + j * 2.384 + 0.18 * jitter(j + 118);
                const f = (j + 0.48) / tiers;
                const r = (0.43 + 0.254 * sample(j + 15)) * (1 - 0.443 * f);
                const x = 0.281 * cos(a),
                    y = 0.251 * sin(a),
                    z = h * (0.026 + f * 0.929);
                const dye = mix(0xa8445d, 0xda855e, sample(j + 85));
                const step = 1 + 0.437 * jitter(118 + j);
                sheet(dye, fine ? 26 : 9, fine ? 7 : 3, (t, s) => {
                    const b = (t - 0.5) * 2.49 * step;
                    const lobe = 0.116 * cos(b * 8 + phase) + 0.056 * sin(b * 17 + 0.35 * j);
                    const radius = (0.112 + s * 0.89) * r * (0.42 + 0.58 * Math.pow(sin(PI * t), 0.562) + s * lobe);
                    const lift = (0.231 * s * s + 0.093 * s * lobe + 0.061 * sin(b * 5 + j) * s - 0.119 * f) * r;
                    const p: LandmarkPoint = [x + radius * cos(a + b), y + radius * sin(a + b), z + lift];
                    const growth = 0.073 * sin(s * 24.8 + 3.94 * lobe + 0.734 * j);
                    const ink = mix(palette[0], dye, 0.149 + 0.99 * s + growth + 0.157 * lobe);
                    return wash(p, mix(ink, palette[1], s ** 16 * 0.811));
                });
            }
            const lead = -0.377 + 0.49 * jitter(412);
            place(0, 0, 0.837 * h, lead, () =>
                fan(0, 0, 0, 1.2 + 0.36 * sample(341), sample(154) > 0.57 ? 0xe58370 : 0xed9b82)
            );
            for (let j = 0; j < (fine ? 5 : 2); j++) {
                const a = phase + 2.39 * j;
                place(
                    0.269 * cos(a),
                    0.247 * sin(a),
                    h * (0.372 + 0.453 * sample(j + 85)),
                    lead + 0.44 * jitter(j + 18),
                    () => fan(0, 0, 0, 0.35 + 0.258 * sample(j + 404), j % 2 ? 0xffb590 : 0xdf6661)
                );
            }
        },
        gorgonian({ fan, phase, fine, sample, place, sheet, mix, wash }) {
            const stem = sample(21) > 0.41 ? 0xd9826d : 0xe4b693;
            const h = 0.15 + 0.127 * sample(66);
            sheet(stem, 9, 3, (u, v) => {
                const a = u * tau,
                    r = (0.14 + 0.052 * cos(a * 3 + phase)) * (1.15 - 0.86 * v);
                return wash([r * cos(a), r * sin(a), h * (v * 1.35 - 0.54)], mix(0x174056, 0xb96d62, v));
            });
            fan(0, 0, h * 0.54, 0.629 + 0.12 * sample(2), stem);
            if (fine) place(0.025, 0.028, h * 0.44, phase * 0.334, () => fan(0, 0, 0, 0.468, 0xcb695f));
        },
        // Attachment crusts, cup sponges and young colonies fill the
        // shoulders of a reef at a much finer scale than its main fans.
        reefMat({ fine, phase, jitter, sample, sheet, mix, wash, fan }, variant: number) {
            const n = fine ? 8 : 3;
            const tip = [0xcf9769, 0xc48974, 0xb86b59, 0xb27c86, 0xca9899, 0x73a4a1][variant];
            const base = mix(0x112f46, tip, 0.17);
            if (variant === 4) {
                fan(0, 0, -0.021, 0.55, tip);
                return;
            }
            for (let i = 0; i < n; i++) {
                const u = phase + i * 2.4;
                const x = 0.267 * cos(u) * Math.sqrt(i),
                    y = 0.164 * sin(u) * Math.sqrt(i);
                const rot = phase + i * 0.64;
                const high = 0.28 + 0.472 * sample(i + 8);
                const shade = mix(base, tip, sample(i + 16) * 0.33 + 0.38);
                if (variant === 5 || variant === 2) {
                    const arms = variant === 5 ? 3 : 2;
                    for (let arm = 0; arm < arms; arm++) {
                        const j = arm + 3 * i;
                        const dx = 0.27 * jitter(24 + j),
                            dy = 0.17 * jitter(273 + j);
                        const len = high * (0.66 + 0.5 * sample(j + 58));
                        sheet(tip, fine ? 5 : 3, 1, (s, t) => {
                            const r = 0.029 * (1.25 - s ** 4);
                            const x0 = x + dx * s * s + 0.14 * s + 0.043 * sin(s * 6.2 + u);
                            return wash(
                                [x0 + (t - 0.5) * r, y + dy * s + t * r * 0.46, len * (s - 0.15)],
                                mix(base, tip, s ** 1.35)
                            );
                        });
                    }
                } else if (variant === 1) {
                    sheet(shade, fine ? 12 : 6, 3, (t, s) => {
                        const a = t * tau;
                        const r = (0.113 + 0.19 * sample(i + 33)) * (0.04 + s) * (0.81 + 0.13 * cos(5 * a + rot));
                        return wash(
                            [x + r * cos(a), y + r * sin(a), high * (0.047 + 0.261 * s * s + 0.037 * sin(a * 4))],
                            mix(base, tip, 0.197 + 0.37 * s + 0.298 * s ** 4)
                        );
                    });
                } else {
                    sheet(shade, fine ? 8 : 5, 4, (t, s) => {
                        const a = t * tau;
                        const crown = Math.max(0, 1 - Math.abs(4 * s - 3));
                        const r = (0.092 + 0.035 * sin(i)) * (0.65 + 0.275 * crown + 0.13 * sin(a * 3 + phase));
                        const z = high * (s < 1 ? s - 0.119 : 0.392);
                        const color = mix(base, tip, 0.24 + 0.155 * s + 0.53 * crown);
                        return wash([x + r * cos(a) + 0.17 * z, y + r * sin(a), z], color);
                    });
                }
            }
        },
        pumice({ phase, fine, fan, place, sample, jitter, sheet, wash, mix, mist }, variant) {
            const top = 2.14 + 0.36 * sample(31);
            const height = 1.47 + 0.28 * sample(51);
            const offset = 0.17 * jitter(14);
            const hero = fine && variant === 5;
            const tooth = (a: number) =>
                0.073 * cos(5 * a + phase) + 0.11 * sin(2 * a + phase) + 0.069 * cos(9 * a - phase);
            const cap = (a: number, t: number): LandmarkPoint => {
                const r = t * (0.68 + tooth(a)),
                    x = r * cos(a),
                    y = r * sin(a) * 0.84;
                const ridge = sin(x * 11 + phase) * cos(y * 17) + 0.47 * cos((x + y) * 23);
                const rise = (1 - t ** 2) * (0.16 + 0.087 * ridge + 0.082 * sin(8 * x));
                return [x, y, top + rise + tooth(a) * t * 0.91];
            };
            const ink = mix(0x55757a, 0xb0937a, sample(44));
            // Fractured strata widen towards the water column. Rootlets
            // continue down from the underside all the way to the vent bed.
            const cuts = hero ? 48 : fine ? 26 : 13;
            sheet(ink, cuts, hero ? 19 : fine ? 13 : 6, (s, t) => {
                const a = s * tau;
                const notch = tooth(a);
                const seam = cos(37 * t + phase + 7 * notch);
                const pore = Math.max(0, sin(19 * a + 15 * t) * cos(41 * t + 3 * a));
                const r = t ** 0.69 * (0.68 + notch + (0.061 * seam - 0.083 * pore) * sin(t * PI));
                const z = top - height * (1 - t) + notch * (0.42 + 0.49 * t);
                const p = polar(offset * (1 - t), 0, z, r, a, 0.84 * r);
                const tone = mix(0x132f45, ink, 0.12 + t * 0.66 + 0.261 * seam + 0.46 * notch - 0.43 * pore);
                return wash(p, mix(tone, 0xc5a882, 0.51 * t ** 9));
            });
            sheet(0x537e76, cuts, hero ? 15 : fine ? 9 : 4, (s, t) => {
                const p = cap(s * tau, t);
                const grit = 0.17 * sin(p[0] * 39 + 17 * p[1]) + 0.12 * cos(p[1] * 41);
                return wash(p, mix(0x204757, 0xc6a884, 0.26 + 1.68 * (p[2] - top) + grit));
            });
            for (let j = 0; j < (fine ? 13 : 6); j++) {
                const a = phase + 2.39996 * j;
                const r = 0.21 + 0.38 * sample(j + 11);
                const w = 0.009 + 0.018 * sample(j + 46);
                const start = 1.22 * r;
                const tip = top - height * (1 - r);
                const side = 0.49 * jitter(j + 27);
                sheet(0x357379, fine ? 17 : 7, 2, (t, s) => {
                    const turn = a + 0.17 * sin(t * 11 + a) + side * (1 - t);
                    const length = start * (1 - 0.38 * t) + 0.033 * cos(9 * t + j);
                    const wave = w * (s - 0.5) * (1.31 + 0.69 * sin(21 * t + phase));
                    const z = t * (tip + 0.26) - 0.084;
                    const c = mix(0x20475a, 0x68b7a4, (0.13 + 0.62 * s + 0.22 * cos(9 * t + j)) * (1 - t * 0.42));
                    return wash([length * cos(turn) + wave, length * sin(turn) + wave * sin(a + t * 7), z], c);
                });
                if (fine) mist(polar(0, 0, top * sample(j + 101), 0.86, a), 0.038, 0.057, 0xccf5ef, 0.53);
            }
            for (let j = 0; j < (hero ? 15 : fine ? 6 : 2); j++) {
                const a = phase + j * 2.39996;
                const p = cap(a, 0.19 + 0.642 * sample(19 + j));
                const r = 0.073 + 0.107 * sample(172 + j);
                if (j === 0 || j % 4 === 1) {
                    const size = 0.18 + 0.21 * sample(j + 127);
                    place(
                        ...p,
                        0.49 * sin(a),
                        () => fan(0, 0, -0.14, hero && j === 0 ? 1.37 : 0.76, j ? 0xd5816a : 0xffb77c),
                        size
                    );
                }
                for (let k = 0; k < (fine ? 3 : 1); k++) {
                    const ink = j % 3 ? 0xd98b61 : 0x8aac95;
                    sheet(ink, fine ? 12 : 7, 3, (u, v) => {
                        const b = tau * u;
                        const radius = r * v * (1.26 - 0.24 * k + 0.146 * cos(5 * b + phase));
                        const z = p[2] + 0.032 * k - 0.056 + radius * (0.47 + 0.17 * sin(4 * b + j));
                        return wash(polar(p[0], p[1], z, radius, b, radius * 0.82), mix(0x563543, ink, v));
                    });
                }
            }
        },
        hatchling({ medusa, phase, sample, fine, rock }) {
            rock(0x385370, 0, 0, -0.134, 0.511, 0.415, 0.133);
            if (fine || sample(44) > 0.685) medusa(0, 0, 0.931 + 0.721 * sample(413), 0.196 + 0.119 * cos(phase));
        },
        nautilus({ phase, fine, sample, sheet, mix, wash }, variant) {
            // White bacterial mats and feathery red plumes concentrate on
            // exposed bone. The pale tubes grow out of the same small colony.
            const plume = variant % 3 ? 0xe69b86 : 0xf9ddad;
            for (let i = 0; i < (fine ? 8 : 4); i++) {
                const a = phase + 2.39 * i;
                const [x, y] = polar(0, 0, 0, 0.38 * sample(i + 99), a);
                const h = 0.21 + sample(i + 16) * 0.55;
                const r = 0.024 + 0.038 * sample(66 + i);
                const lean = 0.136 * cos(a);
                const axis = (t: number): LandmarkPoint => [x + 0.17 * t * t, y + lean * t, h * t - 0.097];
                sheet(0xc0c3ac, fine ? 5 : 3, 3, (s, t) => {
                    const [u, v, z] = axis(t);
                    const w = r * (1.28 - t * 0.57);
                    return wash(polar(u, v, z, w, tau * s), mix(0x36536a, 0xede4c4, t ** 0.64));
                });
                const [u, v, z] = axis(1);
                for (let j = 0; j < (fine ? 6 : 3); j++) {
                    const q = j * 2.399 + phase;
                    sheet(plume, fine ? 4 : 2, 1, (t, s) => {
                        const w = 2.38 * r * sin(1.94 * t);
                        const p = polar(u + 0.073 * t, v, z + 0.137 * t, w, q + (s - 0.5) * 0.72);
                        return wash(p, mix(0xa34e55, plume, t));
                    });
                }
            }
        },
        shoal({ phase, sample, jitter, fine, tri, quad }) {
            // School, shadow and sediment trail use the same local flow axis.
            for (let i = 0; i < (fine ? 11 : 6); i++) {
                const x = 1.167 * jitter(i + 83),
                    y = 0.516 * sin(i * 2.398 + phase) + 0.17 * x;
                const z = 0.476 + 0.69 * sample(i + 71),
                    l = 0.124 + 0.23 * sample(i + 38);
                const nose: LandmarkPoint = [x + l, y, z],
                    tail: LandmarkPoint = [x - l * 0.63, y + 0.024 * sin(i + phase), z];
                const p: LandmarkPoint = [x, y - 0.366 * l, z],
                    q: LandmarkPoint = [x, y + 0.366 * l, z],
                    h: LandmarkPoint = [x, y, z + 0.191 * l];
                tri(0x366385, p, nose, h);
                tri(0x1d475e, q, h, nose);
                tri(0x608e9d, tail, p, h);
                tri(0x88b6b4, tail, h, q);
                tri(0x19465a, tail, [x - l * 1.051, y - 0.36 * l, z], [x - l * 1.051, y + 0.36 * l, z + 0.142 * l]);
                if (fine)
                    quad(
                        0x7093a9,
                        [x - l * 0.74, y, 0.061],
                        [x - 0.213 * l, y - 0.249 * l, 0.057],
                        [x + 0.672 * l, y, 0.069],
                        [x, y + 0.398 * l, 0.069]
                    );
            }
        },
        nightShoal({ sheet, mix, wash, fine, phase, sample, jitter, mist }) {
            // The largest gliders lead the school. Their swept pectoral fins
            // and thin trailing tails remain visible in the overhead plan.
            const count = fine ? 7 : 4;
            for (let j = 0; j < count; j++) {
                const x = j ? -0.12 - 0.34 * Math.floor((j - 1) / 2) + 0.13 * jitter(72 + j) : 0.33;
                const y = j ? (j % 2 ? -1 : 1) * (0.38 + 0.46 * sample(33 + j)) : 0;
                const z = 0.36 + 0.43 * sample(j + 16);
                const r = j ? 0.105 + 0.119 * sample(j + 65) : 0.51 + 0.086 * jitter(412);
                const bend = 0.59 * jitter(j + 119);
                const at = (t: number, s: number): LandmarkPoint => {
                    const span = Math.max(0, sin(t * PI));
                    const spread = span ** 2.49 + 0.19 * span ** 0.62 + 0.17 * Math.exp(-12 * t);
                    const wave = sin(phase + 1.67 * j + 3.26 * t);
                    const wing = Math.abs(s) * spread;
                    const high = 0.32 * span * Math.exp(-s * s * 14) + wave * 0.38 * wing ** 2;
                    return [
                        x + r * (0.77 - 1.51 * t - 0.37 * wing ** 2),
                        y + r * (s * spread + bend * t ** 3),
                        z + r * high
                    ];
                };
                sheet(0x234266, fine ? (j ? 13 : 24) : 7, fine ? (j ? 10 : 22) : 6, (t, v) => {
                    const s = v * 2 - 1;
                    const edge = Math.abs(s) ** 5;
                    const ridge = Math.exp(-s * s * 13);
                    const ripple = 0.079 * cos(t * 19 + 2.71 * s + phase);
                    const color = mix(0x081933, 0x398196, 0.18 + 0.52 * ridge + 0.24 * cos(6 * t) + ripple);
                    return wash(at(t, s), mix(color, 0x82dfde, edge * 0.67));
                });
                sheet(0x213958, fine ? 9 : 4, 1, (t, s) => [
                    x - r * (0.64 + 1.57 * t),
                    y + r * (bend * (0.81 + 0.84 * t) + 0.16 * t * sin(6 * t + phase) + (s - 0.5) * 0.098 * (1 - t)),
                    z + 0.047 * r * t
                ]);
                if (fine && j < 4) {
                    for (const side of [-1, 1]) {
                        sheet(0x274f65, 7, 3, (t, s) => {
                            const dx = 0.57 + 0.36 * t;
                            const dy = side * (0.16 + 0.062 * sin(4.91 * t) + (s - 0.5) * 0.153 * (1 - t));
                            return wash(
                                [x + r * dx, y + r * dy, z + r * (0.1 * t - 0.043 * s)],
                                mix(0x143854, 0x92d3ce, 0.69 * s)
                            );
                        });
                        for (let k = 0; k < 5; k++) {
                            const p = at(0.31 + 0.042 * k, side * (0.22 + 0.11 * k));
                            p[2] += 0.025 * r;
                            mist(p, 0.059 * r, 0.055 * r, 0x89f1ff, 0.91);
                        }
                    }
                }
            }
        },
        flakes({ fine, phase, sample, mist }) {
            for (let i = 0; i < (fine ? 14 : 5); i++) {
                const a = phase + i * 2.437;
                const r = 0.89 * sample(i + 12);
                const z = 0.12 + 3.04 * sample(i + 57) ** 1.37;
                const size = 0.013 + 0.031 * sample(i + 109) ** 2;
                const p: LandmarkPoint = [r * cos(a), r * sin(a), z];
                mist(p, size, size * 1.33, i % 3 ? 0xc2ecff : 0xffffee, 0.84);
                if (i % 5 === 0) mist(p, size * 3.17, size * 2.83, 0x70cefd, 0.18);
            }
        }
    } satisfies Record<string, (tools: LandmarkTools, variant: number) => void>;
})();
