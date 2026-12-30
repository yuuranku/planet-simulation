const LandmarkRuins = (() => {
    const { min, max, sin, cos, PI, round, abs } = Math;
    const tau = PI * 2;
    const { polar } = LandmarkParts;
    const { stone, chalk, wood } = LandmarkParts.inks;
    // A skin tent has no masonry walls. The rings are compacted soil,
    // post holes, ash and the occasional scattered fragment of a pole.
    function camp(kit: LandmarkTools, lot: LandmarkLot, { w, d, h }: LandmarkMeasures, lost: boolean) {
        const { fine, cone, quad, line, rock, tri } = kit;
        const { sample, jitter, phase } = LandmarkPlan.variation(lot.form ^ 0xac64);
        const track = lot.kind === 'racecourse';
        const n = track ? (fine ? 56 : 21) : fine ? 18 : 10;
        const rx = track ? 0.43 * w : 1.628,
            ry = track ? 0.45 * d : 1.628;
        const edge = (i: number, off: number, z: number) => polar(0, 0, z, rx + off, (i * tau) / n, ry + off);
        for (let i = 0; i < n; i++) {
            const k = 182 + i;
            const z = lost ? 0.012 : 0.031;
            if (sample(k + 62) > (lost ? 0.42 : 0.13)) {
                const tint = lost || i % 3 === 0 ? 0xa59e66 : track ? 0xad895c : 0x826446;
                const r = track ? -0.367 : -0.206;
                quad(tint, edge(i, r, z), edge(i + 1, r, z), edge(i + 1, 0.12, z), edge(i, 0.12, z));
            }
            if (sample(k) < (lost ? 0.84 : 0.245)) continue;
            const foot = edge(i, track ? 0.144 : 0, -0.022);
            const lift = lost
                ? 0.027
                : track
                  ? 0.04 + 0.137 * sample(k + 1)
                  : 0.095 + h * (0.053 + 0.197 * sample(k + 3));
            if (lost) {
                cone(0x86704a, foot[0], foot[1], foot[2], 0.09, 0.042, 0.06, 5);
                continue;
            }
            const top = edge(i, 0.083 * jitter(k), lift);
            line(0x58452f, foot, top, track ? 0.028 : 0.051, track ? 0.022 : 0.029);
            if (track && sample(k + 1) > 0.29) line(wood, top, edge(i + 1, 0.09, 0.025), 0.022);
            if (!track && fine && i % 5 === 1)
                tri(i % 2 ? 0xb8a680 : 0x915941, top, edge(i, -0.139, 0.032), edge(i + 2, -0.57, 0.064));
        }
        if (track) return;
        cone(lost ? 0x918562 : 0x514638, 0, 0, -0.021, 0.437, 0.042, 0.335, 8);
        for (let i = 0; i < (fine ? 10 : 4); i++) {
            const [x, y] = polar(0, 0, 0, 0.416, phase + (i * tau) / 10);
            if (sample(i + 12) > (lost ? 0.66 : 0.17))
                rock(i % 2 ? 0x988466 : 0x715f4c, x, y, -0.045, 0.093, lost ? 0.056 : 0.141, 0.038);
        }
        if (!lost) {
            const reach = lot.role === 'principal' ? 0.32 : 0.17;
            line(wood, polar(0, 0, 0.078, 1.25, phase + PI), polar(0, 0, h * reach, 1.06, phase), 0.086, 0.048);
            line(wood, polar(0, 0, -0.031, 1.06, phase), polar(0, 0, h * reach, 1.06, phase), 0.073, 0.069);
        }
    }

    // The pit silts up progressively. Its rim and the depth cut into the
    // city terrain use one vertical datum even after the pavilion is gone.
    function wellRemains(kit: LandmarkTools, lot: LandmarkLot, { w, d, h }: LandmarkMeasures, lost: boolean) {
        const { box, rock, cone, fine, place, line } = kit;
        const { sample, jitter } = LandmarkPlan.variation(lot.form ^ 0x3a0f);
        const rim = h * wellDepth(lost ? 'lost' : 'ruin');
        box(lost ? 0x918c5f : 0x485a52, 0, 0, -0.098, w * 0.49, d * 0.49, 0.122);
        if (!lost) cone(0x487476, 0, 0, 0.024, 0.706, 0.018, 0.703, 10);
        const steps = lost ? 2 : fine ? 5 : 3;
        for (let side = 0; side < 4; side++)
            place(0, 0, 0, (side * PI) / 2, () => {
                const x = side % 2 ? d : w,
                    y = side % 2 ? w : d;
                for (let i = 0; i < steps; i++) {
                    const t = i / steps;
                    const lead = 0.134 + 0.334 * t,
                        width = 0.334 / steps;
                    const n = fine ? 7 : 3;
                    for (let j = 0; j < n; j++) {
                        const k = side * 521 + i * 41 + j;
                        const b = (x * (lead + width) * 2) / n;
                        const cx = b * (j + 0.5 - n * 0.5),
                            cy = y * (lead + width * 0.5);
                        const top = rim * ((i + 0.49 + 0.551 * sample(k)) / steps);
                        box(
                            lost ? (j % 3 ? 0x929057 : 0xafa478) : j % 3 ? 0xae8a61 : 0x907250,
                            cx,
                            cy,
                            -0.13,
                            b * 0.989,
                            width * y * 0.994,
                            top + 0.13,
                            jitter(k + 31) * 0.034
                        );
                        if (fine && sample(k + 9) > 0.68)
                            rock(0x88795f, cx, cy, top - 0.038, 0.107, 0.087, lost ? 0.039 : 0.097);
                        if (!lost && i === steps - 1 && sample(k + 41) > 0.448)
                            line(
                                0xd2b48b,
                                [cx, cy, top - 0.014],
                                [cx + 0.029, cy, top + h * (0.057 + 0.151 * sample(k + 71))],
                                0.087,
                                0.074
                            );
                    }
                }
            });
    }
    function wellDepth(age: LandmarkAge) {
        return age === 'lost' ? 0.056 : age === 'ruin' ? 0.312 : 0.458;
    }
    // Partial tiers are much easier to recognise than a generic rectangle.
    function sunkenSeats(kit: LandmarkTools, lot: LandmarkLot, { w, d, h }: LandmarkMeasures, lost: boolean) {
        const { box, rock, cone, fine, line } = kit;
        const { sample, phase, jitter } = LandmarkPlan.variation(lot.form ^ 0xc571);
        const ring = lot.kind === 'haunt',
            n = fine ? 28 : 14;
        const arc = ring ? tau : PI * 1.104;
        const cy = ring ? 0 : d * 0.117;
        for (let i = 0; i < n; i++) {
            const a = PI * 1.5 + arc * ((i + 0.5) / n - 0.5);
            const arcLength = (0.39 * Math.hypot(w * sin(a), d * cos(a)) * arc) / n;
            const survival = 0.5 + 0.36 * cos(a * 2 + phase) + 0.13 * jitter(i + 32);
            const levels = lost ? 1 : fine ? 5 : 3;
            for (let j = 0; j < levels; j++) {
                if (sample(i + 182 + j * 201) < (lost ? 0.48 : 0.041 + j * 0.052)) continue;
                const r = lost ? 0.378 : 0.203 + (0.257 * (j + 0.5)) / levels;
                const [x, y] = polar(0, cy, 0, w * r, a, d * (ring ? r : r * 1.119));
                const top = lost ? 0.031 : h * (0.034 + ((0.387 * (j + 1)) / levels) * survival);
                const width = lost ? 0.113 : (0.297 * min(w, d)) / levels;
                box(
                    lost ? 0xa59a6a : j % 2 ? 0xae9676 : 0x998361,
                    x,
                    y,
                    -0.09,
                    (arcLength * r) / 0.42,
                    width,
                    top + 0.09,
                    a + PI / 2
                );
                if (lost || j !== levels - 1) continue;
                if (sample(i + 42) > 0.65)
                    cone(stone, x, y, top, 0.079, h * (0.047 + 0.197 * sample(i + 541)), 0.056, 7);
                else if (fine) rock(0x9c8d72, x, y, top - 0.069, 0.119, 0.108, 0.119);
            }
        }
        if (!ring) {
            for (let i = -3; i <= 3; i++) {
                if (sample(i + 12) < (lost ? 0.51 : 0.06)) continue;
                const x = w * i * 0.107,
                    y = d * 0.342;
                box(lost ? 0x988962 : stone, x, y, -0.081, w * 0.102, d * 0.122, lost ? 0.096 : 0.172);
                if (!lost && sample(i + 20) > 0.35)
                    line(chalk, [x, y, 0.05], [x + w * 0.064, y - d * 0.08, 0.139], 0.067);
            }
        }
    }
    function shards(kit: LandmarkTools, lot: LandmarkLot, { w, d, h }: LandmarkMeasures, lost: boolean) {
        const { line, cone, rock, box, quad, tri, fine } = kit;
        const { sample, phase, jitter } = LandmarkPlan.variation(lot.form ^ 0x169c);
        const blade = lot.kind === 'blade',
            mirrored = lot.kind === 'mirror';
        const seam = blade ? 0x94643d : mirrored ? 0xa88b45 : 0x76678b;
        const flank = blade ? 0x66646a : mirrored ? 0x637d7b : 0x504b62;
        const face = blade ? 0xa19889 : mirrored ? 0x9fb5b4 : 0x9182a2;
        if (lost) {
            cone(0x9a9668, 0, 0, -0.074, 1.41, 0.102, 1.26, 7, d / w);
        } else {
            cone(0x62584a, 0, 0, -0.103, min(w, d) * 0.317, 0.196, 1.06, 7);
            const lift = min(h * (lot.role === 'principal' ? 0.354 : 0.258), 3.1);
            const width = blade ? 0.183 : w * 0.218;
            // Fracture runs unevenly across the old axis. The outer fragment
            // lies in the soil; there is no suspended light or active ward.
            for (const s of [-1, 1]) {
                const base: LandmarkPoint = [width * s, 0.067, 0.052],
                    other: LandmarkPoint = [0, -0.19, 0.047];
                const edge: LandmarkPoint = [width * s - lift * 0.062, 0.067, lift * (s === 1 ? 0.49 : 0.91)];
                const tip: LandmarkPoint = [-lift * 0.062, -0.198, lift];
                quad(s < 0 ? flank : face, base, edge, tip, other);
                line(seam, base, edge, 0.049, 0.028);
                tri(0xb3a786, edge, tip, [-lift * 0.062, 0.068, lift * 0.627]);
            }
            const fallen: LandmarkPoint = [0.318, 1.27, 0.09];
            line(seam, [-0.754, 0.69, 0.149], fallen, 0.092, 0.043);
            if (blade) {
                line(seam, [-0.737, 0.35, 0.116], [-0.98, 1.221, 0.098], 0.058);
                cone(0x847750, -0.97, 0.546, 0.001, 0.154, 0.137, 0.122, 6);
            }
        }
        for (let i = 0; i < (fine ? 11 : 4); i++) {
            const [x, y] = polar(0, 0, 0, 0.382 * w, phase + i * 2.427, 0.338 * d);
            if (lost && sample(i + 21) < 0.47) continue;
            rock(
                lost ? 0x8e8764 : i % 3 ? flank : face,
                x,
                y,
                -0.061,
                0.109 + 0.17 * sample(i + 41),
                lost ? 0.082 : 0.17 + 0.193 * sample(i),
                jitter(i + 82) * 0.089
            );
            if (i % 3 === 1) box(seam, x, y, -0.021, 0.342, 0.093, lost ? 0.037 : 0.106, phase + i);
        }
    }
    function earthwork(kit: LandmarkTools, lot: LandmarkLot, { w, d, h }: LandmarkMeasures, lost: boolean) {
        const { cone, line, rock, box, fine } = kit;
        const { sample, jitter, phase } = LandmarkPlan.variation(lot.form ^ 0x935e);
        const mound = lot.kind === 'tumulus',
            crop = lot.kind === 'garden' || lot.kind === 'grove';
        const high = mound ? (lost ? 0.066 : 0.297) * h : 0.038;
        if (mound) {
            const r = min(w, d) * 0.397;
            cone(0x988457, 0, 0, -0.09, r, 0.091 + high, 0.71 * r, 13, d / w);
            cone(lost ? 0x808952 : 0x7c8951, 0, 0, high, r * 0.722, 0.024, 0.642 * r, 13, d / w);
            if (!lost) {
                for (let i = -3; i <= 3; i++) {
                    const y = i * d * 0.077;
                    for (const s of [-1, 1])
                        if (sample(72 + i * 3 + s) > 0.206)
                            line(
                                0x64533d,
                                [0, y, high + 0.022],
                                [w * (0.16 - 0.008 * i * i) * s, y + 0.031, high * (1.44 + 0.12 * jitter(i))],
                                0.044,
                                0.019
                            );
                }
                box(0x514233, 0, d * 0.347, -0.068, w * 0.151, d * 0.116, 0.228 * high + 0.071);
            }
        } else {
            const n = fine ? 8 : 4;
            for (let i = 0; i < n; i++) {
                if (sample(i + 184) < (lost ? 0.61 : 0.146)) continue;
                const t = (i + 0.5) / n - 0.5,
                    x = t * w * 0.862;
                const ink = crop ? 0x888b58 : 0x938461;
                box(
                    i % 3 ? ink : 0xad9d75,
                    x,
                    0.023 * d * jitter(i),
                    -0.067,
                    (w * 0.858) / n,
                    d * (0.66 + 0.168 * sample(i + 47)),
                    0.078 + 0.023 * sample(i + 9)
                );
                if (!lost)
                    for (const s of [-1, 1]) {
                        const top = 0.056 + 0.074 * sample(19 + i + s);
                        box(0x967e61, x, s * 0.43 * d, -0.05, (0.831 * w) / n, 0.097, top + 0.049, jitter(i) * 0.128);
                    }
            }
            if (crop && !lost)
                for (let i = 0; i < (fine ? 7 : 3); i++) {
                    const x = w * 0.326 * jitter(i + 82),
                        y = d * 0.339 * jitter(i + 103);
                    const top = min(0.479, 0.034 + h * 0.213 * sample(i + 232));
                    line(0x765638, [x, y, 0], [x + 0.049, y, top], 0.059, 0.031);
                    if (sample(i + 343) > 0.375) cone(0x677340, x + 0.031, y, top * 0.67, 0.195, 0.207, 0.094, 6);
                }
        }
        for (let i = 0; i < (fine ? 12 : 4); i++) {
            if (sample(41 + i) < (lost ? 0.41 : 0.13)) continue;
            const [x, y] = polar(0, 0, 0, w * 0.411, phase + i * 2.398, d * 0.42);
            rock(
                i % 2 ? 0x77804c : 0x927f61,
                x,
                y,
                -0.03,
                0.172 + 0.116 * sample(i),
                lost ? 0.064 : 0.14 + 0.15 * sample(i + 14),
                0.052
            );
        }
    }
    // Vegetation recolonises the old courtyards. Place patches inside the
    // same measured lots so a returning tree cannot obstruct a public road.
    // When a district is deserted it keeps its original moorings, shaft or keel.
    // In the last phase sediment covers everything except the footing and debris.
    function regrowth(kit: LandmarkTools, lot: LandmarkLot, { w, d }: LandmarkMeasures, lost: boolean) {
        if (
            lot.culture === 'astral' ||
            lot.culture === 'dwarven' ||
            lot.quay ||
            lot.kind === 'well' ||
            lot.role === 'walk' ||
            lot.role === 'foundation' ||
            min(lot.w, lot.d) < 6
        )
            return;
        const { fine, cone, line, orb, tri } = kit;
        const { sample, jitter, phase } = LandmarkPlan.variation(lot.form ^ 0xba688);
        const cold = lot.zone === 'ice' || lot.zone === 'tundra';
        const dry = lot.zone === 'desert';
        const crown = cold
            ? [0xc7d2c5, 0x889992, 0xa2ad9b]
            : dry
              ? [0x918452, 0xb39b63, 0x74703f]
              : [0x617440, 0x96a645, 0x477448];
        const count = fine ? min(lost ? 10 : 6, round(1 + (lot.w * lot.d) / (lost ? 153 : 290))) : 1;
        const scale = min(1.14, 17 / min(lot.w, lot.d));
        for (let i = 0; i < count; i++) {
            if (sample(i + 392) < (lost ? 0.11 : 0.28)) continue;
            const side = i % 2 ? 1 : -1;
            const x = w * 0.398 * jitter(i + 8),
                y = side * d * (0.193 + 0.218 * sample(i + 12));
            const r = (0.153 + 0.164 * sample(i + 73)) * scale;
            const ink = crown[i % 3];
            cone(dry ? 0xbda168 : cold ? 0xb8b8a9 : 0x91905d, x, y, -0.071, r * 1.69, 0.099, 0.851 * r, 7, 0.72);
            if (!fine) continue;
            const k = i * 17;
            if (lost && !dry && !cold && sample(k + 671) > 0.778) {
                const rise = r * (2.2 + 1.35 * sample(k + 319));
                line(0x66523e, [x, y, 0], [x + r * 0.158, y, rise * 0.786], r * 0.105, r * 0.051);
                for (let j = 0; j < 3; j++) {
                    const a = phase + 2.14 * j,
                        u = x + cos(a) * r * 0.524,
                        v = y + sin(a) * r * 0.519;
                    const top = rise * (0.54 + 0.21 * sample(k + j + 401));
                    line(0x695943, [x, y, rise * 0.256], [u, v, top], r * 0.071, r * 0.037);
                    orb(crown[(i + j) % 3], u, v, top, r * 0.67, 0.241 * rise);
                }
                orb(ink, x + 0.092 * r, y, rise * 0.831, r * 0.749, 0.183 * rise);
            } else {
                for (let j = 0; j < 4; j++) {
                    const a = phase + j * 2.86;
                    const b = r * (0.198 + 0.326 * sample(713 + k + j));
                    const u = x + 0.569 * r * cos(a),
                        v = y + 0.468 * r * sin(a);
                    cone(crown[(i + j) % 3], u, v, 0.012, b, b * 0.922, 0.452 * b, 6);
                    const foot: LandmarkPoint = [u, v, 0.016];
                    tri(ink, foot, [u + b, v, 0.011], [u + b * 0.519, v + 0.31 * b, 1.684 * b]);
                }
            }
        }
    }
    // The last exposed stratum follows each surveyed building. Erosion
    // interrupts a wall or colonnade without moving the surviving courses.
    function vestige(kit: LandmarkTools, { w, d, h, role }: LandmarkMeasures) {
        const { sample, jitter, phase, box, cone, crag, fine } = kit;
        const strata = [0x847865, 0xa79a7d, 0xc3b590, 0x938067, 0x746754];
        const tint = (i: number) => strata[Math.floor(sample(i) * strata.length)];
        const course = (x: number, y: number, length: number, angle: number, k: number, depth = 0.263, rise = 1) => {
            const n = max(2, min(fine ? 28 : 9, round(length / 0.59)));
            const step = length / n;
            for (let i = 0; i < n; i++) {
                const key = k + i,
                    t = (i + 0.5) * step - length / 2;
                const scar = sin(phase + key * 0.78) + 0.62 * jitter(key + 215);
                if (i && scar < -0.62) continue;
                const z = h * (0.39 + 0.16 * scar) * rise;
                const u = x + t * cos(angle),
                    v = y + t * sin(angle);
                box(
                    tint(key),
                    u,
                    v,
                    -0.14 * h,
                    step * (0.88 + 0.1 * jitter(key + 47)),
                    depth,
                    z + 0.14 * h,
                    angle + 0.066 * jitter(key + 77),
                    0.84
                );
                if (fine && sample(key + 92) > 0.57) {
                    const s = depth * (0.48 + 0.41 * sample(key + 53));
                    crag(
                        u - sin(angle) * s,
                        v + cos(angle) * s,
                        -0.12 * h,
                        s * 0.61,
                        h * (0.24 + 0.51 * sample(key + 76)),
                        key,
                        strata,
                        0.05 * s,
                        0.62
                    );
                }
            }
        };
        const posts = (y: number, k: number) => {
            const n = max(3, min(15, round(w / 0.69)));
            for (let i = 0; i < n; i++) {
                const q = k + i;
                if (i && sample(q) < 0.21) continue;
                const x = w * 0.79 * (i / (n - 1) - 0.5);
                box(tint(q), x, y, 0, 0.36, 0.36, h * 0.25);
                cone(chalk, x, y, h * 0.25, 0.151, h * (0.12 + 0.56 * sample(q + 75)), 0.126, 8);
            }
        };
        switch (role) {
            case 'treeRaw':
                for (let i = 0; i < 12; i++) {
                    const a = phase + (i * tau) / 12,
                        r = 0.78 + 0.83 * sample(50 + i);
                    box(
                        i % 2 ? 0x584331 : 0x735a40,
                        cos(a) * r * 0.5,
                        sin(a) * r * 0.5,
                        -h * 0.17,
                        r,
                        0.29,
                        h * (0.44 + 0.25 * sample(i)),
                        a,
                        0.53
                    );
                }
                crag(0, 0, 0, 0.52, h, 8, [0x584731, 0x6e5940, 0x947357], 0.053);
                break;
            case 'bridgeSpan':
                for (let i = 0; i < 9; i++) {
                    if (i > 0 && i < 8 && sample(i + 45) < 0.4) continue;
                    const x = (i - 4) * w * 0.109;
                    cone(tint(i), x, 0, -0.9, 0.09 * d, 0.9 + h * (0.37 + 0.6 * sample(i + 83)), 0.07 * d, 7, 3.56);
                }
                break;
            case 'starBastionRing':
            case 'amphitheater':
            case 'roundHarbor':
            case 'tower':
            case 'stoneCircle':
            case 'pavilion':
            case 'dome':
            case 'mound': {
                const star = role === 'starBastionRing';
                const count = star ? 16 : fine ? 30 : 15;
                const arcs = role === 'amphitheater' ? 3 : 1;
                for (let j = 0; j < arcs; j++) {
                    const point = (i: number) => {
                        const a = (i * tau) / count;
                        const radius = 0.443 - 0.065 * j - (star && i % 2 ? 0.132 : 0);
                        return polar(0, 0, 0, w * radius, a, d * radius);
                    };
                    for (let i = 0; i < count; i++) {
                        const k = 500 + j * count + i;
                        if (i && sample(k) < 0.21) continue;
                        const [x, y] = point(i),
                            [u, v] = point(i + 1);
                        if (role === 'stoneCircle') crag(x, y, 0, 0.165, h * sample(k + 79), k, strata, 0.05);
                        else
                            box(
                                tint(k + 41),
                                (x + u) / 2,
                                (y + v) / 2,
                                -h * 0.07,
                                Math.hypot(x - u, y - v) * 0.954,
                                0.232,
                                (h * (0.32 + 0.6 * sample(k + 63))) / (j + 1),
                                Math.atan2(v - y, u - x),
                                0.79
                            );
                    }
                }
                if (role === 'dome' || role === 'mound')
                    cone(0x918161, 0, 0, -0.12 * h, 1.39, h * 0.85, 0.51, 11, 0.93);
                break;
            }
            case 'monolith':
                crag(0, 0, 0, 1.12, h, 17, strata, 0.2, 0.52);
                break;
            case 'archGate':
            case 'grandGate':
                for (const side of [-1, 1])
                    course(w * side * 0.337, 0, d * 0.74, PI / 2, side === 1 ? 31 : 48, 0.181 * w, 1.4);
                break;
            case 'cliffFacade':
            case 'colonnade':
                posts(-d * 0.27, 141);
                posts(d * 0.27, 311);
                break;
            case 'courtyardEnclosure':
                course(0, 0, w * 0.95, 0, 26, d * 0.43);
                break;
            case 'stair':
                for (let i = 0; i < 5; i++)
                    course(0, d * (i - 2) * 0.155, w * 0.73, 0, i * 37, 0.144 * d, 1.55 - 0.28 * i);
                break;
            case 'pyramid':
            case 'terraceStack':
                for (let i = 0; i < 3; i++) {
                    const s = 0.86 - i * 0.197;
                    box(tint(94 + i), 0, 0, h * (i * 0.21 - 0.02), w * s, d * s, h * 0.238, 0, 0.9);
                    for (const side of [-1, 1])
                        course(0, side * s * d * 0.493, w * s, 0, i * 69 + (side + 1) * 14, 0.18, 0.66);
                }
                break;
            default:
                for (const side of [-1, 1]) {
                    course(0, side * d * 0.408, w * 0.888, 0, side === 1 ? 1 : 71);
                    course(w * 0.414 * side, 0, d * 0.778, PI / 2, side === 1 ? 122 : 174);
                }
                if (role === 'hall') posts(-d * 0.127, 300);
                if (role === 'bazaarGrid' || role === 'terrace') {
                    const n = min(5, max(2, round(w / 2)));
                    for (let i = 1; i < n; i++)
                        course((i / n - 0.5) * w * 0.82, 0, d * 0.774, PI / 2, 300 + i * 43, 0.158, 0.71);
                }
        }
    }

    // The old rail bed still crests at the winch. A breach on one descent
    // undermines its two shoulders at different points along the slip.
    function brokenHaul(kit: LandmarkTools, { w, d, h, v, role }: LandmarkMeasures, lost: boolean) {
        const { sample, jitter, phase, line, quad, crag, cone, rock, fine } = kit;
        const breach = (v % 2 ? 1 : -1) * (0.36 + 0.34 * sample(13));
        const width = 0.19 + 0.16 * sample(14);
        const scour = (t: number, side: number) => max(0, 1 - abs(t - breach - 0.095 * side) / width);
        const stone = [0x476660, 0x667368, 0x87826b, 0xb0a17f];
        const reef = [0x376c70, 0x518481, 0x6c9587, 0x8f9a7e];
        const run = d * 0.481;
        if (lost) {
            // Only shoals around the buried crest and the foot of the ramp
            // survive. Low, wet faces also mark their extent in plan view.
            const rail = Math.sign(breach) * w * 0.191;
            const sill = min(w * 0.087, d * 0.018);
            crag(rail, -run * 0.965, -0.16, sill, 0.208, 42, reef, 0, 0.91);
            if (role === 'principal' || sample(40) < 0.52) {
                const y = -run * (0.82 + 0.08 * jitter(41));
                crag(rail + sill * jitter(43), y, -0.18, sill * 1.54, 0.19, 44, reef);
            }
            for (let i = 0; i < 6; i++) {
                const k = 50 + 31 * i;
                const t = i ? jitter(k) * 0.74 : 0;
                const side = jitter(k + 1);
                if (i && scour(t, side) > 0.16) continue;
                const x = w * 0.185 * side;
                const r = min(w * 0.174, d * 0.058) * (0.65 + 0.35 * sample(k + 2));
                const top = i ? 0.107 * jitter(k + 3) - 0.053 * abs(t) : 0.081;
                crag(x, t * run, -0.25, r, 0.25 + top, k, reef, 0, 1.17);
                if (fine) {
                    for (let j = 0; j < 4; j++) {
                        const a = phase + j * 1.75 + i;
                        crag(x + r * cos(a), t * run + r * sin(a), -0.16, r * 0.41, 0.18 + top * 0.46, k + j + 5, reef);
                    }
                }
            }
            if (role === 'principal' || sample(21) < 0.28) {
                const x = Math.sign(breach) * w * 0.365;
                cone(0x675b44, x, -breach * run, -0.27, 0.084, 0.39, 0.057, 6, 1, 0.062 * jitter(22));
            }
            return;
        }

        const rise = min(d * 0.281, h * 0.711) * (0.39 + 0.21 * sample(5));
        const n = fine ? 22 : 14;
        const cut = round((1 + breach) * n * 0.5);
        const retreat = 0.035 + 0.26 * sample(8);
        const timber = 0x713e29;
        let prev: LandmarkPoint[] = [];
        for (let i = 0; i <= n; i++) {
            const k = 100 + 32 * i;
            const t = (2 * i) / n - 1;
            const y = run * t * (1 - max(0, t) * retreat);
            if (i === cut) {
                prev = [];
                for (let j = 0; j < 7; j++) {
                    const r = min(w * 0.125, d * 0.049) * (0.51 + 0.49 * sample(k + j));
                    const x = w * 0.294 * jitter(k + j + 9);
                    crag(x, y + r * jitter(k + j + 16), -0.21, r, 0.18 + r * 0.7, k + j, stone);
                }
                continue;
            }
            const lip = abs(i - cut) === 1 || i === n;
            const z = lip ? -0.18 : (1 - abs(t)) * rise * (1 - scour(t, 0)) + 0.054;
            const b = i && i < n ? (run * 0.63 * (1 - 2 * max(0, t) * retreat)) / n : 0;
            const row: LandmarkPoint[] = [[0, y + b * jitter(k), z]];
            for (const s of [-1, 1]) {
                const key = k + 9 * s;
                const wash = scour(t, s);
                const a = s * w;
                const rail: LandmarkPoint = [
                    a * 0.191,
                    y + b * jitter(key + 9),
                    z * (0.96 - 0.72 * wash) + 0.081 * jitter(key)
                ];
                const bank: LandmarkPoint = [
                    a * (0.315 + 0.068 * jitter(key + 1) - 0.052 * wash),
                    y + b * jitter(key + 2),
                    z * (0.65 + 0.23 * jitter(key + 3) - wash)
                ];
                const foot: LandmarkPoint = [
                    a * (0.435 + 0.041 * jitter(key + 4) - 0.102 * wash),
                    y + b * jitter(key + 5),
                    -0.32
                ];
                if (s < 0) row.unshift(foot, bank, rail);
                else row.push(rail, bank, foot);
                if (i && (lip || sample(key + 6) < 0.26 + wash)) {
                    const r = min(w * (0.048 + 0.075 * sample(key + 7)), 0.66 * (d * 0.5 - abs(y)));
                    const x = a * (0.321 - 0.136 * wash);
                    crag(x, y, -0.28, r, 0.28 + max(0, bank[2]) + r * 0.42, key, stone);
                    if (fine) {
                        const offset = r * jitter(key + 10);
                        rock(0x938971, x + offset, y + r * 0.68, -0.14, r * 0.38, 0.14 + r * 0.5);
                    }
                }
                if (fine && i && (wash > 0.1 || sample(key + 11) < 0.23)) {
                    // Rubble rolls down from the cut shoulder and buries the edge of the track.
                    const r = min(w * 0.067, (d * 0.5 - abs(y)) * 0.48);
                    for (let j = 0; j < 3; j++) {
                        const f = sample(key + j + 15);
                        const x = rail[0] + (bank[0] - rail[0]) * f;
                        const y = rail[1] + (bank[1] - rail[1]) * f;
                        const base = max(0, rail[2] + (bank[2] - rail[2]) * f) - r * 0.47;
                        rock(j % 2 ? 0x91775b : 0xb39e7c, x, y, base, r * 0.63, r * (0.75 + 0.56 * f));
                    }
                }
                if (!prev.length || wash > 0.28 || sample(key + 8) < 0.23) continue;
                const last = prev[3 + s];
                if (last[2] <= 0 || rail[2] <= 0) continue;
                line(timber, [last[0], last[1], last[2] + 0.068], [rail[0], rail[1], rail[2] + 0.068], 0.073);
            }
            if (prev.length) {
                for (let j = 0; j < 6; j++) {
                    const ink = stone[min(j, 5 - j)];
                    quad(ink, prev[j], prev[j + 1], row[j + 1], row[j]);
                }
                if (fine && z > 0.23 && sample(k + 10) > 0.29) {
                    line(0x886247, row[2], row[3], 0.057);
                    line(0x886247, row[3], row[4], 0.057);
                }
            }
            prev = row;
        }

        // The drum has fallen against one trestle. A broken rim still
        // carries a few spokes on the crest.
        const radius = min(w * 0.264, h * 0.169, d * 0.138);
        const lean = (0.35 + 0.56 * sample(31)) * Math.sign(jitter(37));
        const hub: LandmarkPoint = [0, 0, rise + radius * 0.42];
        const rim = (a: number): LandmarkPoint => [
            radius * cos(a),
            radius * sin(a) * sin(lean),
            hub[2] + radius * sin(a) * cos(lean)
        ];
        const end: LandmarkPoint = [w * 0.35 * Math.sign(breach), 0, hub[2] - 0.13];
        line(timber, [end[0], 0, -0.18], end, 0.103, 0.071);
        line(0x563b2b, hub, end, 0.088);
        const start = -0.89 + 0.83 * jitter(35);
        const pieces = role === 'principal' ? 12 : 6 + Math.floor(5 * sample(36));
        for (let j = 0; j < pieces; j++) {
            const a = start + j * (tau / 16);
            line(timber, rim(a), rim(a + tau / 16), radius * 0.083);
            if (!(j % 2)) line(0x875238, hub, rim(a), radius * 0.051);
        }
    }

    // Keep the surviving masonry, machinery and ribs on their original bearings.
    function brokenBerth(kit: LandmarkTools, lot: LandmarkLot, { w, d, h, v }: LandmarkMeasures, lost: boolean) {
        const { box, line, cone, wheel, tri, quad, fine } = kit;
        const { sample, jitter, phase } = LandmarkPlan.variation(lot.form ^ 0x56bc);
        const stump = 0x73634d,
            worn = 0x99886c;
        const bay = lot.kind;
        if (!lost && (bay === 'jetty' || bay === 'landing')) {
            const width = min(w, d),
                span = max(w, d);
            const n = min(18, max(4, round(span / 2.8)));
            // Planks can survive only where both piles still carry their crossbeam.
            kit.place(0, 0, 0, w > d ? PI / 2 : 0, () => {
                for (let i = 0; i < n; i++) {
                    const k = 17 * i + 41;
                    const y = ((i + 0.5) / n - 0.5) * span;
                    const deck = i === 0 || sample(k) > 0.61;
                    for (const s of [-1, 1]) {
                        if (!deck && sample(k + 2 + s) < 0.33) continue;
                        const z = deck ? 0.28 : 0.064 + 0.34 * sample(k + 6 + s);
                        cone(stump, s * width * 0.384, y, -0.68, 0.157, 0.68 + z, 0.131, 7);
                    }
                    if (!deck) continue;
                    box(stump, 0, y, 0.194, width * 0.924, 0.254, 0.115);
                    const planks = fine ? 6 : 1;
                    for (let j = 0; j < planks; j++) {
                        if (fine && sample(k + 9 + j) < 0.19) continue;
                        const x = ((j + 0.5) / planks - 0.5) * width * 0.885;
                        const length = ((0.55 + 0.43 * sample(k + j)) * span) / n;
                        box(j % 2 ? worn : 0x957054, x, y, 0.303, (width * 0.832) / planks, length, 0.098);
                    }
                }
            });
            return true;
        }
        if (bay === 'conch' || bay === 'chime') {
            const chime = bay === 'chime',
                r = min(w, d) * (chime ? 0.304 : 0.396);
            const n = chime ? 7 : fine ? 21 : 11;
            for (let i = 0; i < n; i++) {
                const a = phase + (i * tau) / n;
                const wear = 0.34 + 0.35 * cos(a - phase) + 0.31 * sample(i + 43);
                if (wear < (lost ? 0.48 : 0.19)) continue;
                const z = min(h * 0.31, r * 0.79) * wear * (lost ? 0.163 : 1);
                const [x, y] = polar(0, 0, 0, r * 0.89, a);
                box(i % 3 ? 0x657571 : worn, x, y, -0.35, r * 0.26, (r * 5.63) / n, z + 0.35, a, 0.88);
                if (!lost && fine && wear > 0.51) box(0xc5b889, x, y, z - 0.021, r * 0.273, (r * 5.52) / n, 0.094, a);
            }
            if (!lost && !chime) {
                cone(0x467475, 0, 0, -0.23, r * 0.56, 0.339, r * 0.438, 9);
                for (let j = -3; j < 3; j++) {
                    const tip = (k: number): LandmarkPoint => [
                        k * 0.194 * r,
                        r * (0.303 + 0.12 * jitter(20 + k)),
                        r * (0.83 + 0.34 * jitter(62 + k))
                    ];
                    tri(j % 2 ? 0x4d777b : 0x729893, [0, 0, 0.087], tip(j), tip(j + 1));
                    line(0xc69551, [0, 0, 0.085], tip(j), 0.042);
                }
            }
            return true;
        }
        if (bay === 'windsail' || bay === 'watermill') {
            const sail = bay === 'windsail';
            const n = sail ? 6 : 5;
            for (let i = 0; i < n; i++) {
                const t = (i + 0.5) / n - 0.5;
                if (i !== Math.floor(n / 2) && sample(39 + i) < (lost ? 0.48 : 0.207)) continue;
                const z = (lost ? 0.139 : 0.51) * (0.68 + 0.49 * sample(i + 54));
                const y = d * (sail ? t * 0.906 : t * 0.559 - 0.183);
                const length = (d * (sail ? 0.87 : 0.54)) / n;
                box(
                    i % 2 ? worn : 0x817d70,
                    w * 0.048 * jitter(i),
                    y,
                    -0.47,
                    w * (sail ? 0.627 : 0.807),
                    length,
                    z + 0.47,
                    jitter(8 + i) * 0.096,
                    0.89
                );
            }
            if (sail && !lost) {
                const mast: LandmarkPoint = [0.19 * w, 0.108 * d, min(h * 0.458, w * 0.96)];
                line(stump, [0, 0, -0.463], mast, 0.136, 0.081);
                line(worn, mast, [-0.231 * w, 0.223 * d, -0.054], 0.036);
                tri(0x89a399, mast, [-0.23 * w, 0.224 * d, 0.014], [0.03 * w, 0.084 * d, 0.617]);
            } else if (!sail) {
                const radius = min(w * 0.325, d * 0.31, h * 0.372);
                const y = d * 0.296;
                if (!lost) {
                    const axle = -radius * 0.16;
                    line(stump, [-0.417 * w, y, axle], [0.417 * w, y, axle], 0.097);
                    wheel(0, y, axle, radius, stump);
                }
                for (const side of [-1, 1])
                    box(worn, side * w * 0.417, y, -0.374, w * 0.091, d * 0.337, lost ? 0.457 : 0.873);
            }
            return true;
        }
        if (bay !== 'slip' && bay !== 'barge') return false;
        const market = bay === 'barge';
        const n = fine ? 11 : 6;
        const length = market ? min(0.443 * w, 0.867 * d) : d * 0.374;
        const beam = market ? 0.369 * length : min(w * 0.331, d * 0.154);
        const at = (t: number, x: number, z: number): LandmarkPoint =>
            market ? [length * t, x, z] : [x, length * t + d * 0.065, z];
        if (!market)
            for (const side of [-1, 1])
                for (let j = 0; j < n; j++) {
                    if (sample(j + side + 43) < (lost ? 0.53 : 0.19)) continue;
                    box(
                        stump,
                        side * w * 0.46,
                        d * ((j + 0.5) / n - 0.5),
                        -0.63,
                        0.214,
                        lost ? 0.191 : d / n,
                        lost ? 0.69 : 0.719 + 0.134 * sample(j)
                    );
                }
        if ((!market && v === 3) || (lost && sample(88) < 0.39)) return true;
        line(0x604334, at(-0.78, 0, -0.029), at(0.794, 0, 0.027), 0.094);
        for (let i = 0; i < n; i++) {
            const t = (i / (n - 1) - 0.5) * 1.51;
            for (const side of [-1, 1]) {
                const k = 5 * i + side + 12;
                if (sample(k) < (lost ? 0.68 : 0.242)) continue;
                const x = side * beam * (1 - t * t);
                const z = (lost ? 0.092 : 0.239 + sample(k + 1) * 0.453) * beam;
                const a = at(t, x * 0.731, z * 0.46),
                    b = at(t, x, z);
                line(stump, at(t, 0, 0), a, 0.071);
                line(stump, a, b, 0.062, 0.039);
                if (!lost && sample(k + 2) > 0.558)
                    quad(worn, a, b, at(t + 0.086, x, z), at(t + 0.086, x * 0.731, z * 0.46));
            }
        }
        return true;
    }

    // Sediment banks collect against the surviving crib wall. Keep gaps through
    // the old basin and expose the alignments of the piers at low water.
    function tideMarks(kit: LandmarkTools, lot: LandmarkLot, { w, d }: LandmarkMeasures) {
        const { fine, cone, rock, box, tri } = kit;
        const { sample, jitter, phase } = LandmarkPlan.variation(lot.form ^ 0xf13c4);
        const apron = lot.kind === 'quayside';
        const pier = lot.kind === 'landing' || lot.kind === 'jetty';
        if (apron) {
            const sections = fine ? 13 : 6;
            for (let i = 0; i < sections; i++) {
                const k = i * 19;
                const x = w * ((i + 0.5) / sections - 0.5);
                const y = d * (-0.227 + 0.132 * sin(phase + i * 0.52) + 0.084 * jitter(k + 10));
                const r = (w / sections) * (0.67 + 0.78 * sample(k + 1));
                if (sample(k + 5) < 0.19) continue;
                const slope = min(0.93, (d * 0.26) / r);
                cone(0x709487, x, y, -0.32, r, 0.346, r * 0.76, 7, slope, 0.067 * jitter(k + 3));
                cone(
                    i % 2 ? 0xb7aa78 : 0xaba27a,
                    x,
                    y,
                    -0.08,
                    r * 0.84,
                    0.128,
                    r * (0.37 + 0.21 * sample(k)),
                    6,
                    slope,
                    0.083 * jitter(k + 4),
                    -0.05
                );
                if (!fine) continue;
                for (let j = 0; j < 4; j++) {
                    const u = x + r * 0.57 * jitter(k + 6 + j),
                        v = y + r * slope * 0.74 * jitter(k + 60 + j);
                    const a = 0.084 + 0.128 * sample(k + 12 + j);
                    rock(j % 2 ? 0x857955 : 0x93936c, u, v, -0.09, a, 0.156 + a * 0.24, 0.041);
                    if (j !== 1 || lot.zone === 'ice' || lot.zone === 'tundra') continue;
                    for (let m = -2; m <= 2; m++) {
                        const t = u + m * 0.069;
                        tri(
                            m % 2 ? 0x748248 : 0x94a051,
                            [t - 0.046, v, 0.027],
                            [t + 0.046, v, 0.035],
                            [t + 0.068, v + 0.024, 0.129 + 0.127 * sample(k + 32 + m)]
                        );
                    }
                }
            }
            return;
        }
        const count = fine ? min(16, max(5, round(max(d, w) * 0.96))) : 4;
        const alongX = w > d;
        for (const s of [-1, 1]) {
            for (let i = 0; i < count; i++) {
                const k = i * 11 + 43 + s * 17;
                const p = (i + 0.5 + 0.24 * jitter(k)) / count - 0.5;
                if (sample(k + 1) < (pier ? 0.34 : 0.42)) continue;
                const x = w * (alongX ? p : s * 0.388),
                    y = d * (alongX ? s * 0.376 : p);
                const r = (pier ? 0.16 : 0.128) + sample(k + 2) * 0.075;
                const top = 0.055 + 0.13 * sample(k + 3);
                if (pier) {
                    cone(0x6e553c, x, y, -0.64, r * 0.82, 0.64 + top, r * 0.62, 6, 1, 0.045 * jitter(k + 8));
                    if (fine) cone(0xadb69c, x, y, -0.104, r * 1.31, 0.149, r * 0.95, 6);
                } else {
                    const length = min(0.98, max(d, w) / count);
                    box(
                        i % 2 ? 0x907e60 : 0x79836d,
                        x,
                        y,
                        -0.45,
                        length * 0.88,
                        r * 1.51,
                        0.45 + top,
                        (alongX ? 0 : PI / 2) + 0.157 * jitter(k + 8),
                        0.68
                    );
                }
                if (fine && sample(k + 9) < 0.61)
                    rock(0x8d946f, x - r * 0.43, y + r * 0.58, -0.125, r * 1.48, 0.172, 0.05);
            }
        }
    }

    function remains(kit: LandmarkTools, lot: LandmarkLot, size: LandmarkMeasures, lost: boolean) {
        const { w, d, h } = size;
        const { box, cone, rock, fine, line, orb } = kit;
        const { sample, jitter, phase } = LandmarkPlan.variation(lot.form ^ 0x71aec);
        const bay = lot.kind;
        if (Object.hasOwn(LandmarkDepths, bay) || Object.hasOwn(LandmarkSeaCourts, bay))
            return LandmarkDerelicts.depths(kit, lot, size, lost);
        if (bay === 'lock') {
            // Surviving lengths follow the bank. Broken leaf timbers tilt down
            // into the current, leaving the navigable centre of the reach open.
            for (const side of [-1, 1]) {
                const root = side < 0 ? 73 : 143;
                const n = 5 + Math.floor(4 * sample(root));
                const breach = sample(root + 2);
                const post = Math.floor(sample(root + 3) * 3);
                for (let i = 0; i < n; i++) {
                    const k = root + 7 * i + 5;
                    const t = (i + 0.5) / n;
                    const wear = abs(t - breach);
                    if (i !== post && (wear < (lost ? 0.34 : 0.115) || sample(k) < (lost ? 0.44 : 0.12))) continue;
                    const x = side * w * (0.319 + 0.019 * jitter(k + 1));
                    const y = d * (t - 0.5);
                    const breadth = w * (lost ? 0.026 : 0.061) * (1 + 0.37 * jitter(k + 2));
                    const length = (d / n) * (0.73 + 0.36 * sample(k + 3));
                    const pier = !lost && i === post;
                    const rise = lost
                        ? 0.027 + 0.031 * sample(k + 4)
                        : 0.094 + 0.156 * sample(k + 4) + (pier ? h * (0.29 + 0.38 * sample(k + 5)) : 0);
                    const angle = 0.18 * jitter(k + 6);
                    const stone = lost ? 0x918460 : i % 2 ? 0x78614d : 0x837566;
                    box(stone, x, y, -0.197, breadth, length, rise + 0.197, angle, 0.81);
                    if (pier) {
                        box(0x917758, x, y, rise * 0.63, breadth * 1.18, length * 1.14, 0.072, angle);
                        line(0x574332, [x, y, rise - 0.04], [x * 0.751, y + 0.064 * d, rise * 0.14], 0.045, 0.031);
                        line(0x755234, [x, y + 0.069, rise * 0.54], [x * 0.775, y + 0.16 * d, 0.04], 0.039, 0.019);
                    }
                    if (!fine) continue;
                    for (let j = 0; j < 6; j++) {
                        const a = k * 10 + j;
                        const u = x + breadth * 0.71 * jitter(a);
                        const v = y + length * 0.51 * jitter(a + 83);
                        const r = (0.037 + 0.051 * sample(243 + a)) * (lost ? 0.64 : 1);
                        const z = j < 2 ? rise : 0;
                        rock(j % 3 === 0 ? 0x6f734e : 0x9c866c, u, v, z - 0.027, r, r * 0.713, r * 0.56);
                    }
                }
            }
            return;
        }
        if (bay === 'tent' || bay === 'racecourse') return camp(kit, lot, size, lost);
        if (bay === 'well') return wellRemains(kit, lot, size, lost);
        if (bay === 'theatre' || bay === 'haunt') return sunkenSeats(kit, lot, size, lost);
        if (bay === 'blade' || bay === 'mirror' || (bay === 'chime' && !lot.quay)) return shards(kit, lot, size, lost);
        if (['grove', 'garden', 'rivulet', 'saltpan', 'tumulus', 'pool'].includes(bay))
            return earthwork(kit, lot, size, lost);
        const principal = lot.role === 'principal';
        const count = fine ? 9 : 4;
        if (bay === 'haul') return brokenHaul(kit, size, lost);
        const wet = lot.quay || ['landing', 'jetty', 'quayside', 'slip', 'barge', 'lock', 'watermill'].includes(bay);
        if (wet) {
            if (brokenBerth(kit, lot, size, lost)) return;
            if (lost) return tideMarks(kit, lot, size);
            const apron = bay === 'quayside';
            const length = max(w, d),
                breadth = min(w, d);
            // Follow each original foundation, including narrow approach causeways.
            kit.place(0, 0, 0, w > d ? 0 : PI / 2, () => {
                for (const s of [-1, 1])
                    for (let i = 0; i < count; i++) {
                        const k = i * 11 + s + 72;
                        if (sample(k) < (apron ? 0.18 : 0.26)) continue;
                        const x = length * ((i + 0.5) / count - 0.5);
                        const y = s * breadth * (apron ? 0.248 : 0.368);
                        const wear = 0.48 + 0.26 * cos(i * 0.61 + phase + s) + 0.26 * sample(k + 1);
                        const z = apron ? 0.155 * wear : 0.108 + min(2.14, h * (principal ? 0.54 : 0.363)) * wear;
                        const run = ((0.863 + sample(k + 3) * 0.131) * length) / count;
                        const depth = breadth * (apron ? 0.447 : 0.155);
                        const angle = jitter(k + 4) * 0.067;
                        box(i % 2 ? 0x918772 : 0x84705e, x, y, -0.428, run, depth, z + 0.428, angle, 0.918);
                        if (fine && sample(k + 7) > 0.47)
                            box(0xbba784, x, y, z - 0.012, run * 0.911, depth * 0.97, 0.07, angle);
                        if (fine && sample(k + 8) > 0.38)
                            rock(0x93836b, x, y - s * depth * 0.57, -0.149, 0.268, 0.298, 0.09);
                    }
            });
            if (principal) {
                const tip: LandmarkPoint = [-w * 0.107, d * 0.172, 0.456 * h];
                line(0x6d5038, [-w * 0.25, -d * 0.256, -0.468], tip, 0.194, 0.107);
                line(0x8b6f4a, tip, [w * 0.327, d * 0.263, -0.076], 0.114, 0.057);
            }
            return;
        }
        const roundWall = ['silo', 'kiln', 'mill', 'orrery', 'tribunal', 'vat', 'cocoon', 'sunhouse'].includes(bay);
        const light = ['paddock', 'stockyard', 'cloth', 'procession', 'avenue', 'rack', 'standard', 'stele'].includes(
            bay
        );
        const masonry = bay === 'kiln' ? 0x945740 : 0xa28d72;
        const height = (light ? 0.14 : principal ? 0.61 : 0.46) * h;
        const angle = phase + PI * 0.18;
        const steps = fine ? (roundWall ? 22 : 8) : roundWall ? 10 : 4;
        const front = 0.404 * d;
        // Rising courses are broken off along the same weather front across
        // adjacent stones. Larger gate openings still face the old avenue.
        for (let edge = 0; edge < (roundWall ? 1 : 4); edge++)
            for (let i = 0; i < steps; i++) {
                const k = 405 + edge * 39 + i,
                    t = (i + 0.5) / steps - 0.5;
                const along = edge % 2 === 0;
                if (!roundWall && edge === 0 && abs(t) < 0.13) continue;
                const a = roundWall ? t * tau : along ? 0 : PI / 2;
                const x = roundWall ? w * 0.422 * cos(a) : along ? 0.853 * t * w : (edge === 1 ? 1 : -1) * w * 0.397;
                const y = roundWall ? front * sin(a) : along ? (edge === 0 ? 1 : -1) * front : 0.816 * t * d;
                const run = roundWall
                    ? (PI * 0.85 * Math.hypot(w * sin(a), d * cos(a))) / steps
                    : (along ? w * 0.846 : d * 0.812) / steps;
                const heading = roundWall ? a + PI / 2 : a;
                const wind = cos(Math.atan2(y / d, x / w) - angle);
                const exposure = max(0, wind * 0.67 + 0.23 + 0.29 * jitter(k + 130));
                if (sample(k) < (lost ? 0.66 : light ? 0.39 : 0.073) && !(principal && i === 1)) continue;
                const thickness = light ? 0.094 : principal ? 0.294 : 0.185;
                const top = lost ? 0.012 + 0.026 * sample(k + 5) : min(3.8, 0.079 + height * exposure);
                const ink = i % 3 === 0 ? 0xb9a48b : masonry;
                box(lost ? 0x9f946c : ink, x, y, -0.178, run * 0.969, thickness, 0.178 + top, heading, 0.876);
                if (!fine || lost) continue;
                if (top > 0.29) {
                    box(0xc7b490, x, y, top - 0.014, run * 0.94, thickness * 1.04, 0.061, heading, 0.719);
                    if (i % 3 === 0)
                        box(0x7b7147, x, y, top + 0.036, run * 0.64, thickness * 1.17, 0.053, heading, 0.748);
                }
                if (i % 2 === 0 && sample(k + 7) > 0.44) {
                    const col = min(1.78, top + 0.231 + sample(k + 2) * h * 0.33);
                    cone(stone, x * 0.83, y * 0.83, 0, 0.142, col, 0.11, 7);
                    cone(chalk, x * 0.83, y * 0.83, col - 0.044, 0.12, 0.077, 0.09, 6);
                }
            }
        if (lost) {
            // No standing structure. Traces of the wall line show through
            // scattered grass patches, leaving gaps for the terrain below.
            for (let i = 0; i < (fine ? 6 : 2); i++) {
                const x = w * 0.383 * jitter(134 + i),
                    y = d * 0.362 * jitter(217 + i);
                cone(i % 2 ? 0x9a9c68 : 0xb5ae77, x, y, -0.021, 0.268 + 0.57 * sample(i + 24), 0.042, 0.23, 7, 0.53);
            }
            return;
        }
        if (bay === 'kiln' || bay === 'mill' || bay === 'silo') {
            cone(0x5c4536, 0, 0, -0.041, 1.208, 0.08, 1.356, 8);
            cone(masonry, 0, 0, 0.035, 1.43, 0.241, 1.31, 8);
            cone(0x594940, 0, 0, 0.27, 1.11, 0.046, 1.158, 8);
        }
        if (!fine) return;
        for (let i = 0; i < (principal ? 20 : 10); i++) {
            const x = 0.412 * w * jitter(i + 193),
                y = 0.395 * d * jitter(i + 120);
            const r = 0.068 + sample(i + 205) * 0.187;
            if (i % 4 === 0) {
                const len = min(1.52, min(w, d) * 0.27);
                line(0x6a4833, [x * 0.61, y, 0.132], [x * 0.61 + len * cos(phase + i), y * 0.532, 0.046], 0.083, 0.057);
            } else rock(i % 2 ? 0x967854 : 0xb8a88c, x, y, -0.045, r, r * 0.879, r * 0.21);
            if (i % 3 === 1) orb(i % 2 ? 0x747644 : 0x8d9249, x * 0.97, y * 0.98, 0.074, r * 1.31, 0.236, 0.695);
        }
    }
    function partial(kit: LandmarkTools, lot: LandmarkLot, size: LandmarkMeasures, building: boolean) {
        const { mesh, box, line, fine } = kit;
        const { h, w, d } = size;
        const { sample, phase } = LandmarkPlan.variation(lot.form ^ 0x2c8);
        if (!building && lot.role !== 'principal' && sample(1) > 0.364) return;
        // A single sloping fracture exposes the framing on one side. Remove
        // whole faces above it rather than compressing a roof onto the walls.
        const dx = cos(phase),
            dy = sin(phase);
        let out = 0;
        for (const face of mesh) {
            const [, a, b, c] = face;
            const cut = (p: LandmarkPoint) =>
                p[2] - h * (building ? 0.52 : 0.764 + 0.41 * ((dx * p[0]) / w + (dy * p[1]) / d));
            if (cut(a) > 0 && cut(b) > 0 && cut(c) > 0) continue;
            for (let i = 1; i < 4; i++) {
                const q = face[i] as LandmarkVertex;
                const over = cut(q);
                if (over > 0) face[i] = LandmarkParts.move(q, q[0], q[1], q[2] - over);
            }
            mesh[out++] = face;
        }
        mesh.length = out;
        if (!fine) return;
        if (building) {
            for (const s of [-1, 1]) {
                for (let j = 0; j < 5; j++) {
                    const x = w * (j / 4 - 0.5) * 0.94;
                    box(wood, x, s * d * 0.469, -0.071, 0.072, 0.072, h * 0.812 + 0.072);
                    if (j > 0) line(wood, [x - w * 0.235, s * d * 0.469, 0], [x, s * d * 0.469, h * 0.776], 0.035);
                }
                for (let j = 1; j < 4; j++) box(wood, 0, s * d * 0.469, h * 0.199 * j, w * 0.976, 0.207, 0.042);
            }
        } else
            for (let i = 0; i < 10; i++)
                box(
                    i % 3 ? stone : 0x704128,
                    w * (0.18 * jitterLocal(i) - 0.276 * dx),
                    d * (0.19 * jitterLocal(10 + i) - 0.26 * dy),
                    -0.058,
                    0.371,
                    0.146,
                    0.166,
                    i * 0.436
                );
        function jitterLocal(i: number) {
            return 2 * sample(42 + i) - 1;
        }
    }
    return { partial, remains, regrowth, wellDepth, vestige };
})();
