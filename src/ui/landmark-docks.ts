const LandmarkDocks = (() => {
    const { min, max, sin, cos, PI, floor, round, abs } = Math;
    const tau = PI * 2;
    const { polar } = LandmarkParts;
    const { stone, chalk, wood, red, teal, gold, grey, foam } = LandmarkParts.inks;
    return {
        landing({ pier, rail, cargo, crane, flag, fine }, { w, d, h, v }) {
            pier(0, 0, -0.66, w * 0.982, d * 0.986, 0.96, w > d);
            if (v !== 1) crane(-w * 0.246, 0.022 * d, 0.31, h * 0.86, w * 0.55);
            else flag(-w * 0.361, 0, 0.31, h * 0.94, teal);
            if (!fine) return;
            rail([-w * 0.44, -d * 0.45, 0.31], [-w * 0.44, d * 0.376, 0.31], 0.49);
            for (let j = 0; j < 5; j++)
                cargo(
                    w * (0.081 + 0.146 * (j % 3)),
                    d * (0.12 - 0.29 * floor(j / 3)),
                    0.31,
                    min(0.499, d * 0.227, w * 0.133),
                    j % 2 === 1
                );
        },
        slip({ box, line, keel, fine, place, cargo }, { w, d, v, roof }) {
            const wide = min(w * 0.76, d * 0.357),
                side = w * 0.46;
            for (const s of [-1, 1]) {
                const x = s * side;
                box(wood, x, 0, -1.4, w * 0.071, d, 1.68);
                box(0xe0964d, x, 0, 0.26, w * 0.076, d, 0.105);
                const posts = fine ? 12 : 4;
                for (let j = 0; j < posts; j++) {
                    const t = d * ((j + 0.5) / posts - 0.5);
                    box(0x5b3929, x, t, -1.49, w * 0.094, 0.12, 1.947);
                    if (fine) box(0xe9c899, x, t, 0.448, w * 0.099, 0.138, 0.06);
                }
            }
            const cill = -d * 0.423;
            box(0x946234, 0, cill, -0.84, w * 0.89, d * 0.136, 1.164);
            if (v === 3) {
                for (const s of [-1, 1])
                    line(wood, [s * 0.271 * w, cill, 0.33], [s * 0.271 * w, d * 0.35, -0.29], 0.061);
                if (fine) for (let i = 0; i < 4; i++) cargo((i - 1.5) * 0.61, cill, 0.33, 0.5, i < 2);
                return;
            }
            // Keel blocks stand between the raised sides of the slip. Frame,
            // planked hull and ready-to-launch vessel share the same stocks.
            if (v < 2)
                for (let j = 0; j < 7; j++) {
                    const y = d * (j * 0.095 - 0.26);
                    box(0x734631, 0, y, -0.712, 0.386 * w, 0.178, 0.671);
                    if (fine) for (const s of [-1, 1]) line(wood, [s * side, y, 0.37], [s * w * 0.192, y, 0.79], 0.058);
                }
            place(
                0,
                0.065 * d,
                -0.126,
                0,
                () => keel(0, 0, 0, 1.062, (d * 0.388) / (wide * 0.433), v, roof),
                wide * 0.433
            );
        },
        jetty({ pier, cargo, rail, crane, flag, fine }, { w, d, h, v }) {
            pier(0, 0, -1.15, w, d, 1.704);
            if (v === 1) flag(0, d * 0.452, 0.55, Math.min(h, d * 0.44), red);
            else crane(0, d * 0.252, 0.55, min(h, d * 0.36), w * 1.21);
            if (!fine) return;
            rail([w * 0.392, -d * 0.425, 0.55], [w * 0.392, 0.139 * d, 0.55], 0.56);
            for (let i = 0; i < 5; i++)
                cargo(-0.26 * w, d * (-0.41 + i * 0.09), 0.55, min(w * 0.268, d * 0.066), i === 3);
        },
        cranehouse({ box, hall, crane, column, line, rail, pier, stairs, flag, fine }, { w, d, h, roof, wall, v }) {
            const yard = v === 3;
            const platform = yard ? min(0.118 * h, 0.161 * d) : 0.19 * h;
            if (yard) {
                // The inland crane has a loading stair cut into its plinth.
                box(stone, 0, -0.13 * d, -0.14, 0.986 * w, 0.704 * d, platform + 0.14);
                box(stone, 0.2265 * w, 0.351 * d, -0.14, 0.533 * w, 0.258 * d, platform + 0.14);
                box(stone, -0.4245 * w, 0.351 * d, -0.14, 0.137 * w, 0.258 * d, platform + 0.14);
                stairs(-0.198 * w, 0.222 * d, -0.09, 0.316 * w, 0.258 * d, platform + 0.09, fine ? 12 : 6);
            } else pier(0, 0, -1.08, w * 0.994, d * 0.98, platform + 1.08, true);
            hall(0, -0.14 * d, platform, w * 0.796, 0.515 * d, h * 0.327, roof, wall, 4);
            for (const s of [-1, 1]) {
                column(s * 0.433 * w, 0.231 * d, platform, 0.127, h * 0.501, wood);
                line(
                    wood,
                    [s * 0.433 * w, 0.231 * d, platform + h * 0.35],
                    [s * 0.433 * w, -0.34 * d, platform],
                    0.097
                );
            }
            box(wood, 0, 0.231 * d, platform + h * 0.486, w * 0.98, 0.367, 0.26);
            crane(0.243 * w, 0.31 * d, platform, h * 0.787, -w * 0.518);
            if (fine) {
                rail([w * (yard ? -0.025 : -0.471), 0.435 * d, platform], [w * 0.471, 0.435 * d, platform], 0.46);
                flag(-w * 0.433, 0.231 * d, platform + h * 0.504, h * 0.254);
            }
        },
        quayside({ box, line, fine }, { w, d, v }) {
            if (v === 3) {
                // Windmill embankment. Short courses follow the bank elevation.
                const n = max(6, min(36, round((w / d) * 1.47)));
                const span = w / n;
                for (let i = 0; i < n; i++) {
                    const x = (i + 0.5 - n / 2) * span;
                    box(i % 2 ? 0x93876a : 0x867c68, x, -d * 0.192, -0.38, span, d * 0.597, 0.673, 0, 0.936);
                    box(0x93a068, x, d * 0.219, -0.246, span, d * 0.543, 0.432, 0, 0.977);
                    box(0xd0b784, x, 0, 0.164, span, d * 0.41, 0.168);
                    if (!fine) continue;
                    box(chalk, x, -0.316 * d, 0.266, span * 0.983, 0.173 * d, 0.159, 0, 0.949);
                    box(wood, x, d * 0.294, 0.011, 0.091, 0.078, 0.612);
                    if (i) line(wood, [x - span, d * 0.294, 0.584], [x, d * 0.294, 0.584], 0.035);
                }
                return;
            }
            if (v === 2) {
                box(0x765e43, 0, 0, -0.496, w, d, 0.518, 0, 0.86);
                box(0xb5a079, 0, 0, 0, w * 0.992, d * 0.857, 0.096);
                if (fine) {
                    const n = min(14, max(3, round(w * 0.914)));
                    for (let i = 0; i < n; i++)
                        for (const side of [-1, 1]) {
                            const x = w * ((i + 0.5) / n - 0.5);
                            box(
                                i % 2 ? stone : 0xc5b38b,
                                x,
                                side * d * 0.381,
                                0.081,
                                (w * 0.912) / n,
                                d * 0.083,
                                0.112
                            );
                        }
                }
                return;
            }
            box(0x866750, 0, 0, -0.34, w, d, 0.351, 0, 0.985);
            box(0xd2ae76, 0, 0, 0.006, w * 0.991, d * 0.988, 0.034);
            const bays = max(6, round(w * 1.29));
            for (let i = 0; i < bays; i++) {
                const x = w * ((i + 0.5) / bays - 0.5);
                box(i % 2 ? stone : 0xad916c, x, d * 0.489, -0.17, (w * 0.97) / bays, 0.12, 0.244);
                if (!fine) continue;
                box(wood, x, d * 0.502, -0.4, 0.06, 0.067, 0.546);
                box(chalk, x, d * 0.502, 0.12, 0.065, 0.07, 0.061);
                if (i > 0) line(wood, [x - w / bays, d * 0.51, -0.16], [x, d * 0.51, 0.09], 0.027);
            }
        },
        watermill({ box, pier, hall, wheel, rail, line, flag, cargo, fine, cone }, { w, d, h, v, roof, wall }) {
            // The paddle tips travel inside the two cheeks, dipping below the tide.
            const bank = d * 0.078,
                r = min(w * 0.325, d * 0.31, h * 0.372),
                axle = r * 0.84;
            const z = 0.093 * h;
            pier(0, -0.199 * d, -0.71, w * 0.97, d * 0.571, z + 0.711, true);
            // The hall adds its own eaves. Keep their tips inside one mill bay.
            hall(0, -0.226 * d, z, w * 0.75, d * 0.41, h * 0.615, roof, wall, 3);
            for (const side of [-1, 1]) {
                const x = side * w * 0.417;
                box(stone, x, d * 0.264, -0.411, 0.091 * w, d * 0.429, r + 0.521);
                line(wood, [x, bank, z], [x, 0.268 * d, r + 0.108], 0.083);
                if (fine) rail([x * 0.991, d * 0.123, r + 0.12], [x * 0.991, d * 0.421, r + 0.12], 0.342);
            }
            line(wood, [0, -0.171 * d, axle], [0, d * 0.431, axle], 0.134);
            wheel(0, d * 0.296, axle, r, wood);
            if (!fine) return;
            if (v % 2) flag(-w * 0.417, bank, r + 0.109, r * 0.884, teal);
            cargo(-0.203 * w, bank - 0.203, z, 0.388, true);
            for (let i = 0; i < 7; i++) {
                const x = w * 0.339 * sin(i * 1.42);
                cone(0xbeeee8, x, d * (0.449 - 0.027 * (i % 3)), 0.024, 0.169, 0.023, 0.149, 7, 0.48);
            }
        },
        haul({ box, quad, boat, line, place, wheel, flag, fine, jitter }, { w, d, h, v }) {
            const rise = min(d * 0.281, h * 0.711),
                cap = rise + 0.057;
            const surface = (t: number) => 0.148 + rise * (1 - abs(t));
            const at = (x: number, t: number, z: number): LandmarkPoint => [x * w, t * d * 0.481, surface(t) + z];
            const steps = fine ? 18 : 6;
            for (let j = 0; j < steps; j++) {
                const a = (2 * j) / steps - 1,
                    b = a + 2 / steps;
                const z = min(surface(a), surface(b)) - 0.083;
                box(stone, 0, d * 0.24 * (a + b), -0.193, w * 0.861, (d * 0.967) / steps, 0.19 + z);
                quad(j % 2 ? 0xd2b184 : 0xbe976b, at(-0.432, a, 0), at(0.432, a, 0), at(0.432, b, 0), at(-0.432, b, 0));
                for (const s of [-1, 1]) {
                    const x = 0.43 * s;
                    quad(0xb38556, at(x, a, 0), at(x, b, 0), at(x, b, -surface(b)), at(x, a, -surface(a)));
                }
                if (fine) line(wood, at(-0.319, a, 0.075), at(0.319, a, 0.075), 0.051);
            }
            for (const s of [-1, 1])
                for (const t of [-1, 1]) {
                    line(wood, at(0.191 * s, 0, 0.139), at(0.191 * s, t, 0.139), 0.086);
                    if (fine) {
                        line(gold, at(0.365 * s, 0, 0.756), at(0.365 * s, t, 0.756), 0.023);
                        for (let j = 0; j < 7; j++) {
                            const q = (j / 6) * t;
                            line(wood, at(0.365 * s, q, 0), at(0.365 * s, q, 0.79), 0.038);
                        }
                    }
                }
            for (const s of [-1, 1]) {
                const x = s * w * 0.387;
                box(wood, x, 0, cap, 0.21, 0.261, h * 0.269);
                line(wood, [x, 0, cap + h * 0.236], at(s * 0.387, 0.273, 0.033), 0.064);
            }
            const winch = cap + h * 0.196;
            line(wood, [-w * 0.465, 0, winch], [w * 0.465, 0, winch], 0.117);
            wheel(0, 0, winch, min(w * 0.264, h * 0.169));
            const loc = (v % 2 === 0 ? -1 : 1) * (0.494 + 0.069 * jitter(14));
            const y = d * 0.481 * loc,
                high = surface(loc) + 0.227;
            const l = min(w * 0.72, d * 0.178);
            const slope = -Math.sign(loc) * Math.atan2(rise, d * 0.481);
            // The skid and hull share the rail pitch. Attach the cable to the uphill stem.
            place(
                0,
                y,
                high,
                PI * 0.5,
                () => {
                    for (const s of [-1, 1]) box(wood, s * l * 0.34, 0, -0.128, 0.163, w * 0.476, 0.134 + l * 0.034);
                    boat(0, 0, 0, l, v % 2 ? red : teal);
                },
                1,
                slope
            );
            const bow = -Math.sign(loc) * 0.903 * l,
                rail = 0.554 * l;
            const tie: LandmarkPoint = [
                0,
                y + bow * cos(slope) - rail * sin(slope),
                high + bow * sin(slope) + rail * cos(slope)
            ];
            line(gold, tie, [0, 0, winch], 0.032);
            if (fine) flag(w * 0.389, 0, cap + h * 0.226, 0.129 * h, red);
        },
        ropewalk({ box, eaves, line, flag, path, wheel, place, fine, phase }, { w, d, h, roof, v }) {
            // Leave the twisting run open, with weather roofs over the drives.
            const span = w * 0.858,
                bays = max(3, min(16, round(span / d))),
                pitch = span / bays;
            const cover = bays >= 9 ? 2 : 1;
            const beam = h * 0.724,
                z = h * 0.336,
                r = min(z * 0.72, d * 0.242, w * 0.058);
            for (let j = 0; j <= bays; j++) {
                const x = pitch * (j - bays * 0.5);
                for (const s of [-1, 1]) {
                    const y = s * 0.331 * d;
                    box(stone, x, y, -0.104, 0.253, 0.266, 0.352);
                    box(wood, x, y, 0.21, 0.147, 0.153, beam - 0.21);
                    if (fine) {
                        line(wood, [x, y, beam * 0.63], [x, y * 0.54, beam], 0.057);
                        if (j) line(wood, [x, y, beam * 0.61], [x - 0.24 * pitch, y, beam], 0.051);
                    }
                    if (j < bays) line(wood, [x, y, beam], [x + pitch, y, beam], 0.064);
                }
                box(wood, x, 0, beam - 0.066, 0.177, d * 0.817, 0.132);
                if (j === 0 || j === bays - cover)
                    eaves(x + pitch * cover * 0.5, 0, beam + 0.066, pitch * (cover + 0.12), d * 0.896, h * 0.233, roof);
                if (bays >= 9 && j === floor(bays * 0.5) + v - 1)
                    eaves(x + pitch * 0.5, 0, beam + 0.066, pitch * 1.12, d * 0.896, h * 0.226, roof);
                if (j && j < bays) box(wood, x, 0, z - 0.302 * r - 0.112, 0.163, d * 0.712, 0.112);
            }
            // The strands meet the centre of each drive. Both journals rest
            // on stone bearings outside the rotating rim.
            for (const s of [-1, 1]) {
                const x = s * 0.5 * span;
                place(x, 0, z, (s * PI) / 2, () => wheel(0, 0, 0, r, wood));
                line(gold, [x - 0.51 * r, 0, z], [x + 0.51 * r, 0, z], 0.151 * r);
                for (const side of [-1, 1])
                    box(stone, x + side * 0.417 * r, 0, -0.13, r * 0.197, r * 0.54, z + 0.13 - 0.148 * r);
            }
            for (let j = 0; j < 3; j++) {
                path([0xe2b965, 0xf7e4a7, 0xb28244][j], 0.139 * r, fine ? 48 : 13, (t) => {
                    const a = t * tau * 3 + (j * tau) / 3 + phase;
                    const twist = 0.164 * r * min(1, t * 18, (1 - t) * 18);
                    return [(t - 0.5) * (span - r), twist * cos(a), z + twist * sin(a)];
                });
            }
            if (fine) flag(-0.5 * span, 0.331 * d, beam, 0.428 * h, teal);
        },
        barge({ boat, line, orb, cargo, flag, fine }, { w, d, h, roof, v }) {
            const r = min(w * 0.456, d * 0.891);
            boat(0, 0, -0.234 * r, r, roof);
            // A pair of short warps from the stern quarters to the adjacent jetty.
            for (const s of [-1, 1])
                line(0xe4b871, [-0.79 * r, s * 0.161 * r, 0.298 * r], [-0.556 * w, s * 0.264 * d, 0.036 * w], 0.034);
            const top = 0.266 * r,
                awning = max(top + 0.841 * r, h * 0.763);
            for (const s of [-1, 1]) {
                const x = s * r * 0.647;
                line(wood, [x, 0, top], [x, 0, awning], r * 0.041);
                if (fine) cargo(s * 0.693 * r, 0.106 * r, top, r * 0.216, s === 1);
            }
            line(wood, [-r * 0.709, 0, awning], [r * 0.727, 0, awning], 0.054);
            const n = fine ? 6 : 3;
            for (let i = 0; i < n; i++) {
                const x = r * 1.163 * ((i + 0.5) / n - 0.5);
                line(gold, [x, 0, awning], [x, 0.077, awning - 0.093 * r], 0.019);
                orb(i % 2 ? 0xf9ce61 : 0xf16232, x, 0.083, awning - 0.136 * r, r * 0.086, r * 0.117);
            }
            if (v % 2 === 0) flag(-0.635 * r, 0, awning, 0.379 * r, gold);
        },
        windsail({ box, cone, quad, path, line, flag, ring, orb, sample, phase, fine }, { w, d, h, v }) {
            const z = 0.061 * h,
                sweep = 0.104 + 0.097 * sample(12),
                rear = -d * 0.133;
            const sail = (t: number, s: number): LandmarkPoint => [
                w * (s * (0.433 - 0.281 * t) + 0.033 * sin(PI * t + phase)),
                rear + d * (sin(t * PI) * (0.181 + sweep * (1 - s * s)) + 0.071 * s),
                z + h * (0.118 + t * 0.761 + 0.037 * abs(s) - 0.031 * sin(t * PI) * (1 - s * s))
            ];
            box(0x637574, 0, 0, -0.617, w * 0.749, d * 0.948, z + 0.62, 0, 0.757);
            box(chalk, 0, 0, z, w * 0.661, d * 0.802, 0.118);
            cone(teal, 0, rear, z, min(w, d) * 0.172, 0.153 * h, 0.081 * w, 9);
            line(0x714937, [0, rear, z], [0, rear, h * 0.963], 0.153, 0.084);
            const cols = fine ? 8 : 4,
                rows = fine ? 18 : 7;
            for (let i = 0; i < cols; i++)
                for (let j = 0; j < rows; j++) {
                    const u = (i * 2) / cols - 1,
                        b = u + 2 / cols,
                        t = j / rows,
                        top = (j + 1) / rows;
                    const col =
                        !j || j === rows - 1
                            ? gold
                            : j === 1 || j === rows - 3
                              ? teal
                              : i % 2 === 0
                                ? 0xd0f8ef
                                : v === 1
                                  ? 0x96cbe2
                                  : 0xffefca;
                    quad(col, sail(t, u), sail(t, b), sail(top, b), sail(top, u));
                }
            for (const y of [0, 1]) line(wood, sail(y, -1), sail(y, 1), 0.101);
            for (const s of [-1, 1]) {
                line(gold, [s * w * 0.262, d * 0.339, z + 0.071], sail(1, s), 0.042);
                line(chalk, [s * w * 0.298, -0.324 * d, z + 0.07], sail(0, s), 0.057);
                if (fine) {
                    path(gold, 0.054, 18, (t) => sail(t, s));
                    path(teal, 0.018, 17, (t) => sail(t, s * 0.496));
                    line(wood, [s * w * 0.289, rear, z + 0.153], [0, rear, 0.372 * h], 0.096);
                    line(wood, [s * w * 0.302, d * 0.281, z], [s * w * 0.302, d * 0.281, z + 0.271], 0.059);
                    orb(foam, s * w * 0.302, d * 0.281, z + 0.319, 0.157);
                }
            }
            for (let q = 0; q < 3; q++)
                ring(q === 1 ? 0x6cdada : gold, 0, rear, h * (0.913 + 0.023 * q), w * (0.128 - q * 0.019), 0.044);
            flag(0, rear, h * 0.938, h * 0.123, v === 1 ? teal : gold);
        },
        conch({ cone, quad, line, path, orb, ring, place, column, fine }, { w, d, h, v }) {
            const r = min(w, d) * 0.429,
                deck = h * 0.483;
            const n = fine ? 14 : 8;
            cone(grey, 0, 0, -0.571, r, deck + 0.572, r * 0.639, n);
            for (let j = 0; j < 3; j++) {
                const z = deck * (0.181 + j * 0.392);
                cone(j === 2 ? gold : chalk, 0, 0, z, r * (1.001 - 0.081 * j), h * 0.024, r * (0.971 - 0.081 * j), n);
            }
            cone(teal, 0, 0, deck, r * 0.726, h * 0.092, r * 0.483, n);
            const shell = (t: number, q: number): LandmarkPoint => [
                r * sin(t * 1.329) * (0.151 + 0.911 * q),
                r * (0.128 + 0.617 * q * q - 0.382 * q * cos(t * 1.603) + 0.049 * cos(t * PI * 8)),
                deck + h * (0.023 + q * (0.153 + 0.311 * cos(t * 1.29)))
            ];
            const rows = fine ? 9 : 4;
            for (let i = 0; i < n; i++) {
                const left = (i * 2) / n - 1,
                    right = left + 2 / n;
                for (let j = 0; j < rows; j++) {
                    const bottom = j / rows,
                        high = bottom + 1 / rows;
                    const ink = j === rows - 1 ? gold : i % 2 ? (v ? 0x497d9a : 0x418381) : 0x7ec7be;
                    quad(ink, shell(left, bottom), shell(right, bottom), shell(right, high), shell(left, high));
                }
                path(i % 2 ? gold : chalk, 0.042, rows, (t) => shell(left, t));
                if (fine && i % 2 === 0) {
                    const tip = shell(left, 1);
                    orb(foam, tip[0], tip[1], tip[2], 0.093);
                }
            }
            orb(0xe7fff5, 0, r * 0.41, 0.629 * h, 0.196 * r, h * 0.099);
            ring(gold, 0, r * 0.41, 0.625 * h, 0.264 * r, 0.037);
            if (fine)
                for (let i = 0; i < n; i++) {
                    const a = (tau * i) / n;
                    line(0xc7c99d, polar(0, 0, 0.047, r * 0.996, a), polar(0, 0, deck * 0.97, r * 0.664, a), 0.071);
                    const [x, y] = polar(0, 0, 0, r * 0.829, a);
                    place(x, y, 0, a - PI * 0.5, () => column(0, 0, 0, 0.119, deck * 0.563, 0x256a74));
                }
        },
        chime({ rock, ring, line, cone, orb, fine, phase }, { w, d, h }) {
            const r = min(w, d) * 0.322;
            rock(0x475967, 0, 0, -0.348, r * 1.238, 0.176 * h + 0.347, 0.121);
            cone(teal, 0, 0, 0.109 * h, r * 0.886, 0.649 * h, r * 0.328, 6);
            cone(gold, 0, 0, 0.714 * h, r * 0.456, 0.089 * h, r * 0.593, 8);
            orb(foam, 0, 0, 0.861 * h, r * 0.398, h * 0.124);
            if (!fine) return;
            for (let i = 0; i < 6; i++) {
                const a = (tau * i) / 6;
                line(gold, polar(0, 0, h * 0.161, r * 0.869, a), polar(0, 0, h * 0.737, r * 0.348, a), 0.024);
            }
            ring(0xbfe4e4, 0, 0, 0.089, r * 1.397, 0.042, phase, PI * 1.7);
        },
        lock(
            {
                box,
                line,
                quad,
                boat,
                fine,
                place,
                rail,
                eaves,
                stairs,
                wheel,
                column,
                flag,
                vault,
                sample,
                cone,
                cargo
            },
            { w, d, h, v, roof }
        ) {
            const span = d / 0.982;
            const quay = min(0.379, h * 0.257);
            const channel = w * 0.222,
                wall = w * 0.126;
            const gate = -span * 0.473;
            // The chamber is wet to the mitre gates, with towing galleries on
            // both banks. Its origin is the surveyed free surface, not the bed.
            // In the scene the graded river itself fills each chamber.
            for (const side of [-1, 1]) {
                const x = side * (channel + 0.5 * wall),
                    edge = side * channel,
                    y = gate + span * 0.056;
                const flank = side * w * 0.414;
                box(0x56595b, side * w * 0.358, 0, -0.913, w * 0.277, span, quay + 0.91);
                box(stone, x, 0, -0.361, wall, span, quay + 0.362);
                box(0xd9bb8f, x, 0, quay, wall * 1.04, span, 0.067);
                box(0xb79368, flank, 0.076 * d, quay - 0.091, 0.127 * w, d * 0.846, 0.118);
                stairs(flank, span * 0.37, quay - 0.409, 0.127 * w, 0.131 * span, 0.447, 6);
                const post = min(w * 0.158, d * 0.286);
                const top = max(quay + 0.6, h);
                const lintel = top * 0.673;
                box(0x686261, x, y, -0.39, post * 1.19, post * 1.19, lintel + 0.39, 0, 0.773);
                for (const z of [quay + 0.073, lintel - 0.046])
                    box(0xe1be85, x, y, z, post * 1.148, post * 1.142, 0.087);
                for (const s of [-1, 1])
                    for (const t of [-1, 1])
                        column(x + s * 0.312 * post, y + t * 0.313 * post, lintel, 0.049, top - lintel, wood);
                box(wood, x, y, top - 0.065, post, post, 0.142);
                eaves(x, y, top, post * 1.453, post * 1.321, post * 0.365, roof, 0.616);
                if (v === 0 || v === 3) flag(x, y, top + post * 0.282, post * 0.958, side < 0 ? red : gold);
                // Each diagonal gate leaf points upriver. The approach end
                // already shares the headwater level and stays open.
                if (v !== 0) {
                    const tip = gate - 0.063 * d,
                        base = gate + 0.043 * d;
                    const a: LandmarkPoint = [edge, base, quay + 0.071],
                        b: LandmarkPoint = [0, tip, quay + 0.071];
                    quad(0x634638, [edge, base, -1.17], [0, tip, -1.17], b, a);
                    line(0xa06c38, a, b, 0.068);
                    line(0xe1c390, [edge, base, -0.168], b, 0.051);
                    if (fine) {
                        for (let j = 1; j < 10; j++) {
                            const t = j / 10;
                            const x = edge * t,
                                y = tip + (base - tip) * t;
                            line(0x927054, [x, y, -0.859], [x, y, quay + 0.038], 0.023);
                        }
                        line(0x5b4535, [x, y, lintel], [edge * 0.221, tip, quay + 0.091], 0.019);
                    }
                }
                if (!fine) continue;
                const forward = span * 0.436,
                    back = y + post * 0.641;
                rail([x, back, quay + 0.069], [x, forward, quay + 0.069], 0.193, wood);
                for (let j = 0; j < 6; j++) {
                    const slot = span * ((j + 0.5) / 6 - 0.5);
                    box(j % 2 ? 0x957c5e : 0xaa9170, x, slot, -0.203, wall * 1.017, span * 0.151, quay + 0.18);
                    if (j > 1 && j % 2 === 0) {
                        const post = edge + side * 0.109;
                        cone(0x513939, post, slot, quay + 0.032, 0.064, 0.178, 0.045, 8);
                        cone(gold, post, slot, quay + 0.184, 0.071, 0.046, 0.062, 8);
                    }
                    for (let i = 0; i < 2; i++) {
                        const p = edge * (0.931 - 0.236 * sample(59 + j * 3 + i));
                        const fy = slot + 0.019 * i;
                        line(
                            i ? 0x8abebe : 0x5bb0ad,
                            [p, fy, 0.028],
                            [p + side * 0.06, fy + 0.103 * span, 0.029],
                            0.018,
                            0.005
                        );
                    }
                }
                const radius = min(w * 0.044, span * 0.099);
                const axle: LandmarkPoint = [x, y, lintel + post * 0.154];
                wheel(...axle, radius, 0xcb873c);
                line(0x653f31, axle, [edge, y, quay + 0.122], 0.026);
                if (v === 3 || v === 0) cargo(flank, d * 0.211, quay + 0.034, min(0.361, w * 0.062), true);
            }
            if (v === 3) {
                const a = h * 0.473;
                vault(0, gate + 0.055 * d, a, channel, 0.191 * h, 0.108, 0.174 * d, stone, 0xe6c085);
                for (const side of [-1, 1])
                    box(stone, side * (channel + 0.041), gate + 0.055 * d, quay, 0.104, 0.174 * d, a - quay);
            }
            if (v === 2)
                place(0, span * 0.044, 0.011, PI * 0.5, () => boat(0, 0, 0, min(channel * 0.977, d * 0.338), red));
        }
    } satisfies Record<string, LandmarkBuilder>;
})();
