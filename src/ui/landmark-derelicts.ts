// The working deck or suspended building decays long before its stone
// bearing. Keep the remnant in the same local frame as its intact parcel.
const LandmarkDerelicts = (() => {
    const { min, max, cos, sin, PI } = Math;
    const tau = PI * 2;
    const { polar } = LandmarkParts;
    function brokenSeat(kit: LandmarkTools, { h, w, d, role }: LandmarkMeasures, lost: boolean) {
        const { cone, box, crag, sample, jitter, line, fan } = kit;
        const z = h * (lost ? 0.059 : 0.26);
        const shade = [0x83493b, 0x97564b, 0xad7e62, 0x69817a];
        crag(0, -d * 0.08, -0.126, 1.409, z + 0.119, 38, shade, 0.122);
        for (let i = 0; i < 9; i++) {
            const x = w * 0.081 * (i - 4);
            if (sample(i + 26) < (lost ? 0.52 : 0.14)) continue;
            const height = z * (0.63 + sample(20 + i));
            const joint: LandmarkPoint = [x, -d * 0.223, height];
            line(shade[i % 4], [x * 0.53, 0, 0], joint, 0.185, 0.11);
            if (!lost) {
                line(
                    shade[(i + 1) % 4],
                    joint,
                    [x + 0.211 * jitter(i + 7), -0.27 * d, height + 0.067 * h],
                    0.108,
                    0.05
                );
                if (i % 2) fan(x, -d * 0.219, height, 0.311, 0xcc9b89);
            }
        }
        if (role === 'principal') {
            for (let j = 1; j < 9; j++) {
                if (sample(124 + j) < (lost ? 0.5 : 0.211)) continue;
                box(
                    0x8b806b,
                    0.08 * jitter(j),
                    d * (0.05 + j * 0.042),
                    0,
                    w * (0.229 + 0.043 * jitter(j)),
                    0.036 * d,
                    z * (0.688 - 0.06 * j)
                );
            }
        } else cone(0x80988a, 0, d * 0.116, 0, 1.282, 0.233 * z, 0.957, 8);
    }

    function brokenShell(kit: LandmarkTools, { h }: LandmarkMeasures, lost: boolean) {
        const { quad, sample, jitter, ring } = kit;
        const top = h * (lost ? 0.043 : 0.317);
        for (let i = 0; i < 19; i++) {
            if (sample(i) < (lost ? 0.572 : 0.14)) continue;
            const a = (i * tau) / 19;
            const z = top * (0.63 - 0.38 * sin(a)) * (0.7 + 0.61 * sample(i + 85));
            const piece = (t: number, r: number, h: number) => polar(0, 0, h, r, a + 0.311 * t);
            quad(
                i % 2 ? 0xc7ae94 : 0xb6cdbe,
                piece(0, 0.28, 0),
                piece(1, 0.28, 0),
                piece(1, 1.526, z),
                piece(0, 1.58, z * (1 + 0.306 * jitter(i + 49)))
            );
            if (i % 3 !== 0) ring(0x6b9889, 0, 0, 0.064, 1.68, 0.141, a, 0.287);
        }
    }

    function collapsedStacks(kit: LandmarkTools, { w, d, h }: LandmarkMeasures, lost: boolean) {
        const { box, sample, jitter } = kit;
        const n = max(3, Math.min(14, Math.round(w / 0.582)));
        const width = (0.85 * w) / n;
        for (let i = 0; i < n; i++) {
            const x = (i + 0.5 - n * 0.5) * width;
            const courses = lost ? 1 : 2 + Math.floor(sample(67 + i) * 4);
            if (lost && sample(111 + i) < 0.401) continue;
            const side = i % 2 === 0 ? 1 : -1;
            const step = lost ? 0.074 : min(h * 0.096, 0.293);
            for (let j = 0; j < courses; j++) {
                const k = i * 41 + j;
                const ink = [0x72605b, 0x493f48, 0x64535a, 0x5b5358][k % 4];
                const y = -d * 0.271 + d * 0.018 * jitter(k);
                box(ink, x, y, j * step, width * 0.988, d * 0.221, step + 0.019, jitter(k) * 0.038, 0.97);
                if (!lost && j > 0 && sample(k + 98) > 0.468)
                    box(0x967664, x, y + d * 0.121, j * step, width, 0.073, step * 0.4);
            }
            if (!lost && i % 3 === 1) {
                box(0x514751, x, d * 0.075, -0.078, width * 0.243, d * 0.663, step * 2.11);
                box(0x817164, x + side * width * 0.367, d * 0.183, 0.026, width * 0.861, d * 0.354, 0.193, side * 0.31);
            }
        }
    }
    function tornSpan(kit: LandmarkTools, { w, d, h }: LandmarkMeasures, sea: boolean, lost: boolean) {
        const { jitter, sample, line, box, path } = kit;
        const ink = sea ? 0x42736c : 0x70503f;
        for (const s of [-1, 1]) {
            const foot = 0.442 * w * s;
            const r = h * (0.6 + 0.28 * sample(s + 52));
            for (const side of [-1, 1]) {
                const y = side * 0.286 * d;
                const start: LandmarkPoint = [foot, y, lost ? 0.098 : r];
                line(ink, [foot, y, -0.25], start, 0.177, 0.111);
                if (lost) continue;
                const rope = (t: number): LandmarkPoint => [
                    foot * (1 - 0.54 * t),
                    y + t * 0.083 * jitter(19 + s),
                    r * (1 - t) ** 2 + 0.104
                ];
                path(sea ? 0x578884 : 0x825537, 0.055, 8, rope);
                if (side === 1) continue;
                for (let i = 0; i < 4; i++) {
                    const [x, , z] = rope(i / 4);
                    box(ink, x, 0, z - 0.072, 0.054 * w, 0.681 * d, 0.131, jitter(i + 42) * 0.13);
                }
            }
        }
        for (let i = 0; i < 5; i++) {
            if (sample(i + 8) < (lost ? 0.73 : 0.34)) continue;
            const x = w * ((i + 0.5) / 5 - 0.5);
            box(ink, x, 0.176 * d * jitter(83 + i), -0.042, 0.104 * w, 0.591 * d, 0.081, jitter(342 + i) * 0.618);
        }
    }
    function depths(kit: LandmarkTools, lot: LandmarkLot, size: LandmarkMeasures, lost: boolean) {
        const { w, d, h } = size;
        const { box, cone, line, rock, orb, fan, ring, fine, quad } = kit;
        const { sample, jitter, phase } = LandmarkPlan.variation(lot.form ^ 0xc0ce);
        const sea = lot.culture === 'astral',
            kind = lot.kind;
        const stone = sea ? 0x476668 : 0x615965,
            rust = sea ? 0x7d6140 : 0x765647;
        const shell = 0xb6a183,
            oxide = 0x497974;
        const wall = Math.max(0.14, Math.min(1.7, h * 0.312)) * (lost ? 0.106 : 1);
        const n = fine ? 18 : 10;
        if (kind === 'lampLane') {
            for (let i = 0; i < (fine ? 8 : 3); i++) {
                if (sample(78 + i) < (lost ? 0.73 : 0.241)) continue;
                const x = w * 0.372 * jitter(i + 7),
                    y = d * 0.363 * jitter(129 + i);
                box(
                    i % 2 ? stone : rust,
                    x,
                    y,
                    -0.073,
                    0.534 + sample(i),
                    0.769,
                    0.162 + 0.083 * sample(i + 76),
                    0.33 * jitter(i)
                );
            }
            if (size.v === 1 && !lost) {
                for (const side of [-1, 1]) {
                    const x = w * 0.387 * side;
                    line(
                        rust,
                        [x, -0.112 * d, -0.174],
                        [x - 0.41, -0.19 * d, h * (side < 0 ? 0.593 : 0.327)],
                        0.158,
                        0.099
                    );
                }
                box(0x493738, 0.16, 0.054, 0, w * 0.54, 0.267, 0.164, 0.643);
            }
            return;
        }
        if (kind === 'pavedDrum') {
            const ink = sea ? 0x365260 : 0x695963;
            for (let i = 0; i < n; i++) {
                if (sample(836 + i) < (lost ? 0.58 : 0.27)) continue;
                const a = phase + (i * tau) / n;
                ring(ink, 0, 0, 0.037 + 0.031 * sample(33 + i), 1.75, 0.269, a, (0.985 * tau) / n);
                const [x, y] = polar(0, 0, 0, 1.582, a);
                rock(ink, x, y, -0.084, 0.222, lost ? 0.131 : 0.362, 0.07);
            }
            return;
        }
        if (kind === 'gallerySpan') return tornSpan(kit, size, sea, lost);
        if (kind === 'livingThrone' || kind === 'reefSeat') brokenSeat(kit, size, lost);
        else if (kind === 'motherShell') brokenShell(kit, size, lost);
        else if (kind === 'basaltStacks' || kind === 'prismHall') collapsedStacks(kit, size, lost);
        else if (kind === 'hungRoot' || kind === 'liftFrame' || kind === 'tideStair' || kind === 'potteryKiln') {
            LandmarkDepths[kind](kit, size, lost ? 'lost' : 'ruin');
        } else if (kind === 'bellDome' || kind === 'wreckHall' || kind === 'archivePool' || kind === 'mirrorStair') {
            LandmarkDepths[kind](kit, size, lost ? 'lost' : 'ruin');
        } else if (kind === 'tideSpiral' || kind === 'slackHall' || kind === 'tidePier') {
            LandmarkDepths[kind](kit, size, lost ? 'lost' : 'ruin');
            if (kind === 'tidePier') return;
            // Colonies stay on the bearing stones, clear of the gangways.
            const quay = kind === 'slackHall';
            const r = min(quay ? 0.157 : 0.206, 8 / min(lot.w, lot.d));
            for (let i = 0; i < (quay ? 4 : 8); i++) {
                const a = kit.phase + (i * tau) / 8;
                const x = quay ? w * (i % 2 ? 0.326 : -0.326) : 1.184 * cos(a);
                const y = quay ? d * (i < 2 ? 0.287 : -0.287) : 1.184 * sin(a);
                const rise = r * (0.67 + 0.389 * sample(321 + i));
                rock(oxide, x, y, -0.063, r, rise + 0.063, 0.02);
                if (fine || i % 2) fan(x, y, rise, r * (lost ? 1.89 : 1.36), i % 3 ? 0xd2815a : 0x55b49b);
            }
            return;
        } else if (kind === 'coolingPit') {
            LandmarkSeaCourts.coolingPit(kit, size, lost ? 'lost' : 'ruin');
        } else if (kind === 'kelpLoom' || kind === 'shellRack') {
            // The cantilevers have fallen. Keep the holdfasts and snapped
            // cords where the intact beams met them, even on narrow plots.
            const loom = kind === 'kelpLoom';
            for (const s of [-1, 1]) {
                const x = (loom ? 0.382 : 0.414) * w * s;
                for (const u of loom ? [-1, 1] : [0]) {
                    const y = 0.334 * d * u;
                    const z = wall * (0.59 + 0.729 * sample(81 + 4 * u + s));
                    cone(oxide, x, y, -0.096, 0.266, z + 0.096, 0.105, 7);
                    if (lost) continue;
                    const tip: LandmarkPoint = [x * 0.259, 0.118 * d * s, 0.097];
                    line(rust, [x, y, z], tip, 0.076, 0.039);
                    if (!loom)
                        for (let j = 0; j < 4; j++)
                            cone(shell, tip[0] + 0.347 * j * s, tip[1], -0.076, 0.174, 0.207, 0.078, 6);
                }
            }
            if (loom && !lost) {
                const width = w * 0.278;
                cone(0x675542, 0, 0, -0.032, width, 0.13, width, 9, (d * 0.205) / width);
                box(rust, 0, 0, 0.096, 0.373 * w, 0.154, 0.119, 0.292);
            }
        } else if (kind === 'pearlGallery' || kind === 'thermalKiln' || kind === 'lanternCap') {
            const kiln = kind === 'thermalKiln',
                cap = kind === 'lanternCap';
            const r = cap ? 0.712 : 1.597,
                ink = kiln ? 0x874d34 : sea ? oxide : stone;
            const edge = (a: number, z: number, f = 1) => polar(0, 0, z, r * f, a);
            const cut = phase + 1.24;
            for (let i = 0; i < n; i++) {
                if (sample(i + 12) < (lost ? 0.37 : 0.14)) continue;
                const a = cut + (i * tau) / n,
                    b = a + (0.988 * tau) / n;
                const top = (a: number) => wall * (0.553 + 0.419 * cos(a - cut) + 0.093 * jitter(i + 14));
                const roof = lost ? 1 : cap ? 0.617 : 1 - 0.142 * sample(i);
                const left = edge(a, top(a), roof),
                    right = edge(b, top(b), roof);
                quad(i % 4 ? ink : rust, edge(a, -0.105), edge(b, -0.105), right, left);
                line(kiln ? stone : rust, left, right, 0.069, 0.042);
                if (!lost && i % 3 === 0) line(rust, edge(a, -0.03), left, 0.126, 0.065);
            }
            ring(ink, 0, 0, 0.043, r - 0.14, 0.189, cut, 3.81);
            if (kind === 'pearlGallery' && !lost) {
                for (let i = 0; i < 4; i++) {
                    const [x, y] = edge(phase + i * 0.474, 0, 0.61);
                    rock(i % 2 ? shell : 0xcad0ba, x, y, 0.016, 0.382, 0.39 * sample(i) + 0.178, 0.164);
                }
            } else if (cap && !lost) {
                for (let i = 0; i < 3; i++) {
                    const [x, y] = edge(phase + i * 1.621, 0, 1.629);
                    cone(i % 2 ? 0x816a80 : 0x6e607c, x, y, 0.024, 0.488, 0.281, 0.126, 7);
                }
            } else if (!lost) {
                const rim = kiln ? stone : rust;
                for (let i = 0; i < 4; i++)
                    ring(
                        rim,
                        0.289,
                        -0.187,
                        0.055 + i * 0.053,
                        r * (0.71 - i * 0.061),
                        0.134,
                        phase + i * 0.803,
                        3.009
                    );
            }
        } else {
            const bents = 4;
            for (let i = 0; i < bents; i++) {
                const y = d * 0.698 * ((i + 0.5) / bents - 0.5);
                if (lost && sample(i + 29) < 0.38) continue;
                for (const s of [-1, 1]) {
                    const x = 0.338 * w * s,
                        z = wall * (0.259 + 0.841 * sample(i + 51 + s));
                    const end: LandmarkPoint = [x + 0.25 * jitter(i + 9), y + 0.14 * jitter(i + 2), z];
                    line(rust, [x, y, -0.132], end, 0.086, 0.05);
                    if (!lost && sea) {
                        const mid: LandmarkPoint = [x * 0.45, y, z * 0.419];
                        line(oxide, end, mid, 0.031);
                        if (fine) orb(shell, mid[0], mid[1], mid[2], 0.061);
                    }
                }
            }
        }
        for (let i = 0; i < (fine ? 16 : 5); i++) {
            const [x, y] = polar(
                0,
                0,
                0,
                w * (0.224 + sample(i + 19) * 0.216),
                phase + i * 2.397,
                d * (0.216 + sample(215 + i) * 0.187)
            );
            // The building is scaled to its surveyed plot, the recolonising
            // plants are not. A single fan spans at most a few metres.
            const clearance = min(w / 2 - Math.abs(x), d / 2 - Math.abs(y));
            const r = min(0.123 + 0.211 * sample(i + 501), 8 / min(lot.w, lot.d), clearance);
            rock(i % 3 ? stone : sea ? 0x748581 : 0x887767, x, y, -0.037, r, (lost ? 0.324 : 0.744) * r, 0.067);
            if (i % 4) continue;
            // A fully branched sea fan can extend nearly twice its stem radius.
            if (sea) fan(x, y, 0.044, min(clearance / 2, r * (lost ? 2.628 : 1.625)), i % 3 ? 0xc07460 : 0x47b2a4);
            else {
                const stem = r * (lost ? 1.618 : 0.894);
                cone(0x93888f, x, y, 0, r * 0.228, stem, r * 0.157, 6);
                cone(i % 3 ? 0x625d7b : 0x578b86, x, y, stem, r * 0.918, r * 0.521, r * 0.274, 7);
            }
        }
    }
    return { depths };
})();
