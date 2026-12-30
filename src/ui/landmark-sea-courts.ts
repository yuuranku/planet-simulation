// Nacre, living coral and geothermal stonework share neither a roof
// profile nor a floor plan. Units are local to each measured reef parcel.
const LandmarkSeaCourts = (() => {
    const { PI, cos, sin, min } = Math;
    const { polar, pt } = LandmarkParts;
    const tau = 2 * PI;
    const limestone = 0xb3a589,
        dark = 0x27505a,
        patina = 0x428f86,
        nacre = 0xf5e2c2,
        bronze = 0xba894f;
    const coral = [0xac423f, 0xe56348, 0xee855b, 0xf4b079, 0xffc4a2];
    const sides = [-1, 1];

    function gem(kit: LandmarkTools, y: number, z: number, r: number) {
        const { fine, sheet, mix, wash, orb } = kit;
        sheet(nacre, fine ? 20 : 11, fine ? 11 : 6, (t, b) => {
            const a = PI * (b - 0.5);
            const p = polar(0, y, z + r * sin(a), r * cos(a), t * tau);
            return wash(p, mix(0x8ccbbc, 0xfff4d6, b));
        });
        if (fine) orb(0xfffdf0, -r * 0.367, y + r * 0.639, z + 0.641 * r, r * 0.128);
    }

    function branch(kit: LandmarkTools, from: LandmarkPoint, to: LandmarkPoint, r: number, shade: number) {
        const { fine, sheet, mix, wash } = kit;
        const dx = to[0] - from[0],
            dy = to[1] - from[1];
        sheet(coral[shade], fine ? 7 : 5, fine ? 4 : 2, (u, t) => {
            const sway = t * (1.523 - 0.523 * t);
            const z = from[2] + (to[2] - from[2]) * t;
            const radius = r * (1.036 - 0.638 * t + 0.053 * cos(3 * PI * t));
            const p = polar(from[0] + dx * sway, from[1] + dy * sway, z, radius, tau * u);
            return wash(p, mix(coral[shade], coral[shade + 1], t));
        });
    }

    function antler(
        kit: LandmarkTools,
        base: LandmarkPoint,
        end: LandmarkPoint,
        r: number,
        key: number,
        depth: number
    ) {
        const { jitter, sample, orb, fine } = kit;
        const [x, y, z] = base,
            [u, v, h] = end;
        const knot = pt(
            x + 0.64 * (u - x) + r * jitter(17 + key),
            y + 0.53 * (v - y) + r * jitter(29 + key),
            z + 0.426 * (h - z)
        );
        const shade = 2 - depth;
        branch(kit, base, knot, r, shade);
        branch(kit, knot, end, 0.587 * r, shade + 1);
        if (depth) {
            for (const side of sides) {
                const q = key * 3 + side;
                const fork = pt(
                    knot[0] + side * r * (1.307 + 0.833 * sample(q)),
                    knot[1] + 1.51 * r * jitter(q + 17),
                    h - (h - z) * (0.128 + 0.197 * sample(q + 28))
                );
                antler(kit, knot, fork, 0.519 * r, q, depth - 1);
            }
        }
        if (fine) orb(coral[4], u, v, h, 0.428 * r, 0.547 * r);
    }

    return {
        livingThrone(kit, { w, d, h }) {
            const { cone, box, ring, line, phase, sample, count, fine, sheet, mix, wash } = kit;
            const ranks = count(411, 5, 8);
            const center = -d * 0.091;
            const radius = 0.419 * w;
            const dais = 0.31 * h;
            // Fluted limestone beds carry the crown. Their buttresses grow
            // into the outer branches, leaving the front open for the steps.
            for (let j = 0; j < ranks; j++) {
                const t = j / ranks;
                const r = radius * (1 - 0.39 * t);
                const z = t * dais;
                cone(
                    j % 2 ? 0xa95343 : 0xc06e50,
                    0,
                    center,
                    z - 0.063,
                    r,
                    dais / ranks + 0.063,
                    r * 0.94,
                    23,
                    (0.318 * d) / radius
                );
                if (j % 2) {
                    const edge = (a: number) => polar(0, center, z, r, a, (r * 0.318 * d) / radius);
                    kit.path(0xe9ae72, 0.032, 22, (t) => edge(t * tau));
                }
            }
            const n = count(47, 8, 12);
            const crest = (t: number, rise: number) => {
                const i = t * 2 - 1;
                return pt(
                    w * i * (0.209 + 0.123 * rise),
                    -d * (0.114 + 0.2 * rise - i * i * (0.086 + 0.112 * rise)),
                    h * (0.18 + rise * (0.772 - 0.319 * i * i + 0.026 * sin(19 * t + phase)))
                );
            };
            // A scalloped fan joins the lower halves of the living ribs.
            for (let j = 0; j <= n; j++) {
                const t = j / n;
                antler(kit, crest(t, 0), crest(t, 0.941 + 0.073 * sample(71 + j)), 0.138, 19 + j, fine ? 2 : 1);
                if (j === n) continue;
                sheet(0xd85f41, fine ? 5 : 3, 5, (u, v) => {
                    const edge = 0.794 - 0.117 * sin(u * PI);
                    const [x, y, z] = crest((j + u) / n, v * edge);
                    return wash(pt(x, y - 0.065 * sin(u * PI), z), mix(0x853839, 0xfca26f, v));
                });
            }
            cone(dark, 0, center, dais, 0.172 * w, 0.097 * h, 0.159 * w, 15, (0.126 * d) / (0.172 * w));
            cone(bronze, 0, center, 0.401 * h, 0.161 * w, 0.036, 0.159 * w, 15, (0.126 * d) / (0.161 * w));
            for (const s of sides) {
                const joint = pt(0.147 * w * s, -0.029 * d, 0.546 * h);
                branch(kit, [0.116 * w * s, center, dais], joint, 0.211, 1);
                antler(kit, joint, pt(0.294 * w * s, 0.119 * d, 0.704 * h), 0.122, 44 + s, 1);
                line(nacre, joint, [0.137 * w * s, -0.183 * d, 0.531 * h], 0.054, 0.039);
            }
            for (let i = 0; i < 12; i++) {
                const y = (0.037 + 0.038 * i) * d;
                box(
                    i % 3 === 0 ? bronze : limestone,
                    0,
                    y,
                    -0.046,
                    w * (0.205 + i * 0.012),
                    d * 0.039,
                    h * (0.4 - 0.033 * i) + 0.047
                );
            }
            const r = min(0.311, 0.108 * h);
            const y = -0.149 * d;
            for (const s of sides) line(bronze, [s * r * 0.624, y, 0.393 * h], [s * r * 1.074, y, h * 0.511], 0.061);
            ring(bronze, 0, y, h * 0.511, r * 1.072, 0.047);
            gem(kit, y, h * 0.511 + r * 0.412, r);
        },
        reefSeat(kit, { w, d, h, v }) {
            const { cone, orb, crag, phase, sample, sheet, wash, mix, fine, fan } = kit;
            const count = 2 + (v % 3);
            crag(0, 0, -0.196, 1.118, 0.318 * h + 0.19, 10 + v, [0x295864, 0x628679, 0xb68161], 0.06);
            for (let j = 0; j < count; j++) {
                const a = phase + (j * tau) / count;
                const r = 0.563 + 0.102 * sample(j + 71);
                const z = h * (0.434 + (0.217 * j) / (count - 1));
                const [x, y] = polar(0, 0, z, w * 0.244, a, d * 0.239);
                const joint = pt(0.624 * x, 0.624 * y, 0.704 * z);
                branch(kit, [0.22 * x, 0.22 * y, 0.139 * h], joint, 0.328, 0);
                branch(kit, joint, [x, y, z], 0.216, 1);
                const root = polar(0, 0, -0.118, 0.316 * w, a, 0.302 * d);
                branch(kit, root, joint, 0.189, 0);
                if (fine) fan(root[0], root[1], 0, 0.314, 0xc77c62);
                cone(bronze, x, y, z - 0.194, 0.157, 0.197, r, 11);
                cone(0xf4d39d, x, y, z, r, 0.06, r * 0.972, 11);
                cone(0x528981, x, y, z + 0.06, 0.778 * r, 0.033, r * 0.744, 11);
                sheet(coral[3], fine ? 12 : 6, 3, (u, t) => {
                    const angle = a + (u - 0.5) * PI * 1.29;
                    const shelf = r * (0.977 - 0.186 * t - 0.153 * sin(PI * t));
                    const height = h * (0.064 + 0.153 * sin(PI * u)) * (1 + 0.133 * cos(8 * PI * u));
                    return wash(polar(x, y, z + height * t, shelf, angle), mix(coral[1], nacre, t));
                });
                if (fine) {
                    const back = polar(x, y, z, r * 0.824, a);
                    const top = pt(back[0], back[1], z + 0.298 * h);
                    antler(kit, back, top, 0.081, j + 17, 1);
                    orb(nacre, ...top, 0.091);
                }
            }
        },
        motherShell(kit, { h }) {
            const { cone, orb, ring, line, quad, sample, phase, fine, path, wash, mix } = kit;
            const tiers = 4,
                ribs = fine ? 29 : 13;
            for (let i = 0; i < tiers; i++) {
                cone(
                    i % 2 ? patina : dark,
                    0,
                    0,
                    i * 0.067 * h - 0.057,
                    1.584 - 0.134 * i,
                    0.069 * h + 0.059,
                    1.473 - i * 0.134,
                    16
                );
                ring(i % 2 ? limestone : nacre, 0, 0, i * 0.067 * h, 1.572 - 0.134 * i, 0.039);
            }
            const span = 1.398 + sample(14) * 0.155;
            for (const side of sides) {
                const edge = (j: number, t: number): LandmarkPoint => {
                    const a = ((2 * j) / ribs - 1) * span;
                    const r = (1 + 0.042 * cos(j * PI) - 0.041 * Math.abs(sin(a))) * t;
                    const back = side === -1;
                    const tilt = back ? 0.116 * phase : 0.113;
                    const point = pt(
                        1.886 * r * sin(a),
                        -0.176 + side * r * (back ? 1.187 : 1.862) * cos(a),
                        h *
                            (0.253 +
                                r * (back ? 0.68 : 0.284) * (0.7 + 0.3 * cos(a)) -
                                0.117 * sin(PI * t) +
                                r * tilt * 0.1)
                    );
                    const shade = mix(0x75b6ae, j % 2 ? 0xffead3 : 0xf8d2b4, t);
                    return wash(point, shade);
                };
                for (let i = 0; i < ribs; i++) {
                    for (let k = 0; k < 5; k++) {
                        const a = k / 5,
                            b = (k + 1) / 5;
                        quad(k < 2 ? 0xaad3c9 : nacre, edge(i, a), edge(i + 1, a), edge(i + 1, b), edge(i, b));
                    }
                    line(nacre, edge(i, 1), edge(i + 1, 1), 0.054);
                    if (fine && i % 2) path(i % 3 ? nacre : bronze, 0.029, 4, (t) => edge(i, 0.2 + 0.8 * t));
                }
            }
            const pearl = min(0.606, h * 0.152);
            const seat = h * 0.325;
            cone(patina, 0, 0.036, 0.249 * h, pearl * 0.552, 0.078 * h, pearl * 0.873, 15);
            ring(bronze, 0, 0.036, seat, 0.863 * pearl, 0.047);
            gem(kit, 0.036, seat + 0.673 * pearl, pearl);
            for (let i = 0; i < 10; i++) {
                const a = (i * tau) / 10,
                    [x, y] = polar(0, 0, 0, 1.629, a);
                cone(bronze, x, y, -0.186, 0.083, 0.226 * h + 0.167, 0.064, 7);
                orb(i % 2 ? 0xbae6e3 : 0xf6d6a9, x, y, 0.223 * h, 0.114);
            }
        },
        coolingPit(kit, { h, v }, state: 'whole' | 'ruin' | 'lost' = 'whole') {
            const { cone, line, orb, ring, sheet, wash, mix, phase, fine, sample, path } = kit;
            const lip = 0.192 * h;
            const radius = 1.415 + 0.151 * sample(46);
            const axis = PI / 2 + 0.474 * sin(phase);
            if (state !== 'whole') {
                const lost = state === 'lost';
                for (let i = 0; i < 7; i++) {
                    if (sample(i + 24) < (lost ? 0.48 : 0.183)) continue;
                    const angle = axis + (i * tau) / 7;
                    const z = lip * (lost ? 0.063 : 0.31) * sample(i + 51);
                    ring(i % 2 ? 0x496c6c : 0x76574a, 0, 0, z, radius, 0.147, angle, 0.759);
                }
                for (const s of sides) {
                    const [x, y] = polar(0, 0, 0, radius, s < 0 ? PI + axis : axis);
                    const rise = lip * (lost ? 0.201 : 0.953 + 0.68 * sample(17 + s));
                    cone(0x405e65, x, y, -0.098, 0.34, rise + 0.098, 0.242, 8);
                    if (!lost) line(0x7d594d, [x, y, rise], [x * 0.76, y * 0.76, 0], 0.103);
                }
                return;
            }
            const water = [0x308d93, 0x407f89, 0x52aaa1][v % 3];
            cone(dark, 0, 0, -0.116, radius + 0.202, lip + 0.116, radius + 0.084, 15);
            ring(bronze, 0, 0, lip, radius, 0.077);
            sheet(water, fine ? 20 : 12, 5, (u, t) => {
                const swirl = sin(3 * tau * u + t * 6 + phase);
                const p = polar(0, 0, lip + 0.023 + t * 0.016 * swirl, t * (radius - 0.044), -tau * u);
                return wash(p, mix(water, 0xc1fff2, 0.172 * (1 + swirl) * t));
            });
            // The return water leaves the tower through a bent spout.
            for (const s of sides) {
                const a = axis + (s < 0 ? PI : 0);
                const tall = s > 0 || v === 2;
                const high = h * (tall ? 0.693 + 0.23 * sample(17 + s) : 0.443);
                const [x, y] = polar(0, 0, 0, radius, a);
                cone(0x335960, x, y, -0.11, 0.34, high + 0.11, 0.209, 8);
                ring(bronze, x, y, high, 0.193, 0.043);
                if (tall) line(bronze, [x * 0.812, y * 0.812, lip], [x, y, high * 0.713], 0.057);
                const spout = (t: number) => polar(0, 0, high * (0.894 - 0.457 * t * t), radius - 0.658 * t, a);
                path(patina, 0.103, 5, spout);
                const outlet = spout(1);
                line(0x8de0d3, outlet, pt(outlet[0], outlet[1], lip), 0.072, 0.126);
                if (fine)
                    for (let j = 0; j < 6; j++) {
                        const r = 0.16 + 0.157 * sample(17 + j);
                        const pos = polar(outlet[0], outlet[1], lip + 0.061 * sample(31 + j), r, 2.4 * j);
                        orb(0xbce9df, ...pos, 0.057, 0.049);
                    }
            }
        }
    } satisfies Record<string, LandmarkBuilder>;
})();
